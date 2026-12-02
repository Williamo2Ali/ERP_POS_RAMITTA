import { Banknote, Calculator, CreditCard, Delete, Tag, Trash2, XCircle } from 'lucide-react';
import { Card } from '@/components/ui/ui';
import { formatNumber } from '@/lib/formatters';
import type { CartLine } from '@/stores/cartStore';

interface PosNumpadProps {
  selectedLine: CartLine | null;
  pendingQty: string;
  onDigit: (value: string) => void;
  onPendingQtyChange: (value: string) => void;
  onQuantity: () => void;
  onPrice: () => void;
  onRemoveSelected: () => void;
  onCancel: () => void;
  onCashQuick: () => void;
  onPay: () => void;
}

const DIGIT_ROWS = [
  ['7', '8', '9'],
  ['4', '5', '6'],
  ['1', '2', '3'],
  ['00', '0', '٫'],
];

const FUNC_KEYS: Array<{
  label: string;
  icon: typeof Calculator;
  tone: 'neutral' | 'danger' | 'cancel';
  fn: keyof Pick<PosNumpadProps, 'onQuantity' | 'onPrice' | 'onRemoveSelected' | 'onCancel'>;
}> = [
  { label: 'تعديل الكمية', icon: Calculator, tone: 'neutral', fn: 'onQuantity' },
  { label: 'تعديل السعر', icon: Tag, tone: 'neutral', fn: 'onPrice' },
  { label: 'حذف المادة', icon: Trash2, tone: 'danger', fn: 'onRemoveSelected' },
  { label: 'إلغاء الطلب', icon: XCircle, tone: 'cancel', fn: 'onCancel' },
];

const sanitizeNumberInput = (raw: string): string => {
  const clean = raw.replace(/[^\d.]/g, '');
  const dot = clean.indexOf('.');
  if (dot === -1) return clean;
  return clean.slice(0, dot + 1) + clean.slice(dot + 1).replace(/\./g, '');
};

export function PosNumpad({
  selectedLine,
  pendingQty,
  onDigit,
  onPendingQtyChange,
  onQuantity,
  onPrice,
  onRemoveSelected,
  onCancel,
  onCashQuick,
  onPay,
}: PosNumpadProps) {
  const handlers = { onQuantity, onPrice, onRemoveSelected, onCancel };

  return (
    <Card className="p-3">
      <div className="relative mb-2">
      <input
        dir="ltr"
        inputMode="decimal"
        value={pendingQty}
        onChange={(e) => onPendingQtyChange(sanitizeNumberInput(e.target.value))}
        placeholder={selectedLine ? formatNumber(selectedLine.quantity) : '0'}
        className="w-full rounded-lg border border-border bg-background py-2 pr-4 pl-10 text-right text-2xl font-bold tabular-nums text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-ring"
      />
      <button
        type="button"
        title="حذف آخر رقم"
        aria-label="حذف آخر رقم"
        onClick={() => onPendingQtyChange(pendingQty.slice(0, -1))}
        className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-primary hover:text-white"
      >
        <Delete className="h-5 w-5" />
      </button>
    </div>

      <div className="grid grid-cols-[repeat(3,3rem)_minmax(0,1fr)] gap-1.5">
        {DIGIT_ROWS.map((row, r) => {
          const func = FUNC_KEYS[r];
          const Icon = func.icon;
          return (
            <div key={r} className="contents">
              {row.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onDigit(d)}
                  className="flex h-10 items-center justify-center rounded-lg bg-secondary text-base font-bold text-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={handlers[func.fn]}
                className={`flex h-10 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-bold transition-colors ${
                  func.tone === 'danger'
                    ? 'bg-destructive text-white hover:bg-destructive/80'
                    : func.tone === 'cancel'
                      ? 'bg-warning text-white hover:bg-warning/80'
                      : 'bg-secondary text-foreground hover:bg-primary hover:text-primary-foreground'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{func.label}</span>
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex gap-1.5 border-t border-border pt-2">
        <button
          type="button"
          onClick={onCashQuick}
          className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <Banknote className="h-5 w-5" />
          دفع نقدي
        </button>
        <button
          type="button"
          onClick={onPay}
          className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <CreditCard className="h-5 w-5" />
          نافذة الدفع
        </button>
      </div>
    </Card>
  );
}