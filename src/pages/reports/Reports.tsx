import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, EmptyState, ErrorBox, Input, Spinner } from '@/components/ui/ui';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { ACCOUNT_TYPE_LABELS, listAccounts, listJournalLines, type AccountRow } from '@/services/accountingService';
import { TYPE_BADGE } from '@/pages/accounts/accountMeta';

type Tab = 'pnl' | 'balance';

function monthStart(): string {
  const d = new Date();
  d.setDate(1);
  return d.toISOString().slice(0, 10);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function inRange(dateStr: string, from: string, to: string): boolean {
  const t = new Date(dateStr).getTime();
  const fromT = from ? new Date(`${from}T00:00:00`).getTime() : Number.NEGATIVE_INFINITY;
  const toT = to ? new Date(`${to}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY;
  return t >= fromT && t <= toT;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function Reports() {
  const [tab, setTab] = useState<Tab>('pnl');
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-foreground">التقارير المالية</h1>
        <p className="text-sm text-muted-foreground">مشتقة من قيود دفتر اليومية (القيد التلقائي + اليدوي)</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-2">
          {(
            [
              { key: 'pnl', label: 'قائمة الدخل' },
              { key: 'balance', label: 'الميزانية العمومية' },
            ] as { key: Tab; label: string }[]
          ).map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                tab === t.key
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="ms-auto flex items-end gap-2">
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">من تاريخ</label>
            <Input type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">إلى تاريخ</label>
            <Input type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
      </div>

      <div className={tab === 'pnl' ? '' : 'hidden'}>
        <ProfitLoss from={from} to={to} />
      </div>
      <div className={tab === 'balance' ? '' : 'hidden'}>
        <BalanceSheet from={from} to={to} />
      </div>
    </div>
  );
}

function ProfitLoss({ from, to }: { from: string; to: string }) {
  const accountsQ = useQuery({ queryKey: ['accounts'], queryFn: () => listAccounts(true) });
  const linesQ = useQuery({ queryKey: ['journal-lines'], queryFn: listJournalLines });

  const data = useMemo(() => {
    if (!accountsQ.data || linesQ.data === undefined) return null;
    const byAccount = new Map<string, { account: AccountRow; debit: number; credit: number }>();
    for (const line of linesQ.data) {
      if (!line.entry || !inRange(line.entry.date, from, to)) continue;
      const acc = accountsQ.data.find((a) => a.id === line.account_id);
      if (!acc || (acc.type !== 'income' && acc.type !== 'expense')) continue;
      const row = byAccount.get(line.account_id) ?? { account: acc, debit: 0, credit: 0 };
      row.debit += line.debit;
      row.credit += line.credit;
      byAccount.set(line.account_id, row);
    }
    const income = Array.from(byAccount.values())
      .filter((r) => r.account.type === 'income')
      .map((r) => ({ account: r.account, amount: round2(r.credit - r.debit) }))
      .filter((r) => Math.abs(r.amount) > 0)
      .sort((a, b) => b.amount - a.amount);
    const expense = Array.from(byAccount.values())
      .filter((r) => r.account.type === 'expense')
      .map((r) => ({ account: r.account, amount: round2(r.debit - r.credit) }))
      .filter((r) => Math.abs(r.amount) > 0)
      .sort((a, b) => b.amount - a.amount);
    const totalIncome = round2(income.reduce((s, r) => s + r.amount, 0));
    const totalExpense = round2(expense.reduce((s, r) => s + r.amount, 0));
    return { income, expense, totalIncome, totalExpense, net: round2(totalIncome - totalExpense) };
  }, [accountsQ.data, linesQ.data, from, to]);

  if (accountsQ.isLoading || linesQ.isLoading) return <Spinner label="جارِ احتساب قائمة الدخل..." />;
  if (accountsQ.isError || linesQ.isError)
    return <ErrorBox message={linesQ.error instanceof Error ? linesQ.error.message : 'خطأ في جلب البيانات'} />;

  if (!data || (data.income.length === 0 && data.expense.length === 0)) {
    return <EmptyState>لا توجد حركة إيرادات أو مصروفات في الفترة المحددة.</EmptyState>;
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section>
        <SectionCard
          title="الإيرادات"
          badge="income"
          rows={data.income.map((r) => ({ code: r.account.code, name: r.account.name, value: r.amount }))}
          total={data.totalIncome}
        />
      </section>
      <section>
        <SectionCard
          title="المصروفات"
          badge="expense"
          rows={data.expense.map((r) => ({ code: r.account.code, name: r.account.name, value: r.amount }))}
          total={data.totalExpense}
        />
      </section>

      <Card className="p-4 lg:col-span-2">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">صافي الربح / الخسارة للفترة</span>
          <span
            className={`text-xl font-bold tabular-nums ${
              data.net >= 0 ? 'text-success' : 'text-destructive'
            }`}
          >
            {data.net >= 0 ? '' : '− '}
            {formatCurrency(Math.abs(data.net))}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          الفترة: من {from || 'البداية'} إلى {to || 'اليوم'}
        </p>
      </Card>
    </div>
  );
}

function BalanceSheet({ from, to }: { from: string; to: string }) {
  const accountsQ = useQuery({ queryKey: ['accounts'], queryFn: () => listAccounts(true) });
  const linesQ = useQuery({ queryKey: ['journal-lines'], queryFn: listJournalLines });

  const data = useMemo(() => {
    if (!accountsQ.data || linesQ.data === undefined) return null;
    const byAccount = new Map<string, { account: AccountRow; debit: number; credit: number }>();
    for (const line of linesQ.data) {
      if (!line.entry || !inRange(line.entry.date, from, to)) continue;
      const acc = accountsQ.data.find((a) => a.id === line.account_id);
      if (!acc || acc.type === 'income' || acc.type === 'expense') continue;
      const row = byAccount.get(line.account_id) ?? { account: acc, debit: 0, credit: 0 };
      row.debit += line.debit;
      row.credit += line.credit;
      byAccount.set(line.account_id, row);
    }
    const toRows = (type: AccountRow['type']) =>
      Array.from(byAccount.values())
        .filter((r) => r.account.type === type)
        .map((r) => ({ account: r.account, value: round2(type === 'asset' ? r.debit - r.credit : r.credit - r.debit) }))
        .filter((r) => Math.abs(r.value) > 0)
        .sort((a, b) => b.value - a.value);
    const assets = toRows('asset');
    const liabilities = toRows('liability');
    const equity = toRows('equity');
    return {
      assets,
      liabilities,
      equity,
      totalAssets: round2(assets.reduce((s, r) => s + r.value, 0)),
      totalLiabilities: round2(liabilities.reduce((s, r) => s + r.value, 0)),
      totalEquity: round2(equity.reduce((s, r) => s + r.value, 0)),
      diff: 0,
    };
  }, [accountsQ.data, linesQ.data, from, to]);

  if (accountsQ.isLoading || linesQ.isLoading) return <Spinner label="جارِ احتساب الميزانية..." />;
  if (accountsQ.isError || linesQ.isError)
    return <ErrorBox message={linesQ.error instanceof Error ? linesQ.error.message : 'خطأ في جلب البيانات'} />;

  if (!data || (data.assets.length === 0 && data.liabilities.length === 0 && data.equity.length === 0)) {
    return <EmptyState>لا توجد بنود ميزانية في الفترة المحددة.</EmptyState>;
  }

  const sides =
    data.totalAssets === data.totalLiabilities + data.totalEquity
      ? 0
      : round2(data.totalAssets - (data.totalLiabilities + data.totalEquity));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard
          title="الأصول"
          badge="asset"
          rows={data.assets.map((r) => ({ code: r.account.code, name: r.account.name, value: r.value }))}
          total={data.totalAssets}
        />
        <SectionCard title="الخصوم" badge="liability" rows={data.liabilities.map((r) => ({ code: r.account.code, name: r.account.name, value: r.value }))} total={data.totalLiabilities} />
        <SectionCard title="حقوق الملكية" badge="equity" rows={data.equity.map((r) => ({ code: r.account.code, name: r.account.name, value: r.value }))} total={data.totalEquity} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-4 text-sm">
          <span className="text-muted-foreground">
            مجموع الأصول: <b className="text-foreground">{formatCurrency(data.totalAssets)}</b>
          </span>
          <span className="text-muted-foreground">
            مجموع الالتزامات والحقوق: <b className="text-foreground">{formatCurrency(data.totalLiabilities + data.totalEquity)}</b>
          </span>
        </div>
        {sides !== 0 && (
          <span className="text-xs text-muted-foreground">
            فرق التوازن ({formatCurrency(Math.abs(sides))}) يقابل الأرباح غير الموزعة/الأخطاء — يُرحَّل قيد تسوية يدوياً.
          </span>
        )}
        <span className="text-xs text-muted-foreground">اعتباراً من {formatDate(`${to || today()}T00:00:00`)}</span>
      </div>
    </div>
  );
}

function SectionCard({
  title,
  badge,
  rows,
  total,
}: {
  title: string;
  badge: AccountRow['type'];
  rows: { code: string; name: string; value: number }[];
  total: number;
}) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TYPE_BADGE[badge]}`}>{title}</div>
        <Badge tone="default">{ACCOUNT_TYPE_LABELS[badge]}</Badge>
      </div>
      {rows.length === 0 ? (
        <EmptyState>لا توجد عناصر.</EmptyState>
      ) : (
        <div className="space-y-1">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center justify-between rounded-md px-2 py-1 text-sm hover:bg-accent">
              <div>
                <span className="font-mono text-xs text-muted-foreground">{r.code}</span>{' '}
                <span className="text-foreground">{r.name}</span>
              </div>
              <span className="tabular-nums font-medium text-foreground">{formatCurrency(r.value)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
        <span className="text-sm text-muted-foreground">الإجمالي</span>
        <span className="font-bold tabular-nums text-foreground">{formatCurrency(total)}</span>
      </div>
    </Card>
  );
}