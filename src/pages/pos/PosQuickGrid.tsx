import type { ReactNode, RefObject } from 'react';
import { ScanBarcode, Star } from 'lucide-react';
import { Card, Input, Spinner } from '@/components/ui/ui';
import { formatCurrency, formatNumber } from '@/lib/formatters';
import { salePrice } from './posUtils';
import type { ProductWithRelations } from '@/services/productsService';

interface PosQuickGridProps {
  barcodeRef: RefObject<HTMLInputElement>;
  barcode: string;
  onBarcodeChange: (value: string) => void;
  onScan: (term: string) => void;
  categoryId: string;
  compact: boolean;
  products: ProductWithRelations[];
  loading: boolean;
  stockMap: Record<string, number> | undefined;
  favoriteIds: string[];
  onToggleFavorite: (id: string) => void;
  onAdd: (p: ProductWithRelations, unitId?: string) => void;
  sidebar?: ReactNode;
}

export function PosQuickGrid({
  barcodeRef,
  barcode,
  onBarcodeChange,
  onScan,
  categoryId,
  compact,
  products,
  loading,
  stockMap,
  favoriteIds,
  onToggleFavorite,
  onAdd,
  sidebar,
}: PosQuickGridProps) {
  return (
    <Card id="productcard" className="flex min-h-0 flex-1 flex-row overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="grow-0 border-b border-border p-3">
        <div className="relative">
          <ScanBarcode className="absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={barcodeRef}
            dir="ltr"
            value={barcode}
            onChange={(e) => onBarcodeChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onScan(barcode);
            }}
            placeholder="مسح الباركود هنا أو أدخل الكود ثم Enter..."
            className="h-12 w-full border-primary/40 pr-10 text-center text-lg font-semibold tracking-widest focus:border-primary"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {loading ? (
          <Spinner label="جارِ تحميل الأصناف..." />
        ) : (
          <div className={`grid gap-3 ${compact ? 'grid-cols-2 xl:grid-cols-3' : 'grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'}`}>
            {products.map((p) => {
              const stock = stockMap ? (stockMap[p.id] ?? 0) : null;
              const outOfStock = stock !== null && stock <= 0;
              const isFav = favoriteIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => onAdd(p)}
                  className="group flex min-h-32 flex-col rounded-xl border border-border bg-background p-3 text-right transition-colors hover:border-primary-foreground/40 hover:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span
                    title={p.name}
                    className="truncate text-sm font-semibold text-foreground group-hover:text-primary-foreground"
                  >
                    {p.name}
                  </span>
                  {p.sku && (
                    <span className="mt-0.5 truncate text-xs text-muted-foreground group-hover:text-primary-foreground">
                      {p.sku}
                    </span>
                  )}
                  <span className="mt-2 text-base font-bold text-primary group-hover:text-primary-foreground">
                    {formatCurrency(salePrice(p))}
                  </span>

                  {p.product_units && p.product_units.filter((u) => u.is_active).length > 1 && (
                    <span
                      className="mt-2 flex flex-wrap gap-1"
                      onClick={(e) => e.stopPropagation()}
                      role="presentation"
                    >
                      {p.product_units
                        .filter((u) => u.is_active)
                        .map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            disabled={outOfStock}
                            onClick={() => onAdd(p, u.id)}
                            className="rounded-full border border-border px-2 py-0.5 text-[11px] text-foreground hover:border-primary hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50 group-hover:border-white/40 group-hover:text-white group-hover:bg-white/15"
                          >
                            {u.unit?.abbreviation ?? u.unit?.name} ×{formatNumber(u.factor)}
                          </button>
                        ))}
                    </span>
                  )}

                  <span className="mt-auto flex items-center justify-between gap-2 pt-2">
                    {stock !== null ? (
                      <span
                        className={`text-xs group-hover:text-primary-foreground ${
                          stock <= 0
                            ? 'text-destructive'
                            : stock <= (p.reorder_level || 0)
                              ? 'text-warning'
                              : 'text-muted-foreground'
                        }`}
                      >
                        المخزون: {formatNumber(stock)}
                      </span>
                    ) : (
                      <span />
                    )}
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={isFav ? 'إزالة من التخصيص' : 'إضافة للتخصيص'}
                      title={isFav ? 'إزالة من التخصيص' : 'إضافة للتخصيص'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(p.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          onToggleFavorite(p.id);
                        }
                      }}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        isFav
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground group-hover:border-white/40 group-hover:bg-white/15 group-hover:text-white'
                      }`}
                    >
                      <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                    </span>
                  </span>
                </button>
              );
            })}
            {products.length === 0 && (
              <p className="col-span-full py-10 text-center text-sm text-muted-foreground">
                {categoryId === ''
                  ? 'لا توجد مواد في التخصيص — اضغط النجمة على أي مادة لإضافتها إلى التخصيص.'
                  : 'لا توجد منتجات مطابقة.'}
              </p>
            )}
          </div>
        )}
      </div>
      </div>
      {sidebar}
    </Card>
  );
}