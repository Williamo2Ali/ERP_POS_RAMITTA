import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownWideNarrow, Check, LayoutGrid, RefreshCw, Table as TableIcon, Warehouse, X } from 'lucide-react';
import { Card, EmptyState, ErrorBox, Input, Spinner } from '@/components/ui/ui';
import { PageFooterBar } from '@/components/ui/PageFooterBar';
import TextSearch from '@/components/Custom/TextSearch';
import TextSelect from '@/components/Custom/TextSelect';
import TextSearchCategories from '@/components/Custom/TextSearchCategories';
import ModalCategoriesSelect from '@/pages/categories/ModalCategoriesSelect';
import ModalWarehousesSelect from '@/pages/warehouses/ModalWarehousesSelect';
import { listStockPaged, type StockPagedRow, type StockSearchField, type StockStatus } from '@/services/stockService';
import { listWarehouses } from '@/services/businessService';
import { listCategories } from '@/services/categoriesService';
import { formatNumber } from '@/lib/formatters';
import { localScopeKey } from '@/lib/localScope';

type StockView = 'table' | 'cards';

const VIEW_STORAGE_KEY = 'stock-view';
const PAGE_SIZE = 20;

const SEARCH_FIELDS: Array<{ id: StockSearchField; label: string }> = [
  { id: 'name', label: 'الاسم' },
  { id: 'barcode', label: 'الباركود' },
  { id: 'sku', label: 'SKU' },
];

function loadView(): StockView {
  try {
    const v = localStorage.getItem(localScopeKey(VIEW_STORAGE_KEY));
    if (v === 'cards' || v === 'table') return v;
  } catch {
    // تجاهل
  }
  return 'table';
}

export function PageStock() {
  const [searchDraft, setSearchDraft] = useState('');
  // البحث المطبّق فعلياً: لا يتنفذ إلا بضغط زر البحث (Enter)
  const [appliedSearch, setAppliedSearch] = useState('');
  const [searchField, setSearchField] = useState<StockSearchField>('name');
  const [warehouseId, setWarehouseId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [openWarehousePicker, setOpenWarehousePicker] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StockStatus>('all');
  const [view, setView] = useState<StockView>(loadView);
  const [page, setPage] = useState(1);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const { data: warehouses = [] } = useQuery({ queryKey: ['warehouses'], queryFn: () => listWarehouses() });
  const { data: categories = [] } = useQuery({ queryKey: ['categories'], queryFn: () => listCategories(true) });

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['stock', appliedSearch, searchField, warehouseId, categoryId, statusFilter, page],
    queryFn: () =>
      listStockPaged({
        search: appliedSearch,
        searchField,
        warehouseId: warehouseId || null,
        categoryId: categoryId || null,
        status: statusFilter,
        page,
        pageSize: PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
  });

  const searchPlaceholders: Record<StockSearchField, string> = {
    name: 'ابحث باسم الصنف...',
    barcode: 'ابحث بالباركود...',
    sku: 'ابحث بـ SKU...',
  };

  function applySearch() {
    setAppliedSearch(searchDraft.trim());
    setPage(1);
  }

  function clearSearch() {
    setSearchDraft('');
    setAppliedSearch('');
    setPage(1);
  }

  function switchView(v: StockView) {
    setView(v);
    try {
      localStorage.setItem(localScopeKey(VIEW_STORAGE_KEY), v);
    } catch {
      // تجاهل فشل الحفظ
    }
  }

  function refreshAll() {
    setSearchDraft('');
    setAppliedSearch('');
    setSearchField('name');
    setWarehouseId('');
    setCategoryId('');
    setStatusFilter('all');
    setPage(1);
    refetch();
  }

  const pageCount = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);

  const stats = data?.stats ?? { out: 0, low: 0, available: 0 };
  const rows = data?.rows ?? [];

  const hasActiveFilters =
    appliedSearch !== '' || warehouseId !== '' || categoryId !== '' || statusFilter !== 'all';

  const catDisplay = (() => {
    if (!categoryId) return '';
    const c = categories.find((x) => x.id === categoryId);
    if (!c) return '';
    return c.code ? `${c.code} — ${c.name}` : c.name;
  })();

  const warehouseDisplay = (() => {
    if (!warehouseId) return '';
    const w = warehouses.find((x) => x.id === warehouseId);
    return w?.name ?? '';
  })();

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">المخزون</h1>
          <p className="text-sm text-muted-foreground">الأرصدة الحالية للمنتجات حسب المستودع</p>
        </div>
        <div className="flex items-center gap-2">
          <StockStatusFilterMenu
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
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
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-sm text-muted-foreground">أصناف متوفرة</div>
          <div className="text-2xl font-bold text-success">
            {formatNumber(stats.available)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-sm text-muted-foreground">مخزون منخفض</div>
          <div className="text-2xl font-bold text-warning">{formatNumber(stats.low)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-sm text-muted-foreground">نفذ من المخزون</div>
          <div className="text-2xl font-bold text-destructive">{formatNumber(stats.out)}</div>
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
            searching={appliedSearch !== ''}
            placeholder={searchPlaceholders[searchField]}
          />
        </div>
        <div className="w-[20%] min-w-36">
          <TextSelect
            className="w-full"
            objectref={searchInputRef}
            value={searchField}
            items={SEARCH_FIELDS.map((f) => ({ id: f.id, content: f.label, value: f.id }))}
            onItemChanged={(item) => {
              setSearchField(item.value as StockSearchField);
              setPage(1);
            }}
            placeholder="حقل البحث"
          />
        </div>
        <div className="w-[20%] min-w-40">
          <TextSearchCategories
            className="w-full"
            value={catDisplay}
            hasValue={!!categoryId}
            onPick={() => setCatPickerOpen(true)}
            onClear={() => { setCategoryId(''); setPage(1); }}
            placeholder="كل التصنيفات"
            typingDisabled
          />
        </div>
        <div className="relative w-[20%] min-w-44">
          <Input readOnly value={warehouseDisplay} placeholder="كل المستودعات" className="pl-10" />
          <button
            type="button"
            onClick={warehouseId ? () => { setWarehouseId(''); setPage(1); } : () => setOpenWarehousePicker(true)}
            aria-label={warehouseId ? 'إلغاء الاختيار' : 'اختيار المستودع'}
            title={warehouseId ? 'إلغاء الاختيار' : 'اختيار المستودع'}
            className="absolute left-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {warehouseId ? <X className="size-4" /> : <Warehouse className="size-4" />}
          </button>
        </div>
      </div>

      {isError ? (
        <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب المخزون'} />
      ) : isLoading ? (
        <Spinner label="جارِ تحميل المخزون..." />
      ) : !data || data.total === 0 ? (
        hasActiveFilters ? (
          <EmptyState>لا توجد نتائج مطابقة للبحث أو الفلاتر.</EmptyState>
        ) : (
          <EmptyState>
            لا توجد أرصدة مخزنية بعد. تظهر الأرصدة هنا بعد إنشاء دفعات مخزون عبر المشتريات أو الجرد.
          </EmptyState>
        )
      ) : (
        <>
          {view === 'table' ? <StockTable rows={rows} /> : <StockCards rows={rows} />}
          <PageFooterBar
            page={safePage}
            pageCount={pageCount}
            total={data.total}
            totalNoun="صنف"
            onPrev={() => setPage(safePage - 1)}
            onNext={() => setPage(safePage + 1)}
          />
        </>
      )}

      <ModalCategoriesSelect
        open={catPickerOpen}
        initialQuery={catDisplay}
        onConfirm={(c) => {
          setCategoryId(c.id);
          setCatPickerOpen(false);
          setPage(1);
        }}
        onClose={() => setCatPickerOpen(false)}
      />

      <ModalWarehousesSelect
        open={openWarehousePicker}
        initialQuery={warehouseDisplay}
        onConfirm={(w) => {
          setWarehouseId(w.id);
          setOpenWarehousePicker(false);
          setPage(1);
        }}
        onClose={() => setOpenWarehousePicker(false)}
      />
    </div>
  );
}

function StockTable({ rows }: { rows: StockPagedRow[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
            <th className="px-4 py-2.5 font-semibold">المنتج</th>
            <th className="px-4 py-2.5 font-semibold">SKU</th>
            <th className="px-4 py-2.5 font-semibold">المستودع</th>
            <th className="px-4 py-2.5 text-center font-semibold">المخزون الحالي</th>
            <th className="px-4 py-2.5 text-center font-semibold">المحجوز</th>
            <th className="px-4 py-2.5 text-center font-semibold">حد إعادة الطلب</th>
            <th className="px-4 py-2.5 text-center font-semibold">الحالة</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.product_id}-${r.warehouse_id}`} className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40">
              <td className="px-4 py-2.5 font-semibold text-foreground">{r.product?.name ?? '—'}</td>
              <td className="px-4 py-2.5 text-right text-muted-foreground">
                <span dir="ltr">{r.product?.sku ?? '—'}</span>
              </td>
              <td className="px-4 py-2.5 text-muted-foreground">{r.warehouse?.name ?? '—'}</td>
              <td className="px-4 py-2.5 text-center font-semibold text-foreground">
                {formatNumber(Number(r.quantity_on_hand))}{' '}
                <span className="text-xs font-normal text-muted-foreground">{r.product?.unit?.abbreviation ?? ''}</span>
              </td>
              <td className="px-4 py-2.5 text-center text-muted-foreground">{formatNumber(Number(r.reserved_quantity))}</td>
              <td className="px-4 py-2.5 text-center text-muted-foreground">{formatNumber(Number(r.reorder_level))}</td>
              <td className="px-4 py-2.5 text-center">
                <StockBadge quantity={Number(r.quantity_on_hand)} reorder={Number(r.reorder_level)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StockCards({ rows }: { rows: StockPagedRow[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((r) => (
        <Card key={`${r.product_id}-${r.warehouse_id}`} className="p-4">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-semibold text-foreground">{r.product?.name ?? '—'}</div>
              <div className="text-xs text-muted-foreground">{r.warehouse?.name ?? '—'}</div>
            </div>
            <StockBadge quantity={Number(r.quantity_on_hand)} reorder={Number(r.reorder_level)} />
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-md bg-secondary p-2">
              <div className="text-xs text-muted-foreground">الحالي</div>
              <div className="font-semibold text-foreground">
                {formatNumber(Number(r.quantity_on_hand))}{' '}
                <span className="text-xs font-normal">{r.product?.unit?.abbreviation ?? ''}</span>
              </div>
            </div>
            <div className="rounded-md bg-secondary p-2">
              <div className="text-xs text-muted-foreground">المحجوز</div>
              <div className="font-semibold text-foreground">{formatNumber(Number(r.reserved_quantity))}</div>
            </div>
            <div className="rounded-md bg-secondary p-2">
              <div className="text-xs text-muted-foreground">حد الطلب</div>
              <div className="font-semibold text-foreground">{formatNumber(Number(r.reorder_level))}</div>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

function StockBadge({ quantity, reorder }: { quantity: number; reorder: number }) {
  if (quantity <= 0) {
    return <span className="rounded-full bg-destructive/15 px-2.5 py-0.5 text-xs font-medium text-destructive">نفذ</span>;
  }
  if (reorder > 0 && quantity <= reorder) {
    return <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-xs font-medium text-warning">منخفض</span>;
  }
  return <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-medium text-success">متوفر</span>;
}

// قائمة فرز حالة المخزون: جميع الحالات / متوفر / منخفض / نفذ
function StockStatusFilterMenu({
  value,
  onChange,
}: {
  value: StockStatus;
  onChange: (v: StockStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const options = [
    ['all', 'جميع الحالات'],
    ['available', 'متوفر'],
    ['low', 'منخفض'],
    ['out', 'نفذ'],
  ] as const;

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="فرز حسب الحالة"
        title="فرز حسب الحالة"
        className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
      >
        <ArrowDownWideNarrow className="size-5" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 top-full z-40 mt-1 w-44 overflow-hidden rounded-lg border border-border bg-card py-1 shadow-xl"
        >
          {options.map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="menuitemradio"
              aria-checked={value === v}
              onClick={() => {
                onChange(v);
                setOpen(false);
              }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-right text-sm transition-colors hover:bg-accent hover:text-accent-foreground ${
                value === v ? 'font-semibold text-primary' : 'text-foreground'
              }`}
            >
              <span className="w-4 shrink-0">{value === v && <Check className="size-4" />}</span>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
