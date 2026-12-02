import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, EmptyState, ErrorBox, Select, Spinner } from '@/components/ui/ui';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { listAccounts, listJournalLines, type JournalLineJoined } from '@/services/accountingService';
import { ACCOUNT_TYPE_LABELS } from '@/services/accountingService';
import DateSelect from '@/components/Calendar/DateSelect';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

interface Row {
  line: JournalLineJoined;
  balance: number;
}

export function LedgerTab() {
  const accountsQ = useQuery({ queryKey: ['accounts'], queryFn: () => listAccounts(true) });
  const linesQ = useQuery({ queryKey: ['journal-lines'], queryFn: listJournalLines });

  const [accountId, setAccountId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const accounts = accountsQ.data ?? [];
  const account = accounts.find((a) => a.id === accountId);
  const isDebitNormal = account?.type === 'asset' || account?.type === 'expense';

  const statement = useMemo(() => {
    if (!account || linesQ.data === undefined) return null;
    const contribution = (l: JournalLineJoined) =>
      isDebitNormal ? l.debit - l.credit : l.credit - l.debit;

    const all = linesQ.data
      .filter((l) => l.account_id === accountId && l.entry)
      .sort(
        (a, b) =>
          a.entry!.date.localeCompare(b.entry!.date) ||
          a.entry!.entry_number.localeCompare(b.entry!.entry_number)
      );

    const fromTime = from ? new Date(`${from}T00:00:00`).getTime() : Number.NEGATIVE_INFINITY;
    const toTime = to ? new Date(`${to}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY;

    let opening = 0;
    let running = 0;
    const rows: Row[] = [];
    for (const line of all) {
      const t = new Date(line.entry!.date).getTime();
      if (t < fromTime) {
        opening += contribution(line);
        continue;
      }
      if (t > toTime) break;
      running += contribution(line);
      rows.push({ line, balance: running });
    }
    return { opening: round2(opening), rows, current: round2(rows.length > 0 ? rows[rows.length - 1].balance : opening) };
  }, [accountId, accountsQ.data, linesQ.data, from, to, isDebitNormal, account]);

  if (accountsQ.isLoading || linesQ.isLoading) return <Spinner label="جارِ تحميل دفتر الأستاذ..." />;
  if (accountsQ.isError || linesQ.isError)
    return <ErrorBox message={linesQ.error instanceof Error ? linesQ.error.message : 'خطأ في جلب البيانات'} />;

  if (accounts.length === 0) return <EmptyState>لا توجد حسابات لعرضها.</EmptyState>;

  const periodTotals = (statement?.rows ?? []).reduce(
    (acc, r) => ({ debit: acc.debit + r.line.debit, credit: acc.credit + r.line.credit }),
    { debit: 0, credit: 0 }
  );

  function balanceLabel(value: number): string {
    if (value === 0) return formatCurrency(0);
    const abs = formatCurrency(Math.abs(value));
    return isDebitNormal ? `${abs} مدين` : `${abs} دائن`;
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">الحساب *</label>
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">— اختر الحساب —</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name} ({ACCOUNT_TYPE_LABELS[a.type]})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">من تاريخ</label>
            <DateSelect value={from} onChange={setFrom} showClear maxDate={to || undefined} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">إلى تاريخ</label>
            <DateSelect value={to} onChange={setTo} showClear minDate={from || undefined} />
          </div>
        </div>
      </Card>

      {!account ? (
        <EmptyState>اختر حساباً لعرض حركته والرصيد الافتتاحي والحالي.</EmptyState>
      ) : !statement || statement.rows.length === 0 ? (
        <EmptyState>لا توجد حركة على هذا الحساب في الفترة المحددة.</EmptyState>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <SummaryCard label="الرصيد الافتتاحي" value={statement.opening} render={balanceLabel} />
            <SummaryCard
              label="حجم الحركة (مدين)"
              value={round2(periodTotals.debit)}
              render={(v) => formatCurrency(v)}
            />
            <SummaryCard
              label="حجم الحركة (دائن)"
              value={round2(periodTotals.credit)}
              render={(v) => formatCurrency(v)}
            />
          </div>

          <Card className="p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-xs text-muted-foreground">
                    <th className="px-2 py-2 font-medium">التاريخ</th>
                    <th className="px-2 py-2 font-medium">رقم القيد</th>
                    <th className="px-2 py-2 font-medium">البيان</th>
                    <th className="px-2 py-2 font-medium">مركز الكلفة</th>
                    <th className="px-2 py-2 text-left font-medium">مدين</th>
                    <th className="px-2 py-2 text-left font-medium">دائن</th>
                    <th className="px-2 py-2 text-left font-medium">الرصيد المتجدد</th>
                  </tr>
                </thead>
                <tbody>
                  {statement.rows.map(({ line, balance }) => (
                    <tr key={line.id} className="border-b border-border/50">
                      <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{formatDate(line.entry!.date)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 font-mono text-xs text-muted-foreground">
                        {line.entry!.entry_number}
                      </td>
                      <td className="px-2 py-1.5 text-foreground">{line.description ?? line.entry!.description ?? '\u00A0'}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-xs text-muted-foreground">
                        {(() => {
                          const cc = line.cost_center ?? line.entry?.cost_center;
                          return cc ? `${cc.code} — ${cc.name}` : '\u00A0';
                        })()}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-left tabular-nums text-foreground">
                        {line.debit > 0 ? formatCurrency(line.debit) : '\u00A0'}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-left tabular-nums text-foreground">
                        {line.credit > 0 ? formatCurrency(line.credit) : '\u00A0'}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-left font-medium tabular-nums text-foreground">
                        {balanceLabel(balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-sm">
              <span className="text-muted-foreground">الرصيد الحالي</span>
              <span className="font-bold tabular-nums text-foreground">{balanceLabel(statement.current)}</span>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  render,
}: {
  label: string;
  value: number;
  render: (v: number) => string;
}) {
  return (
    <Card className="p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-bold tabular-nums text-foreground">{render(value)}</div>
    </Card>
  );
}