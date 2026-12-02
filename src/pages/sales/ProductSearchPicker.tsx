import { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '@/components/ui/ui';
import { getBaseSalePrice, listProducts, type ProductWithRelations } from '@/services/productsService';

interface Props {
  onPick: (product: ProductWithRelations) => void;
  disabled?: boolean;
}

export function ProductSearchPicker({ onPick, disabled = false }: Props) {
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ProductWithRelations[]>([]);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<number | null>(null);
  const searchBy = useMemo(() => term.trim(), [term]);

  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    if (!searchBy) {
      setRows([]);
      setOpen(false);
      return;
    }
    debounceRef.current = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await listProducts({ search: searchBy, categoryId: null, page: 1, pageSize: 8 });
        setRows(res.rows.filter((p) => p.is_active));
        setOpen(true);
      } catch {
        setRows([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [searchBy]);

  function pick(p: ProductWithRelations) {
    onPick(p);
    setTerm('');
    setRows([]);
    setOpen(false);
  }

  return (
    <div className="relative">
      <Input
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        onFocus={() => searchBy && setOpen(true)}
        placeholder="ابحث عن منتج بالاسم أو SKU أو الباركود..."
        disabled={disabled}
      />
      {open && (
        <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-md border border-border bg-card shadow-lg">
          {loading && <div className="p-3 text-sm text-muted-foreground">جارِ البحث...</div>}
          {!loading && rows.length === 0 && (
            <div className="p-3 text-sm text-muted-foreground">لا توجد نتائج</div>
          )}
          {rows.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => pick(p)}
              className="flex w-full items-center justify-between gap-3 border-b border-border/60 px-3 py-2 text-right last:border-0 hover:bg-accent"
            >
              <span className="truncate">
                <span className="font-medium text-foreground">{p.name}</span>
                {(p.sku || p.barcode) && (
                  <span className="ms-2 text-xs text-muted-foreground" dir="ltr">
                    {p.sku || p.barcode}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-sm text-muted-foreground">{getBaseSalePrice(p)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}