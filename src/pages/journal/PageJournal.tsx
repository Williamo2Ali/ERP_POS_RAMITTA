import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileDown, FileSpreadsheet, Printer, RefreshCw } from 'lucide-react';
import { Button, EmptyState, ErrorBox, Modal, Spinner } from '@/components/ui/ui';
import { PageFooterBar } from '@/components/ui/PageFooterBar';
import { useToast } from '@/components/ui/Toasts';
import {
  getJournalTotals,
  getVoucher,
  listJournalPage,
  listPostingAccounts,
  type AccountRow,
  type JournalEntryPage,
  type JournalPageFilters,
  type JournalSort,
  type VoucherType,
} from '@/services/accountingService';
import { listCostCenters } from '@/services/costCenterService';
import { VoucherEditor } from '@/pages/vouchers/VoucherEditor';
import { VoucherFilters, type VoucherFiltersState } from '@/pages/vouchers/components/VoucherFilters';
import { resolveVoucherKind } from '@/pages/vouchers/components/voucherKinds';
import { JournalFilters } from './JournalFilters';
import { JournalTotalsBar } from './JournalTotalsBar';
import { exportJournalCSV, exportJournalPDF } from './journalExport';
import {
  GroupedLedgerTable,
  buildGroupedLedgerRows,
} from '@/components/Custom/GroupedLedgerTable';

const PAGE_SIZE = 50;
const EMPTY_TOTALS = { total_debit: 0, total_credit: 0, diff: 0, entry_count: 0 };

function filtersForQuery(f: JournalPageFilters): JournalPageFilters {
  return f;
}

export function PageJournal() {
  const toast = useToast();
  const [base, setBase] = useState<VoucherFiltersState>({ from: '', to: '', search: '', posted: 'all' });
  const [typeFilter, setTypeFilter] = useState<VoucherType | 'all'>('all');
  const [account, setAccount] = useState<AccountRow | null>(null);
  const [costCenterId, setCostCenterId] = useState<string | null>(null);
  const [sort, setSort] = useState<JournalSort>('date_desc');
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<JournalEntryPage | null>(null);

  // إعادة القفز إلى الصفحة الأولى عند أي تغيير في الفلاتر (قرار plan1-مسألة 4)
  function patchBase(patch: Partial<VoucherFiltersState>) {
    setBase((f) => ({ ...f, ...patch }));
    setPage(1);
  }

  const filters = useMemo<JournalPageFilters>(() => {
    return {
      from: base.from,
      to: base.to,
      search: base.search,
      posted: base.posted,
      voucher_type: typeFilter,
      account_id: account?.id ?? null,
      cost_center_id: costCenterId,
      sort,
      page,
      pageSize: PAGE_SIZE,
    };
  }, [base, typeFilter, account, costCenterId, sort, page]);

  const totalsFilters = useMemo<JournalPageFilters>(() => {
    return {
      from: base.from,
      to: base.to,
      search: base.search,
      posted: base.posted,
      voucher_type: typeFilter,
      account_id: account?.id ?? null,
      cost_center_id: costCenterId,
    };
  }, [base, typeFilter, account, costCenterId]);

  const pagesQ = useQuery({
    queryKey: ['journal-page', filtersForQuery(filters)],
    queryFn: () => listJournalPage(filters),
  });
  const totalsQ = useQuery({
    queryKey: ['journal-totals', filtersForQuery(totalsFilters)],
    queryFn: () => getJournalTotals(totalsFilters),
  });
  const accountsQ = useQuery({ queryKey: ['accounts'], queryFn: () => listPostingAccounts() });
  const costCentersQ = useQuery({ queryKey: ['cost-centers-filter'], queryFn: () => listCostCenters() });

  const entries = pagesQ.data?.entries ?? [];
  const total = pagesQ.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);

  async function handlePDF() {
    try {
      await exportJournalPDF(entries, { from: base.from, to: base.to, page: safePage });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر إنشاء ملف PDF');
    }
  }

  return (
    <div className="space-y-4 pb-16">
      {/* الرأس + أزرار التصدير/الطباعة */}
      <div className="print:hidden flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">دفتر اليومية</h1>
          <p className="text-sm text-muted-foreground">
            سجل القيود المحاسبية اليومية: فلترة كاملة وترقيم صفحات خادمي ومجاميع الفترة.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              pagesQ.refetch();
              totalsQ.refetch();
            }}
            disabled={pagesQ.isRefetching}
            className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
            aria-label="تحديث"
            title="تحديث"
          >
            <RefreshCw className={`size-5 ${pagesQ.isRefetching ? 'animate-spin' : ''}`} />
          </button>
          <Button type="button" variant="outline" disabled={entries.length === 0} onClick={() => exportJournalCSV(entries, { from: base.from, to: base.to, page: safePage })} title="تصدير الصفحة الحالية (CSV)">
            <FileSpreadsheet className="ml-1 size-4" />
            CSV
          </Button>
          <Button type="button" variant="outline" disabled={entries.length === 0} onClick={handlePDF} title="تصدير الصفحة الحالية (PDF)">
            <FileDown className="ml-1 size-4" />
            PDF
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()} title="طباعة / حفظ كـ PDF من المتصفح">
            <Printer className="ml-1 size-4" />
            طباعة
          </Button>
        </div>
      </div>

      {/* الفلاتر (تختفي عند الطباعة) */}
      <div className="print:hidden space-y-4">
        <VoucherFilters
          filters={base}
          onChange={patchBase}
          typeValue={typeFilter}
          onTypeChange={(v) => {
            setTypeFilter(v);
            setPage(1);
          }}
        />
        <JournalFilters
          accounts={accountsQ.data ?? []}
          account={account}
          onAccountChange={(a) => {
            setAccount(a);
            setPage(1);
          }}
          costCenters={costCentersQ.data ?? []}
          costCenterId={costCenterId}
          onCostCenterChange={(id) => {
            setCostCenterId(id);
            setPage(1);
          }}
          sort={sort}
          onSortChange={(s) => {
            setSort(s);
            setPage(1);
          }}
        />
      </div>

      {/* المحتوى القابل للطباعة — ستظهر الصفحة الفارغة ما لم يكن داخل #printable-area */}
      <div id="printable-area" className="space-y-4">
        <header className="mb-2 hidden border-b-2 border-black/70 pb-3 print:block">
          <h1 className="text-xl font-bold text-black">دفتر اليومية</h1>
          <p className="mt-1 text-xs text-black/70">
            {(base.from || base.to) && `من ${base.from || 'البداية'} إلى ${base.to || 'النهاية'} • `}
            الصفحة {safePage} • طباعة بتاريخ {new Date().toLocaleDateString('ar-SY')}
          </p>
        </header>

        {/* شريط المجاميع والتوازن — للفترة المفلترة كاملة */}
        <JournalTotalsBar totals={totalsQ.data ?? EMPTY_TOTALS} loading={totalsQ.isLoading} />

        {pagesQ.isError && <ErrorBox message={pagesQ.error instanceof Error ? pagesQ.error.message : 'خطأ في جلب القيود'} />}
        {pagesQ.isLoading ? (
          <Spinner label="جارِ تحميل دفتر اليومية..." />
        ) : entries.length === 0 ? (
          <EmptyState>لا توجد قيود مطابقة للفلاتر المحددة.</EmptyState>
        ) : (
          <GroupedLedgerTable
            rows={buildGroupedLedgerRows(entries)}
            onVoucherClick={(_number, row) => {
              const page = entries.find((e) => e.entryId === row.groupId);
              if (page) setViewing(page);
            }}
          />
        )}
      </div>

      <div className="print:hidden">
        <PageFooterBar
          page={safePage}
          pageCount={pageCount}
          total={total}
          totalNoun="قيد"
          onPrev={() => setPage(safePage - 1)}
          onNext={() => setPage(safePage + 1)}
        />
      </div>

      {viewing && <JournalVoucherModal page={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

// Drill-down: يفتح السند بالقراءة فقط دائماً (لا أزرار تعديل/حذف) — يلتزم بحماية RR.
function JournalVoucherModal({ page, onClose }: { page: JournalEntryPage; onClose: () => void }) {
  const kind = resolveVoucherKind(page.entry.voucher_type);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['voucher', page.entryId],
    queryFn: () => getVoucher(page.entryId),
  });

  if (isLoading) {
    return (
      <Modal open onClose={onClose} title={`${kind.title} — عرض`}>
        <Spinner label="جارِ تحميل السند..." />
      </Modal>
    );
  }

  if (isError || !data) {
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

  return <VoucherEditor kind={kind} voucher={data} readOnly onClose={onClose} />;
}