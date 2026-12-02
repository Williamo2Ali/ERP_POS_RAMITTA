import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { X } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, ErrorBox, Input } from '@/components/ui/ui';
import { useResizableModal } from '@/hooks/useResizableModal';
import TextSelect from '@/components/Custom/TextSelect';
import TextSearchCategories from '@/components/Custom/TextSearchCategories';
import ModalCategoriesSelect from './ModalCategoriesSelect';
import { createCategory, nextCategoryCode, nextRootCategoryCode, updateCategory } from '@/services/categoriesService';
import type { Database } from '@/types/database.types';
import { localScopeKey } from '@/lib/localScope';

type CategoryRow = Database['public']['Tables']['categories']['Row'];

const POS_STORAGE_KEY = 'category-card-pos';
const PANEL_MARGIN = 4;

// بطاقة التصنيفات — محرر هذا القسم بنفس قالب بطاقة الوحدة (بلا تبويبات).
export default function CategoryCard({
  category,
  parentCategories,
  onClose,
}: {
  category: CategoryRow | null;
  parentCategories: { id: string; name: string; parent_id: string | null; code?: string | null }[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const editing = category;
  const [name, setName] = useState(editing?.name ?? '');
  const [parentId, setParentId] = useState(editing?.parent_id ?? '');
  const [code, setCode] = useState(editing?.code ?? '');
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parentDisplay = (() => {
    if (!parentId) return '';
    const p = parentCategories.find((x) => x.id === parentId);
    if (!p) return '';
    return p.code ? `${p.code} — ${p.name}` : p.name;
  })();

  // اقتراح تلقائي للرمز عند اختيار الأب (مثل شجرة الحسابات) — للتصنيف الجديد فقط
  useEffect(() => {
    if (editing) return;
    let active = true;
    (async () => {
      try {
        const next = parentId ? await nextCategoryCode(parentId) : await nextRootCategoryCode();
        if (active) setCode(next);
      } catch {
        // يبقى الإدخال اليدوي متاحاً عند تعذر التوليد
      }
    })();
    return () => {
      active = false;
    };
  }, [parentId, editing]);

  const { size, handleProps } = useResizableModal(
    'category-card-size',
    { width: 560, height: 480 },
    { width: 480, height: 380 }
  );

  const mutation = useMutation({
    mutationFn: async () => {
      if (editing) {
        await updateCategory(editing.id, name.trim(), parentId || null, isActive);
      } else {
        await createCategory(name.trim(), parentId || null, code.trim() || undefined);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categories'] });
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'خطأ في الحفظ'),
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
            <h2 className="truncate text-base font-bold text-foreground">بطاقة تصنيف</h2>
            {category && category.is_active && <Badge tone="success">نشط</Badge>}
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
          <form id="category-card-form" onSubmit={handleSubmit} className="space-y-5">
            <Card className="p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label>اسم التصنيف *</Label>
                  <Input required value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <Label>رمز التصنيف *</Label>
                  <Input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    dir="ltr"
                    readOnly={!!editing}
                    placeholder="يُولَّد تلقائياً من التصنيف الأب"
                  />
                  {!editing && (
                    <p className="mt-1 text-xs text-muted-foreground">يُقترح تلقائياً (رمز الأب + التسلسل) ويمكن تعديله</p>
                  )}
                </div>
                <div>
                  <Label>التصنيف الأب</Label>
                  <TextSearchCategories
                    value={parentDisplay}
                    hasValue={!!parentId}
                    onPick={() => setPickerOpen(true)}
                    onClear={() => setParentId('')}
                    placeholder="— بدون (تصنيف رئيسي) —"
                    typingDisabled
                  />
                </div>
                <div>
                  <Label>الحالة</Label>
                  <TextSelect
                    value={isActive ? 'active' : 'inactive'}
                    items={[
                      { id: 'active', content: 'نشط' },
                      { id: 'inactive', content: 'معطل' },
                    ]}
                    onItemChanged={(item) => setIsActive(item.id === 'active')}
                  />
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
          <Button
            type="submit"
            form="category-card-form"
            disabled={mutation.isPending || !name.trim() || (!editing && !code.trim())}
          >
            {mutation.isPending ? 'جارِ الحفظ...' : category ? 'حفظ التعديلات' : 'حفظ البيانات'}
          </Button>
        </footer>
      </div>

      <ModalCategoriesSelect
        open={pickerOpen}
        initialQuery={parentDisplay}
        onConfirm={(c) => {
          setParentId(c.id);
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <label className="mb-1 block text-sm font-medium text-foreground">{children}</label>;
}
