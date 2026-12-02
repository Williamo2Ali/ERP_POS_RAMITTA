import { Badge, Card } from '@/components/ui/ui';
import { formatCurrency } from '@/lib/formatters';
import type { JournalTotals } from '@/services/accountingService';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// شريط المجاميع والتوازن — يخص الفترة المفلترة كاملة (كل الصفحات) من RPC المجاميع.
// القيم في المدين/الدائن تُعرض دائماً بقدارها المطلق (لا «مدين/دائن سالب»).
interface JournalTotalsBarProps {
  totals: JournalTotals;
  loading?: boolean;
}

export function JournalTotalsBar({ totals, loading }: JournalTotalsBarProps) {
  const debit = Math.abs(round2(totals.total_debit));
  const credit = Math.abs(round2(totals.total_credit));
  const diff = Math.abs(round2(totals.diff));
  const balanced = diff === 0 && totals.entry_count > 0;
  const count = totals.entry_count;
  const countLabel =
    count === 0
      ? 'لا قيود'
      : count === 1
        ? 'قيد واحد'
        : count === 2
          ? 'قيدان'
          : count <= 10
            ? `${count} قيود`
            : `${count} قيد`;

  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="text-sm text-muted-foreground">
        {loading ? (
          'جارِ حساب مجاميع الفترة...'
        ) : (
          <span className="font-semibold text-foreground">{countLabel}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <div>
          إجمالي المدين{' '}
          <span className="font-semibold tabular-nums text-foreground">{formatCurrency(debit)}</span>
        </div>
        <div>
          إجمالي الدائن{' '}
          <span className="font-semibold tabular-nums text-foreground">{formatCurrency(credit)}</span>
        </div>
        <div>
          {balanced ? (
            <Badge tone="success">متوازن</Badge>
          ) : totals.entry_count > 0 ? (
            <Badge tone="danger">غير متوازن — الفرق {formatCurrency(diff)}</Badge>
          ) : (
            <Badge>بلا قيود</Badge>
          )}
        </div>
      </div>
    </Card>
  );
}