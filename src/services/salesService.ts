import { supabase } from '@/lib/supabase';
import { requireBusinessId } from '@/lib/session';
import { useAuthStore } from '@/stores/authStore';
import type { Database, Json } from '@/types/database.types';

type PaymentMethod = Database['public']['Enums']['payment_method'];
type PosSessionStatus = Database['public']['Enums']['pos_session_status'];

export interface SaleLineInput {
  product_id: string;
  unit_id: string | null;
  quantity: number;
  unit_price: number;
  discount_amount: number;
  gift_qty?: number;
}

export interface ProcessSaleInput {
  warehouse_id: string;
  lines: SaleLineInput[];
  pos_session_id?: string | null;
  payment_method: PaymentMethod;
  amount_received?: number | null;
  branch_id?: string | null;
  contact_id?: string | null;
  price_level_id?: string | null;
  currency_id?: string | null;
  exchange_rate?: number | null;
  notes?: string | null;
  is_pos?: boolean;
  date?: string | null;
  cost_center_id?: string | null;
  /** خريطة الأرقام التسلسلية: product_id → [serial_no,...] */
  serials?: Record<string, string[]>;
}

export interface PosSession {
  id: string;
  business_id: string;
  branch_id: string | null;
  cashier_id: string | null;
  opened_at: string;
  closed_at: string | null;
  opening_cash: number;
  closing_cash: number | null;
  status: PosSessionStatus;
}

export interface PosStockRow {
  product_id: string;
  quantity_on_hand: number;
}

export interface SaleInvoiceListItem {
  id: string;
  invoice_number: string;
  date: string;
  status: Database['public']['Enums']['sale_status'];
  total: number;
  paid_amount: number;
  contact_id: string | null;
  contact_name: string | null;
  created_by: string | null;
}

export interface SaleInvoiceWithLines {
  invoice: Database['public']['Tables']['sale_invoices']['Row'] & { contact_name: string | null };
  lines: (Database['public']['Tables']['sale_invoice_lines']['Row'] & { product_name: string | null })[];
}

// ------------------------------------------------
// العملية الذرّية للبيع — تُستخدم حصراً في العمليات
// ------------------------------------------------
export async function processSale(input: ProcessSaleInput): Promise<string> {
  const profile = useAuthStore.getState().profile;
  const { data, error } = await supabase.rpc('process_sale', {
    p_idempotency_key: crypto.randomUUID(),
    p_warehouse_id: input.warehouse_id,
    p_lines: input.lines as unknown as Json,
    p_contact_id: input.contact_id ?? undefined,
    p_branch_id: input.branch_id ?? profile?.branch_id ?? undefined,
    p_pos_session_id: input.pos_session_id ?? undefined,
    p_payment_method: input.payment_method,
    p_amount_received: input.amount_received ?? undefined,
    p_date: input.date ?? new Date().toISOString(),
    p_price_level_id: input.price_level_id ?? undefined,
    p_currency_id: input.currency_id ?? undefined,
    p_exchange_rate: input.exchange_rate ?? undefined,
    p_notes: input.notes ?? undefined,
    p_is_pos: input.is_pos ?? true,
    p_cost_center_id: input.cost_center_id ?? undefined,
    p_serials: (input.serials ?? {}) as unknown as Json,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

// ------------------------------------------------
// قائمة فواتير المبيعات + التفاصيل + الإلغاء
// ------------------------------------------------
export async function listSalesInvoices(limit = 100): Promise<SaleInvoiceListItem[]> {
  const { data, error } = await supabase
    .from('sale_invoices')
    .select('id, invoice_number, date, status, total, paid_amount, contact_id, created_by, contacts:contact_id(name)')
    .eq('business_id', requireBusinessId())
    .order('date', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => {
    const item = row as unknown as { [k: string]: unknown };
    const contactEntry = (item.contacts ?? null) as { name?: string | null } | null;
    return {
      id: item['id'] as string,
      invoice_number: item['invoice_number'] as string,
      date: item['date'] as string,
      status: item['status'] as SaleInvoiceListItem['status'],
      total: Number(item['total'] ?? 0),
      paid_amount: Number(item['paid_amount'] ?? 0),
      contact_id: (item['contact_id'] ?? null) as string | null,
      contact_name: contactEntry?.name ?? null,
      created_by: (item['created_by'] ?? null) as string | null,
    };
  });
}

export async function getSaleInvoice(invoiceId: string): Promise<SaleInvoiceWithLines> {
  const { data: invoice, error } = await supabase
    .from('sale_invoices')
    .select('*, contacts:contact_id(name)')
    .eq('business_id', requireBusinessId())
    .eq('id', invoiceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!invoice) throw new Error('الفاتورة غير موجودة');

  const inv = invoice as unknown as { [k: string]: unknown };
  const contactEntry = (inv['contacts'] ?? null) as { name?: string | null } | null;
  const invoiceRow = {
    ...(invoice as object),
    contact_name: contactEntry?.name ?? null,
  } as SaleInvoiceWithLines['invoice'];
  delete (invoiceRow as { [k: string]: unknown })['contacts'];

  const { data: lines, error: lineErr } = await supabase
    .from('sale_invoice_lines')
    .select('*, products:product_id(name)')
    .eq('sale_invoice_id', invoiceId);
  if (lineErr) throw new Error(lineErr.message);

  const lineRows = (lines ?? []).map((l) => {
    const raw = l as unknown as { [k: string]: unknown };
    const prodEntry = (raw['products'] ?? null) as { name?: string | null } | null;
    const copy = { ...(l as object), product_name: prodEntry?.name ?? null } as SaleInvoiceWithLines['lines'][number];
    delete (copy as { [k: string]: unknown })['products'];
    return copy;
  });

  return { invoice: invoiceRow, lines: lineRows };
}

export async function voidSaleInvoice(invoiceId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('void_sale_invoice', {
    p_invoice_id: invoiceId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
}

// ------------------------------------------------
// العرض التسلسلي لرقم الفاتورة التالية (لا يستهلك الرقم)
// ------------------------------------------------
export async function getNextSaleInvoiceNumber(): Promise<string> {
  const { data, error } = await supabase
    .from('document_sequences')
    .select('last_number')
    .eq('business_id', requireBusinessId())
    .eq('doc_type', 'invoice')
    .maybeSingle();
  if (error) throw new Error(error.message);
  const last = data ? Number((data as unknown as { last_number?: number }).last_number ?? 0) : 0;
  return 'INV-' + String(last + 1).padStart(6, '0');
}

export async function listPriceLevels(): Promise<Database['public']['Tables']['price_levels']['Row'][]> {
  const { data, error } = await supabase
    .from('price_levels')
    .select('*')
    .eq('business_id', requireBusinessId())
    .eq('is_active', true)
    .order('name');
  if (error) throw new Error(error.message);
  return data ?? [];
}

// ------------------------------------------------
// جلسات نقطة البيع
// ------------------------------------------------
export async function getActivePosSession(): Promise<PosSession | null> {
  const profile = useAuthStore.getState().profile;
  if (!profile?.id) return null;
  const { data, error } = await supabase
    .from('pos_sessions')
    .select('*')
    .eq('business_id', requireBusinessId())
    .eq('cashier_id', profile.id)
    .eq('status', 'open')
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data ?? null) as unknown as PosSession | null;
}

export async function openPosSession(openingCash = 0): Promise<string> {
  const profile = useAuthStore.getState().profile;
  if (!profile?.id) throw new Error('لا يوجد مستخدم مسجّل');
  const { data, error } = await supabase
    .from('pos_sessions')
    .insert({
      business_id: requireBusinessId(),
      branch_id: profile.branch_id,
      cashier_id: profile.id,
      opening_cash: openingCash,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

export async function closePosSession(sessionId: string, closingCash: number): Promise<void> {
  const { error } = await supabase
    .from('pos_sessions')
    .update({
      status: 'closed',
      closed_at: new Date().toISOString(),
      closing_cash: closingCash,
    })
    .eq('id', sessionId);
  if (error) throw new Error(error.message);
}

// ------------------------------------------------
// المخزون المتاح في مستودع محدد (لعرض حالة الكاشير)
// ------------------------------------------------
export async function getStockForWarehouse(warehouseId: string): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from('inventory')
    .select('product_id, quantity_on_hand')
    .eq('warehouse_id', warehouseId)
    .eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);
  const map: Record<string, number> = {};
  for (const row of (data ?? []) as unknown as PosStockRow[]) {
    map[row.product_id] = Number(row.quantity_on_hand ?? 0);
  }
  return map;
}