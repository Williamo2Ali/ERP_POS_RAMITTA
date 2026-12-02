import { businessScopeKey } from '@/lib/localScope';
import type { AccountRow } from '@/services/accountingService';

// ------------------------------------------------------------
// مسودات المناقلة المحلية المتعددة — وحدة خالصة بلا UI
// التخزين: localStorage معزول لكل مستخدم/متجر (Tauri/WebView محلياً).
// الأخطاء صريحة عبر DraftsError — ممنوع الابتلاع الصامت.
// ------------------------------------------------------------

export interface TransferDraftLine {
  id: number;
  item: string;
  productId?: string;
  available: number;
  quantity: string;
  note: string;
}

export interface TransferDraftTransport {
  amount: string;
  expenseAccount: AccountRow | null;
  creditAccount: AccountRow | null;
  costCenterId: string;
  costCenterName: string;
}

export interface TransferDraftSnapshot {
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  date: string;
  notes: string;
  lines: TransferDraftLine[];
  activeLine: number;
  /** السند المرفق (أجور النقل) — يُحفظ مع المسودة تماماً كالفاتورة */
  transport?: TransferDraftTransport;
}

export interface TransferDraftEntry {
  id: string;
  /** رقم تسلسلي ثابت للمسودة (لا يتغير بالحذف أو إعادة الترتيب) */
  seq: number;
  title: string;
  updatedAt: string;
  /** الوجود في المخزن = محفوظة */
  isSaved: boolean;
  /** تُصفَّر عند كل حفظ صريح */
  isEdited: boolean;
  snapshot: TransferDraftSnapshot;
}

export type DraftsErrorCode =
  | 'STORAGE_UNAVAILABLE'
  | 'QUOTA_EXCEEDED'
  | 'CORRUPT_ENTRY'
  | 'ENTRY_NOT_FOUND'
  | 'DRAFTS_LIMIT_REACHED';

export class DraftsError extends Error {
  code: DraftsErrorCode;
  details: Record<string, unknown>;

  constructor(code: DraftsErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'DraftsError';
    this.code = code;
    this.details = details;
  }
}

const STORE_BASE = 'transfer-invoice-drafts';
const LEGACY_BASE = 'transfer-invoice-draft';
/** سقف تقني إضافي (يُسقط الأقدم) — يُطبَّق مع حد الخطة أيهما أدنى */
export const DRAFTS_HARD_CAP = 20;

function storeKey(): string {
  return businessScopeKey(STORE_BASE);
}

function toDraftsError(e: unknown, fallbackMessage: string): DraftsError {
  const name =
    (e as { name?: string } | null)?.name ??
    (e instanceof Error ? e.name : 'Error');
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return new DraftsError(
      'QUOTA_EXCEEDED',
      'امتلأ التخزين المحلي — رحّل أو احذف بعض مسودات المناقلة'
    );
  }
  if (e instanceof DraftsError) return e;
  return new DraftsError(
    'STORAGE_UNAVAILABLE',
    fallbackMessage,
    { cause: e instanceof Error ? e.message : String(e) }
  );
}

function isValidSnapshot(s: unknown): s is TransferDraftSnapshot {
  if (!s || typeof s !== 'object') return false;
  const o = s as Record<string, unknown>;
  return (
    typeof o.fromId === 'string' &&
    typeof o.toId === 'string' &&
    typeof o.date === 'string' &&
    Array.isArray(o.lines)
  );
}

function readStore(): { entries: TransferDraftEntry[]; corrupt: number } {
  let raw: string | null;
  try {
    raw = localStorage.getItem(storeKey());
  } catch (e) {
    throw toDraftsError(e, 'تعذّر الوصول للتخزين المحلي لمسودات المناقلة');
  }
  if (!raw) return { entries: [], corrupt: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new DraftsError('CORRUPT_ENTRY', 'بيانات مسودات المناقلة تالفة ولا يمكن قراءتها');
  }
  if (!Array.isArray(parsed)) {
    throw new DraftsError('CORRUPT_ENTRY', 'بنية مسودات المناقلة غير صالحة');
  }
  const entries: TransferDraftEntry[] = [];
  let corrupt = 0;
  for (const item of parsed) {
    const e = item as Partial<TransferDraftEntry>;
    if (typeof e?.id === 'string' && isValidSnapshot(e.snapshot)) {
      entries.push({
        id: e.id,
        seq: typeof e.seq === 'number' && e.seq > 0 ? Math.floor(e.seq) : 0,
        title: typeof e.title === 'string' ? e.title : 'مسودة مناقلة',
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

function writeStore(entries: TransferDraftEntry[]): void {
  try {
    localStorage.setItem(storeKey(), JSON.stringify(entries));
  } catch (e) {
    throw toDraftsError(e, 'تعذّر حفظ مسودة المناقلة محلياً');
  }
}

function buildTitle(seq: number): string {
  return `مسودة ${String(seq).padStart(2, '0')}`;
}

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return (crypto as { randomUUID: () => string }).randomUUID();
    }
  } catch {
    // بديل عند غياب crypto
  }
  return `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

/** قائمة المسودات (الأحدث أولاً) + عدد المدخلات التالفة المهملة */
export function listDraftEntries(): { entries: TransferDraftEntry[]; corrupt: number } {
  const { entries, corrupt } = readStore();
  // ترقيم رجعي للمدخلات القديمة التي بلا رقم (لمرة واحدة)
  let max = entries.reduce((m, e) => Math.max(m, e.seq || 0), 0);
  let touched = false;
  for (const e of entries) {
    if (!e.seq || e.seq <= 0) {
      max += 1;
      e.seq = max;
      e.title = buildTitle(max);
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

export function countDraftEntries(): number {
  return readStore().entries.length;
}

export function getDraftEntry(id: string): TransferDraftEntry | null {
  const { entries } = readStore();
  return entries.find((e) => e.id === id) ?? null;
}

/**
 * إنشاء مدخل جديد أو تحديث موجود — يعيد المعرف.
 * حد الخطة يُمرَّر كمعامل (يُطبَّق على الجديد فقط) وإلا رُمي DRAFTS_LIMIT_REACHED.
 */
export function upsertDraftEntry(
  snapshot: TransferDraftSnapshot,
  opts: { id?: string; maxDrafts?: number } = {}
): string {
  const { entries } = readStore();
  const now = new Date().toISOString();
  if (opts.id) {
    const idx = entries.findIndex((e) => e.id === opts.id);
    if (idx < 0) {
      throw new DraftsError('ENTRY_NOT_FOUND', 'هذه المسودة لم تعد موجودة — ربما حُذفت');
    }
    entries[idx] = { ...entries[idx], isSaved: true, isEdited: false, updatedAt: now, snapshot };
    writeStore(entries);
    return opts.id;
  }
  const cap =
    opts.maxDrafts && Number.isFinite(opts.maxDrafts) && opts.maxDrafts > 0
      ? Math.min(Math.floor(opts.maxDrafts), DRAFTS_HARD_CAP)
      : DRAFTS_HARD_CAP;
  if (entries.length >= cap) {
    throw new DraftsError(
      'DRAFTS_LIMIT_REACHED',
      `بلغت حد المسودات (${cap}) — رحّل أو احذف مسودة، أو رقِّ خطتك`,
      { max: cap }
    );
  }
  const id = newId();
  const seq = entries.reduce((m, e) => Math.max(m, e.seq || 0), 0) + 1;
  const next = [{ id, seq, title: buildTitle(seq), isSaved: true, isEdited: false, updatedAt: now, snapshot }, ...entries];
  writeStore(next.slice(0, DRAFTS_HARD_CAP));
  // تحقق القراءة بعد الكتابة (لا ثقة عمياء)
  const verify = getDraftEntry(id);
  if (!verify) {
    throw new DraftsError('STORAGE_UNAVAILABLE', 'تعذّر تأكيد حفظ المسودة — أعد المحاولة');
  }
  return id;
}

export function deleteDraftEntry(id: string): void {
  const { entries } = readStore();
  writeStore(entries.filter((e) => e.id !== id));
}

export function clearDraftEntries(): void {
  try {
    localStorage.removeItem(storeKey());
  } catch (e) {
    throw toDraftsError(e, 'تعذّر مسح مسودات المناقلة');
  }
}

/**
 * ترحيل مسودة المفتاح الواحد القديمة إلى مدخل — لا تحذف القديم إلا بعد التحقق.
 * تعيد معرف المدخل الجديد أو null إن لا قديمة.
 */
export function migrateLegacyDraft(): string | null {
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
    throw new DraftsError('CORRUPT_ENTRY', 'المسودة القديمة تالفة ولا يمكن ترحيلها');
  }
  const d = draft as Partial<TransferDraftSnapshot & { lines?: { item?: string }[] }>;
  if (!d || !Array.isArray(d.lines) || !d.lines.some((l) => (l?.item ?? '').trim() !== '')) {
    return null;
  }
  const snapshot: TransferDraftSnapshot = {
    fromId: typeof d.fromId === 'string' ? d.fromId : '',
    toId: typeof d.toId === 'string' ? d.toId : '',
    fromName: '',
    toName: '',
    date: typeof d.date === 'string' ? d.date : new Date().toISOString().slice(0, 10),
    notes: typeof d.notes === 'string' ? d.notes : '',
    lines: (d.lines as TransferDraftLine[]).map((l, i) => ({
      id: typeof l?.id === 'number' ? l.id : i + 1,
      item: typeof l?.item === 'string' ? l.item : '',
      productId: typeof l?.productId === 'string' ? l.productId : undefined,
      available: Number(l?.available) || 0,
      quantity: typeof l?.quantity === 'string' ? l.quantity : '',
      note: typeof l?.note === 'string' ? l.note : '',
    })),
    activeLine: typeof d.activeLine === 'number' ? d.activeLine : 1,
  };
  const id = upsertDraftEntry(snapshot);
  try {
    localStorage.removeItem(businessScopeKey(LEGACY_BASE));
  } catch (e) {
    throw toDraftsError(e, 'تم ترحيل المسودة القديمة لكن تعذّر حذف نسختها الأصلية');
  }
  return id;
}
