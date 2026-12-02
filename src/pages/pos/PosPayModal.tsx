import { Button, ErrorBox, Input, Modal } from '@/components/ui/ui';
import { formatCurrency } from '@/lib/formatters';
import type { PaymentMethodOption } from '@/stores/posSettingsStore';

interface PosPayModalProps {
  open: boolean;
  onClose: () => void;
  total: number;
  methods: PaymentMethodOption[];
  method: string;
  setMethod: (m: string) => void;
  amountReceived: string;
  setAmountReceived: (v: string) => void;
  change: number;
  isPending: boolean;
  error: string | null;
  onConfirm: () => void;
}

export function PosPayModal({
  open,
  onClose,
  total,
  methods,
  method,
  setMethod,
  amountReceived,
  setAmountReceived,
  change,
  isPending,
  error,
  onConfirm,
}: PosPayModalProps) {
  const received = parseFloat(amountReceived) || 0;
  const isCredit = method === 'credit';
  const roundedDiff = Math.round(received * 100) - Math.round(total * 100);
  const canConfirm = isCredit || (received > 0 && roundedDiff >= 0);

  return (
    <Modal open={open} onClose={onClose} title="إتمام الدفع">
      <div className="space-y-4">
        <div className="rounded-lg bg-secondary p-4 text-center">
          <div className="text-sm text-muted-foreground">الإجمالي المستحق</div>
          <div className="text-3xl font-bold text-foreground">{formatCurrency(total)}</div>
        </div>

        <div>
          <label className="mb-1 block text-sm text-muted-foreground">طريقة الدفع</label>
          <div className="grid grid-cols-2 gap-2">
            {methods.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMethod(m.id)}
                className={`h-11 rounded-lg border text-sm font-semibold transition-colors ${
                  method === m.id
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-foreground hover:bg-muted'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            يمكنك إدارة طرق الدفع (إضافة/إزالة) من الإعدادات.
          </p>
        </div>

        {!isCredit && (
          <div>
            <label className="mb-1 block text-sm text-muted-foreground">المبلغ المدفوع</label>
            <Input
              type="number"
              min={0}
              step={0.01}
              value={amountReceived}
              onChange={(e) => setAmountReceived(e.target.value)}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="outline" type="button" onClick={() => setAmountReceived(String(Number(total.toFixed(2))))}>
                المبلغ بالضبط
              </Button>
            </div>
            <div className="mt-3 flex justify-between text-sm">
              <span className="text-muted-foreground">الباقي</span>
              <span className={change < 0 ? 'font-bold text-destructive' : 'font-bold text-success'}>
                {change < 0 ? `ناقص ${formatCurrency(-change)}` : formatCurrency(change)}
              </span>
            </div>
          </div>
        )}

        {error && <ErrorBox message={error} />}

        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={isPending}>
            إلغاء
          </Button>
          <Button className="flex-1" disabled={isPending || !canConfirm} onClick={onConfirm}>
            {isPending ? 'جارِ التنفيذ...' : 'تأكيد البيع'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}