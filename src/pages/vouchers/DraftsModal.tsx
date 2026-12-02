import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, Layers, Pencil, RefreshCw, Trash2, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '@/components/ui/ui';
import { ModalInput } from '@/components/modals/ModalInput';
import TextSelect from '@/components/Custom/TextSelect';
import { useResizableModal } from '@/hooks/useResizableModal';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { useVoucherTypesStore } from '@/stores/voucherTypesStore';
import { listPostingAccounts, type AccountRow } from '@/services/accountingService';
import { resolveVoucherKind } from './components/voucherKinds';
import { deleteDraft, listDrafts, saveDraft, type VoucherDraft } from './drafts';

const PANEL_MARGIN = 4;
const ALL_TYPES = 'all' as const;

interface DraftsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenDraft: (draft: VoucherDraft) => void;
  editorOpen?: boolean;
}

/** قائمة المسودات المحلية (معزولة بـ user + business) — فتح/حذف/إعادة تسمية. */
export function DraftsModal({ open, onClose, onOpenDraft, editorOpen = false }: DraftsModalProps) {
  const [drafts, setDrafts] = useState<VoucherDraft[]>([]);
  const [typeFilter, setTypeFilter] = useState<string>(ALL_TYPES);
  const [renamingDraft, setRenamingDraft] = useState<VoucherDraft | null>(null);
  const { getAll } = useVoucherTypesStore();
  const allTypes = getAll();
  const { size, handleProps } = useResizableModal(
    'drafts-modal-size',
    { width: 520, height: 480 },
    { width: 360, height: 280 }
  );
  const { data: accounts = [] } = useQuery({ queryKey: ['accounts'], queryFn: () => listPostingAccounts() });
  const accountsMap = useMemo(() => {
    const map = new Map<string, AccountRow>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const [pos, setPos] = useState(() => ({
    left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - 520) / 2)),
    top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - 480) / 2)),
  }));
  const posRef = useRef(pos);
  posRef.current = pos;
  const headerDragRef = useRef<{ sx: number; sy: number; ol: number; ot: number } | null>(null);

  useEffect(() => {
    if (open) {
      setDrafts(listDrafts());
      setTypeFilter(ALL_TYPES);
      setPos({
        left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - size.width) / 2)),
        top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - size.height) / 2)),
      });
    }
  }, [open]);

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

  function onHeaderPointerDown(e: React.PointerEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest('button')) return;
    headerDragRef.current = { sx: e.clientX, sy: e.clientY, ol: posRef.current.left, ot: posRef.current.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onHeaderPointerMove(e: React.PointerEvent<HTMLElement>) {
    const drag = headerDragRef.current;
    if (!drag) return;
    const maxLeft = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
    const maxTop = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
    const left = Math.min(Math.max(drag.ol + (e.clientX - drag.sx), PANEL_MARGIN), maxLeft);
    const top = Math.min(Math.max(drag.ot + (e.clientY - drag.sy), PANEL_MARGIN), maxTop);
    setPos({ left, top });
  }

  function onHeaderPointerUp() {
    headerDragRef.current = null;
  }

  function handleDelete(id: string) {
    deleteDraft(id);
    setDrafts(listDrafts());
  }

  function handleRefresh() {
    setDrafts(listDrafts());
  }

  function handleRename(name: string) {
    if (!renamingDraft) return;
    saveDraft({ ...renamingDraft, name });
    setDrafts(listDrafts());
    setRenamingDraft(null);
  }

  function draftTotals(d: VoucherDraft) {
    let debit = 0;
    let credit = 0;
    for (const l of d.lines) {
      debit += Number(l.debit) || 0;
      credit += Number(l.credit) || 0;
    }
    return { debit, credit };
  }

  const filtered = useMemo(
    () => (typeFilter === ALL_TYPES ? drafts : drafts.filter((d) => d.type === typeFilter)),
    [drafts, typeFilter]
  );

  if (!open) return null;

  return (
    <>
      <div
        className={`fixed inset-0 z-50 ${editorOpen ? 'pointer-events-none' : 'bg-black/40'}`}
        onClick={editorOpen ? undefined : onClose}
      >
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
          onClick={(e) => e.stopPropagation()}
        >
          <div {...handleProps} />

          {/* هيدر قابل للسحب */}
          <header
            onPointerDown={onHeaderPointerDown}
            onPointerMove={onHeaderPointerMove}
            onPointerUp={onHeaderPointerUp}
            onPointerCancel={onHeaderPointerUp}
            className="flex h-12 shrink-0 cursor-move touch-none select-none items-center justify-between border-b border-border bg-card px-4"
          >
            <span className="text-sm font-bold text-foreground">المسودات المحلية</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleRefresh}
                className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                aria-label="تحديث"
                title="تحديث"
              >
                <RefreshCw className="size-5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                aria-label="إغلاق"
                title="إغلاق"
              >
                <X className="size-5" />
              </button>
            </div>
          </header>

          {/* فلتر النوع */}
          {drafts.length > 0 && (
            <div className="shrink-0 border-b border-border/50 px-4 py-2">
              <div className="w-48">
                <TextSelect
                  value={typeFilter}
                  onItemChanged={(item) => setTypeFilter(String(item.id))}
                  placeholder="كل الأنواع"
                  className="h-8"
                  items={[
                    { id: ALL_TYPES, content: `كل الأنواع (${drafts.length})` },
                    ...allTypes.map((t) => ({
                      id: t.id,
                      content: t.title,
                    })),
                  ]}
                />
              </div>
            </div>
          )}

          {/* المحتوى */}
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {filtered.length === 0 ? (
              <EmptyState>
                {drafts.length === 0
                  ? 'لا توجد مسودات محفوظة.'
                  : 'لا توجد مسودات من هذا النوع.'}
              </EmptyState>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((d) => {
                  const kind = resolveVoucherKind(d.type);
                  const Icon = kind.icon;
                  const totals = draftTotals(d);
                  const activeLines = d.lines.filter(
                    (l) => l.account_id || (Number(l.debit) || 0) > 0 || (Number(l.credit) || 0) > 0
                  );
                  const lineCount = activeLines.length;

                  const debitAccount = activeLines.find((l) => (Number(l.debit) || 0) > 0 && l.account_id);
                  const creditAccount = activeLines.find((l) => (Number(l.credit) || 0) > 0 && l.account_id);
                  const debitName = debitAccount ? accountsMap.get(debitAccount.account_id)?.name : null;
                  const creditName = creditAccount ? accountsMap.get(creditAccount.account_id)?.name : null;

                  return (
                    <div
                      key={d.id}
                      className="group flex flex-col rounded-lg border border-border/70 bg-card transition-colors hover:border-border"
                    >
                      {/* الصف الأول: الأيقونة + الاسم */}
                      <div className="flex items-center gap-2.5 px-3 pt-3 pb-1">
                        <span className="shrink-0 rounded-md bg-primary p-2 text-primary-foreground">
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 truncate text-[15px] font-semibold text-foreground">
                          {d.name || kind.title}
                        </span>
                      </div>

                      {/* المعلومات */}
                      <div className="space-y-1 px-3 pt-2 pb-1 text-xs text-muted-foreground">
                        <span className="block">تاريخ الحفظ: {formatDate(d.savedAt)}</span>
                        {totals.debit > 0 && (
                          <span className="block text-foreground">
                            مدين: {debitName || '—'} — {formatCurrency(totals.debit)}
                          </span>
                        )}
                        {totals.credit > 0 && (
                          <span className="block text-foreground">
                            دائن: {creditName || '—'} — {formatCurrency(totals.credit)}
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <Layers className="size-3.5" />
                          {lineCount} أسطر
                        </span>
                      </div>

                      {/* فاصل + أزرار */}
                      <div className="mx-3 mt-1 border-t border-border/40" />
                      <div className="flex items-center justify-end gap-1 px-2.5 py-1.5">
                        <button
                          type="button"
                          onClick={() => setRenamingDraft(d)}
                          className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                          title="تعديل الاسم"
                          aria-label="تعديل اسم المسودة"
                        >
                          <Pencil className="size-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(d.id)}
                          className="rounded-md p-2 text-destructive hover:bg-destructive hover:text-white"
                          title="حذف"
                          aria-label="حذف المسودة"
                        >
                          <Trash2 className="size-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => { onOpenDraft(d); onClose(); }}
                          className="rounded-md p-2 text-primary hover:bg-primary hover:text-primary-foreground"
                          title="فتح في المحرر"
                          aria-label="فتح المسودة"
                        >
                          <FolderOpen className="size-5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <ModalInput
        open={renamingDraft !== null}
        onClose={() => setRenamingDraft(null)}
        title="إعادة تسمية المسودة"
        label="الاسم الجديد"
        initialValue={renamingDraft?.name || ''}
        placeholder={renamingDraft?.name || ''}
        confirmLabel="حفظ"
        onConfirm={handleRename}
      />
    </>
  );
}
