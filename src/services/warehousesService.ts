import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database.types';
import { requireBusinessId } from '@/lib/session';

type WarehouseRow = Database['public']['Tables']['warehouses']['Row'];
type InventoryRow = Database['public']['Tables']['inventory']['Row'];

export interface WarehouseInput {
  name: string;
  code: string;
  address: string;
  keeper_name: string;
  keeper_phone: string;
  keeper_notes: string;
  parent_warehouse_id: string | null;
  notes: string;
  is_active: boolean;
}

export interface WarehouseStockRow {
  product_id: string;
  product_name: string;
  sku: string | null;
  unit_abbr: string | null;
  quantity_on_hand: number;
  reorder_level: number;
}

export interface TransferLine {
  product_id: string;
  quantity: number;
}

export async function listAllWarehouses(): Promise<WarehouseRow[]> {
  const { data, error } = await supabase
    .from('warehouses')
    .select('*')
    .eq('business_id', requireBusinessId())
    .order('name');
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createWarehouse(input: WarehouseInput): Promise<string> {
  const { data, error } = await supabase
    .from('warehouses')
    .insert({
      business_id: requireBusinessId(),
      name: input.name,
      code: input.code || null,
      address: input.address || null,
      keeper_name: input.keeper_name || null,
      keeper_phone: input.keeper_phone || null,
      keeper_notes: input.keeper_notes || null,
      parent_warehouse_id: input.parent_warehouse_id,
      notes: input.notes || null,
      is_active: input.is_active,
    })
    .select('id')
    .single();
  if (error) throw new Error(mapWarehouseError(error));
  return data.id;
}

export async function updateWarehouse(id: string, input: WarehouseInput): Promise<void> {
  const { error } = await supabase
    .from('warehouses')
    .update({
      name: input.name,
      code: input.code || null,
      address: input.address || null,
      keeper_name: input.keeper_name || null,
      keeper_phone: input.keeper_phone || null,
      keeper_notes: input.keeper_notes || null,
      parent_warehouse_id: input.parent_warehouse_id,
      notes: input.notes || null,
      is_active: input.is_active,
    })
    .eq('id', id);
  if (error) throw new Error(mapWarehouseError(error));
}

function mapWarehouseError(error: { code?: string; message: string }): string {
  if (error.code === '23505') return 'هذا الكود مستخدم في مستودع آخر — اختر كوداً مختلفاً';
  return error.message;
}

export async function nextWarehouseCode(parentWarehouseId: string | null): Promise<string> {
  const { data, error } = await supabase.rpc('next_warehouse_code', {
    p_parent_warehouse_id: parentWarehouseId,
  });
  if (error) throw new Error(error.message);
  return (data as string) ?? '';
}

export async function toggleWarehouseActive(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('warehouses').update({ is_active: isActive }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function warehouseHasStock(warehouseId: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('inventory')
    .select('product_id', { count: 'exact', head: true })
    .eq('warehouse_id', warehouseId)
    .eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);
  return (count ?? 0) > 0;
}

export interface WarehouseDeleteReport {
  name: string;
  has_stock: boolean;
  /** جداول تمنع الحذف (مفاتيحها NO ACTION/RESTRICT) مع عدد سجلاتها */
  blockers: Record<string, number>;
  /** جداول تُحذف سجلاتها تلقائياً (cascade) — تحذير فقط */
  cascade: Record<string, number>;
  can_delete: boolean;
}

export async function canDeleteWarehouse(id: string): Promise<WarehouseDeleteReport> {
  const { data, error } = await supabase.rpc('can_delete_warehouse', { p_warehouse_id: id });
  if (error) throw new Error(error.message);
  return data as unknown as WarehouseDeleteReport;
}

export async function deleteWarehouse(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_warehouse', { p_warehouse_id: id });
  if (error) throw new Error(error.message);
}

export async function listWarehouseStock(warehouseId: string): Promise<WarehouseStockRow[]> {
  const { data, error } = await supabase
    .from('inventory')
    .select(
      `product_id, quantity_on_hand, reorder_level,
       product:products(id, name, sku, unit:units(abbreviation))`
    )
    .eq('warehouse_id', warehouseId)
    .eq('business_id', requireBusinessId())
    .order('product_id');
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as unknown as (InventoryRow & {
    product: {
      name: string;
      sku: string | null;
      unit: { abbreviation: string | null } | null;
    } | null;
  })[];

  return rows
    .filter((r) => Number(r.quantity_on_hand) !== 0 || Number(r.reorder_level) > 0)
    .map((r) => ({
      product_id: r.product_id,
      product_name: r.product?.name ?? '—',
      sku: r.product?.sku ?? null,
      unit_abbr: r.product?.unit?.abbreviation ?? null,
      quantity_on_hand: Number(r.quantity_on_hand),
      reorder_level: Number(r.reorder_level),
    }));
}

export async function runStockTransfer(
  fromWarehouseId: string,
  toWarehouseId: string,
  lines: TransferLine[],
  reference?: string,
  date?: string
): Promise<string> {
  const { data, error } = await supabase.rpc('process_stock_transfer', {
    p_from_warehouse_id: fromWarehouseId,
    p_to_warehouse_id: toWarehouseId,
    p_lines: lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity })),
    p_reference: reference || undefined,
    p_date: date || undefined,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

// ------------------------------------------------
// فواتير المناقلة (TRF-) — مسودة/ترحيل/إلغاء
// ------------------------------------------------
export type TransferStatus = 'draft' | 'posted' | 'void';

export interface StockTransferLineInput {
  product_id: string;
  quantity: number;
  notes?: string;
}

/** أجور النقل — تُخزَّن مع الفاتورة (تدقيق) ويُنشأ قيدها على الخادم عند الترحيل */
export interface TransferTransportInput {
  amount?: number | null;
  expense_account_id?: string | null;
  credit_account_id?: string | null;
  cost_center_id?: string | null;
}

export interface StockTransferListItem {
  id: string;
  voucher_number: string | null;
  from_warehouse_id: string;
  to_warehouse_id: string;
  date: string;
  status: TransferStatus;
  notes: string | null;
  void_reason: string | null;
  lines_count: number;
  /** رقم فاتورة المناقلة العكسية إن وُجدت */
  reversal_voucher: string | null;
  /** تاريخ العكس (وسم «معكوسة») */
  reversed_at: string | null;
  /** رقم الفاتورة التي عكسها هذا السند (إن كانت هذه فاتورة عكسية) */
  reversal_of_id: string | null;
}

export interface StockTransferLineRow {
  id: string;
  product_id: string;
  quantity: number;
  notes: string | null;
  product_name: string;
  sku: string | null;
}

export interface StockTransferDetails {
  id: string;
  voucher_number: string | null;
  from_warehouse_id: string;
  to_warehouse_id: string;
  date: string;
  status: TransferStatus;
  notes: string | null;
  void_reason: string | null;
  voided_at: string | null;
  reversed_at: string | null;
  reversal_of_id: string | null;
  /** رقم الفاتورة الأصلية إن كانت هذه عكسية (للبانر في المحرر) */
  reversal_of_voucher: string | null;
  transport_journal_id: string | null;
  lines: StockTransferLineRow[];
}

export interface TransferDeleteReport {
  voucher_number: string | null;
  status: TransferStatus;
  lines: number;
  is_manager: boolean;
  reversal_voucher: string | null;
  can_delete: boolean;
}

/** معاينة رقم السند التالي (لا تستهلك الرقم) */
export async function getNextTransferNumber(): Promise<string> {
  const { data, error } = await supabase
    .from('document_sequences')
    .select('last_number')
    .eq('business_id', requireBusinessId())
    .eq('doc_type', 'transfer')
    .maybeSingle();
  if (error) throw new Error(error.message);
  const last = data ? Number((data as unknown as { last_number?: number }).last_number ?? 0) : 0;
  return 'TRF-' + String(last + 1).padStart(6, '0');
}

/** استدعاء دوال RPC الجديدة قبل تحديث الأنواع المولّدة */
async function callTransferRpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  // ملاحظة: يجب استدعاؤها بـ call(supabase) —فصل الطريقة عن الكائن يُفقد
  // this داخل supabase-js فيسقط عند this.rest ويظهر خطأ
  // «Cannot read properties of undefined (reading 'rest')»
  const { data, error } = await (
    supabase.rpc as unknown as (
      f: string,
      a: Record<string, unknown>
    ) => Promise<{ data: unknown; error: { message: string } | null }>
  ).call(supabase, fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** تحويل سطور الفاتورة إلى حزمة jsonb المتوقعة من الخادم */
function transferLinesPayload(lines: StockTransferLineInput[]) {
  return lines.map((l) => ({
    product_id: l.product_id,
    quantity: l.quantity,
    notes: l.notes || undefined,
  }));
}

export async function createDraftTransfer(input: {
  fromWarehouseId: string;
  toWarehouseId: string;
  lines: StockTransferLineInput[];
  notes?: string;
  date?: string;
  transport?: TransferTransportInput;
}): Promise<string> {
    return callTransferRpc<string>('create_draft_transfer', {
      p_from_warehouse_id: input.fromWarehouseId,
      p_to_warehouse_id: input.toWarehouseId,
      p_lines: transferLinesPayload(input.lines),
      p_notes: input.notes || undefined,
      p_date: input.date || undefined,
      p_transport: input.transport ?? {},
    });
}

export async function updateDraftTransfer(
  id: string,
  input: {
    fromWarehouseId: string;
    toWarehouseId: string;
    lines: StockTransferLineInput[];
    notes?: string;
    date?: string;
    transport?: TransferTransportInput;
  }
): Promise<void> {
    await callTransferRpc('update_stock_transfer_draft', {
      p_transfer_id: id,
      p_from_warehouse_id: input.fromWarehouseId,
      p_to_warehouse_id: input.toWarehouseId,
      p_lines: transferLinesPayload(input.lines),
      p_notes: input.notes || undefined,
      p_date: input.date || undefined,
      p_transport: input.transport ?? {},
    });
}

/** تقرير الحذف قبل الحذف — الخادم هو مصدر الحقيقة (نمط can_delete_warehouse) */
export async function canDeleteTransfer(id: string): Promise<TransferDeleteReport> {
  return callTransferRpc<TransferDeleteReport>('can_delete_transfer', {
    p_transfer_id: id,
  });
}

/** الحذف محمي على الخادم: المسودات فقط، والمرحّل يُرفض دائماً */
export async function deleteDraftTransfer(id: string): Promise<void> {
  await callTransferRpc('delete_transfer_draft', { p_transfer_id: id });
}

export async function postTransfer(id: string): Promise<void> {
  await callTransferRpc('post_stock_transfer', { p_transfer_id: id });
}

/**
 * التراجع الحصري عن فاتورة مرحّلة: إنشاء مسودة فاتورة مناقلة عكسية
 * للمراجعة (لا ترحيل تلقائي — المستخدم يراها أولاً في المحرر).
 * عند ترحيلها تعيد الكميات من الوجهة إلى المصدر.
 * بلا قيد عكسي لأجور النقل — قيد الأصل يبقى؛ وأجور رحلة العودة
 * (اختيارية) تُدخل هنا وتنشئ قيدها الخاص عند ترحيل المسودة.
 * الخادم يرفض العكس إن كان رصيد الوجهة غير كافٍ.
 */
export async function reverseTransfer(
  id: string,
  reason: string,
  date?: string,
  transport?: TransferTransportInput,
): Promise<string> {
  return callTransferRpc<string>('reverse_stock_transfer', {
    p_transfer_id: id,
    p_reason: reason,
    p_date: date || undefined,
    p_transport: transport ?? {},
  });
}

export async function listTransfers(limit = 200): Promise<StockTransferListItem[]> {
  const businessId = requireBusinessId();
  const { data: headers, error } = await supabase
    .from('stock_transfers')
    .select(
      'id, voucher_number, from_warehouse_id, to_warehouse_id, date, status, notes, void_reason, reversal_of_id, reversed_at'
    )
    .eq('business_id', businessId)
    .order('date', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  const rows = (headers ?? []) as unknown as Omit<
    StockTransferListItem,
    'lines_count' | 'reversal_voucher'
  >[];
  if (rows.length === 0) return [];
  const { data: lines, error: linesErr } = await supabase
    .from('stock_transfer_lines')
    .select('stock_transfer_id')
    .eq('business_id', businessId)
    .in(
      'stock_transfer_id',
      rows.map((r) => r.id)
    );
  if (linesErr) throw new Error(linesErr.message);
  const counts = new Map<string, number>();
  for (const l of (lines ?? []) as unknown as { stock_transfer_id: string }[]) {
    counts.set(l.stock_transfer_id, (counts.get(l.stock_transfer_id) ?? 0) + 1);
  }
  // رقم الفاتورة العكسية لكل فاتورة (بدون join: استعلام ثانٍ بسيط)
  const { data: reversals, error: revErr } = await supabase
    .from('stock_transfers')
    .select('reversal_of_id, voucher_number')
    .eq('business_id', businessId)
    .not('reversal_of_id', 'is', null);
  if (revErr) throw new Error(revErr.message);
  const revByParent = new Map<string, string | null>();
  for (const r of (reversals ?? []) as unknown as {
    reversal_of_id: string;
    voucher_number: string | null;
  }[]) {
    revByParent.set(r.reversal_of_id, r.voucher_number);
  }
  return rows.map((r) => ({
    ...r,
    lines_count: counts.get(r.id) ?? 0,
    reversal_voucher: revByParent.get(r.id) ?? null,
  }));
}

export async function getTransfer(id: string): Promise<StockTransferDetails> {
  const businessId = requireBusinessId();
  const { data: header, error } = await supabase
    .from('stock_transfers')
    .select(
      'id, voucher_number, from_warehouse_id, to_warehouse_id, date, status, notes, void_reason, voided_at, reversed_at, reversal_of_id, transport_journal_id'
    )
    .eq('id', id)
    .eq('business_id', businessId)
    .single();
  if (error) throw new Error(error.message);
  const { data: lines, error: linesErr } = await supabase
    .from('stock_transfer_lines')
    .select('id, product_id, quantity, product:products(id, name, sku)')
    .eq('stock_transfer_id', id)
    .eq('business_id', businessId)
    .order('id');
  if (linesErr) throw new Error(linesErr.message);
  const lineRows = ((lines ?? []) as unknown as {
    id: string;
    product_id: string;
    quantity: number;
    notes?: string | null;
    product: { name: string; sku: string | null } | null;
  }[]).map((l) => ({
    id: l.id,
    product_id: l.product_id,
    quantity: Number(l.quantity),
    notes: l.notes ?? null,
    product_name: l.product?.name ?? '—',
    sku: l.product?.sku ?? null,
  }));
  const h = header as unknown as Omit<StockTransferDetails, 'lines' | 'reversal_of_voucher'>;
  let reversalOfVoucher: string | null = null;
  if (h.reversal_of_id) {
    const { data: parent } = await supabase
      .from('stock_transfers')
      .select('voucher_number')
      .eq('id', h.reversal_of_id)
      .eq('business_id', businessId)
      .maybeSingle();
    reversalOfVoucher =
      (parent as unknown as { voucher_number?: string | null } | null)?.voucher_number ?? null;
  }
  return { ...h, reversal_of_voucher: reversalOfVoucher, lines: lineRows };
}