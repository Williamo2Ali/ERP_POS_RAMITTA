import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutGrid,
  Loader2,
  RefreshCw,
  Table as TableIcon,
  ArrowLeftRight,
  Package,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Modal, Select, Spinner } from '@/components/ui/ui';
import { PageFooterBar } from '@/components/ui/PageFooterBar';
import { RowActions } from '@/components/ui/RowActions';
import { StatusFilterMenu, type StatusFilterValue } from '@/components/ui/StatusFilterMenu';
import TextSearch from '@/components/Custom/TextSearch';
import TextSelect from '@/components/Custom/TextSelect';
import WarehouseCard from '@/pages/warehouses/WarehouseCard';
import MessageModal from '@/components/modals/MessageModal';
import { useToast } from '@/components/ui/Toasts';
import {
  canDeleteWarehouse,
  deleteWarehouse,
  listAllWarehouses,
  listWarehouseStock,
  runStockTransfer,
  toggleWarehouseActive,
  type TransferLine,
  type WarehouseDeleteReport,
} from '@/services/warehousesService';
import type { Database } from '@/types/database.types';
import { useSettingsStore } from '@/stores/settingsStore';
import { listProducts } from '@/services/productsService';
import { formatNumber } from '@/lib/formatters';
import { localScopeKey } from '@/lib/localScope';

type WarehousesView = 'table' | 'cards';
type DeletePhase = 'idle' | 'checking' | 'ready' | 'blocked';

const BLOCKER_LABELS: Record<string, string> = {
  sale_invoices: 'فواتير البيع',
  purchase_invoices: 'فواتير الشراء',
  stock_transfers: 'تحويلات المخزون',
  sales_returns: 'مرتجعات المبيعات',
  inventory_transactions: 'حركات المخزون',
};

function CheckingLine({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <Loader2 className="size-4 shrink-0 animate-spin" />
      {children}
    </span>
  );
}

function warehouseDeleteDetails(
  phase: DeletePhase,
  report: WarehouseDeleteReport | null,
  error: string | null,
  allowWithStock: boolean,
): ReactNode {
  if (phase === 'checking') return <CheckingLine>جارِ التحقق من المواد والارتباطات...</CheckingLine>;
  if (error) return error;
  if (report) {
    if (!report.can_delete) {
      const blockers = Object.entries(report.blockers)
        .map(([tbl, cnt]) => `${BLOCKER_LABELS[tbl] ?? tbl} (${formatNumber(cnt)})`)
        .join('، ');
      return `لا يمكن الحذف: مرتبط بسجلات ${blockers}. أوقف المستودع بدلاً من حذفه.`;
    }
    const stockRows = formatNumber(report.cascade.inventory ?? 0);
    if (report.has_stock) {
      return allowWithStock
        ? `تحذير: سيُحذف معه ${stockRows} سجل مخزون نهائياً. انقل المواد إلى مستودع آخر إن أردت الاحتفاظ بها.`
        : `يحتوي على ${stockRows} سجل مخزون، والإعداد «السماح بحذف مستودع فيه مخزون» مُعطّل. انقل المواد أو فعّل الإعداد من الإعدادات.`;
    }
  }
  return 'لا يمكن التراجع عن هذا الإجراء.';
}

type WarehouseRow = Database['public']['Tables']['warehouses']['Row'];
type WarehouseSearchField =
  | 'name'
  | 'code'
  | 'address'
  | 'keeper_name'
  | 'keeper_phone'
  | 'keeper_notes'
  | 'parent_name'
  | 'notes';

const WAREHOUSE_SEARCH_FIELDS: Array<{ id: WarehouseSearchField; label: string }> = [
  { id: 'name', label: 'اسم المستودع' },
  { id: 'code', label: 'الكود' },
  { id: 'address', label: 'العنوان' },
  { id: 'keeper_name', label: 'أمين المستودع' },
  { id: 'keeper_phone', label: 'هاتف الأمين' },
  { id: 'keeper_notes', label: 'ملاحظات الأمين' },
  { id: 'parent_name', label: 'المستودع الأب' },
  { id: 'notes', label: 'ملاحظات المستودع' },
];

const VIEW_STORAGE_KEY = 'warehouses-view';
const PAGE_SIZE = 20;

/** ترتيب المستودعات كشجرة (الأب قبل أبنائه) */
function sortTree(list: WarehouseRow[]): WarehouseRow[] {
  const inList = new Set(list.map((r) => r.id));
  const byCode = (a: WarehouseRow, b: WarehouseRow) =>
    (a.code ?? '').localeCompare(b.code ?? '', 'en', { numeric: true });
  const roots = list.filter((w) => !w.parent_warehouse_id || !inList.has(w.parent_warehouse_id));
  const out: WarehouseRow[] = [];
  const walk = (w: WarehouseRow) => {
    out.push(w);
    list.filter((c) => c.parent_warehouse_id === w.id).sort(byCode).forEach(walk);
  };
  roots.sort(byCode).forEach(walk);
  if (out.length !== list.length) {
    list.filter((w) => !out.includes(w)).forEach(walk);
  }
  return out;
}

function loadView(): WarehousesView {
  try {
    const v = localStorage.getItem(localScopeKey(VIEW_STORAGE_KEY));
    if (v === 'cards' || v === 'table') return v;
  } catch {
    // تجاهل
  }
  return 'cards';
}

export function PageWarehouses() {
  const qc = useQueryClient();
  const toast = useToast();
  const allowDeleteWithStock = useSettingsStore((s) => s.allowDeleteWarehouseWithStock);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WarehouseRow | null>(null);
  const [stockFor, setStockFor] = useState<WarehouseRow | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState('');
  // البحث المطبّق فعلياً: لا يتنفذ إلا بضغط زر البحث
  const [search, setSearch] = useState('');
  const [searchField, setSearchField] = useState<WarehouseSearchField>('name');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('all');
  const [view, setView] = useState<WarehousesView>(loadView);
  const [page, setPage] = useState(1);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const searchPlaceholders: Record<WarehouseSearchField, string> = {
    name: 'ابحث بالاسم...',
    code: 'ابحث بالكود...',
    address: 'ابحث بالعنوان...',
    keeper_name: 'ابحث باسم أمين المستودع...',
    keeper_phone: 'ابحث بهاتف الأمين...',
    keeper_notes: 'ابحث في ملاحظات الأمين...',
    parent_name: 'ابحث باسم المستودع الأب...',
    notes: 'ابحث في ملاحظات المستودع...',
  };

  function applySearch() {
    setSearch(searchDraft.trim());
    setPage(1);
  }

  function clearSearch() {
    setSearchDraft('');
    setSearch('');
    setPage(1);
  }
  const [deleting, setDeleting] = useState<WarehouseRow | null>(null);
  const [deletePhase, setDeletePhase] = useState<DeletePhase>('idle');
  const [deleteReport, setDeleteReport] = useState<WarehouseDeleteReport | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data: rows = [], isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['warehouses-all-rows'],
    queryFn: () => listAllWarehouses(),
  });

  const parentNames = new Map(rows.map((w) => [w.id, w.name] as const));
  const subCounts = new Map<string, number>();
  for (const w of rows) {
    if (w.parent_warehouse_id) {
      subCounts.set(w.parent_warehouse_id, (subCounts.get(w.parent_warehouse_id) ?? 0) + 1);
    }
  }

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await deleteWarehouse(id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses-all-rows'] });
      qc.invalidateQueries({ queryKey: ['warehouses-all'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['warehouse-stock'] });
      toast.success('تم حذف المستودع');
      setDeleting(null);
      setDeleteReport(null);
      setDeleteError(null);
      setDeletePhase('idle');
    },
    onError: (err) => {
      setDeleteError(err instanceof Error ? err.message : 'خطأ في حذف المستودع');
      setDeletePhase('blocked');
    },
  });

  async function handleDeleteClick(w: WarehouseRow) {
    setDeleting(w);
    setDeletePhase('checking');
    setDeleteReport(null);
    setDeleteError(null);
    try {
      const report = await canDeleteWarehouse(w.id);
      setDeleteReport(report);
      if (!report.can_delete) {
        setDeletePhase('blocked');
      } else if (report.has_stock && !allowDeleteWithStock) {
        setDeletePhase('blocked');
      } else {
        setDeletePhase('ready');
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'تعذر التحقق من المستودع');
      setDeletePhase('blocked');
    }
  }

  const deactivateMutation = useMutation({
    mutationFn: async (id: string) => {
      await toggleWarehouseActive(id, false);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses-all-rows'] });
      qc.invalidateQueries({ queryKey: ['warehouses-all'] });
      toast.success('تم إيقاف المستودع — لن يظهر في العمليات الجديدة');
      setDeleting(null);
      setDeleteReport(null);
      setDeleteError(null);
      setDeletePhase('idle');
    },
    onError: (err) => {
      setDeleteError(err instanceof Error ? err.message : 'خطأ في إيقاف المستودع');
    },
  });

  const activeWarehouses = rows.filter((w) => w.is_active).length;

  const query = search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    const textMatch = !query
      ? true
      : searchField === 'parent_name'
        ? (parentNames.get(r.parent_warehouse_id ?? '') ?? '').toLowerCase().includes(query)
        : (r[searchField] ?? '').toLowerCase().includes(query);
    const statusMatch =
      statusFilter === 'all' || (statusFilter === 'active' ? r.is_active : !r.is_active);
    return textMatch && statusMatch;
  });

  // ترتيب المستودعات كشجرة: الأب قبل أبنائه
  const sortedRows = sortTree(filtered);

  function refreshAll() {
    setSearchDraft('');
    setSearch('');
    setSearchField('name');
    setStatusFilter('all');
    setPage(1);
    refetch();
  }

  function openEdit(row: WarehouseRow) {
    setEditing(row);
    setModalOpen(true);
  }

  function openDelete(row: WarehouseRow) {
    void handleDeleteClick(row);
  }

  function switchView(v: WarehousesView) {
    setView(v);
    try {
      localStorage.setItem(localScopeKey(VIEW_STORAGE_KEY), v);
    } catch {
      // تجاهل فشل الحفظ
    }
  }

  const pageCount = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = sortedRows.slice(start, start + PAGE_SIZE);

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">المستودعات</h1>
          <p className="text-sm text-muted-foreground">إدارة المستودعات وأمين كل مستودع، مع التحويل بينها وحفظ التكلفة</p>
        </div>
<div className="flex items-center gap-2">
        <StatusFilterMenu
          value={statusFilter}
          onChange={setStatusFilter}
          labels={{ all: 'عرض الكل', active: 'نشط', inactive: 'موقوف' }}
        />
        <button
          type="button"
          onClick={refreshAll}
          disabled={isRefetching}
          className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
          aria-label="تحديث"
          title="تحديث"
        >
          <RefreshCw className={`size-5 ${isRefetching ? 'animate-spin' : ''}`} />
        </button>
        <button
          type="button"
          onClick={() => switchView(view === 'table' ? 'cards' : 'table')}
          className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          aria-label={view === 'table' ? 'عرض كبطاقات' : 'عرض كجدول'}
          title={view === 'table' ? 'عرض كبطاقات' : 'عرض كجدول'}
        >
          {view === 'table' ? <LayoutGrid className="size-5" /> : <TableIcon className="size-5" />}
        </button>
        <Button
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
        >
          + مستودع جديد
        </Button>
      </div>
    </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <div className="text-sm text-muted-foreground">إجمالي المستودعات</div>
          <div className="text-2xl font-bold text-foreground">{formatNumber(rows.length)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-sm text-muted-foreground">مستودعات نشطة</div>
          <div className="text-2xl font-bold text-success">{formatNumber(activeWarehouses)}</div>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-52 flex-1">
          <TextSearch
            className="w-full"
            inputRef={searchInputRef}
            value={searchDraft}
            onChange={setSearchDraft}
            onSearch={applySearch}
            onClear={clearSearch}
            searching={search !== ''}
            placeholder={searchPlaceholders[searchField]}
          />
        </div>
        <div className="w-[30%] min-w-44">
          <TextSelect
            className="w-full"
            objectref={searchInputRef}
            value={searchField}
            items={WAREHOUSE_SEARCH_FIELDS.map((f) => ({ id: f.id, content: f.label, value: f.id }))}
            onItemChanged={(item) => {
              setSearchField(item.value as WarehouseSearchField);
              setPage(1);
            }}
            placeholder="حقل البحث"
          />
        </div>
      </div>

      {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب المستودعات'} />}
      {isLoading ? (
        <Spinner label="جارِ تحميل المستودعات..." />
      ) : rows.length === 0 ? (
        <EmptyState>لا توجد بيانات بعد. أضف مستودعاً جديداً من الزر أعلاه.</EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState>لا توجد نتائج مطابقة للبحث أو الفلاتر.</EmptyState>
      ) : (
        <>
          {view === 'table' ? (
            <WarehousesTable
              rows={pageRows}
              parentNames={parentNames}
              subCounts={subCounts}
              onEdit={openEdit}
              onStock={(w) => setStockFor(w)}
              onTransfer={() => setTransferOpen(true)}
              onDelete={openDelete}
            />
          ) : (
            <WarehousesCards
              rows={pageRows}
              parentNames={parentNames}
              subCounts={subCounts}
              onEdit={openEdit}
              onStock={(w) => setStockFor(w)}
              onTransfer={() => setTransferOpen(true)}
              onDelete={openDelete}
            />
          )}
          <PageFooterBar
            page={safePage}
            pageCount={pageCount}
            total={filtered.length}
            totalNoun="مستودع"
            onPrev={() => setPage(safePage - 1)}
            onNext={() => setPage(safePage + 1)}
          />
        </>
      )}

      {modalOpen && (
        <WarehouseCard
          key={editing?.id ?? 'new'}
          open
          editing={editing}
          onClose={() => {
            setModalOpen(false);
          }}
        />
      )}
      {stockFor && <StockModal warehouse={stockFor} onClose={() => setStockFor(null)} />}
      {transferOpen && rows.length >= 2 && (
        <TransferModal warehouses={rows} onClose={() => setTransferOpen(false)} />
      )}

      <MessageModal
        isOpen={!!deleting}
        onClose={() => { setDeleting(null); setDeleteReport(null); setDeleteError(null); setDeletePhase('idle'); }}
        title="تأكيد حذف المستودع"
        variant="danger"
        size="sm"
        message={deleting ? `سيتم حذف المستودع «${deleting.name}» نهائياً.` : ''}
        details={warehouseDeleteDetails(deletePhase, deleteReport, deleteError, allowDeleteWithStock)}
        buttons={[
          {
            id: 'delete',
            label: deleteMutation.isPending
              ? 'جارِ الحذف...'
              : deletePhase === 'checking'
                ? 'جارِ الفحص...'
                : deletePhase === 'blocked'
                  ? 'غير مسموح'
                  : 'حذف',
            icon:
              deletePhase === 'checking' || deleteMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : undefined,
            variant: 'danger',
            autoFocus: deletePhase === 'ready',
            disabled: deletePhase !== 'ready' || deleteMutation.isPending,
            closeOnClick: false,
            onClick: () => {
              if (deleting) deleteMutation.mutate(deleting.id);
            },
          },
          ...(deletePhase === 'blocked' && deleting?.is_active
            ? [
                {
                  id: 'deactivate',
                  label: deactivateMutation.isPending ? 'جارِ الإيقاف...' : 'إيقاف بدل الحذف',
                  variant: 'secondary' as const,
                  disabled: deactivateMutation.isPending,
                  closeOnClick: false,
                  onClick: () => {
                    if (deleting) deactivateMutation.mutate(deleting.id);
                  },
                },
              ]
            : []),
          { id: 'cancel', label: 'إلغاء', variant: 'secondary' },
        ]}
      />
    </div>
  );
}

function WarehousesTable({
  rows,
  parentNames,
  subCounts,
  onEdit,
  onStock,
  onTransfer,
  onDelete,
}: {
  rows: WarehouseRow[];
  parentNames: Map<string, string>;
  subCounts: Map<string, number>;
  onEdit: (w: WarehouseRow) => void;
  onStock: (w: WarehouseRow) => void;
  onTransfer: () => void;
  onDelete: (w: WarehouseRow) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
            <th className="px-4 py-2.5 font-semibold">النوع</th>
            <th className="px-4 py-2.5 font-semibold">الاسم</th>
            <th className="px-4 py-2.5 font-semibold">الكود</th>
            <th className="px-4 py-2.5 font-semibold">العنوان</th>
            <th className="px-4 py-2.5 font-semibold">التبعية</th>
            <th className="px-4 py-2.5 font-semibold">أمين المستودع</th>
            <th className="px-4 py-2.5 font-semibold">الحالة</th>
            <th className="px-4 py-2.5 font-semibold">إجراءات</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((w) => {
            const parentName = w.parent_warehouse_id ? (parentNames.get(w.parent_warehouse_id) ?? '—') : null;
            const subs = subCounts.get(w.id) ?? 0;
            return (
              <tr key={w.id} className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40">
                <td className="px-4 py-2.5">
                  <Badge tone={w.is_main ? 'warning' : 'default'}>
                    {w.is_main ? 'مستودع رئيسي' : 'مستودع فرعي'}
                  </Badge>
                </td>
                <td className="px-4 py-2.5 font-semibold text-foreground">{w.name}</td>
                <td className="px-4 py-2.5" dir="ltr">
                  {w.code ? (
                    <span className="inline-block rounded-md bg-secondary px-2 py-0.5 font-mono text-foreground">
                      {w.code}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-muted-foreground">{w.address ?? '—'}</td>
                <td className="px-4 py-2.5 text-muted-foreground">
                  <span className="space-y-0.5">
                    {parentName !== null && <span className="block">تابع لـ {parentName}</span>}
                    {subs > 0 && <span className="block text-xs">له {formatNumber(subs)} مستودعات تابعة</span>}
                    {parentName === null && subs === 0 && <span className="block">—</span>}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-muted-foreground">
                  {w.keeper_name ?? '—'}
                  {w.keeper_phone && <span className="text-xs"> ({w.keeper_phone})</span>}
                </td>
                <td className="px-4 py-2.5">
                  <Badge tone={w.is_active ? 'success' : 'default'}>{w.is_active ? 'نشط' : 'موقوف'}</Badge>
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onStock(w)}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                      aria-label="المخزون"
                      title="المخزون"
                    >
                      <Package className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onTransfer}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                      aria-label="تحويل"
                      title="تحويل"
                    >
                      <ArrowLeftRight className="size-4" />
                    </button>
                    <RowActions onEdit={() => onEdit(w)} onDelete={() => onDelete(w)} />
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

function WarehousesCards({
  rows,
  parentNames,
  subCounts,
  onEdit,
  onStock,
  onTransfer,
  onDelete,
}: {
  rows: WarehouseRow[];
  parentNames: Map<string, string>;
  subCounts: Map<string, number>;
  onEdit: (w: WarehouseRow) => void;
  onStock: (w: WarehouseRow) => void;
  onTransfer: () => void;
  onDelete: (w: WarehouseRow) => void;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {rows.map((w) => {
        const parentName = w.parent_warehouse_id ? (parentNames.get(w.parent_warehouse_id) ?? '—') : null;
        const subs = subCounts.get(w.id) ?? 0;
        return (
          <Card key={w.id} className="flex flex-col p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-lg font-bold text-foreground">
                  {w.name}
                </div>
                {w.code && (
                  <div className="mt-0.5 text-sm text-muted-foreground" dir="ltr">
                    الكود: {w.code}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Badge tone={w.is_main ? 'warning' : 'default'}>
                  {w.is_main ? 'مستودع رئيسي' : 'مستودع فرعي'}
                </Badge>
                <Badge tone={w.is_active ? 'success' : 'default'}>{w.is_active ? 'نشط' : 'موقوف'}</Badge>
              </div>
            </div>
            <div className="mt-2 space-y-1 text-sm text-muted-foreground">
              <div>العنوان: {w.address || '—'}</div>
              {parentName !== null && <div>تابع لـ: {parentName}</div>}
              {subs > 0 && <div>مستودعات تابعة: {formatNumber(subs)}</div>}
              <div>
                أمين المستودع: {w.keeper_name || '—'}
                {w.keeper_phone ? ` (${w.keeper_phone})` : ''}
              </div>
            </div>
            <div className="mt-3" />
            <div className="mt-auto flex items-center gap-1 border-t border-border pt-3 text-sm">
              <button
                type="button"
                onClick={() => onStock(w)}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                aria-label="المخزون"
                title="المخزون"
              >
                <Package className="size-4" />
              </button>
              <button
                type="button"
                onClick={onTransfer}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                aria-label="تحويل"
                title="تحويل"
              >
                <ArrowLeftRight className="size-4" />
              </button>
              <RowActions onEdit={() => onEdit(w)} onDelete={() => onDelete(w)} />
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function StockModal({ warehouse, onClose }: { warehouse: WarehouseRow; onClose: () => void }) {
  const { data: stock = [], isLoading, isError, error } = useQuery({
    queryKey: ['warehouse-stock', warehouse.id],
    queryFn: () => listWarehouseStock(warehouse.id),
  });

  const totalUnits = stock.reduce((sum, r) => sum + r.quantity_on_hand, 0);

  return (
    <Modal open onClose={onClose} title={`مخزون ${warehouse.name}`} wide>
      <div className="space-y-4 text-sm">
        <div className="rounded-lg border border-border bg-card p-3 text-center">
          <div className="text-xs text-muted-foreground">إجمالي الوحدات الحالية</div>
          <div className="text-xl font-bold text-foreground">{formatNumber(totalUnits)}</div>
        </div>

        {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب المخزون'} />}
        {isLoading ? (
          <Spinner label="جارِ تحميل المخزون..." />
        ) : stock.length === 0 ? (
          <EmptyState>لا توجد أرصدة في هذا المستودع بعد.</EmptyState>
        ) : (
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="p-2">المنتج</th>
                  <th className="p-2">SKU</th>
                  <th className="p-2 text-center">الكمية</th>
                  <th className="p-2 text-center">حد إعادة الطلب</th>
                </tr>
              </thead>
              <tbody>
                {stock.map((r) => (
                  <tr key={r.product_id} className="border-b border-border/60 last:border-0">
                    <td className="p-2 font-medium text-foreground">{r.product_name}</td>
                    <td className="p-2 text-muted-foreground" dir="ltr">{r.sku ?? '—'}</td>
                    <td className="p-2 text-center font-semibold">
                      {formatNumber(r.quantity_on_hand)}{' '}
                      <span className="text-xs text-muted-foreground">{r.unit_abbr ?? ''}</span>
                    </td>
                    <td className="p-2 text-center text-muted-foreground">{formatNumber(r.reorder_level)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

function TransferModal({ warehouses, onClose }: { warehouses: WarehouseRow[]; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const active = warehouses.filter((w) => w.is_active);
  const [from, setFrom] = useState(active[0]?.id ?? '');
  const [to, setTo] = useState(active[1]?.id ?? '');
  const [lines, setLines] = useState<TransferLine[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [selectedProduct, setSelectedProduct] = useState('picked');
  const [qty, setQty] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const { data: products } = useQuery({
    queryKey: ['products-transfer-picker'],
    queryFn: () => listProducts({ search: productSearch, categoryId: null, page: 1, pageSize: 300 }),
  });

  const mutations = useMutation({
    mutationFn: () => runStockTransfer(from, to, lines),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['warehouse-stock'] });
      toast.success('تمت عملية التحويل بنجاح');
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'فشل التحويل'),
  });

  const productList = products?.rows ?? [];
  const available = productList.filter(
    (p) => p.track_inventory && !lines.some((l) => l.product_id === p.id)
  );

  function addLine() {
    if (!selectedProduct || selectedProduct === 'picked') return;
    if (qty <= 0) return;
    setLines((prev) => [...prev, { product_id: selectedProduct, quantity: qty }]);
    setSelectedProduct('picked');
    setQty(1);
    setProductSearch('');
  }

  function removeLine(productId: string) {
    setLines((prev) => prev.filter((l) => l.product_id !== productId));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!from || !to || from === to) {
      setError('يجب اختيار مستودعين مختلفين');
      return;
    }
    if (lines.length === 0) {
      setError('أضف صنفاً واحداً على الأقل');
      return;
    }
    mutations.mutate();
  }

  return (
    <Modal open onClose={onClose} title="تحويل مخزون بين المستودعات" wide>
      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">من المستودع</label>
            <Select value={from} onChange={(e) => setFrom(e.target.value)}>
              {active.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">إلى المستودع</label>
            <Select value={to} onChange={(e) => setTo(e.target.value)}>
              {active.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {from && to && from === to && <ErrorBox message="اختر مستودعين مختلفين" />}

        <div className="rounded-lg border border-border p-3">
          <div className="mb-2 font-semibold text-foreground">إضافة صنف</div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <Input
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="ابحث عن المنتج..."
              />
            </div>
            <Select value={selectedProduct} onChange={(e) => setSelectedProduct(e.target.value)}>
              <option value="picked">اختر المنتج...</option>
              {available.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <div className="flex gap-2">
              <Input type="number" min={0} step="any" value={qty} onChange={(e) => setQty(Number(e.target.value))} placeholder="الكمية" />
              <Button type="button" variant="outline" onClick={addLine} className="shrink-0">
                إضافة
              </Button>
            </div>
          </div>
        </div>

        {lines.length === 0 ? (
          <EmptyState>لم تُضف أصناف بعد. ابحث عن منتج يحتاج التحويل وأضفه.</EmptyState>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-border bg-secondary text-xs text-muted-foreground">
                  <th className="p-2">المنتج</th>
                  <th className="p-2 text-center">الكمية</th>
                  <th className="p-2 text-center">إزالة</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const name = productList.find((p) => p.id === l.product_id)?.name ?? '—';
                  return (
                    <tr key={l.product_id} className="border-b border-border/60 last:border-0">
                      <td className="p-2 font-medium text-foreground">{name}</td>
                      <td className="p-2 text-center">{formatNumber(l.quantity)}</td>
                      <td className="p-2 text-center">
                        <button type="button" className="text-destructive hover:underline" onClick={() => removeLine(l.product_id)}>
                          حذف
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" disabled={mutations.isPending || lines.length === 0}>
            {mutations.isPending ? 'جارِ التنفيذ...' : 'تنفيذ التحويل'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
