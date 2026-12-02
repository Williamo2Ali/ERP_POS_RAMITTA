import { useEffect, useRef, useState } from "react";
import { RotateCcw, RotateCw, X } from "lucide-react";
import ButtonGray from "@/components/Custom/ButtonGray";
import { useResizableModal } from "@/hooks/useResizableModal";

const SIZE_KEY = "modal-text-editor-size";
const DEFAULT_SIZE = { width: 640, height: 440 };
const MIN_SIZE = { width: 320, height: 240 };
const PANEL_MARGIN = 4;

type ModalTextEditorProps = {
  open: boolean;
  title?: string;
  initialValue?: string;
  /** وضع العرض فقط: يمنع تحرير النص ويخفي كل الأزرار (يبقى ✕ في الهيدر للإغلاق). الافتراضي = تحرير كامل */
  readOnly?: boolean;
  onClose: () => void;
  onSave: (value: string) => void;
};

export default function ModalTextEditor({
  open,
  title = "محرر النص",
  initialValue = "",
  readOnly = false,
  onClose,
  onSave,
}: ModalTextEditorProps) {
  const { size, handleProps } = useResizableModal(SIZE_KEY, DEFAULT_SIZE, MIN_SIZE);
  const [value, setValue] = useState(initialValue);
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);

  // موضع اللوحة (يُحرّك بالسحب من الهيدر) — تُوسّط عند كل فتح
  const [pos, setPos] = useState(() => ({
    left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - DEFAULT_SIZE.width) / 2)),
    top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - DEFAULT_SIZE.height) / 2)),
  }));
  const posRef = useRef(pos);
  posRef.current = pos;
  const headerDragRef = useRef<{ sx: number; sy: number; ol: number; ot: number } | null>(null);

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setPast([]);
      setFuture([]);
      setPos({
        left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - size.width) / 2)),
        top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - size.height) / 2)),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialValue]);

  // إبقاء اللوحة داخل الشاشة عند تغيير الحجم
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
    if ((e.target as HTMLElement).closest("button")) return;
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

  const handleChange = (next: string) => {
    if (next === value) return;
    setPast((p) => (p[p.length - 1] === value ? p : [...p, value]));
    setFuture([]);
    setValue(next);
  };

  const handleUndo = () => {
    const previous = past[past.length - 1];
    if (previous === undefined) return;
    setFuture((f) => [...f, value]);
    setValue(previous);
    setPast((p) => p.slice(0, -1));
  };

  const handleRedo = () => {
    const next = future[future.length - 1];
    if (next === undefined) return;
    setPast((p) => [...p, value]);
    setValue(next);
    setFuture((f) => f.slice(0, -1));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.ctrlKey && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) handleRedo();
      else handleUndo();
    } else if (event.ctrlKey && event.key.toLowerCase() === "y") {
      event.preventDefault();
      handleRedo();
    }
  };

  const handleSave = () => {
    onSave(value);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40">
      <div
        dir="rtl"
        className="absolute flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
        style={{
          left: pos.left,
          top: pos.top,
          width: size.width,
          height: size.height,
          maxWidth: `calc(100vw - ${PANEL_MARGIN * 2}px)`,
          maxHeight: `calc(100vh - ${PANEL_MARGIN * 2}px)`,
        }}
      >
        <div {...handleProps} />

        {/* هيدر قابل للسحب (تحريك اللوحة) + زر الإغلاق */}
        <header
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          className="flex h-12 shrink-0 cursor-move touch-none select-none items-center justify-between border-b border-border bg-card px-4"
        >
          <h2 className="text-sm font-bold text-foreground">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            aria-label="إغلاق"
            title="إغلاق"
          >
            <X className="size-5" />
          </button>
        </header>

        {/* المحتوى */}
        <div className="flex min-h-0 flex-1 flex-col p-4">
          <textarea
            autoFocus
            readOnly={readOnly}
            dir="auto"
            value={value}
            onChange={(event) => handleChange(event.target.value)}
            onKeyDown={readOnly ? undefined : handleKeyDown}
            className="min-h-0 flex-1 w-full resize-none rounded-md border border-border bg-field p-3 text-sm text-foreground outline-none focus:border-primary"
          />

          {/* أزرار التحرير/التأكيد — تُخفى كاملة في وضع العرض، ويبقى ✕ في الهيدر للإغلاق */}
          {!readOnly && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <div className="flex items-center gap-2">
                <ButtonGray
                  size="icon"
                  onClick={handleUndo}
                  disabled={past.length === 0}
                  aria-label="تراجع"
                  title="تراجع (Ctrl+Z)"
                >
                  <RotateCcw />
                </ButtonGray>
                <ButtonGray
                  size="icon"
                  onClick={handleRedo}
                  disabled={future.length === 0}
                  aria-label="إعادة"
                  title="إعادة (Ctrl+Y / Ctrl+Shift+Z)"
                >
                  <RotateCw />
                </ButtonGray>
              </div>
              <div className="flex items-center gap-2">
                <ButtonGray variant="normal" onClick={onClose}>
                  إلغاء
                </ButtonGray>
                <ButtonGray variant="confirm" onClick={handleSave}>
                  موافق
                </ButtonGray>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}