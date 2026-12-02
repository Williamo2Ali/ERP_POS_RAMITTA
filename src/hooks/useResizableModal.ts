import { useRef, useState } from 'react';
import { localScopeKey } from '@/lib/localScope';

type Size = { width: number; height: number };

/**
 * تحجيم لوحة Modal بالحفظ في localStorage والعودة إليه في التشغيل التالي.
 * يعيد مقبض التحجيم (الزاوية) ودوال الأحداث، مع قيود الأدنى/الأقصى.
 */
export function useResizableModal(storageKey: string, defaults: Size, min: Size = { width: 400, height: 300 }) {
  const key = localScopeKey(storageKey);
  const [size, setSize] = useState<Size>(() => load());
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const dragRef = useRef<{ startX: number; startY: number; startW: number; startH: number } | null>(null);

  function load(): Size {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Size;
        if (typeof parsed.width === 'number' && typeof parsed.height === 'number') {
          return {
            width: Math.max(min.width, Math.min(parsed.width, window.innerWidth - 24)),
            height: Math.max(min.height, Math.min(parsed.height, window.innerHeight - 24)),
          };
        }
      }
    } catch {
      // تجاهل قيمة محفوظة تالفة
    }
    return defaults;
  }

  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startW: sizeRef.current.width,
      startH: sizeRef.current.height,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const width = Math.min(Math.max(drag.startW + (e.clientX - drag.startX), min.width), window.innerWidth - 24);
    const height = Math.min(Math.max(drag.startH + (e.clientY - drag.startY), min.height), window.innerHeight - 24);
    const next = { width, height };
    setSize(next);
    sizeRef.current = next;
  };

  const onPointerUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      localStorage.setItem(key, JSON.stringify(sizeRef.current));
    } catch {
      // تجاهل فشل الحفظ
    }
  };

  const handleProps: React.HTMLAttributes<HTMLDivElement> = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
    className:
      "absolute bottom-0 right-0 z-10 h-4 w-4 cursor-nwse-resize touch-none border-b-2 border-r-2 border-primary-400 opacity-40 hover:opacity-80",
    title: "اسحب لتغيير الحجم",
    "aria-hidden": true,
  };

  return { size, handleProps };
}