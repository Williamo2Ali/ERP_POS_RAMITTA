import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Eye, FileText, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorBox, Modal, Spinner } from '@/components/ui/ui';
import { PageFooterBar } from '@/components/ui/PageFooterBar';
import { StatusFilterMenu, type StatusFilterValue } from '@/components/ui/StatusFilterMenu';
import { useToast } from '@/components/ui/Toasts';
import { formatCurrency, formatDate } from '@/lib/formatters';
import {
  deleteManualVoucher,
  getVoucher,
  listVouchers,
  type VoucherSummary,
  type VoucherType,
} from '@/services/accountingService';
import { VoucherEditor } from './VoucherEditor';
import { VoucherFilters, type VoucherFiltersState } from './components/VoucherFilters';
import { VOUCHER_KINDS, resolveVoucherKind } from './components/voucherKinds';
import type { VoucherKindConfig } from './components/voucherKinds';
import { DraftsModal } from './DraftsModal';
import VoucherTypeModal from './VoucherTypeModal';
import { listDrafts, type VoucherDraft } from './drafts';
import type { JournalPostedFilter } from '@/services/accountingService';

const PAGE_SIZE = 15;

const POSTED_TO_STATUS: Record<JournalPostedFilter, StatusFilterValue> = {
  all: 'all',
  posted: 'active',
  unposted: 'inactive',
};

const STATUS_TO_POSTED: Record<StatusFilterValue, JournalPostedFilter> = {
  all: 'all',
  active: 'posted',
  inactive: 'unposted',
};

interface EditorSession {
  kind: VoucherKindConfig;
  voucherId?: string;
  draft?: VoucherDraft;
  readOnly?: boolean;
}

export default function PageVouchers() {
  const qc = useQueryClient();
  const toast = useToast();
  const [filters, setFilters] = useState<VoucherFiltersState>({ from: '', to: '', search: '', posted: 'all' });
  const [typeFilter, setTypeFilter] = useState<VoucherType | 'all'>('all');
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<EditorSession | null>(null);
  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [deleting, setDeleting] = useState<VoucherSummary | null>(null);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsCount, setDraftsCount] = useState(() => listDrafts().length);

  const {
    data: vouchers = [],
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useQuery({ queryKey: ['vouchers'], queryFn: () => listVouchers() });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteManualVoucher(id),
    onSuccess: () => {
      const keys = ['vouchers', 'journal-lines', 'journal-entries', 'journal-page'] as const;
      for (const k of keys) qc.invalidateQueries({ queryKey: [k] });
      toast.success('تم حذف السند');
      setDeleting(null);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'تعذر حذف السند');
      setDeleting(null);
    },
  });

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase().replace(/,/g, '');
    return vouchers.filter((v) => {
      if (typeFilter !== 'all' && v.voucher_type !== typeFilter) return false;
      if (filters.posted === 'posted' && !v.is_posted) return false;
      if (filters.posted === 'unposted' && v.is_posted) return false;
      const d = v.date.slice(0, 10);
      if (filters.from && d < filters.from) return false;
      if (filters.to && d > filters.to) return false;
      if (q) {
        const hay = `${v.entry_number} ${v.description ?? ''} ${v.source_ref ?? ''}`.toLowerCase();
        if (!hay.replace(/,/g, '').includes(q)) return false;
      }
      return true;
    });
  }, [vouchers, typeFilter, filters]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  function patchFilters(patch: Partial<VoucherFiltersState>) {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  }

  function openEditor(session: EditorSession | null) {
    setEditor(session);
    setTypeModalOpen(false);
    if (!session) setDraftsCount(listDrafts().length);
  }

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">سندات القيد</h1>
          <p className="text-sm text-muted-foreground">سجل جميع السندات — عرض وتعديل وحذف سندات القيد اليدوية فقط.</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusFilterMenu
            value={POSTED_TO_STATUS[filters.posted]}
            onChange={(v) => patchFilters({ posted: STATUS_TO_POSTED[v] })}
            labels={{ all: 'الكل', active: 'مُرحّل', inactive: 'غير مرحّل' }}
          />
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isRefetching}
            className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
            aria-label="تحديث"
            title="تحديث"
          >
            <RefreshCw className={`size-5 ${isRefetching ? 'animate-spin' : ''}`} />
          </button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setDraftsCount(listDrafts().length);
              setDraftsOpen(true);
            }}
          >
            <FileText className="ml-1 size-4" />
            المسودات
            {draftsCount > 0 && (
              <span className="mr-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                {draftsCount}
              </span>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => openEditor({ kind: VOUCHER_KINDS.manual })}
          >
            <BookOpen className="ml-1 size-4" />
            قيد يومية
          </Button>
          <Button type="button" onClick={() => setTypeModalOpen(true)}>
            <Plus className="ml-1 size-4" />
            سند جديد
          </Button>
        </div>
      </div>

      <VoucherFilters
        filters={filters}
        onChange={patchFilters}
        typeValue={typeFilter}
        onTypeChange={(v) => {
          setTypeFilter(v);
          setPage(1);
        }}
      />

      {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب السندات'} />}
      {isLoading ? (
        <Spinner label="جارِ تحميل السندات..." />
      ) : vouchers.length === 0 ? (
        <EmptyState>لا توجد سندات بعد. اضغط «سند جديد» لإنشاء أول سند قيد.</EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState>لا توجد نتائج مطابقة للبحث أو الفلاتر.</EmptyState>
      ) : (
        <>
          <VouchersTable
            rows={pageRows}
            onView={(v) => openEditor({ kind: resolveVoucherKind(v.voucher_type), voucherId: v.id, readOnly: true })}
            onEdit={(v) =>
              openEditor({ kind: resolveVoucherKind(v.voucher_type), voucherId: v.id, readOnly: v.is_posted })
            }
            onDelete={(v) => setDeleting(v)}
          />
          <PageFooterBar
            page={safePage}
            pageCount={pageCount}
            total={filtered.length}
            totalNoun="سند"
            onPrev={() => setPage(safePage - 1)}
            onNext={() => setPage(safePage + 1)}
          />
        </>
      )}

      {editor && <VoucherEditorMount session={editor} onClose={() => openEditor(null)} />}

      <DraftsModal
        open={draftsOpen}
        onClose={() => setDraftsOpen(false)}
        onOpenDraft={(d) => {
          openEditor({ kind: resolveVoucherKind(d.type), draft: d });
        }}
        editorOpen={Boolean(editor)}
      />

      <VoucherTypeModal
        open={typeModalOpen}
        onSelect={(kind) => openEditor({ kind })}
        onClose={() => setTypeModalOpen(false)}
      />

      {deleting && (
        <Modal open onClose={() => setDeleting(null)} title="تأكيد حذف السند" narrow>
          <p className="text-sm text-foreground">
            سيتم حذف السند «{deleting.entry_number}» بجميع أسطره نهائياً.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            لا يمكن التراجع عن هذا الإجراء. الأرصدة تُعاد تلقائياً لقيمتها الصحيحة.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              إلغاء
            </Button>
            <Button variant="danger" disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate(deleting.id)}>
              {deleteMutation.isPending ? 'جارِ الحذف...' : 'حذف'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function VoucherEditorMount({ session, onClose }: { session: EditorSession; onClose: () => void }) {
  const starting = session.readOnly === undefined ? 'create' : session.readOnly ? 'view' : 'edit';
  const {
    data: detail,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ['voucher', session.voucherId ?? ''],
    queryFn: () => getVoucher(session.voucherId!),
    enabled: Boolean(session.voucherId),
  });

  if (session.voucherId && isLoading) {
    return (
      <Modal open onClose={onClose} title={`${session.kind.title} — ${starting === 'view' ? 'عرض' : 'تعديل'}`}>
        <Spinner label="جارِ تحميل السند..." />
      </Modal>
    );
  }

  if (session.voucherId && (isError || !detail)) {
    return (
      <Modal open onClose={onClose} title="خطأ في تحميل السند">
        <ErrorBox message={error instanceof Error ? error.message : 'تعذر تحميل السند'} />
        <div className="mt-4 flex justify-end">
          <Button variant="outline" onClick={onClose}>
            إغلاق
          </Button>
        </div>
      </Modal>
    );
  }

  return <VoucherEditor kind={session.kind} voucher={detail ?? null} draft={session.draft} readOnly={Boolean(session.readOnly)} onClose={onClose} />;
}

function VouchersTable({
  rows,
  onView,
  onEdit,
  onDelete,
}: {
  rows: VoucherSummary[];
  onView: (v: VoucherSummary) => void;
  onEdit: (v: VoucherSummary) => void;
  onDelete: (v: VoucherSummary) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
            <th className="px-4 py-2.5 font-semibold">رقم السند</th>
            <th className="px-4 py-2.5 font-semibold">النوع</th>
            <th className="px-4 py-2.5 font-semibold">التاريخ</th>
            <th className="px-4 py-2.5 font-semibold">البيان</th>
            <th className="px-4 py-2.5 font-semibold">المصدر</th>
            <th className="px-4 py-2.5 font-semibold">مدين</th>
            <th className="px-4 py-2.5 font-semibold">دائن</th>
            <th className="px-4 py-2.5 font-semibold">الحالة</th>
            <th className="px-4 py-2.5 font-semibold">إجراءات</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => {
            const kind = resolveVoucherKind(v.voucher_type);
            const manual = v.source_type === 'manual';
            return (
              <tr key={v.id} className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40">
                <td className="px-4 py-2.5">
                  <span dir="ltr" className="font-mono text-xs font-bold text-foreground">
                    {v.entry_number}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`font-semibold ${kind.accentClass}`}>{kind.title}</span>
                    <span dir="ltr" className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                      {kind.numberPrefix}
                    </span>
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-foreground">{formatDate(v.date)}</td>
                <td className="px-4 py-2.5">
                  <span className="block max-w-[16rem] truncate text-muted-foreground" title={v.description ?? ''}>
                    {v.description || '—'}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  {v.source_ref ? (
                    <span className="text-xs text-foreground">{v.source_ref}</span>
                  ) : manual ? (
                    <span className="text-xs text-muted-foreground">يدوي</span>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 font-semibold tabular-nums text-foreground">
                  {formatCurrency(Number(v.total_debit))}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 font-semibold tabular-nums text-foreground">
                  {formatCurrency(Number(v.total_credit))}
                </td>
                <td className="px-4 py-2.5">
                  {v.is_posted ? <Badge tone="success">مرحلة</Badge> : <Badge tone="warning">مسودة</Badge>}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onView(v)}
                      className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                      title="عرض"
                    >
                      <Eye className="size-[18px]" />
                    </button>
                    <button
                      type="button"
                      disabled={!manual || v.is_posted}
                      onClick={() => onEdit(v)}
                      className="rounded-md p-1.5 text-primary transition-colors hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                      title={
                        v.is_posted
                          ? 'القيد مُرحّل — لا يمكن تعديله، أنشئ قيداً عكسياً للتسوية'
                          : manual
                            ? 'تعديل'
                            : 'السند من مصدر آخر — لا يمكن تعديله'
                      }
                    >
                      <Pencil className="size-[18px]" />
                    </button>
                    <button
                      type="button"
                      disabled={!manual || v.is_posted}
                      onClick={() => onDelete(v)}
                      className="rounded-md p-1.5 text-destructive transition-colors hover:bg-destructive hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                      title={
                        v.is_posted
                          ? 'القيد مُرحّل — لا يمكن حذفه، أنشئ قيداً عكسياً للتسوية'
                          : manual
                            ? 'حذف'
                            : 'السند من مصدر آخر — لا يمكن حذفه'
                      }
                    >
                      <Trash2 className="size-[18px]" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}