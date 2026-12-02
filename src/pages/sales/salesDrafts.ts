import { businessScopeKey } from '@/lib/localScope';

// ------------------------------------------------------------
// مسودات فواتير المبيعات المحلية المتعددة — وحدة خالصة بلا UI
// نفس عقد transferDrafts.ts مع snapshot خاص بالمبيعات.
// ملاحظة: محرر المبيعات (PageSales) لا يرحّل للخادم — المسودة موقف دائم
// يُفتح/يُحذف من المودال، والحفظ الصريح فقط يستهلك الحصة.
// ------------------------------------------------------------

export interface SalesDraftLine {
  id: number;
  item: string;
  quantity: string;
  gift: string;
  unit: string;
  unitPrice: string;
  total: string;
  discount: string;
  discountPercent: string;
  productId?: string;
}

export interface SalesDraftSnapshot {
  invoiceNumber: string;
  customer: string;
  customerAccount: string;
  currency: string;
  date: string;
  notes: string;
  warehouse: string;
  costCenter: string;
  priceLevelId: string;
  reference: string;
  salespersonId: string;
  salespersonName: string;
  paymentTerms: 'cash' | 'credit' | 'partial';
  paidAmount: string;
  taxRate: string;
  lines: SalesDraftLine[];
  activeLine: number;
}

export interface SalesDraftEntry {
  id: string;
  /** رقم تسلسلي ثابت للمسودة (لا يتغير بالحذف أو إعادة الترتيب) */
  seq: number;
  title: string;
  updatedAt: string;
  /** الوجود في المخزن = محفوظة */
  isSaved: boolean;
  /** تُصفَّر عند كل حفظ صريح */
  isEdited: boolean;
  snapshot: SalesDraftSnapshot;
}

export type SalesDraftsErrorCode =
  | 'STORAGE_UNAVAILABLE'
  | 'QUOTA_EXCEEDED'
  | 'CORRUPT_ENTRY'
  | 'ENTRY_NOT_FOUND'
  | 'DRAFTS_LIMIT_REACHED';

export class SalesDraftsError extends Error {
  code: SalesDraftsErrorCode;
  details: Record<string, unknown>;

  constructor(code: SalesDraftsErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'SalesDraftsError';
    this.code = code;
    this.details = details;
  }
}

const STORE_BASE = 'sale-invoices-drafts';
const LEGACY_BASE = 'sale-invoice-draft';
/** سقف تقني إضافي (يُسقط الأقدم) — يُطبَّق مع حد الخطة أيهما أدنى */
export const SALES_DRAFTS_HARD_CAP = 20;

function storeKey(): string {
  return businessScopeKey(STORE_BASE);
}

function toDraftsError(e: unknown, fallbackMessage: string): SalesDraftsError {
  const name =
    (e as { name?: string } | null)?.name ??
    (e instanceof Error ? e.name : 'Error');
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return new SalesDraftsError(
      'QUOTA_EXCEEDED',
      'امتلأ التخزين المحلي — احذف بعض مسودات المبيعات'
    );
  }
  if (e instanceof SalesDraftsError) return e;
  return new SalesDraftsError(
    'STORAGE_UNAVAILABLE',
    fallbackMessage,
    { cause: e instanceof Error ? e.message : String(e) }
  );
}

function isValidSnapshot(s: unknown): s is SalesDraftSnapshot {
  if (!s || typeof s !== 'object') return false;
  const o = s as Record<string, unknown>;
  return typeof o.date === 'string' && Array.isArray(o.lines);
}

function readStore(): { entries: SalesDraftEntry[]; corrupt: number } {
  let raw: string | null;
  try {
    raw = localStorage.getItem(storeKey());
  } catch (e) {
    throw toDraftsError(e, 'تعذّر الوصول للتخزين المحلي لمسودات المبيعات');
  }
  if (!raw) return { entries: [], corrupt: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new SalesDraftsError('CORRUPT_ENTRY', 'بيانات مسودات المبيعات تالفة ولا يمكن قراءتها');
  }
  if (!Array.isArray(parsed)) {
    throw new SalesDraftsError('CORRUPT_ENTRY', 'بنية مسودات المبيعات غير صالحة');
  }
  const entries: SalesDraftEntry[] = [];
  let corrupt = 0;
  for (const item of parsed) {
    const e = item as Partial<SalesDraftEntry>;
    if (typeof e?.id === 'string' && isValidSnapshot(e.snapshot)) {
      entries.push({
        id: e.id,
        seq: typeof e.seq === 'number' && e.seq > 0 ? Math.floor(e.seq) : 0,
        title: typeof e.title === 'string' ? e.title : 'مسودة مبيع',
        updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : new Date().toISOString(),
        isSaved: true,
        isEdited: false,
        snapshot: e.snapshot,
      });
    } else {
      corrupt += 1;
    }
  }
  entries.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return { entries, corrupt };
}

function writeStore(entries: SalesDraftEntry[]): void {
  try {
    localStorage.setItem(storeKey(), JSON.stringify(entries));
  } catch (e) {
    throw toDraftsError(e, 'تعذّر حفظ مسودة المبيع محلياً');
  }
}

function buildTitle(seq: number, snapshot: SalesDraftSnapshot): string {
  const customer = (snapshot.customer ?? '').trim();
  const who = customer ? ` · ${customer}` : '';
  return `مسودة بيع ${String(seq).padStart(2, '0')}${who}`;
}

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return (crypto as { randomUUID: () => string }).randomUUID();
    }
  } catch {
    // بديل عند غياب crypto
  }
  return `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

/** قائمة المسودات (الأحدث أولاً) + عدد المدخلات التالفة المهملة */
export function listSalesDraftEntries(): { entries: SalesDraftEntry[]; corrupt: number } {
  const { entries, corrupt } = readStore();
  // ترقيم رجعي للمدخلات القديمة التي بلا رقم (لمرة واحدة)
  let max = entries.reduce((m, e) => Math.max(m, e.seq || 0), 0);
  let touched = false;
  for (const e of entries) {
    if (!e.seq || e.seq <= 0) {
      max += 1;
      e.seq = max;
      e.title = buildTitle(max, e.snapshot);
      touched = true;
    }
  }
  if (touched) {
    try {
      writeStore(entries);
    } catch (e) {
      throw toDraftsError(e, 'تعذّر حفظ ترقيم المسودات القديمة');
    }
  }
  entries.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return { entries, corrupt };
}

export function countSalesDraftEntries(): number {
  return readStore().entries.length;
}

export function getSalesDraftEntry(id: string): SalesDraftEntry | null {
  const { entries } = readStore();
  return entries.find((e) => e.id === id) ?? null;
}

/**
 * إنشاء مدخل جديد أو تحديث موجود — يعيد المعرف.
 * حد الخطة يُمرَّر كمعامل (يُطبَّق على الجديد فقط) وإلا رُمي DRAFTS_LIMIT_REACHED.
 */
export function upsertSalesDraftEntry(
  snapshot: SalesDraftSnapshot,
  opts: { id?: string; maxDrafts?: number } = {}
): string {
  const { entries } = readStore();
  const now = new Date().toISOString();
  if (opts.id) {
    const idx = entries.findIndex((e) => e.id === opts.id);
    if (idx < 0) {
      throw new SalesDraftsError('ENTRY_NOT_FOUND', 'هذه المسودة لم تعد موجودة — ربما حُذفت');
    }
    const seq = entries[idx].seq > 0 ? entries[idx].seq : 0;
    entries[idx] = {
      ...entries[idx],
      title: seq > 0 ? buildTitle(seq, snapshot) : entries[idx].title,
      isSaved: true,
      isEdited: false,
      updatedAt: now,
      snapshot,
    };
    writeStore(entries);
    return opts.id;
  }
  const cap =
    opts.maxDrafts && Number.isFinite(opts.maxDrafts) && opts.maxDrafts > 0
      ? Math.min(Math.floor(opts.maxDrafts), SALES_DRAFTS_HARD_CAP)
      : SALES_DRAFTS_HARD_CAP;
  if (entries.length >= cap) {
    throw new SalesDraftsError(
      'DRAFTS_LIMIT_REACHED',
      `بلغت حد المسودات (${cap}) — احذف مسودة، أو رقِّ خطتك`,
      { max: cap }
    );
  }
  const id = newId();
  const seq = entries.reduce((m, e) => Math.max(m, e.seq || 0), 0) + 1;
  const next = [
    { id, seq, title: buildTitle(seq, snapshot), isSaved: true, isEdited: false, updatedAt: now, snapshot },
    ...entries,
  ];
  writeStore(next.slice(0, SALES_DRAFTS_HARD_CAP));
  // تحقق القراءة بعد الكتابة (لا ثقة عمياء)
  const verify = getSalesDraftEntry(id);
  if (!verify) {
    throw new SalesDraftsError('STORAGE_UNAVAILABLE', 'تعذّر تأكيد حفظ المسودة — أعد المحاولة');
  }
  return id;
}

export function deleteSalesDraftEntry(id: string): void {
  const { entries } = readStore();
  writeStore(entries.filter((e) => e.id !== id));
}

export function clearSalesDraftEntries(): void {
  try {
    localStorage.removeItem(storeKey());
  } catch (e) {
    throw toDraftsError(e, 'تعذّر مسح مسودات المبيعات');
  }
}

/**
 * ترحيل مسودة المفتاح الواحد القديمة إلى مدخل — لا تحذف القديم إلا بعد التحقق.
 * تعيد معرف المدخل الجديد أو null إن لا قديمة.
 */
export function migrateLegacySalesDraft(): string | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(businessScopeKey(LEGACY_BASE));
  } catch (e) {
    throw toDraftsError(e, 'تعذّر قراءة المسودة القديمة لترحيلها');
  }
  if (!raw) return null;
  let draft: unknown;
  try {
    draft = JSON.parse(raw);
  } catch {
    throw new SalesDraftsError('CORRUPT_ENTRY', 'المسودة القديمة تالفة ولا يمكن ترحيلها');
  }
  const d = draft as Partial<SalesDraftSnapshot>;
  if (!d || !Array.isArray(d.lines) || !d.lines.some((l) => (l?.item ?? '').trim() !== '')) {
    return null;
  }
  const snapshot: SalesDraftSnapshot = {
    invoiceNumber: typeof d.invoiceNumber === 'string' ? d.invoiceNumber : '',
    customer: typeof d.customer === 'string' ? d.customer : '',
    customerAccount: typeof d.customerAccount === 'string' ? d.customerAccount : '',
    currency: typeof d.currency === 'string' ? d.currency : 'syp',
    date: typeof d.date === 'string' ? d.date : new Date().toISOString().slice(0, 10),
    notes: typeof d.notes === 'string' ? d.notes : '',
    warehouse: typeof d.warehouse === 'string' ? d.warehouse : '',
    costCenter: typeof d.costCenter === 'string' ? d.costCenter : '',
    priceLevelId: typeof d.priceLevelId === 'string' ? d.priceLevelId : '',
    reference: typeof d.reference === 'string' ? d.reference : '',
    salespersonId: typeof d.salespersonId === 'string' ? d.salespersonId : '',
    salespersonName: typeof d.salespersonName === 'string' ? d.salespersonName : '',
    paymentTerms: d.paymentTerms === 'credit' || d.paymentTerms === 'partial' ? d.paymentTerms : 'cash',
    paidAmount: typeof d.paidAmount === 'string' ? d.paidAmount : '',
    taxRate: typeof d.taxRate === 'string' ? d.taxRate : '0',
    lines: (Array.isArray(d.lines) ? d.lines : []).map((l, i) => ({
      id: typeof l?.id === 'number' ? l.id : i + 1,
      item: typeof l?.item === 'string' ? l.item : '',
      quantity: typeof l?.quantity === 'string' ? l.quantity : '',
      gift: typeof l?.gift === 'string' ? l.gift : '',
      unit: typeof l?.unit === 'string' ? l.unit : '',
      unitPrice: typeof l?.unitPrice === 'string' ? l.unitPrice : '',
      total: typeof l?.total === 'string' ? l.total : '',
      discount: typeof l?.discount === 'string' ? l.discount : '',
      discountPercent: typeof l?.discountPercent === 'string' ? l.discountPercent : '',
      productId: typeof l?.productId === 'string' ? l.productId : undefined,
    })),
    activeLine: typeof d.activeLine === 'number' ? d.activeLine : 1,
  };
  const id = upsertSalesDraftEntry(snapshot);
  try {
    localStorage.removeItem(businessScopeKey(LEGACY_BASE));
  } catch (e) {
    throw toDraftsError(e, 'تم ترحيل المسودة القديمة لكن تعذّر حذف نسختها الأصلية');
  }
  return id;
}
