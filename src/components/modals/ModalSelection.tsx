import { useEffect, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { Button, Input } from '@/components/ui/ui';
import { useResizableModal } from '@/hooks/useResizableModal';

export type SelectorMode = 'single' | 'multi';

export type SelectorColumn<T> = {
  key: string;
  label: string;
  className?: string;
  render: (item: T) => React.ReactNode;
  ltr?: boolean;
};

export type ModalSelectionProps<T> = {
  open: boolean;
  onClose: () => void;
  title: string;
  items?: T[];
  fetchItems?: (term: string) => Promise<T[]>;
  getItemId: (item: T) => string;
  columns: SelectorColumn<T>[];
  searchable?: boolean;
  searchPlaceholder?: string;
  initialQuery?: string;
  mode: SelectorMode;
  selectedItems?: T[];
  onConfirm: (selected: T | T[]) => void;
  confirmLabel?: string;
  closeLabel?: string;
  resizeKey?: string;
};

export default function ModalSelection<T>({
  open,
  onClose,
  title,
  items,
  fetchItems,
  getItemId,
  columns,
  searchable = true,
  searchPlaceholder = '...',
  initialQuery = '',
  mode,
  selectedItems = [],
  onConfirm,
  confirmLabel = 'موافق',
  closeLabel = 'إغلاق',
  resizeKey,
}: ModalSelectionProps<T>) {
  const [term, setTerm] = useState(initialQuery);
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { size, handleProps } = useResizableModal(
    resizeKey ?? 'modal-selection-size',
    { width: 580, height: 520 },
    { width: 420, height: 320 }
  );

  useEffect(() => {
    if (!open) return;
    setTerm(initialQuery);
    setSelectedIds(new Set(selectedItems.map(getItemId)));
    setRows([]);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;

    if (items) {
      const q = term.trim().toLowerCase();
      if (!q) {
        setRows(items);
      } else {
        setRows(
          items.filter((row) =>
            columns.some((col) => {
              const r = col.render(row);
              if (typeof r === 'string') return r.toLowerCase().includes(q);
              if (typeof r === 'number') return String(r).toLowerCase().includes(q);
              return false;
            })
          )
        );
      }
      return;
    }

    if (fetchItems) {
      setLoading(true);
      const timer = setTimeout(() => {
        fetchItems(term)
          .then(setRows)
          .catch(() => setRows([]))
          .finally(() => setLoading(false));
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [open, term, items, fetchItems]); // eslint-disable-line react-hooks/exhaustive-deps

  const isMulti = mode === 'multi';

  function toggle(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(isMulti ? prev : []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelectedIds((prev) => {
      if (prev.size === rows.length) return new Set<string>();
      return new Set(rows.map(getItemId));
    });
  }

  function handleDoubleClick(id: string) {
    if (isMulti) {
      toggle(id);
    } else {
      const row = rows.find((r) => getItemId(r) === id);
      if (row) {
        onConfirm(row);
        setSelectedIds(new Set());
      }
    }
  }

  function handleConfirm() {
    if (isMulti) {
      const selected = rows.filter((r) => selectedIds.has(getItemId(r)));
      onConfirm(selected);
    } else {
      const selected = rows.find((r) => selectedIds.has(getItemId(r)));
      if (selected) onConfirm(selected);
    }
    setSelectedIds(new Set());
  }

  const allSelected = rows.length > 0 && selectedIds.size === rows.length;
  const someSelected = selectedIds.size > 0 && !allSelected;
  const count = selectedIds.size;

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex bg-black/40 p-4">
      <div
        dir="rtl"
        className="relative m-auto flex flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xl"
        style={{ width: size.width, height: size.height, maxWidth: '96vw', maxHeight: '92vh' }}
      >
        <div {...handleProps} />

        {/* Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-3">
            {isMulti && (
              <button
                type="button"
                onClick={toggleAll}
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                title={allSelected ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
              >
                {allSelected ? (
                  <Check className="size-5 text-primary" />
                ) : someSelected ? (
                  <div className="flex size-5 items-center justify-center rounded border border-primary bg-primary/20">
                    <div className="size-2 rounded-sm bg-primary" />
                  </div>
                ) : (
                  <div className="size-5 rounded border border-border" />
                )}
              </button>
            )}
            <h2 className="text-sm font-bold text-foreground">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            aria-label="إغلاق"
          >
            &#x2715;
          </button>
        </header>

        {/* Search */}
        {searchable && (
          <div className="shrink-0 border-b border-border p-3">
            <div className="relative">
              <Input
                autoFocus
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder={searchPlaceholder}
                className="bg-card pl-10"
              />
              <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
            </div>
          </div>
        )}

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <p className="p-6 text-center text-sm text-muted-foreground">جارِ البحث...</p>
          ) : rows.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">لا توجد نتائج مطابقة</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-secondary text-muted-foreground">
                <tr className="text-xs">
                  <th className="w-10 p-2 text-center">
                    {isMulti && (
                      <input
                        type="checkbox"
                        checked={allSelected}
                        ref={(el) => { if (el) el.indeterminate = someSelected; }}
                        onChange={toggleAll}
                        aria-label="تحديد الكل"
                        className="size-4 cursor-pointer accent-primary"
                      />
                    )}
                  </th>
                  {columns.map((col) => (
                    <th key={col.key} className="border-l border-border p-2 text-right font-semibold">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const id = getItemId(row);
                  const selected = selectedIds.has(id);
                  return (
                    <tr
                      key={id}
                      onClick={() => toggle(id)}
                      onDoubleClick={() => handleDoubleClick(id)}
                      className={`border-b border-border transition-colors ${
                        selected ? 'cursor-pointer bg-primary/10' : 'cursor-pointer odd:bg-muted/30 hover:bg-accent/50'
                      }`}
                    >
                      <td className="border-t border-border p-2 text-center">
                        {isMulti ? (
                          <input
                            type="checkbox"
                            checked={selected}
                            readOnly
                            aria-label="تحديد"
                            className="size-4 cursor-pointer accent-primary"
                          />
                        ) : (
                          <input
                            type="radio"
                            checked={selected}
                            readOnly
                            aria-label="تحديد"
                            className="size-4 cursor-pointer accent-primary"
                          />
                        )}
                      </td>
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className="border-t border-l border-border p-2 text-right"
                          dir={col.ltr ? 'ltr' : undefined}
                        >
                          {col.render(row)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-4 py-3">
          <span className="text-xs text-muted-foreground">
            {count > 0
              ? isMulti
                ? `تم تحديد ${count} عنصر`
                : `تم تحديد عنصر واحد`
              : ''}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              {closeLabel}
            </Button>
            <Button
              onClick={handleConfirm}
              disabled={isMulti ? false : count === 0}
            >
              {confirmLabel}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}