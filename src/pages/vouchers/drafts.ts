import { businessScopeKey } from '@/lib/localScope';
import type { VoucherType } from '@/services/accountingService';
import type { VoucherLine } from './components/VoucherTable';

/** مسودة سند محفوظة محلياً (بيانات المتجر فقط — معزولة بـ user + business). */
export interface VoucherDraft {
  id: string;
  type: VoucherType;
  /** اسم المسودة (يُراعى في القائمة) — اختياري؛ عند غيابه يُعرض الوصف. */
  name?: string;
  date: string;
  description: string;
  lines: VoucherLine[];
  savedAt: string;
}

const DRAFTS_KEY = () => businessScopeKey('voucher-drafts');
const MAX_DRAFTS = 20;

const VALID_TYPES = new Set<VoucherType>([
  'manual',
  'receipt',
  'payment',
  'transfer',
  'adjustment',
  'multi_receipt',
  'multi_payment',
]);

let seq = 0;
function makeDraftId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    seq += 1;
    return `draft-${Date.now()}-${seq}`;
  }
}

function isValidLine(l: unknown): l is VoucherLine {
  if (!l || typeof l !== 'object') return false;
  const line = l as VoucherLine;
  return (
    typeof line.account_id === 'string' &&
    typeof line.debit === 'string' &&
    typeof line.credit === 'string' &&
    typeof line.description === 'string' &&
    (line.cost_center === null ||
      (!!line.cost_center &&
        typeof line.cost_center.id === 'string' &&
        typeof line.cost_center.code === 'string' &&
        typeof line.cost_center.name === 'string'))
  );
}

function isValidDraft(d: unknown): d is VoucherDraft {
  if (!d || typeof d !== 'object') return false;
  const draft = d as VoucherDraft;
  return (
    typeof draft.id === 'string' &&
    draft.id !== '' &&
    VALID_TYPES.has(draft.type) &&
    typeof draft.date === 'string' &&
    typeof draft.description === 'string' &&
    typeof draft.savedAt === 'string' &&
    Array.isArray(draft.lines) &&
    draft.lines.every(isValidLine)
  );
}

/** قائمة المسودات مرتبة تنازلياً حسب وقت الحفظ (الأحدث أولاً). */
export function listDrafts(): VoucherDraft[] {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY());
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isValidDraft)
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

/** حفظ/الاستبدال مسودة بنفس المعرّف؛ سقف أقصى 20 مسودة. */
export function saveDraft(draft: VoucherDraft): void {
  try {
    const drafts = listDrafts();
    const id = draft.id || makeDraftId();
    const next = [{ ...draft, id }, ...drafts.filter((d) => d.id !== id)];
    localStorage.setItem(DRAFTS_KEY(), JSON.stringify(next.slice(0, MAX_DRAFTS)));
  } catch {
    // تجاهل فشل التخزين (وضع التصفح الخاص / امتلاء التخزين)
  }
}

/** حذف مسودة بالمعرّف. */
export function deleteDraft(id: string): void {
  try {
    const drafts = listDrafts();
    localStorage.setItem(
      DRAFTS_KEY(),
      JSON.stringify(drafts.filter((d) => d.id !== id))
    );
  } catch {
    // تجاهل فشل التخزين
  }
}

export { makeDraftId };