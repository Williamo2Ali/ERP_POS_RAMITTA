import { useEffect, useRef, useState } from 'react';
import { ArrowDownWideNarrow, Check } from 'lucide-react';

export type StatusFilterValue = 'all' | 'active' | 'inactive';

// زر فرز الحالة بقائمة منسدلة — مشترك بين الصفحات (المنتجات: عرض النشط/المعطل/الاثنين).
export function StatusFilterMenu({
  value,
  onChange,
  labels = { all: 'عرض الكل', active: 'عرض النشط', inactive: 'عرض المعطل' },
}: {
  value: StatusFilterValue;
  onChange: (v: StatusFilterValue) => void;
  labels?: { all: string; active: string; inactive: string };
}) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open ]);

  const options = (
    [
      ['active', labels.active],
      ['inactive', labels.inactive],
      ['all', labels.all],
    ] as const
  );

  const currentLabel =
    value === 'active' ? labels.active : value === 'inactive' ? labels.inactive : labels.all;

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`فرز حسب الحالة: ${currentLabel}`}
        title={`فرز حسب الحالة: ${currentLabel}`}
        className={`rounded-md p-2 transition-colors hover:bg-accent hover:text-accent-foreground ${
          value !== 'all' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground'
        }`}
      >
        <ArrowDownWideNarrow className="size-5" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 top-full z-40 mt-1 w-44 overflow-hidden rounded-lg border border-border bg-card py-1 shadow-xl"
        >
          {options.map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="menuitemradio"
              aria-checked={value === v}
              onClick={() => {
                onChange(v);
                setOpen(false);
              }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-right text-sm transition-colors hover:bg-accent hover:text-accent-foreground ${
                value === v ? 'font-semibold text-primary' : 'text-foreground'
              }`}
            >
              <span className="w-4 shrink-0">{value === v && <Check className="size-4" />}</span>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
