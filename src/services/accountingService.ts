import { supabase } from '@/lib/supabase';
import { requireBusinessId } from '@/lib/session';
import type { Database, Json } from '@/types/database.types';
import type { CostCenterRow } from '@/services/costCenterService';

export type AccountRow = Database['public']['Tables']['accounts']['Row'];
export type AccountType = Database['public']['Enums']['account_type'];
export type JournalRow = Database['public']['Tables']['journal_entries']['Row'];
export type JournalLineRow = Database['public']['Tables']['journal_entry_lines']['Row'];
export type JournalSourceType = Database['public']['Enums']['journal_source_type'];

export type VoucherType =
  | 'manual'
  | 'receipt'
  | 'payment'
  | 'transfer'
  | 'adjustment'
  | 'multi_receipt'
  | 'multi_payment';

export const VOUCHER_TYPE_LABELS: Record<VoucherType, string> = {
  manual: 'قيد يومية',
  receipt: 'سند قبض',
  payment: 'سند دفع',
  transfer: 'سند تحويل',
  adjustment: 'سند تسوية',
  multi_receipt: 'سند قبض متعدد',
  multi_payment: 'سند دفع متعدد',
};

export const VOUCHER_NUMBER_PREFIXES: Record<VoucherType, string> = {
  manual: 'JE',
  receipt: 'RC',
  payment: 'PY',
  transfer: 'TR',
  adjustment: 'AD',
  multi_receipt: 'MR',
  multi_payment: 'MP',
};

export interface JournalLineJoined {
  id: string;
  business_id: string;
  journal_entry_id: string;
  account_id: string;
  debit: number;
  credit: number;
  description: string | null;
  cost_center_id: string | null;
  account: Pick<AccountRow, 'id' | 'code' | 'name' | 'type' | 'is_active'> | null;
  cost_center: Pick<CostCenterRow, 'id' | 'code' | 'name'> | null;
  entry: Pick<JournalRow, 'id' | 'entry_number' | 'date' | 'description' | 'source_type' | 'is_posted' | 'created_at' | 'cost_center_id' | 'voucher_type' | 'source_id'> & {
    cost_center: Pick<CostCenterRow, 'id' | 'code' | 'name'> | null;
  } | null;
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  asset: 'أصول',
  liability: 'خصوم',
  equity: 'حقوق ملكية',
  income: 'إيرادات',
  expense: 'مصروفات',
};

// ------------------------------------------------------------
// شجرة الحسابات
// ------------------------------------------------------------
export async function listAccounts(includeInactive = false): Promise<AccountRow[]> {
  let q = supabase.from('accounts').select('*').eq('business_id', requireBusinessId()).order('code');
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listPostingAccounts(includeInactive = false): Promise<AccountRow[]> {
  let q = supabase.from('accounts').select('*').eq('business_id', requireBusinessId()).eq('is_group', false).order('code');
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

// توليد الكود التالي لحساب فرعي (entity = حسابات الزبائن/الموردين)
export async function nextAccountCode(parentId: string, entity = false): Promise<string> {
  const { data, error } = await supabase.rpc('next_account_code', { p_parent_id: parentId, p_entity: entity });
  if (error) throw new Error(error.message);
  return data as string;
}

// توليد الكود التالي لحساب رئيسي (جذري) جديد: 6، 7، 8، ...
export async function nextRootAccountCode(): Promise<string> {
  const { data, error } = await supabase.rpc('next_root_account_code');
  if (error) throw new Error(error.message);
  return data as string;
}

// رصيد حساب محاسبي (مجموع مدين - دائن للقيود المرحّلة)
export async function getAccountBalance(accountId: string): Promise<number> {
  const { data, error } = await supabase.rpc('get_account_balance', { p_account_id: accountId });
  if (error) throw new Error(error.message);
  return (data as number) ?? 0;
}

export interface NewAccountInput {
  code: string;
  name: string;
  type: AccountType;
  parent_id?: string | null;
  is_cash?: boolean;
  is_bank?: boolean;
  is_group?: boolean;
  is_protected?: boolean;
}

export async function createAccount(input: NewAccountInput): Promise<AccountRow> {
  const { data, error } = await supabase
    .from('accounts')
    .insert({ business_id: requireBusinessId(), ...input })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as AccountRow;
}

export async function updateAccount(id: string, patch: Partial<NewAccountInput> & { is_active?: boolean }): Promise<void> {
  const { error } = await supabase.from('accounts').update(patch).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function setAccountActive(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('accounts').update({ is_active: isActive }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteAccount(id: string): Promise<void> {
  const { error } = await supabase.from('accounts').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------
// دفتر اليومية
// ------------------------------------------------------------
export async function listJournalEntries(limit = 300): Promise<JournalRow[]> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select('*')
    .eq('business_id', requireBusinessId())
    .order('date', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listJournalLines(): Promise<JournalLineJoined[]> {
  const { data, error } = await supabase
    .from('journal_entry_lines')
    .select(
      `id, business_id, journal_entry_id, account_id, debit, credit, description, cost_center_id,
       account:accounts(id, code, name, type, is_active),
       cost_center:cost_centers(id, code, name),
       entry:journal_entries(id, entry_number, date, description, source_type, is_posted, created_at, cost_center_id, voucher_type, source_id,
         cost_center:cost_centers(id, code, name))`
    )
    .eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);
  return (data ?? []) as JournalLineJoined[];
}

// ------------------------------------------------------------
// دفتر اليومية (صفحة خادمية بفلاتر كاملة: تاريخ/بحث/ترحيل/نوع/حساب/مركز/فرز)
// ------------------------------------------------------------
export type JournalPostedFilter = 'all' | 'posted' | 'unposted';

export type JournalSort =
  | 'date_desc'
  | 'date_asc'
  | 'number_desc'
  | 'number_asc'
  | 'amount_desc'
  | 'amount_asc';

export const JOURNAL_SORT_OPTIONS: { id: JournalSort; label: string }[] = [
  { id: 'date_desc', label: 'الأحدث أولاً' },
  { id: 'date_asc', label: 'الأقدم أولاً' },
  { id: 'number_desc', label: 'رقم القيد (تنازلي)' },
  { id: 'number_asc', label: 'رقم القيد (تصاعدي)' },
  { id: 'amount_desc', label: 'المبلغ (الأكبر أولاً)' },
  { id: 'amount_asc', label: 'المبلغ (الأصغر أولاً)' },
];

export interface JournalPageFilters {
  from?: string;
  to?: string;
  search?: string;
  posted?: JournalPostedFilter;
  voucher_type?: VoucherType | 'all';
  account_id?: string | null;
  cost_center_id?: string | null;
  sort?: JournalSort;
  page?: number;
  pageSize?: number;
}

export interface JournalEntryPage {
  entryId: string;
  entry: NonNullable<JournalLineJoined['entry']>;
  lines: JournalLineJoined[];
  source_ref: string | null;
}

export interface JournalPageResult {
  entries: JournalEntryPage[];
  total: number;
  pageSize: number;
}

export async function listJournalPage(filters: JournalPageFilters = {}): Promise<JournalPageResult> {
  const businessId = requireBusinessId();
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(500, Math.max(1, filters.pageSize ?? 50));

  const { data, error } = await supabase.rpc('get_journal_page', {
    p_date_from: filters.from ? `${filters.from}T00:00:00` : undefined,
    p_date_to: filters.to ? `${filters.to}T23:59:59.999` : undefined,
    p_search: filters.search || undefined,
    p_posted: filters.posted ?? 'all',
    p_voucher_type: filters.voucher_type && filters.voucher_type !== 'all' ? filters.voucher_type : undefined,
    p_account_id: filters.account_id || undefined,
    p_cost_center_id: filters.cost_center_id || undefined,
    p_sort: filters.sort ?? 'date_desc',
    p_page: page,
    p_page_size: pageSize,
  });
  if (error) throw new Error(error.message);

  const payload = (data ?? {}) as { total?: unknown; entries?: unknown[] };
  const entries = (payload.entries ?? []) as JournalRow[];
  const total = Number(payload.total ?? 0);
  if (entries.length === 0) return { entries: [], total, pageSize };

  const { data: lines, error: linesError } = await supabase
    .from('journal_entry_lines')
    .select(
      `id, business_id, journal_entry_id, account_id, debit, credit, description, cost_center_id,
       account:accounts(id, code, name, type, is_active),
       cost_center:cost_centers(id, code, name),
       entry:journal_entries(id, entry_number, date, description, source_type, is_posted, created_at, cost_center_id, voucher_type, source_id,
         cost_center:cost_centers(id, code, name))`
    )
    .eq('business_id', businessId)
    .in('journal_entry_id', entries.map((e) => e.id));
  if (linesError) throw new Error(linesError.message);

  const byEntry = new Map<string, JournalLineJoined[]>();
  for (const line of (lines ?? []) as JournalLineJoined[]) {
    const arr = byEntry.get(line.journal_entry_id) ?? [];
    arr.push(line);
    byEntry.set(line.journal_entry_id, arr);
  }

  const sourceRefs = await resolveSourceRefs(
    entries.map((e) => ({ id: e.id, source_type: e.source_type, source_id: e.source_id }))
  );

  const pages: JournalEntryPage[] = [];
  for (const e of entries) {
    const entryLines = byEntry.get(e.id) ?? [];
    const entry = entryLines[0]?.entry;
    if (!entry) continue;
    pages.push({ entryId: e.id, entry, lines: entryLines, source_ref: sourceRefs.get(e.id) ?? null });
  }
  return { entries: pages, total, pageSize };
}

export interface JournalTotals {
  total_debit: number;
  total_credit: number;
  diff: number;
  entry_count: number;
}

export async function getJournalTotals(filters: JournalPageFilters = {}): Promise<JournalTotals> {
  const { data, error } = await supabase.rpc('get_journal_totals', {
    p_date_from: filters.from ? `${filters.from}T00:00:00` : undefined,
    p_date_to: filters.to ? `${filters.to}T23:59:59.999` : undefined,
    p_search: filters.search || undefined,
    p_posted: filters.posted ?? 'all',
    p_voucher_type: filters.voucher_type && filters.voucher_type !== 'all' ? filters.voucher_type : undefined,
    p_account_id: filters.account_id || undefined,
    p_cost_center_id: filters.cost_center_id || undefined,
  });
  if (error) throw new Error(error.message);
  const t = (data ?? {}) as Partial<JournalTotals>;
  return {
    total_debit: Number(t.total_debit ?? 0),
    total_credit: Number(t.total_credit ?? 0),
    diff: Number(t.diff ?? 0),
    entry_count: Number(t.entry_count ?? 0),
  };
}

// ------------------------------------------------------------
// قيد يومي يدوي
// ------------------------------------------------------------
export interface ManualJournalLine {
  account_id: string;
  debit: number;
  credit: number;
  description?: string | null;
  cost_center_id?: string | null;
}

export async function createManualJournal(input: {
  date: string;
  description: string;
  lines: ManualJournalLine[];
  cost_center_id?: string | null;
  voucher_type?: VoucherType;
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_manual_journal', {
    p_date: input.date,
    p_description: input.description,
    p_lines: input.lines as unknown as Json,
    p_cost_center_id: input.cost_center_id ?? undefined,
    p_voucher_type: input.voucher_type ?? 'manual',
  });
  if (error) throw new Error(error.message);
  return data as string;
}

// ------------------------------------------------------------
// سجل سندات القيد (Vouchers)
// ------------------------------------------------------------
const SOURCE_REF_LABELS: Partial<Record<JournalSourceType, string>> = {
  sale: 'فاتورة بيع',
  sale_return: 'مرتجع بيع',
  purchase: 'فاتورة شراء',
};

async function resolveSourceRefs(
  entries: { id: string; source_type: JournalSourceType; source_id: string | null }[]
): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>();
  const groups: Record<'sale' | 'sale_return' | 'purchase', string[]> = { sale: [], sale_return: [], purchase: [] };
  for (const e of entries) {
    map.set(e.id, null);
    if (e.source_id && e.source_type in groups) groups[e.source_type as keyof typeof groups].push(e.source_id);
  }

  const numById = new Map<string, string>();
  for (const type of Object.keys(groups) as (keyof typeof groups)[]) {
    const ids = groups[type];
    if (ids.length === 0) continue;
    let rows: { id: string; invoice_number: string }[] = [];
    if (type === 'sale') {
      const { data } = await supabase.from('sale_invoices').select('id, invoice_number').eq('business_id', requireBusinessId()).in('id', ids);
      rows = (data ?? []) as { id: string; invoice_number: string }[];
    } else if (type === 'sale_return') {
      const { data } = await supabase.from('sales_returns').select('id, invoice_number').eq('business_id', requireBusinessId()).in('id', ids);
      rows = (data ?? []) as { id: string; invoice_number: string }[];
    } else {
      const { data } = await supabase.from('purchase_invoices').select('id, invoice_number').eq('business_id', requireBusinessId()).in('id', ids);
      rows = (data ?? []) as { id: string; invoice_number: string }[];
    }
    for (const r of rows) numById.set(r.id, r.invoice_number);
  }

  for (const e of entries) {
    if (!e.source_id) continue;
    const label = SOURCE_REF_LABELS[e.source_type];
    const num = numById.get(e.source_id);
    if (label && num) map.set(e.id, `${label} ${num}`);
  }
  return map;
}

export interface VoucherPageFilters {
  from?: string;
  to?: string;
  search?: string;
  posted?: JournalPostedFilter;
  voucher_type?: VoucherType | 'all';
}

export interface VoucherSummary {
  id: string;
  entry_number: string;
  voucher_type: VoucherType;
  date: string;
  description: string | null;
  is_posted: boolean;
  total_debit: number;
  total_credit: number;
  line_count: number;
  created_at: string;
  created_by: string | null;
  source_type: JournalSourceType;
  source_id: string | null;
  source_ref: string | null;
}

export async function listVouchers(filters: VoucherPageFilters = {}): Promise<VoucherSummary[]> {
  const businessId = requireBusinessId();
  let q = supabase.from('journal_entries').select('*').eq('business_id', businessId);

  if (filters.from) q = q.gte('date', `${filters.from}T00:00:00`);
  if (filters.to) q = q.lte('date', `${filters.to}T23:59:59.999`);
  if (filters.posted === 'posted') q = q.eq('is_posted', true);
  if (filters.posted === 'unposted') q = q.eq('is_posted', false);
  if (filters.voucher_type && filters.voucher_type !== 'all') q = q.eq('voucher_type', filters.voucher_type);

  const term = filters.search?.trim().replace(/,/g, '');
  if (term) q = q.or(`entry_number.ilike.%${term}%,description.ilike.%${term}%`);
  q = q.order('date', { ascending: false }).order('created_at', { ascending: false }).limit(1000);

  const { data: entries, error } = await q;
  if (error) throw new Error(error.message);
  const list = (entries ?? []) as JournalRow[];
  if (list.length === 0) return [];

  const { data: lineRows } = await supabase
    .from('journal_entry_lines')
    .select('journal_entry_id')
    .eq('business_id', businessId)
    .in('journal_entry_id', list.map((e) => e.id));
  const counts = new Map<string, number>();
  for (const r of lineRows ?? []) counts.set(r.journal_entry_id, (counts.get(r.journal_entry_id) ?? 0) + 1);

  const sourceRefs = await resolveSourceRefs(list.map((e) => ({ id: e.id, source_type: e.source_type, source_id: e.source_id })));

  return list.map((e) => ({
    id: e.id,
    entry_number: e.entry_number,
    voucher_type: (e.voucher_type in VOUCHER_TYPE_LABELS ? e.voucher_type : 'manual') as VoucherType,
    date: e.date,
    description: e.description,
    is_posted: e.is_posted,
    total_debit: Number(e.total_debit),
    total_credit: Number(e.total_credit),
    line_count: counts.get(e.id) ?? 0,
    created_at: e.created_at,
    created_by: e.created_by,
    source_type: e.source_type,
    source_id: e.source_id,
    source_ref: sourceRefs.get(e.id) ?? null,
  }));
}

export interface VoucherDetail {
  entry: JournalRow;
  lines: JournalLineJoined[];
}

export async function getVoucher(id: string): Promise<VoucherDetail> {
  const businessId = requireBusinessId();
  const { data: entry, error } = await supabase
    .from('journal_entries')
    .select('*')
    .eq('id', id)
    .eq('business_id', businessId)
    .single();
  if (error || !entry) throw new Error(error?.message ?? 'السند غير موجود');

  const { data: lines, error: linesError } = await supabase
    .from('journal_entry_lines')
    .select(
      `id, business_id, journal_entry_id, account_id, debit, credit, description, cost_center_id,
       account:accounts(id, code, name, type, is_active),
       cost_center:cost_centers(id, code, name)`
    )
    .eq('journal_entry_id', id);
  if (linesError) throw new Error(linesError.message);

  return { entry: entry as JournalRow, lines: (lines ?? []) as JournalLineJoined[] };
}

export interface UpdateManualVoucherInput {
  date: string;
  description: string;
  lines: ManualJournalLine[];
  voucher_type?: VoucherType;
}

export async function updateManualVoucher(id: string, input: UpdateManualVoucherInput): Promise<string> {
  const { data, error } = await supabase.rpc('update_manual_voucher', {
    p_voucher_id: id,
    p_date: input.date,
    p_description: input.description,
    p_lines: input.lines as unknown as Json,
    p_voucher_type: input.voucher_type ?? 'manual',
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function deleteManualVoucher(id: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('delete_manual_voucher', { p_voucher_id: id });
  if (error) throw new Error(error.message);
  return Boolean(data);
}
export interface AutoJournalSettings {
  cash_account_id: string | null;
  inventory_account_id: string | null;
  sales_income_account_id: string | null;
  cogs_account_id: string | null;
}

export async function getAutoJournalSettings(): Promise<AutoJournalSettings> {
  const { data, error } = await supabase
    .from('settings')
    .select('key, value')
    .eq('business_id', requireBusinessId())
    .in('key', ['cash_account_id', 'inventory_account_id', 'sales_income_account_id', 'cogs_account_id']);
  if (error) throw new Error(error.message);

  const map: Record<string, string | null> = {
    cash_account_id: null,
    inventory_account_id: null,
    sales_income_account_id: null,
    cogs_account_id: null,
  };
  for (const row of data ?? []) {
    const v = row.value as unknown;
    map[row.key] = typeof v === 'string' ? v : null;
  }
  return {
    cash_account_id: map.cash_account_id,
    inventory_account_id: map.inventory_account_id,
    sales_income_account_id: map.sales_income_account_id,
    cogs_account_id: map.cogs_account_id,
  };
}

export async function updateAutoJournalSettings(settings: AutoJournalSettings): Promise<void> {
  const businessId = requireBusinessId();
  const entries = [
    ['cash_account_id', settings.cash_account_id],
    ['inventory_account_id', settings.inventory_account_id],
    ['sales_income_account_id', settings.sales_income_account_id],
    ['cogs_account_id', settings.cogs_account_id],
  ] as const;

  for (const [key, value] of entries) {
    const { error } = await supabase
      .from('settings')
      .upsert({ business_id: businessId, key, value: value === null ? null : value }, { onConflict: 'business_id,key' });
    if (error) throw new Error(error.message);
  }
}

// ------------------------------------------------------------
// ترجمة الأوصاف
// ------------------------------------------------------------
export const JOURNAL_SOURCE_LABELS: Record<JournalSourceType, string> = {
  sale: 'بيع',
  purchase: 'شراء',
  payment: 'سند قبض/صرف',
  transfer: 'تحويل',
  manual: 'قيد يدوي',
  reversal: 'عكس قيد',
  sale_return: 'مرتجع بيع',
};