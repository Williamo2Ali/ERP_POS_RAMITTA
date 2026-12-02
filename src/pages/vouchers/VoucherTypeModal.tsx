import { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useResizableModal } from '@/hooks/useResizableModal';
import { useVoucherTypesStore } from '@/stores/voucherTypesStore';
import { resolveVoucherKind } from './components/voucherKinds';
import type { VoucherKindConfig } from './components/voucherKinds';

const PANEL_MARGIN = 4;

type Props = {
  open: boolean;
  onSelect: (kind: VoucherKindConfig) => void;
  onClose: () => void;
};

// نافذة اختيار نوع السند — قابلة للتحجيم من الزاوية والسحب من الهيدر على نمط
// بقية مودالات القسم (تحجيم محفوظ في localStorage). قائمة الأنواع تأتي من
// الإعدادات (النظامية + المخصصة) وزر التحديث يعيد تحميلها.
export default function VoucherTypeModal({ open, onSelect, onClose }: Props) {
  const { size, handleProps } = useResizableModal(
    'voucher-type-modal-size',
    { width: 720, height: 520 },
    { width: 480, height: 360 }
  );
  const { getAll } = useVoucherTypesStore();
  const [types, setTypes] = useState<VoucherKindConfig[]>(() => getAll().map((t) => resolveVoucherKind(t.id)));

  const [pos, setPos] = useState(() => ({
    left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - 720) / 2)),
    top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - 520) / 2)),
  }));
  const posRef = useRef(pos);
  posRef.current = pos;
  const headerDragRef = useRef<{ sx: number; sy: number; ol: number; ot: number } | null>(null);

  // إعادة تحميل أنواع السندات من الإعدادات عند فتح النافذة وكل مرة يُضغط التحديث
  function reloadTypes() {
    setTypes(getAll().map((t) => resolveVoucherKind(t.id)));
  }

  useEffect(() => {
    if (open) {
      reloadTypes();
      setPos({
        left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - size.width) / 2)),
        top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - size.height) / 2)),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    setPos((p) => {
      const maxLeft = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
      const maxTop = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
      const left = Math.min(p.left, maxLeft);
      const top = Math.min(p.top, maxTop);
      if (left === p.left && top === p.top) return p;
      return { left, top };
    });
  }, [size.width, size.height]);

  function onHeaderPointerDown(e: React.PointerEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest('button')) return;
    headerDragRef.current = { sx: e.clientX, sy: e.clientY, ol: posRef.current.left, ot: posRef.current.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onHeaderPointerMove(e: React.PointerEvent<HTMLElement>) {
    const drag = headerDragRef.current;
    if (!drag) return;
    const maxLeft = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
    const maxTop = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
    const left = Math.min(Math.max(drag.ol + (e.clientX - drag.sx), PANEL_MARGIN), maxLeft);
    const top = Math.min(Math.max(drag.ot + (e.clientY - drag.sy), PANEL_MARGIN), maxTop);
    setPos({ left, top });
  }

  function onHeaderPointerUp() {
    headerDragRef.current = null;
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex bg-black/40" onClick={onClose}>
      <div
        dir="rtl"
        className="absolute flex flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xl"
        style={{
          left: pos.left,
          top: pos.top,
          width: size.width,
          height: size.height,
          maxWidth: `calc(100vw - ${PANEL_MARGIN * 2}px)`,
          maxHeight: `calc(100vh - ${PANEL_MARGIN * 2}px)`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div {...handleProps} />

        {/* هيدر قابل للسحب */}
        <header
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          className="flex h-12 shrink-0 cursor-move touch-none select-none items-center justify-between border-b border-border bg-card px-4"
        >
          <span className="text-sm font-bold text-foreground">اختيار نوع السند</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={reloadTypes}
              className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label="تحديث"
              title="تحديث"
            >
              <RefreshCw className="size-5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label="إغلاق"
              title="إغلاق"
            >
              <X className="size-5" />
            </button>
          </div>
        </header>

        {/* المحتوى */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {types.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">لا توجد أنواع سندات متاحة.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {types.map((kind) => {
                const Icon = kind.icon;
                return (
                  <button
                    key={kind.type}
                    type="button"
                    onClick={() => onSelect(kind)}
                    className="flex flex-col gap-2 rounded-xl border border-border p-4 text-start transition-colors hover:border-primary hover:bg-primary/5"
                  >
                    {/* الصف العلوي: الأيقونة في اليمين وعنوان السند إلى يسارها */}
                    <div className="flex items-center gap-3 w-full">
                      <span className="rounded-xl bg-slate-700 p-3">
                        <Icon className="h-7 w-7 text-white" />
                      </span>
                      <span className="text-md font-semibold text-foreground leading-tight">
                        {kind.title}
                      </span>
                    </div>

                    {/* الوصف والرمز في الأسفل */}
                    <div className="flex flex-col gap-1 pr-1">
                      <span className="text-xs text-muted-foreground line-clamp-2">
                        {kind.description} - {kind.numberPrefix}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}