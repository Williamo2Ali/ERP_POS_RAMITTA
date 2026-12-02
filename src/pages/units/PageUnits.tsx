import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LayoutGrid, RefreshCw, Table as TableIcon } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorBox, Spinner } from '@/components/ui/ui';
import { PageFooterBar } from '@/components/ui/PageFooterBar';
import { RowActions } from '@/components/ui/RowActions';
import { StatusToggleButton } from '@/components/ui/StatusToggleButton';
import { StatusFilterMenu, type StatusFilterValue } from '@/components/ui/StatusFilterMenu';
import TextSearch from '@/components/Custom/TextSearch';
import TextSelect from '@/components/Custom/TextSelect';
import { useToast } from '@/components/ui/Toasts';
import MessageModal from '@/components/modals/MessageModal';
import { deleteUnit, getUnitUsage, listUnits, updateUnit, type UnitUsageInfo } from '@/services/unitsService';
import type { Database } from '@/types/database.types';
import FormUnitCard from './FormUnitCard';
import { localScopeKey } from '@/lib/localScope';

type UnitRow = Database['public']['Tables']['units']['Row'];
type UnitsView = 'table' | 'cards';

const VIEW_STORAGE_KEY = 'units-view';
const PAGE_SIZE = 20;

function loadView(): UnitsView {
  try {
    const v = localStorage.getItem(localScopeKey(VIEW_STORAGE_KEY));
    if (v === 'cards' || v === 'table') return v;
  } catch {
    // تجاهل
  }
  return 'table';
}

export function PageUnits() {
  const qc = useQueryClient();
  const toast = useToast();
  const [cardOpen, setCardOpen] = useState(false);
  const [editing, setEditing] = useState<UnitRow | null>(null);
  const [deleting, setDeleting] = useState<UnitRow | null>(null);
  const [deleteBlock, setDeleteBlock] = useState<UnitUsageInfo | null>(null);
  const [view, setView] = useState<UnitsView>(loadView);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchDraft, setSearchDraft] = useState('');
  const [searchScope, setSearchScope] = useState<'name' | 'code'>('name');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('all');

  const { data: units = [], isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['units'],
    queryFn: () => listUnits(true),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteUnit(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['units'] });
      toast.success('تم حذف الوحدة');
      setDeleting(null);
      setDeleteBlock(null);
    },
    onError: (err) => {
      const raw = err instanceof Error ? err.message : 'تعذر حذف الوحدة';
      if (raw.includes('foreign key') || raw.includes('violates')) {
        toast.error('تعذر حذف الوحدة — مستخدمة في مواد أو حركات');
      } else {
        toast.error(raw);
      }
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (u: UnitRow) =>
      updateUnit(u.id, {
        name: u.name,
        abbreviation: u.abbreviation,
        description: u.description ?? undefined,
        isActive: !u.is_active,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['units'] });
      toast.success('تم تحديث حالة الوحدة');
      setDeleting(null);
      setDeleteBlock(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'تعذر تحديث حالة الوحدة'),
  });

  async function handleDeleteClick(u: UnitRow) {
    setDeleteBlock(null);
    let usage: UnitUsageInfo;
    try {
      usage = await getUnitUsage(u.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر التحقق من استخدام الوحدة');
      return;
    }
    const used =
      usage.products + usage.productUnits + usage.prices + usage.invoiceLines > 0;
    if (!used) {
      setDeleting(u);
      return;
    }
    if (usage.invoiceLines > 0) {
      toast.error('لا يمكن حذف هذه الوحدة لذكرها في فواتير سابقة — يمكنك إيقافها فقط.');
      return;
    }
    setDeleteBlock(usage);
    setDeleting(u);
  }

  function closeDelete() {
    setDeleting(null);
    setDeleteBlock(null);
  }

  const query = search.trim().toLowerCase();
  const scoped = !query
    ? units
    : units.filter((u) =>
        searchScope === 'code'
          ? (u.abbreviation ?? '').toLowerCase().includes(query)
          : u.name.toLowerCase().includes(query)
      );
  const filtered = scoped.filter(
    (u) => statusFilter === 'all' || (statusFilter === 'active' ? u.is_active : !u.is_active)
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  function switchView(v: UnitsView) {
    setView(v);
    try {
      localStorage.setItem(localScopeKey(VIEW_STORAGE_KEY), v);
    } catch {
      // تجاهل فشل الحفظ
    }
  }

  function refreshAll() {
    setSearch('');
    setSearchDraft('');
    setSearchScope('name');
    setStatusFilter('all');
    setPage(1);
    refetch();
  }

  function openNew() {
    setEditing(null);
    setCardOpen(true);
  }

  function openEdit(u: UnitRow) {
    setEditing(u);
    setCardOpen(true);
  }

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">الوحدات</h1>
          <p className="text-sm text-muted-foreground">بطاقات الوحدات المستخدمة في البيع والشراء والمخزون</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusFilterMenu
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            labels={{ all: 'عرض الكل', active: 'نشطة', inactive: 'متوقفة' }}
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
          <Button onClick={openNew}>+ وحدة جديدة</Button>
        </div>
      </div>

<div className="grid grid-cols-[66.5%_33%] gap-3 items-center">
  <TextSearch
    className="min-w-44 text-md"
    value={searchDraft}
    onChange={(v) => setSearchDraft(v)}
    onSearch={() => {
      setSearch(searchDraft);
      setPage(1);
    }}
    onClear={() => {
      setSearchDraft('');
      setSearch('');
      setPage(1);
    }}
    searching={search !== ''}
    placeholder={searchScope === 'code' ? 'ابحث بالرمز / الاختصار...' : 'ابحث باسم الوحدة...'}
  />
  <TextSelect
    className="min-w-24 text-md"
    value={searchScope}
    placeholder="حقل البحث..."
    items={[
      { id: 'name', content: 'الاسم' },
      { id: 'code', content: 'الرمز' },
    ]}
    onItemChanged={(item) => {
      setSearchScope(item.id as 'name' | 'code');
      setPage(1);
    }}
  />
</div>

      {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب الوحدات'} />}
      {isLoading ? (
        <Spinner label="جارِ تحميل الوحدات..." />
      ) : units.length === 0 ? (
        <EmptyState>لا توجد وحدات. أضف أول وحدة (مثل قطعة، كرتونة، كيلوجرام).</EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState>لا توجد نتائج مطابقة للبحث أو الفلاتر.</EmptyState>
      ) : (
        <>
          {view === 'table' ? <UnitsTable rows={pageRows} onEdit={openEdit} onDelete={handleDeleteClick} onToggle={toggleMutation.mutate} /> : <UnitsCards rows={pageRows} onEdit={openEdit} onDelete={handleDeleteClick} onToggle={toggleMutation.mutate} />}
          <PageFooterBar
            page={safePage}
            pageCount={pageCount}
            total={filtered.length}
            totalNoun="وحدة"
            onPrev={() => setPage(safePage - 1)}
            onNext={() => setPage(safePage + 1)}
          />
        </>
      )}

      {cardOpen && (
        <FormUnitCard
          key={editing?.id ?? 'new'}
          unit={editing}
          onClose={() => setCardOpen(false)}
        />
      )}

      <MessageModal
        isOpen={!!deleting}
        onClose={closeDelete}
        title={deleteBlock ? 'لا يمكن حذف هذه الوحدة' : 'تأكيد حذف الوحدة'}
        variant="danger"
        size="sm"
        message={
          deleting
            ? deleteBlock
              ? `الوحدة «${deleting.name}» مستخدمة حالياً ولا يمكن حذفها.`
              : `سيتم حذف الوحدة «${deleting.name}» نهائياً.`
            : ''
        }
        details={
          deleteBlock
            ? buildUsageDetails(deleteBlock)
            : 'لا يمكن التراجع عن هذا الإجراء.'
        }
        buttons={
          deleteBlock
            ? [
                {
                  id: 'toggle',
                  label: toggleMutation.isPending
                    ? 'جارٍ التحديث...'
                    : deleting?.is_active
                      ? 'إيقاف الوحدة'
                      : 'تفعيل الوحدة',
                  variant: 'secondary',
                  disabled: toggleMutation.isPending || !deleting,
                  closeOnClick: false,
                  onClick: () => {
                    if (deleting) toggleMutation.mutate(deleting);
                  },
                },
                { id: 'cancel', label: 'إغلاق', variant: 'secondary' },
              ]
            : [
                {
                  id: 'delete',
                  label: deleteMutation.isPending ? 'جارِ الحذف...' : 'حذف',
                  variant: 'danger',
                  autoFocus: true,
                  disabled: deleteMutation.isPending,
                  closeOnClick: false,
                  onClick: () => {
                    if (deleting) deleteMutation.mutate(deleting.id);
                  },
                },
                { id: 'cancel', label: 'إلغاء', variant: 'secondary' },
              ]
        }
      />
    </div>
  );
}

function buildUsageDetails(usage: UnitUsageInfo): string {
  const parts: string[] = [];
  if (usage.products > 0) parts.push(`${usage.products} ${usage.products === 1 ? 'منتج' : 'منتجات'} تستخدمها وحدة أساسية`); 
  if (usage.productUnits > 0) parts.push(`${usage.productUnits} ${usage.productUnits === 1 ? 'علاقة' : 'علاقات'} وحدة منتج`);
  if (usage.prices > 0) parts.push(`${usage.prices} ${usage.prices === 1 ? 'سعر' : 'أسعار'} مرتبطة`);
  const text =
    parts.length > 0
      ? 'الوحدة مرتبطة بعدد من العناصر: ' + parts.join('، ') + ' — أزل الارتباطات من المنتجات أولاً ثم أعد المحاولة.'
      : 'الوحدة مستخدمة ولا يمكن حذفها حالياً.';
  return text;
}

function UnitsTable({ rows, onEdit, onDelete, onToggle }: { rows: UnitRow[]; onEdit: (u: UnitRow) => void; onDelete: (u: UnitRow) => void; onToggle: (u: UnitRow) => void }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
            <th className="w-2/5 px-4 py-2.5 font-semibold">اسم الوحدة</th>
            <th className="w-1/6 px-4 py-2.5 font-semibold">الرمز / الاختصار</th>
            <th className="w-1/5 px-4 py-2.5 font-semibold">الوصف</th>
            <th className="w-1/6 px-4 py-2.5 font-semibold">الحالة</th>
            <th className="w-1/6 px-4 py-2.5 font-semibold">إجراءات</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id} className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40">
              <td className="px-4 py-2.5 font-semibold text-foreground">{u.name}</td>
              <td className="px-4 py-2.5">
                {u.abbreviation ? (
                  <span dir="ltr" className="inline-block rounded-md bg-secondary px-2 py-0.5 font-mono text-foreground">
                    {u.abbreviation}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="px-4 py-2.5">
                <span className="block max-w-56 truncate text-muted-foreground" title={u.description ?? undefined}>
                  {u.description || '—'}
                </span>
              </td>
              <td className="px-4 py-2.5">
                <Badge tone={u.is_active ? 'success' : 'default'}>{u.is_active ? 'نشطة' : 'متوقفة'}</Badge>
              </td>
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-1">
                  <RowActions onEdit={() => onEdit(u)} onDelete={() => onDelete(u)} />
                  <StatusToggleButton active={u.is_active} onClick={() => onToggle(u)} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UnitsCards({ rows, onEdit, onDelete, onToggle }: { rows: UnitRow[]; onEdit: (u: UnitRow) => void; onDelete: (u: UnitRow) => void; onToggle: (u: UnitRow) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((u) => (
        <Card key={u.id} className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <div className="truncate font-semibold text-foreground">{u.name}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              {u.abbreviation ? (
                <span dir="ltr" className="inline-block rounded-md bg-secondary px-2 py-0.5 font-mono">
                  {u.abbreviation}
                </span>
              ) : (
                'بدون اختصار'
              )}
            </div>
            {u.description && <p className="mt-1 truncate text-xs text-muted-foreground" title={u.description}>{u.description}</p>}
            <div className="mt-2">
              <Badge tone={u.is_active ? 'success' : 'default'}>{u.is_active ? 'نشطة' : 'متوقفة'}</Badge>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <RowActions onEdit={() => onEdit(u)} onDelete={() => onDelete(u)} />
            <StatusToggleButton active={u.is_active} onClick={() => onToggle(u)} />
          </div>
        </Card>
      ))}
    </div>
  );
}
