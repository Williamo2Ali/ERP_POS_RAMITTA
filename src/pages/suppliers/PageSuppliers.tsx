import { useEffect, useRef, useState, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FileText, LayoutGrid, RefreshCw, SlidersHorizontal, Table as TableIcon } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorBox, Spinner } from '@/components/ui/ui';
import { PageFooterBar } from '@/components/ui/PageFooterBar';
import { RowActions } from '@/components/ui/RowActions';
import TextSelect from '@/components/Custom/TextSelect';
import TextSearch from '@/components/Custom/TextSearch';
import { listContacts, toggleContactActive } from '@/services/contactsService';
import { formatNumber } from '@/lib/formatters';
import type { Database } from '@/types/database.types';
import SuppliersCard from './SuppliersCard';
import StatementModal from '@/pages/customers/StatementModal';
import { localScopeKey } from '@/lib/localScope';

type ContactRow = Database['public']['Tables']['contacts']['Row'];

type SearchField = 'name' | 'company' | 'phone' | 'email' | 'address' | 'tax_number';

const SEARCH_FIELD_LABELS: Record<SearchField, string> = {
  name: 'الاسم',
  company: 'الشركة',
  phone: 'الهاتف',
  email: 'البريد الإلكتروني',
  address: 'العنوان',
  tax_number: 'الرقم الضريبي',
};

const SEARCH_FIELD_PLACEHOLDERS: Record<SearchField, string> = {
  name: 'ابحث بالاسم...',
  company: 'ابحث بالشركة...',
  phone: 'ابحث بالهاتف...',
  email: 'ابحث بالبريد الإلكتروني...',
  address: 'ابحث بالعنوان...',
  tax_number: 'ابحث بالرقم الضريبي...',
};

const VIEW_STORAGE_KEY = 'suppliers-view';
const PAGE_SIZE = 20;

function loadView(): 'table' | 'cards' {
  try {
    const v = localStorage.getItem(localScopeKey(VIEW_STORAGE_KEY));
    if (v === 'cards' || v === 'table') return v;
  } catch {
    // تجاهل
  }
  return 'cards';
}

function StatusFilterDropdown({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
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

  const options: [string, string][] = [
    ['all', 'عرض الكل'],
    ['active', 'نشط'],
    ['inactive', 'موقوف'],
  ];

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="تحديد حالة الفرز"
        title="تحديد حالة الفرز"
        className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
      >
        <SlidersHorizontal className="size-5" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 top-full z-40 mt-1 w-48 overflow-hidden rounded-lg border border-border bg-card py-1 shadow-xl"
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

export function PageSuppliers() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [searchField, setSearchField] = useState<SearchField>('name');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [view, setView] = useState<'table' | 'cards'>(loadView);
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ContactRow | null>(null);
  const [statement, setStatement] = useState<ContactRow | null>(null);

  const { data: suppliers = [], isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['contacts', 'supplier'],
    queryFn: () => listContacts('supplier'),
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => toggleContactActive(id, active),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['contacts', 'supplier'] }),
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return suppliers.filter((c) => {
      const textMatch =
        !term ||
        (searchField === 'name' && c.name.toLowerCase().includes(term)) ||
        (searchField === 'company' && (c.company ?? '').toLowerCase().includes(term)) ||
        (searchField === 'phone' && (c.phone ?? '').toLowerCase().includes(term)) ||
        (searchField === 'email' && (c.email ?? '').toLowerCase().includes(term)) ||
        (searchField === 'address' && (c.address ?? '').toLowerCase().includes(term)) ||
        (searchField === 'tax_number' && (c.tax_number ?? '').toLowerCase().includes(term));
      const statusMatch =
        statusFilter === 'all' || (statusFilter === 'active' ? c.is_active : !c.is_active);
      return textMatch && statusMatch;
    });
  }, [suppliers, search, searchField, statusFilter]);

  const activeCount = suppliers.filter((c) => c.is_active).length;

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  function refreshAll() {
    setSearch('');
    setSearchField('name');
    setStatusFilter('all');
    setPage(1);
    refetch();
  }

  function switchView(v: 'table' | 'cards') {
    setView(v);
    try {
      localStorage.setItem(localScopeKey(VIEW_STORAGE_KEY), v);
    } catch {
      // تجاهل
    }
  }

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">الموردون</h1>
          <p className="text-sm text-muted-foreground">إدارة حسابات الموردين وأرصدتهم وكشف الحساب</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusFilterDropdown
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
          <Button
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            + مورد جديد
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-sm text-muted-foreground">إجمالي الموردين</div>
          <div className="text-2xl font-bold text-foreground">{suppliers.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-sm text-muted-foreground">موردون نشطة</div>
          <div className="text-2xl font-bold text-success">{activeCount}</div>
        </Card>
        <Card className="p-4">
          <div className="text-sm text-muted-foreground">موردون موقوفة</div>
          <div className="text-2xl font-bold text-warning">{suppliers.length - activeCount}</div>
        </Card>
      </div>

      <div className="flex items-stretch gap-2">
        <TextSearch
          className="min-w-52 flex-1"
          value={search}
          onChange={setSearch}
          onSearch={() => undefined}
          onClear={() => setSearch('')}
          searching={search !== ''}
          placeholder={SEARCH_FIELD_PLACEHOLDERS[searchField]}
        />
        <div className="w-[30%] min-w-[180px] [&_button]:text-base">
          <TextSelect
            items={(Object.entries(SEARCH_FIELD_LABELS) as [SearchField, string][]).map(
              ([id, content]) => ({ id, content }),
            )}
            value={searchField}
            onItemChanged={(item) => {
              setSearchField(item.id as SearchField);
              setPage(1);
            }}
            placeholder="حقل البحث"
          />
        </div>
      </div>

      {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب الموردين'} />}
      {isLoading ? (
        <Spinner label="جارِ تحميل الموردين..." />
      ) : suppliers.length === 0 ? (
        <EmptyState>لا يوجد موردون بعد. أضف أول مورد للبدء.</EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState>لا توجد نتائج مطابقة للبحث أو الفلاتر.</EmptyState>
      ) : (
        <>
          {view === 'table' ? (
            <SuppliersTable
              rows={pageRows}
              onEdit={(c) => { setEditing(c); setModalOpen(true); }}
              onStatement={setStatement}
              onToggle={(c) => toggleActive.mutate({ id: c.id, active: !c.is_active })}
            />
          ) : (
            <SuppliersCards
              rows={pageRows}
              onEdit={(c) => { setEditing(c); setModalOpen(true); }}
              onStatement={setStatement}
              onToggle={(c) => toggleActive.mutate({ id: c.id, active: !c.is_active })}
            />
          )}
          <PageFooterBar
            page={safePage}
            pageCount={pageCount}
            total={filtered.length}
            totalNoun="مورد"
            onPrev={() => setPage(safePage - 1)}
            onNext={() => setPage(safePage + 1)}
          />
        </>
      )}

      {modalOpen && (
        <SuppliersCard open={modalOpen} editing={editing} type="supplier" onClose={() => setModalOpen(false)} />
      )}
      {statement && (
        <StatementModal contact={statement} type="supplier" onClose={() => setStatement(null)} />
      )}
    </div>
  );
}

function SuppliersTable({
  rows,
  onEdit,
  onStatement,
  onToggle,
}: {
  rows: ContactRow[];
  onEdit: (c: ContactRow) => void;
  onStatement: (c: ContactRow) => void;
  onToggle: (c: ContactRow) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary text-right text-muted-foreground">
            <th className="px-4 py-2.5 font-semibold">المورد</th>
            <th className="px-4 py-2.5 font-semibold">الهاتف</th>
            <th className="px-4 py-2.5 font-semibold text-center">الرصيد الافتتاحي</th>
            <th className="px-4 py-2.5 font-semibold text-center">حد الائتمان</th>
            <th className="px-4 py-2.5 font-semibold text-center">الحالة</th>
            <th className="px-4 py-2.5 font-semibold">إجراءات</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40">
              <td className="px-4 py-2.5">
                <div className="font-semibold text-foreground">{c.name}</div>
                {c.company && <div className="text-xs text-muted-foreground">{c.company}</div>}
              </td>
              <td className="px-4 py-2.5 text-Right text-muted-foreground">
                {c.phone ?? '—'}
              </td>
              <td className="px-4 py-2.5 text-center">{formatNumber(Number(c.opening_balance ?? 0))}</td>
              <td className="px-4 py-2.5 text-center">{formatNumber(Number(c.credit_limit ?? 0))}</td>
              <td className="px-4 py-2.5">
                <div className="flex flex-wrap items-center justify-center gap-1">
                  <Badge tone={c.is_active ? 'success' : 'default'}>{c.is_active ? 'نشط' : 'موقوف'}</Badge>
                  {c.is_blocked && <Badge tone="danger">محظور</Badge>}
                </div>
              </td>
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onStatement(c)}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                    aria-label="كشف حساب"
                    title="كشف حساب"
                  >
                    <FileText className="size-[18px]" />
                  </button>
                  <RowActions onEdit={() => onEdit(c)} onDelete={() => onToggle(c)} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SuppliersCards({
  rows,
  onEdit,
  onStatement,
  onToggle,
}: {
  rows: ContactRow[];
  onEdit: (c: ContactRow) => void;
  onStatement: (c: ContactRow) => void;
  onToggle: (c: ContactRow) => void;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {rows.map((c) => (
        <Card key={c.id} className="flex flex-col p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-lg font-bold text-foreground">{c.name}</div>
              {c.company && <div className="mt-0.5 text-sm text-muted-foreground">{c.company}</div>}
            </div>
            <div className="flex gap-1">
              <Badge tone={c.is_active ? 'success' : 'default'}>{c.is_active ? 'نشط' : 'موقوف'}</Badge>
              {c.is_blocked && <Badge tone="danger">محظور</Badge>}
            </div>
          </div>
          <div className="mt-2 space-y-1 text-sm text-muted-foreground">
            <div>الهاتف: {c.phone || '—'}</div>
            <div>حد الائتمان: {formatNumber(Number(c.credit_limit ?? 0))}</div>
          </div>
          <div className="mt-3" />

          <div className="mt-auto flex items-center gap-1 border-t border-border pt-3 text-sm">
            <button
              type="button"
              onClick={() => onStatement(c)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label="كشف حساب"
              title="كشف حساب"
            >
              <FileText className="size-[18px]" />
            </button>
            <RowActions onEdit={() => onEdit(c)} onDelete={() => onToggle(c)} />
          </div>
        </Card>
      ))}
    </div>
  );
}