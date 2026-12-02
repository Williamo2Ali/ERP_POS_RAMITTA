import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Button, Input } from "@/components/ui/ui";
import { useResizableModal } from "@/hooks/useResizableModal";
import { searchSaleProducts, getBaseSalePrice, type ProductWithRelations } from "@/services/productsService";

type ModalProductsSelectProps = {
  open: boolean;
  query?: string;
  onClose: () => void;
  onConfirm: (products: ProductWithRelations[]) => void;
  /** تحديد عدة مواد (افتراضي) أو مادة واحدة */
  multiSelect?: boolean;
};

export default function ModalProductsSelect({
  open,
  query = "",
  onClose,
  onConfirm,
  multiSelect = true,
}: ModalProductsSelectProps) {
  const [term, setTerm] = useState(query);
  const [results, setResults] = useState<ProductWithRelations[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { size, handleProps } = useResizableModal("modal-products-size", { width: 680, height: 560 });

  useEffect(() => {
    if (!open) return;
    setTerm(query);
    setSelectedIds(new Set());
    setResults([]);
  }, [open, query]);

  useEffect(() => {
    if (!open) return;
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchSaleProducts(term)
        .then((rows) => setResults(rows))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [open, term]);

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else {
        if (!multiSelect) next.clear();
        next.add(id);
      }
      return next;
    });
  };

  const confirm = () => {
    const chosen = results.filter((product) => selectedIds.has(product.id));
    if (chosen.length > 0) onConfirm(chosen);
    setSelectedIds(new Set());
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex bg-black/40 p-4">
      <div
        dir="rtl"
        className="relative m-auto flex flex-col overflow-hidden rounded-lg border border-border bg-surface"
        style={{ width: size.width, height: size.height, maxWidth: "96vw", maxHeight: "92vh" }}
      >
        <div {...handleProps} />
        <div className="flex items-center justify-between border-b border-border bg-primary-100 px-4 py-2">
          <h2 className="text-sm font-bold text-primary-900">اختيار المواد</h2>
        </div>
        <div className="border-b border-border p-3">
          <div className="relative">
            <Input
              autoFocus
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="اسم المادة، الكود أو الباركود..."
              className="bg-field pl-10"
            />
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {searching ? (
            <p className="p-6 text-center text-sm text-muted-foreground">جارِ البحث...</p>
          ) : results.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">لا توجد نتائج مطابقة</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-primary-50 text-primary-800">
                <tr className="text-xs">
                  <th className="w-10 p-2 text-center">تحديد</th>
                  <th className="border-l border-border p-2 text-right">المادة</th>
                  <th className="border-l border-border p-2 text-center">الباركود</th>
                  <th className="border-l border-border p-2 text-center">الوحدة</th>
                  <th className="border-l border-border p-2 text-center">المخزون</th>
                  <th className="border-l border-border p-2 text-center">السعر</th>
                </tr>
              </thead>
              <tbody>
                {results.map((product) => {
                  const selected = selectedIds.has(product.id);
                  return (
                    <tr
                      key={product.id}
                      onClick={() => toggle(product.id)}
                      onDoubleClick={() => {
                        onConfirm([product]);
                        setSelectedIds(new Set());
                      }}
                      className={selected ? "cursor-pointer bg-primary-100" : "cursor-pointer odd:bg-muted/40"}
                    >
                      <td className="border-t border-border p-2 text-center">
                        <input type={multiSelect ? "checkbox" : "radio"} readOnly checked={selected} aria-label={`تحديد ${product.name}`} />
                      </td>
                      <td className="border-t border-l border-border p-2">{product.name}</td>
                      <td className="border-t border-l border-border p-2 text-center" dir="ltr">
                        {product.barcode || "—"}
                      </td>
                      <td className="border-t border-l border-border p-2 text-center">
                        {product.unit?.abbreviation || "—"}
                      </td>
                      <td className="border-t border-l border-border p-2 text-center" dir="ltr">
                        {product.total_stock}
                      </td>
                      <td className="border-t border-l border-border p-2 text-center" dir="ltr">
                        {getBaseSalePrice(product).toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-4 py-3">
          <span className="text-xs text-muted-foreground">
            {selectedIds.size > 0 ? (multiSelect ? `تم اختيار ${selectedIds.size} مادة` : "تم تحديد سجل واحد") : ""}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              إغلاق
            </Button>
            <Button onClick={confirm} disabled={selectedIds.size === 0}>
              موافق
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}