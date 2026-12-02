import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { X } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, ErrorBox, Input } from '@/components/ui/ui';
import { useToast } from '@/components/ui/Toasts';
import { useResizableModal } from '@/hooks/useResizableModal';
import { createUnit, updateUnit } from '@/services/unitsService';
import type { Database } from '@/types/database.types';
import { localScopeKey } from '@/lib/localScope';

type UnitRow = Database['public']['Tables']['units']['Row'];

const POS_STORAGE_KEY = 'unit-card-pos';
const PANEL_MARGIN = 4;

// بطاقة الوحدة — محرر الوحدات بنفس قالب بطاقة المادة (بلا تبويبات).
export default function FormUnitCard({ unit, onClose }: { unit: UnitRow | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(unit?.name ?? '');
  const [abbreviation, setAbbreviation] = useState(unit?.abbreviation ?? '');
  const [description, setDescription] = useState(unit?.description ?? '');
  const [isActive, setIsActive] = useState(unit?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);

  const { size, handleProps } = useResizableModal(
    'unit-card-size',
    { width: 560, height: 440 },
    { width: 480, height: 360 }
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const abbr = abbreviation.trim();
      if (unit) {
        await updateUnit(unit.id, {
          name: name.trim(),
          abbreviation: abbr,
          description,
          isActive,
        });
      } else {
        await createUnit(name.trim(), abbr, description);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['units'] });
      toast.success(unit ? 'تم حفظ تعديلات الوحدة' : 'تمت إضافة الوحدة');
      onClose();
    },
    onError: (err) => {
      const raw = err instanceof Error ? err.message : 'خطأ في الحفظ';
      if (raw.includes('units_business_name_uq') || raw.includes('duplicate key value')) {
        // اسم مكرر: توست احترافي بدل النص الخام الأحمر
        setError(null);
        toast.error(`اسم الوحدة «${name.trim()}» موجود مسبقاً`);
        return;
      }
      setError(raw);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  }

  const [pos, setPos] = useState(() => {
    try {
      const raw = localStorage.getItem(localScopeKey(POS_STORAGE_KEY));
      if (raw) {
        const p = JSON.parse(raw) as { left: number; top: number };
        if (typeof p.left === 'number' && typeof p.top === 'number') return p;
      }
    } catch {
      // تجاهل قيمة محفوظة تالفة
    }
    return {
      left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - size.width) / 2)),
      top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - size.height) / 2)),
    };
  });
  const posRef = useRef(pos);
  posRef.current = pos;
  const headerDragRef = useRef<{ sx: number; sy: number; ol: number; ot: number } | null>(null);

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

  function onHeaderPointerDown(e: ReactPointerEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest('button')) return;
    headerDragRef.current = { sx: e.clientX, sy: e.clientY, ol: posRef.current.left, ot: posRef.current.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onHeaderPointerMove(e: ReactPointerEvent<HTMLElement>) {
    const drag = headerDragRef.current;
    if (!drag) return;
    const maxLeft = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
    const maxTop = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
    const left = Math.min(Math.max(drag.ol + (e.clientX - drag.sx), PANEL_MARGIN), maxLeft);
    const top = Math.min(Math.max(drag.ot + (e.clientY - drag.sy), PANEL_MARGIN), maxTop);
    setPos({ left, top });
  }

  function onHeaderPointerUp() {
    if (!headerDragRef.current) return;
    headerDragRef.current = null;
    try {
      localStorage.setItem(localScopeKey(POS_STORAGE_KEY), JSON.stringify(posRef.current));
    } catch {
      // تجاهل فشل الحفظ
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40">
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
      >
        <div {...handleProps} />

        {/* هيدر البطاقة — قابل للسحب من أي مكان فيه ما عدا الأزرار */}
        <header
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          className="flex h-14 shrink-0 cursor-move touch-none select-none items-center justify-between gap-3 border-b border-border bg-card px-4"
        >
          <div className="flex min-w-0 items-center gap-3">
            <h2 className="truncate text-base font-bold text-foreground">بطاقة وحدة</h2>
            {unit && unit.is_active && <Badge tone="success">نشطة</Badge>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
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
        <div className="min-h-0 flex-1 overflow-y-auto bg-background p-5">
          <form id="unit-card-form" onSubmit={handleSubmit} className="space-y-5">
            <Card className="p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label>اسم الوحدة *</Label>
                  <Input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="مثال: كرتونة"
                  />
                </div>
                <div>
                  <Label>الرمز / الاختصار (اختياري)</Label>
                  <Input
                    value={abbreviation}
                    onChange={(e) => setAbbreviation(e.target.value)}
                    placeholder="مثال: Ctn"
                    dir="ltr"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    يظهر في الفواتير والتقارير بجانب الكميات — ويمكن كتابة أي رمز تريده
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <Label>الوصف (اختياري)</Label>
                  <Input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="مثال: وحدة مفردة للعدد، صندوق كرتوني كبير..."
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label>الحالة</Label>
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    {isActive ? 'نشطة' : 'متوقفة'}
                  </label>
                </div>
              </div>
            </Card>
          </form>
        </div>

        {error && (
          <div className="shrink-0 border-t border-border px-4 py-2">
            <ErrorBox message={error} />
          </div>
        )}

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-card px-4 py-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" form="unit-card-form" disabled={mutation.isPending || !name.trim()}>
            {mutation.isPending ? 'جارِ الحفظ...' : unit ? 'حفظ التعديلات' : 'حفظ البيانات'}
          </Button>
        </footer>
      </div>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <label className="mb-1 block text-sm font-medium text-foreground">{children}</label>;
}
