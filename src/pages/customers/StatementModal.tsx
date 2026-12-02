// TODO (مستقبلاً — راجع Statmentplan.md):
// 1) المصدر الحالي لكشف الحساب «تشغيلي» (get_contact_statement: فواتير + سندات) وأُعيد بناء
//    القيود (مدين/دائن) داخل الواجهة. المحاسبة السليمة تقتضي القراءة من دفتر الأستاذ الفعلي
//    (سجل journal_entry_lines على حساب الطرف 121/221 مع خصم ربط دفعات الفواتير). لا يُنفَّذ
//    الآن لأن فواتير البيع/الشراء لا تُرحَّل قيودها على حسابات الأطراف بعد (طور التطوير) —
//    سيعيد دفتر الأستاذ قيماً صفرية.
// 2) إعادة إظهار «رصيد الحساب المحاسبي المرتبط» (get_account_balance) في المودال بعد تفعيل
//    ترحيل القيود المحاسبية؛ فقد أُخفي مؤقتاً (أُزيل السطر والاستعلام) منعاً لإرباك المستخدم
//    بأرقام غير مفعّلة حالياً. عند إعادته: استرجاع استعلام `getAccountBalance` بالحساب المرتبط
//    (`account_id` للزبون / `supplier_account_id` للمورد) وعرضه ضمن الملخصات.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Ban, CalendarRange, FileSearch, ListFilter, Printer, RotateCcw, X } from 'lucide-react';
import { Button, ErrorBox, Spinner } from '@/components/ui/ui';
import { useResizableModal } from '@/hooks/useResizableModal';
import DateSelect from '@/components/Calendar/DateSelect';
import TextSelectCheck from '@/components/Custom/TextSelectCheck';
import { useToast } from '@/components/ui/Toasts';
import { getContactStatement } from '@/services/contactsService';
import { formatNumber } from '@/lib/formatters';
import type { Database } from '@/types/database.types';

type ContactRow = Database['public']['Tables']['contacts']['Row'];

type SourceKey = 'opening' | 'sale' | 'return' | 'purchase' | 'payment_in' | 'payment_out';

const SOURCE_LABELS: Record<SourceKey, string> = {
  opening: 'الرصيد الافتتاحي',
  sale: 'فواتير البيع',
  return: 'مرتجعات البيع',
  purchase: 'فواتير الشراء',
  payment_in: 'سندات القبض',
  payment_out: 'سندات الصرف',
};

const CUSTOMER_SOURCES: SourceKey[] = ['opening', 'sale', 'return', 'payment_in', 'payment_out'];
const SUPPLIER_SOURCES: SourceKey[] = ['opening', 'purchase', 'payment_in', 'payment_out'];

interface Props {
  type: 'customer' | 'supplier';
  contact: ContactRow;
  onClose: () => void;
}

interface LedgerRow {
  key: string;
  date: string;
  label: string;
  refNumber?: string;
  debit: number;
  credit: number;
  balance: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export default function StatementModal({ type, contact, onClose }: Props) {
  const isCustomer = type === 'customer';
  const isBlocked = contact.is_blocked;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const sourceKeys = isCustomer ? CUSTOMER_SOURCES : SUPPLIER_SOURCES;
  const [sources, setSources] = useState<string[]>(() => [...sourceKeys]);
  const toast = useToast();
  const { size, handleProps } = useResizableModal(
    'statement-modal-size',
    { width: 900, height: 640 },
    { width: 560, height: 460 },
  );

  function handlePrint() {
    if (!ledger) {
      toast.info('لا يمكن طباعة كشف فارغ');
      return;
    }
    const hasMovements = ledger.rows.some((r) => r.key !== 'opening');
    if (!hasMovements && ledger.current === 0) {
      toast.info('لا يمكن طباعة كشف فارغ');
      return;
    }
    window.print();
  }

  const { data: stmt, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['contact-statement', contact.id],
    queryFn: () => getContactStatement(contact.id),
  });

  const ledger = useMemo(() => {
    if (!stmt) return null;

    const selected = new Set(sources);
    type Draft = Omit<LedgerRow, 'balance'> & { src: SourceKey };
    const drafts: Draft[] = [];

    stmt.invoices.forEach((inv, i) => {
      if (isCustomer ? inv.kind === 'purchase' : inv.kind !== 'purchase') return;
      const src: SourceKey =
        inv.kind === 'sale' ? 'sale' : inv.kind === 'return' ? 'return' : 'purchase';
      if (!selected.has(src)) return;
      const isSale = inv.kind === 'sale';
      const isReturn = inv.kind === 'return';
      drafts.push({
        key: `inv-${i}`,
        date: inv.date,
        label: isSale ? 'فاتورة بيع' : isReturn ? 'مرتجع بيع' : 'فاتورة شراء',
        refNumber: inv.number ?? undefined,
        debit: isSale ? inv.total : isReturn ? 0 : inv.paid_amount,
        credit: isSale ? inv.paid_amount : isReturn ? inv.total : inv.total,
        src,
      });
    });

    stmt.payments.forEach((p, i) => {
      const isIn = p.type === 'in';
      const src: SourceKey = isIn ? 'payment_in' : 'payment_out';
      if (!selected.has(src)) return;
      drafts.push({
        key: `pay-${i}`,
        date: p.paid_at,
        label: isIn ? 'سند قبض' : 'سند صرف',
        refNumber: p.reference ?? undefined,
        debit: isIn ? 0 : p.amount,
        credit: isIn ? p.amount : 0,
        src,
      });
    });

    drafts.sort((a, b) => a.date.localeCompare(b.date));

    const fromTime = from ? new Date(`${from}T00:00:00`).getTime() : Number.NEGATIVE_INFINITY;
    const toTime = to ? new Date(`${to}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY;
    const contribution = (d: Draft) =>
      isCustomer ? d.debit - d.credit : d.credit - d.debit;

    let opening = round2(stmt.opening_balance ?? 0);
    let debitTotal = 0;
    let creditTotal = 0;
    let running = 0;
    const rows: LedgerRow[] = [];

    for (const d of drafts) {
      const t = new Date(d.date).getTime();
      if (t < fromTime) {
        opening = round2(opening + contribution(d));
        continue;
      }
      if (t > toTime) break;
      running = round2(running + contribution(d));
      debitTotal = round2(debitTotal + d.debit);
      creditTotal = round2(creditTotal + d.credit);
      rows.push({ ...d, balance: round2(opening + running) });
    }

    if (selected.has('opening')) {
      rows.unshift({
        key: 'opening',
        date: from || '',
        label: 'رصيد افتتاحي',
        debit: 0,
        credit: 0,
        balance: opening,
      });
    }

    return {
      rows,
      opening,
      debitTotal,
      creditTotal,
      current: round2(rows.length > 0 ? rows[rows.length - 1].balance : opening),
    };
  }, [stmt, isCustomer, from, to, sources]);

  function balanceLabel(value: number): string {
    if (value === 0) return formatNumber(0);
    const abs = formatNumber(Math.abs(value));
    return value > 0
      ? isCustomer
        ? `${abs} مدين`
        : `${abs} دائن`
      : isCustomer
        ? `${abs} دائن`
        : `${abs} مدين`;
  }

  return (
    <div className="fixed inset-0 z-50 flex overflow-y-auto bg-black/40 p-4">
      <div
        dir="rtl"
        className="relative m-auto flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
        style={{ width: size.width, height: size.height, maxWidth: '96vw', maxHeight: '92vh' }}
      >
        <div {...handleProps} />

        {/* هيدر النافذة */}
        <header className="no-print flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4">
          <h2 className="truncate text-base font-bold text-foreground">
            كشف حساب — {contact.name}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            aria-label="إغلاق"
            title="إغلاق"
          >
            <X className="size-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="space-y-4 p-5 text-sm">
        {isError && <ErrorBox message={error instanceof Error ? error.message : 'خطأ في جلب كشف الحساب'} />}

        {isBlocked && (
          <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3">
            <Ban className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-destructive">
                هذا {isCustomer ? 'الزبون' : 'المورد'} محظور
              </p>
              {contact.blocked_reason && (
                <p className="mt-0.5 text-xs text-muted-foreground">سبب الحظر: {contact.blocked_reason}</p>
              )}
            </div>
          </div>
        )}

        <div id="printable-area" className="space-y-4">
          {/* ترويسة التقرير */}
          <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-lg font-bold text-foreground">
                {contact.name}
                {stmt?.over_credit_limit && (
                  <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                    تجاوز حد الائتمان
                  </span>
                )}
              </div>
              {contact.company && <div className="mt-0.5 text-muted-foreground">{contact.company}</div>}
              {contact.phone && (
                <div className="mt-0.5 text-muted-foreground" dir="ltr">
                  {contact.phone}
                </div>
              )}
            </div>
            <div className="shrink-0 text-left">
              <div className="text-xs text-muted-foreground">كشف حساب {isCustomer ? 'زبون' : 'مورد'}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {new Date().toLocaleDateString('ar-EG')} — {new Date().toLocaleTimeString('ar-EG')}
              </div>
            </div>
          </div>

          {isLoading ? (
            <Spinner label="جارِ حساب الأرصدة..." />
          ) : ledger ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatCard label="الرصيد الافتتاحي" value={formatNumber(ledger.opening)} />
                <StatCard label="إجمالي المدين" value={formatNumber(ledger.debitTotal)} />
                <StatCard label="إجمالي الدائن" value={formatNumber(ledger.creditTotal)} />
                <StatCard label="الرصيد الحالي" value={balanceLabel(ledger.current)} emphasize />
              </div>

              {/* شريط الفلاتر: نوع المصدر + الفترة الزمنية */}
              <div className="flex flex-wrap items-stretch gap-3">
                <div className="flex min-w-0 flex-[3] flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-muted/30 px-3 py-2.5">
                    <div className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
                      <CalendarRange className="size-4" />
                      <span className="text-xs font-medium">الفترة</span>
                    </div>
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <DateSelect
                          value={from}
                          onChange={setFrom}
                          placeholder="من تاريخ"
                          maxDate={to || undefined}
                          showClear={false}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <DateSelect
                          value={to}
                          onChange={setTo}
                          placeholder="إلى تاريخ"
                          minDate={from || undefined}
                          showClear={false}
                        />
                      </div>
                    </div>
                    <div className="shrink-0">
                      {(from || to) && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
                          onClick={() => {
                            setFrom('');
                            setTo('');
                          }}
                        >
                          إعادة التعيين
                        </Button>
                      )}
                    </div>
                </div>

                {/* تصفية مصدر التقرير */}
                <div className="flex min-w-0 flex-[2] items-center gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2.5">
                  <ListFilter className="size-4 shrink-0 text-muted-foreground" />
                  <span className="shrink-0 text-xs font-medium text-muted-foreground">المصدر</span>
                  <TextSelectCheck
                    value={sources}
                    onChange={setSources}
                    placeholder="اختر المصادر..."
                    allLabel="جميع المصادر"
                    options={sourceKeys.map((k) => ({ id: k, label: SOURCE_LABELS[k] }))}
                    className="min-w-0 flex-1"
                  />
                </div>
              </div>

              {/* جدول الحركات / الحالة الفارغة */}
              <div className="overflow-hidden rounded-xl border border-border/70">
                {ledger.rows.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
                    <div className="flex size-14 items-center justify-center rounded-full bg-background shadow-sm ring-1 ring-border/60">
                      <FileSearch className="size-7 text-muted-foreground/50" strokeWidth={1.5} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">لا توجد حركة على هذا الحساب</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {`لا توجد حركات مطابقة للمصادر والفترة المحددة ${isCustomer ? 'لهذا الزبون' : 'لهذا المورد'}`}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="max-h-80 overflow-auto">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 z-10 bg-secondary">
                        <tr className="text-right text-muted-foreground">
                          <th className="px-3 py-2.5 font-semibold">التاريخ</th>
                          <th className="px-3 py-2.5 font-semibold">البيان</th>
                          <th className="px-3 py-2.5 text-left font-semibold">مدين</th>
                          <th className="px-3 py-2.5 text-left font-semibold">دائن</th>
                          <th className="px-3 py-2.5 text-left font-semibold">الرصيد المتجدد</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledger.rows.map((r) => (
                          <tr key={r.key} className="border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40">
                            <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                              {r.date ? new Date(r.date).toLocaleDateString('ar-EG') : '—'}
                            </td>
                            <td className="px-3 py-2 text-foreground">
                              <span className="font-medium">{r.label}</span>
                              {r.refNumber && (
                                <span className="mr-1.5 font-mono text-[10px] text-muted-foreground" dir="ltr">
                                  #{r.refNumber}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-left tabular-nums text-foreground">
                              {r.debit > 0 ? formatNumber(r.debit) : '\u00A0'}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-left tabular-nums text-foreground">
                              {r.credit > 0 ? formatNumber(r.credit) : '\u00A0'}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-left font-medium tabular-nums text-foreground">
                              {balanceLabel(r.balance)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

            </div>
          </div>

        {/* شريط الأزرار السفلي (أزرار التقرير فقط) */}
        <footer className="no-print flex shrink-0 items-center justify-between gap-2 border-t border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={handlePrint}>
              <Printer className="size-4" />
              طباعة الكشف
            </Button>
            <Button type="button" variant="outline" onClick={() => refetch()}>
              <RotateCcw className="size-4" />
              إعادة الحساب
            </Button>
          </div>
          <Button type="button" onClick={onClose}>
            <X className="size-4" />
            إغلاق
          </Button>
        </footer>
      </div>
    </div>
  );
}

function StatCard({ label, value, emphasize }: { label: string; value: string; emphasize?: boolean }) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-1 rounded-lg border bg-card p-4 text-center ${
        emphasize ? 'border-primary/40 ring-1 ring-primary ring-offset-1' : 'border-border'
      }`}
    >
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${emphasize ? 'text-primary' : 'text-foreground'}`}>
        {value}
      </div>
    </div>
  );
}