import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';

type Side = 'right' | 'left' | 'top' | 'bottom';

/**
 * تلميح أدوات يعتمد على hover/focus ويُرسم عبر Portal في `document.body`
 * (position: fixed) حتى لا يُقتصّ بأي `overflow` في حاوياته، ولا يتسبب في
 * شريط تمرير أفقي داخل الشريط الجانبي.
 *
 * الاستخدام:
 *   <Tooltip label="نقطة البيع"><button>...</button></Tooltip>
 */
export function Tooltip({ label, side = 'right', children }: { label: string; side?: Side; children: ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  // نُحدّث الموضع بعد كل فتح/إغلاق وكل تغيّر في التسمية/الجانب
  const layoutDeps = label + side;
  useEffect(() => {
    if (!open) return;
    setCoords(null);
    requestAnimationFrame(() => {
      const wrap = wrapRef.current;
      const tip = tipRef.current;
      if (!wrap || !tip) return;
      const wr = wrap.getBoundingClientRect();
      const tr = tip.getBoundingClientRect();
      const gap = 8;
      let top = wr.top + wr.height / 2 - tr.height / 2;
      let left: number;
      if (side === 'right') {
        left = wr.left - tr.width - gap;
      } else if (side === 'left') {
        left = wr.right + gap;
      } else if (side === 'top') {
        top = wr.top - tr.height - gap;
        left = wr.left + wr.width / 2 - tr.width / 2;
      } else {
        top = wr.bottom + gap;
        left = wr.left + wr.width / 2 - tr.width / 2;
      }
      setCoords({ top, left });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, layoutDeps]);

  return (
    <div
      ref={wrapRef}
      className="group relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            style={{ position: 'fixed', top: coords?.top ?? 0, left: coords?.left ?? 0 }}
            className={clsx(
              'pointer-events-none z-[999] whitespace-nowrap rounded-md bg-popover px-2 py-1 text-xs font-medium text-popover-foreground shadow-md ring-1 ring-border transition-opacity duration-150',
              coords ? 'opacity-100' : 'opacity-0'
            )}
          >
            {label}
          </div>,
          document.body
        )}
    </div>
  );
}