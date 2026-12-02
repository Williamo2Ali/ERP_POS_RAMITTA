import { Trash2, Hash } from 'lucide-react';
import { Card, Badge } from '@/components/ui/ui';
import { formatCurrency, formatNumber } from '@/lib/formatters';
import type { CartLine } from '@/stores/cartStore';

interface PosInvoiceTableProps {
  lines: CartLine[];
  selectedKey: string | null;
  subtotal: number;
  discountTotal: number;
  total: number;
  itemCount: number;
  onSelect: (key: string | null) => void;
  onRemove: (key: string) => void;
  onSetQty: (key: string, qty: number) => void;
  onSetDiscount: (key: string, amount: number) => void;
  onOpenSerials: (key: string) => void;
}

export function PosInvoiceTable({
  lines,
  selectedKey,
  subtotal,
  discountTotal,
  total,
  itemCount,
  onSelect,
  onRemove,
  onSetQty,
  onSetDiscount,
  onOpenSerials,
}: PosInvoiceTableProps) {
  return (
    <Card id="tablecard" className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-muted/40 px-4 py-2">
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">الإجمالي الصافي</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-muted-foreground">
            {itemCount} صنف · جزئي {formatCurrency(subtotal)}
          </span>
          {discountTotal > 0 && (
            <Badge tone="danger">خصم {formatCurrency(discountTotal)}</Badge>
          )}
          <span className="text-3xl font-bold tabular-nums text-primary">{formatCurrency(total)}</span>
        </div>
      </div>

      {lines.length === 0 ? (
        <div className="flex shrink-0 items-center justify-center py-3 text-sm text-muted-foreground">
          السلة فارغة — أضف منتجات من الشاشة.
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-right text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-3 py-2 font-medium">المادة</th>
                <th className="w-32 px-2 py-2 font-medium">الكمية</th>
                <th className="w-24 px-2 py-2 font-medium">الإفرادي</th>
                <th className="w-24 px-2 py-2 font-medium">الخصم</th>
                <th className="w-28 px-2 py-2 font-medium">الإجمالي</th>
                <th className="w-12 px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const lineTotal = l.quantity * l.unit_price - l.discount_amount;
                const selected = l.key === selectedKey;
                return (
                  <tr
                    key={l.key}
                    onClick={() => onSelect(selected ? null : l.key)}
                    className={`cursor-pointer border-b border-border/50 transition-colors ${
                      selected ? 'bg-muted' : 'hover:bg-muted/50'
                    }`}
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-foreground">
                        {l.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {l.unit_name ?? ''}
                        {l.barcode ? ` · ${l.barcode}` : ''}
                      </div>
                      {l.has_serial_number
                        ? (() => {
                            const req = Math.max(1, Math.round(l.quantity * (l.factor || 1)));
                            const done = l.serials.length;
                            const complete = done === req;
                            const required = l.require_serial_out;
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenSerials(l.key);
                                }}
                                className="mt-1 inline-flex items-center gap-1"
                                title="إدخال الأرقام التسلسلية"
                              >
                                {complete || !required ? (
                                  <Badge tone={complete ? 'success' : 'default'}>
                                    <Hash className="h-3 w-3" />
                                    {done}/{req}
                                  </Badge>
                                ) : (
                                  <Badge tone="warning">
                                    <Hash className="h-3 w-3" />
                                    مطلوب {done}/{req}
                                  </Badge>
                                )}
                              </button>
                            );
                          })()
                        : null}
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetQty(l.key, l.quantity + 1);
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-foreground transition-colors hover:bg-muted"
                        >
                          +
                        </button>
                        <span className="w-8 text-center tabular-nums">{formatNumber(l.quantity)}</span>
                        <button
                          type="button"
                          disabled={l.quantity <= 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetQty(l.key, l.quantity - 1);
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          −
                        </button>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 tabular-nums">{formatCurrency(l.unit_price)}</td>
                    <td className="px-2 py-2.5">
                      <input
                        type="number"
                        min={0}
                        max={l.quantity * l.unit_price}
                        step={0.01}
                        value={l.discount_amount}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onSetDiscount(l.key, Math.min(parseFloat(e.target.value) || 0, l.quantity * l.unit_price))
                        }
                        className="h-7 w-20 rounded-md border border-input bg-card px-2 text-right text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
                      />
                    </td>
                    <td className="px-2 py-2.5 font-semibold tabular-nums">{formatCurrency(lineTotal)}</td>
                    <td className="px-2 py-2.5">
                      <button
                        type="button"
                        aria-label="إزالة المادة"
                        title="إزالة"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemove(l.key);
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}