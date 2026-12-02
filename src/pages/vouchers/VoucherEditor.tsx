import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, X } from 'lucide-react';
import { ErrorBox } from '@/components/ui/ui';
import { useToast } from '@/components/ui/Toasts';
import { useResizableModal } from '@/hooks/useResizableModal';
import MessageModal from '@/components/modals/MessageModal';
import { ModalInput } from '@/components/modals/ModalInput';
import ModalCostCenterSelect from '@/pages/costcenter/ModalCostCenterSelect';
import {
  createManualJournal,
  updateManualVoucher,
  listPostingAccounts,
  getAutoJournalSettings,
  type VoucherDetail,
} from '@/services/accountingService';
import { VoucherHeader } from './components/VoucherHeader';
import { VoucherTable, type VoucherLine } from './components/VoucherTable';
import { VoucherFooter } from './components/VoucherFooter';
import { VoucherBalanceCard } from './components/VoucherBalanceCard';
import { VoucherPrintDoc } from './components/VoucherPrintDoc';
import type { VoucherKindConfig } from './components/voucherKinds';
import { deleteDraft, listDrafts, makeDraftId, saveDraft, type VoucherDraft } from './drafts';
import { localScopeKey } from '@/lib/localScope';

const FORM_ID = 'voucher-editor-form';
const VOUCHER_POS_KEY = 'voucher-editor-pos';
const PANEL_MARGIN = 4;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function emptyLine(): VoucherLine {
  return { account_id: '', debit: '', credit: '', cost_center: null, description: '' };
}

function lineHasAmount(l: VoucherLine): boolean {
  return (Number(l.debit) || 0) > 0 || (Number(l.credit) || 0) > 0;
}

function lineValid(l: VoucherLine): boolean {
  if (!l.account_id || !lineHasAmount(l)) return false;
  return (Number(l.debit) || 0) > 0 !== (Number(l.credit) || 0) > 0;
}

interface VoucherEditorProps {
  kind: VoucherKindConfig;
  voucher?: VoucherDetail | null;
  draft?: VoucherDraft | null;
  readOnly?: boolean;
  onClose: () => void;
}

export function VoucherEditor({ kind, voucher, draft = null, readOnly = false, onClose }: VoucherEditorProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const [isEditMode, setIsEditMode] = useState(Boolean(voucher));
  const isEdit = Boolean(voucher) && isEditMode;
  // حارس ترحيل: القيد المرحّل لا يُعدَّل ولا يُحذف (مطابقاً لحارس قاعدة البيانات)
  const posted = Boolean(voucher?.entry.is_posted);
  const locked = readOnly || (isEdit && posted);
  const Icon = kind.icon;

  const { data: accounts = [] } = useQuery({ queryKey: ['accounts'], queryFn: () => listPostingAccounts() });
  const autoQ = useQuery({
    queryKey: ['auto-journal-settings'],
    queryFn: getAutoJournalSettings,
    enabled: !readOnly && Boolean(kind.cashFirst),
  });

  const [date, setDate] = useState(() =>
    voucher
      ? new Date(voucher.entry.date).toISOString().slice(0, 10)
      : draft?.date ?? new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState(voucher?.entry.description ?? draft?.description ?? '');
  const [lines, setLines] = useState<VoucherLine[]>(() =>
    voucher && voucher.lines.length
      ? voucher.lines.map(
          (l): VoucherLine => ({
            account_id: l.account_id,
            debit: l.debit ? String(l.debit) : '',
            credit: l.credit ? String(l.credit) : '',
            cost_center: l.cost_center,
            description: l.description ?? '',
          })
        )
      : draft?.lines.length
        ? draft.lines.map((l) => ({ ...l, cost_center: l.cost_center ? { ...l.cost_center } : null }))
        : Array.from({ length: kind.initialLines ?? 2 }, () => emptyLine())
  );
  const [clientError, setClientError] = useState<string | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [applyCostCenterOpen, setApplyCostCenterOpen] = useState(false);
  const [draftNameOpen, setDraftNameOpen] = useState(false);
  const resetAfterSaveRef = useRef(false);
  const draftIdRef = useRef<string | null>(draft?.id ?? null);
  const baselineRef = useRef<{ date: string; description: string; lines: VoucherLine[] } | null>(
    draft ? { date: draft.date, description: draft.description, lines: draft.lines } : null
  );

  const cashAccountId = autoQ.data?.cash_account_id || null;
  useEffect(() => {
    if (!readOnly && !isEdit && kind.cashFirst && cashAccountId && lines[0]?.account_id === '') {
      setLines((prev) => prev.map((l, i) => (i === 0 ? { ...l, account_id: cashAccountId! } : l)));
    }
  }, [readOnly, isEdit, kind.cashFirst, cashAccountId, lines]);

  const totals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const l of lines) {
      debit += Number(l.debit) || 0;
      credit += Number(l.credit) || 0;
    }
    return { debit: round2(debit), credit: round2(credit) };
  }, [lines]);

  const balanceDiff = round2(totals.debit - totals.credit);
  const hasAmounts = totals.debit > 0 || totals.credit > 0;
  const balanced = hasAmounts && balanceDiff === 0;
  const linesValid = lines.length >= 2 && lines.every(lineValid);
  const canSubmit = !locked && balanced && linesValid && Boolean(date) && description.trim() !== '';

  const mutation = useMutation({
    mutationFn: async () => {
      if (posted) throw new Error('القيد مُرحّل — لا يمكن تعديله. أنشئ قيداً عكسياً للتسوية.');
      const payload = lines
        .filter((l) => l.account_id && lineHasAmount(l))
        .map((l) => ({
          account_id: l.account_id,
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
          description: l.description.trim() || null,
          cost_center_id: l.cost_center?.id ?? null,
        }));
      const dateIso = new Date(`${date}T12:00:00`).toISOString();
      if (isEdit && voucher) {
        return updateManualVoucher(voucher.entry.id, {
          date: dateIso,
          description: description.trim(),
          lines: payload,
          voucher_type: kind.type,
        });
      }
      return createManualJournal({
        date: dateIso,
        description: description.trim(),
        lines: payload,
        cost_center_id: null,
        voucher_type: kind.type,
      });
    },
    onSuccess: () => {
      const keys = ['vouchers', 'journal-lines', 'journal-entries', 'journal-page'] as const;
      for (const k of keys) qc.invalidateQueries({ queryKey: [k] });
      if (draftIdRef.current) {
        deleteDraft(draftIdRef.current);
        draftIdRef.current = null;
      }
      const wasEdit = isEdit;
      if (resetAfterSaveRef.current) {
        resetAfterSaveRef.current = false;
        resetForm();
        toast.success('تم ترحيل السند بنجاح');
        return;
      }
      toast.success(wasEdit ? 'تم تحديث السند' : 'تم ترحيل السند بنجاح');
      onClose();
    },
    onError: (err) => setClientError(err instanceof Error ? err.message : 'خطأ في الترحيل'),
  });

  function todayISO(): string {
    return new Date().toISOString().slice(0, 10);
  }

  /** يُعيد المودال إلى سند جديد فارغ ويُمحو أي مرجع لمسودة سابقة */
  function resetForm() {
    setIsEditMode(false);
    setDate(todayISO());
    setDescription('');
    setLines(Array.from({ length: kind.initialLines ?? 2 }, () => emptyLine()));
    setClientError(null);
    draftIdRef.current = null;
    baselineRef.current = null;
  }

  function hasChanges(): boolean {
    const base = baselineRef.current;
    if (base) {
      if (date !== base.date || description !== base.description) return true;
      if (base.lines.length !== lines.length) return true;
      for (let i = 0; i < lines.length; i++) {
        const a = lines[i];
        const b = base.lines[i];
        if (
          a.account_id !== b.account_id ||
          a.debit !== b.debit ||
          a.credit !== b.credit ||
          a.description !== b.description ||
          (a.cost_center?.id ?? null) !== (b.cost_center?.id ?? null)
        ) {
          return true;
        }
      }
      return false;
    }
    if (description.trim() !== '' || date !== todayISO()) return true;
    return lines.some(
      (l) =>
        l.account_id !== '' ||
        (Number(l.debit) || 0) > 0 ||
        (Number(l.credit) || 0) > 0 ||
        l.cost_center !== null ||
        l.description.trim() !== ''
    );
  }

  function saveCurrentAsDraft(name?: string): void {
    const id = draftIdRef.current ?? makeDraftId();
    const existing = draftIdRef.current ? listDrafts().find((d) => d.id === id) : null;
    const next: VoucherDraft = {
      id,
      type: kind.type,
      name: (name ?? existing?.name ?? '').trim(),
      date,
      description: description.trim(),
      lines: lines.map((l) => ({ ...l, cost_center: l.cost_center ? { ...l.cost_center } : null })),
      savedAt: new Date().toISOString(),
    };
    saveDraft(next);
    draftIdRef.current = id;
    baselineRef.current = { date, description: description.trim(), lines: lines.map((l) => ({ ...l })) };
  }

  /** طلب حفظ السند الحالي إلى المسودات: إن كانت هناك مسودة محفوظة مسبقاً نحدّثها مباشرة، وإلا نطلب من المستخدم كتابة اسم لها. */
  function requestDraftSave(): void {
    const hasContent = lines.some((l) => l.account_id && lineHasAmount(l));
    if (!hasContent) {
      toast.error('لا يمكن حفظ مسودة فارغة — أضف سطراً واحداً على الأقل');
      return;
    }
    if (draftIdRef.current) {
      saveCurrentAsDraft();
      toast.success('تم تحديث المسودة');
      return;
    }
    setDraftNameOpen(true);
  }

  function requestClose() {
    if (readOnly || !hasChanges()) {
      onClose();
      return;
    }
    setConfirmClose(true);
  }

  function handleCloseChoice(action: 'cancel' | 'discard' | 'save') {
    setConfirmClose(false);
    if (action === 'cancel') return;
    if (action === 'save') {
      saveCurrentAsDraft();
      toast.success('تم حفظ السند كمسودة');
    }
    onClose();
  }

  function handleNew() {
    if (hasChanges()) setConfirmNew(true);
    else resetForm();
  }

  function handleNewChoice(action: 'cancel' | 'discard' | 'post') {
    setConfirmNew(false);
    if (action === 'cancel') return;
    if (action === 'discard') {
      resetForm();
      return;
    }
    resetAfterSaveRef.current = true;
    mutation.mutate();
  }

  const hasEmptyLines = lines.some(
    (l) =>
      !l.account_id &&
      (Number(l.debit) || 0) === 0 &&
      (Number(l.credit) || 0) === 0 &&
      !l.cost_center &&
      !l.description.trim()
  );

  function removeEmptyLines() {
    setLines((prev) => {
      const kept = prev.filter(
        (l) =>
          l.account_id !== '' ||
          (Number(l.debit) || 0) > 0 ||
          (Number(l.credit) || 0) > 0 ||
          l.cost_center !== null ||
          l.description.trim() !== ''
      );
      return Array.from({ length: Math.max(kept.length, 2) }, (_, i) => kept[i] ?? emptyLine());
    });
    setClientError(null);
  }

  function handlePrint() {
    window.setTimeout(() => window.print(), 150);
  }

  function applyCostCenterToAll(c: { id: string; code: string; name: string }) {
    setLines((prev) => prev.map((l) => ({ ...l, cost_center: c })));
    setApplyCostCenterOpen(false);
    setClientError(null);
  }

  function setLine(index: number, patch: Partial<VoucherLine>) {
    setClientError(null);
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (locked) return;
    setClientError(null);
    mutation.mutate();
  }

  // --- الحجم (قابل للتحريك من الزاوية) ---
  const { size, handleProps } = useResizableModal(
    'voucher-editor-size',
    { width: 960, height: 640 },
    { width: 720, height: 480 }
  );

  // --- الموضع (قابل للسحب من الهيدر) ---
  const [pos, setPos] = useState(() => {
    try {
      const raw = localStorage.getItem(localScopeKey(VOUCHER_POS_KEY));
      if (raw) {
        const p = JSON.parse(raw) as { left: number; top: number };
        if (typeof p.left === 'number' && typeof p.top === 'number') return p;
      }
    } catch {
      // تجاهل قيمة محفوظة تالفة
    }
    return {
      left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - 960) / 2)),
      top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - 640) / 2)),
    };
  });
  const posRef = useRef(pos);
  posRef.current = pos;
  const headerDragRef = useRef<{ sx: number; sy: number; ol: number; ot: number } | null>(null);

  useEffect(() => {
    setPos((p) => {
      const maxLeft = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
      const maxTop = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
      const left = Math.min(p.left, maxLeft);
      const top = Math.min(p.top, maxTop);
      if (left === p.left && top === p.top) return p;
      return { left, top };
    });
  }, [size.width, size.height]);

  function onHeaderPointerDown(e: ReactPointerEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest('button')) return;
    headerDragRef.current = { sx: e.clientX, sy: e.clientY, ol: posRef.current.left, ot: posRef.current.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onHeaderPointerMove(e: ReactPointerEvent<HTMLElement>) {
    const drag = headerDragRef.current;
    if (!drag) return;
    const maxLeft = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
    const maxTop = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
    const left = Math.min(Math.max(drag.ol + (e.clientX - drag.sx), PANEL_MARGIN), maxLeft);
    const top = Math.min(Math.max(drag.ot + (e.clientY - drag.sy), PANEL_MARGIN), maxTop);
    setPos({ left, top });
  }

  function onHeaderPointerUp() {
    if (!headerDragRef.current) return;
    headerDragRef.current = null;
    try {
      localStorage.setItem(localScopeKey(VOUCHER_POS_KEY), JSON.stringify(posRef.current));
    } catch {
      // تجاهل فشل الحفظ
    }
  }

  const title = isEdit && voucher
    ? `${kind.title} — ${voucher.entry.entry_number}`
    : draft
      ? `${kind.title} — مسودة (محلية)`
      : kind.title;

  return (
    <div className="fixed inset-0 z-[60] bg-black/40">
      <div
        dir="rtl"
        className="absolute flex flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xl"
        style={{
          left: pos.left,
          top: pos.top,
          width: size.width,
          height: size.height,
          maxWidth: `calc(100vw - ${PANEL_MARGIN * 2}px)`,
          maxHeight: `calc(100vh - ${PANEL_MARGIN * 2}px)`,
        }}
      >
        <div {...handleProps} />

        {/* هيدر النافذة — قابل للسحب من أي مكان ما عدا الأزرار */}
        <header
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          className="flex h-14 shrink-0 cursor-move touch-none select-none items-center justify-between gap-3 border-b border-border bg-card px-4"
        >
          <div className="flex min-w-0 items-center gap-3">
            <Icon className={`h-5 w-5 shrink-0 ${kind.accentClass}`} />
            <h2 className="truncate text-base font-bold text-foreground">{title}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={requestDraftSave}
              disabled={readOnly}
              title="حفظ كمسودة"
              aria-label="حفظ كمسودة"
              className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="size-4" />
            </button>
            <button
              onClick={requestClose}
              className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label="إغلاق"
              title="إغلاق"
            >
              <X className="size-5" />
            </button>
          </div>
        </header>

        {/* الجسم القابل للتمرير */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
          <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-4">
            {posted && isEdit && (
              <div className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground">
                هذا القيد <b>مُرحّل</b> — لا يمكن تعديله أو حذفه. للتسوية أنشئ{' '}
                <b>قيداً عكسياً</b> (سند قيد يومية جديد بقيم معاكسة للقيد الأصلي) أو سند تسوية.
              </div>
            )}
            <VoucherHeader
              hint={kind.hint}
              date={date}
              onDateChange={setDate}
              description={description}
              onDescriptionChange={setDescription}
              readOnly={readOnly}
            />

            <VoucherTable
              accounts={accounts}
              lines={lines}
              onChange={setLine}
              onRemove={(i) => setLines((prev) => prev.filter((_, idx) => idx !== i))}
              restrictedAccounts={kind.restrictedAccounts}
              readOnly={readOnly}
            />

            {clientError && <ErrorBox message={clientError} />}
          </form>
        </div>

        {/* بطاقة التوازن — شريط ثابت فوق حاوية الأزرار مباشرة، خارج منطقة التمرير */}
        <div className="shrink-0 border-t border-border/70 bg-background px-4 py-3">
          <VoucherBalanceCard
            debitTotal={totals.debit}
            creditTotal={totals.credit}
            hasAmounts={hasAmounts}
            balanced={balanced}
            balanceDiff={balanceDiff}
          />
        </div>

        {/* شريط الحفظ السفلي الموحّد */}
        <footer className="shrink-0 border-t border-border bg-card px-4 py-2.5">
          <VoucherFooter
            canSubmit={canSubmit}
            isPending={mutation.isPending}
            submitText={isEdit ? 'حفظ التعديل' : 'ترحيل السند'}
            onCancel={requestClose}
            onAddLine={() => setLines((prev) => [...prev, emptyLine()])}
            onNew={handleNew}
            onPrint={handlePrint}
            onRemoveEmpty={removeEmptyLines}
            hasEmptyLines={hasEmptyLines}
            onApplyCostCenter={() => setApplyCostCenterOpen(true)}
            onSaveDraft={requestDraftSave}
            readOnly={readOnly}
            formId={FORM_ID}
          />
        </footer>

        <VoucherPrintDoc
          title={title}
          date={date}
          description={description}
          lines={lines}
          accounts={accounts}
          debitTotal={totals.debit}
          creditTotal={totals.credit}
        />
      </div>

      <MessageModal
        isOpen={confirmNew}
        onClose={() => setConfirmNew(false)}
        title="سند جديد"
        variant="warning"
        message="يوجد بيانات في السند الحالي — ماذا تريد أن تفعل؟"
        details="يمكنك ترحيل السند الحالي ثم البدء بسند جديد، أو تجاهل التغييرات والبدء من جديد."
        buttons={[
          { id: 'cancel', label: 'إلغاء الأمر', variant: 'secondary' },
          { id: 'discard', label: 'تجاهل التغييرات', variant: 'ghost' },
          { id: 'post', label: 'ترحيل', variant: 'primary', autoFocus: true },
        ]}
        onButtonClicked={(info) => {
          if (info.id === 'discard') handleNewChoice('discard');
          else if (info.id === 'post') handleNewChoice('post');
        }}
      />

      <MessageModal
        isOpen={confirmClose}
        onClose={() => setConfirmClose(false)}
        title="سند غير مكتمل"
        variant="warning"
        message="يوجد تغييرات غير مرحّلة — ماذا تريد أن تفعل؟"
        details="يمكنك حفظ السند كمسودة محلية للعودة إليه لاحقاً، أو تجاهل التغييرات."
        buttons={[
          { id: 'cancel', label: 'إلغاء الأمر', variant: 'secondary' },
          { id: 'discard', label: 'تجاهل التغييرات', variant: 'ghost' },
          { id: 'save', label: 'حفظ إلى المسودة', variant: 'primary', autoFocus: true },
        ]}
        onButtonClicked={(info) => {
          if (info.id === 'discard') handleCloseChoice('discard');
          else if (info.id === 'save') handleCloseChoice('save');
        }}
      />

      <ModalCostCenterSelect
        open={!readOnly && applyCostCenterOpen}
        onConfirm={(c) => applyCostCenterToAll(c)}
        onClose={() => setApplyCostCenterOpen(false)}
      />

      <ModalInput
        open={draftNameOpen}
        onClose={() => setDraftNameOpen(false)}
        title="اسم المسودة"
        label="أدخل اسماً للتمييز"
        placeholder={description || 'مسودة سند'}
        initialValue={description || ''}
        confirmLabel="حفظ"
        validate={(name) => {
          const exists = listDrafts().some(
            (d) => d.id !== draftIdRef.current && d.name?.trim() === name
          );
          return exists ? 'اسم المسودة مستخدم مسبقاً — يرجى تغييره' : null;
        }}
        onConfirm={(name) => {
          saveCurrentAsDraft(name);
          toast.success('تم حفظ المسودة');
          setDraftNameOpen(false);
        }}
      />
    </div>
  );
}