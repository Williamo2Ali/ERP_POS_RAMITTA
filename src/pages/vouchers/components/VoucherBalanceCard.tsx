import { formatCurrency } from '@/lib/formatters';

interface VoucherBalanceCardProps {
  debitTotal: number;
  creditTotal: number;
  hasAmounts: boolean;
  balanced: boolean;
  balanceDiff: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// بطاقة التوازن: مجموعا المدين والدائن مع نص الحالة، تُعرض مثبّتة أسفل جدول القيد.
export function VoucherBalanceCard({
  debitTotal,
  creditTotal,
  hasAmounts,
  balanced,
  balanceDiff,
}: VoucherBalanceCardProps) {
  const diff = round2(balanceDiff);
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 transition-colors ${
        !hasAmounts
          ? 'border-border bg-muted'
          : balanced
            ? 'border-emerald-500/60 bg-emerald-50'
            : 'border-rose-500/60 bg-rose-50'
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <span className="text-muted-foreground">مجموع المدين</span>
        <span className="text-lg font-bold tabular-nums text-foreground">{formatCurrency(round2(debitTotal))}</span>
        <span className="text-muted-foreground">مجموع الدائن</span>
        <span className="text-lg font-bold tabular-nums text-foreground">{formatCurrency(round2(creditTotal))}</span>
      </div>
      {hasAmounts &&
        (balanced ? (
          <span className="text-sm font-semibold text-emerald-600">✓ القيد متوازن</span>
        ) : (
          <span className="text-sm font-semibold text-rose-600">
            غير متوازن — الفرق {formatCurrency(Math.abs(diff))}
          </span>
        ))}
    </div>
  );
}