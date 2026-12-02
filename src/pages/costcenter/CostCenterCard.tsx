import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { FileText, GitBranch, PanelRightClose, PanelRightOpen, X, type LucideIcon } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, ErrorBox, Input } from '@/components/ui/ui';
import TextSelect from '@/components/Custom/TextSelect';
import { useResizableModal } from '@/hooks/useResizableModal';
import { useToast } from '@/components/ui/Toasts';
import {
  createCostCenter,
  listCostCenters,
  nextCostCenterCode,
  updateCostCenter,
  type CostCenterRow,
  type NewCostCenterInput,
} from '@/services/costCenterService';
import { localScopeKey } from '@/lib/localScope';

type CostCenterCardTab = 'general' | 'structure';

const TABS: { id: CostCenterCardTab; label: string; title: string; subtitle: string; icon: LucideIcon }[] = [
  {
    id: 'general',
    label: 'البيانات',
    title: 'بيانات المركز',
    subtitle: 'الرمز والاسم والبيان',
    icon: FileText,
  },
  {
    id: 'structure',
    label: 'البنية',
    title: 'البنية والحالة',
    subtitle: 'المركز الأب والنوع والحالة',
    icon: GitBranch,
  },
];

const PANEL_MARGIN = 4;
const POS_STORAGE_KEY = 'cost-center-card-pos';

interface CostCenterCardProps {
  open: boolean;
  editing: CostCenterRow | null;
  parent?: CostCenterRow | null;
  onClose: () => void;
}

export default function CostCenterCard({ open, editing, parent, onClose }: CostCenterCardProps) {
  const qc = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState<CostCenterCardTab>('general');
  const [code, setCode] = useState(editing?.code ?? '');
  const [name, setName] = useState(editing?.name ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [parentId, setParentId] = useState<string>(editing?.parent_id ?? parent?.id ?? '');
  const [isGroup, setIsGroup] = useState(editing?.is_group ?? false);
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);
  const [suggesting, setSuggesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: centers = [] } = useQuery({
    queryKey: ['cost-centers'],
    queryFn: () => listCostCenters(true),
  });

  const { size, handleProps } = useResizableModal(
    'cost-center-card-size',
    { width: 640, height: 460 },
    { width: 540, height: 400 },
  );

  const hasChildren = editing ? centers.some((c) => c.parent_id === editing.id) : false;
  const blockedIds = useMemo(() => {
    if (!editing) return new Set<string>();
    const blocked = new Set<string>();
    const walk = (id: string) => {
      blocked.add(id);
      for (const c of centers) if (c.parent_id === id) walk(c.id);
    };
    walk(editing.id);
    return blocked;
  }, [centers, editing]);

  const suggestCode = useCallback(
    async (pId: string) => {
      if (editing) return;
      setSuggesting(true);
      try {
        const next = await nextCostCenterCode(pId || null);
        setCode(next);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذر توليد الكود المقترح');
      } finally {
        setSuggesting(false);
      }
    },
    [editing],
  );

  useEffect(() => {
    if (editing) return;
    if (parentId === '') suggestCode('');
    else if (parentId) suggestCode(parentId);
  }, [parentId, suggestCode, editing]);

  const mutation = useMutation({
    mutationFn: async () => {
      const base: NewCostCenterInput = {
        code: code.trim(),
        name: name.trim(),
        description: description.trim() || null,
        parent_id: parentId || null,
        is_group: isGroup,
      };
      if (editing) {
        await updateCostCenter(editing.id, { ...base, is_active: isActive });
      } else {
        await createCostCenter(base);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cost-centers'] });
      toast.success(editing ? 'تم تحديث مركز الكلفة' : 'تمت إضافة مركز الكلفة');
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'خطأ في حفظ المركز'),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!code.trim()) {
      setError('رمز المركز مطلوب');
      return;
    }
    if (!name.trim()) {
      setError('اسم المركز مطلوب');
      return;
    }
    mutation.mutate();
  }

  const canToggleGroup = editing ? !hasChildren : true;

  // --- Position & Drag ---
  const [pos, setPos] = useState(() => {
    try {
      const raw = localStorage.getItem(localScopeKey(POS_STORAGE_KEY));
      if (raw) {
        const p = JSON.parse(raw) as { left: number; top: number };
        if (typeof p.left === 'number' && typeof p.top === 'number') return p;
      }
    } catch {
      // تجاهل
    }
    return {
      left: Math.max(PANEL_MARGIN, Math.round((window.innerWidth - size.width) / 2)),
      top: Math.max(PANEL_MARGIN, Math.round((window.innerHeight - size.height) / 2)),
    };
  });
  const posRef = useRef(pos);
  posRef.current = pos;
  const headerDragRef = useRef<{ sx: number; sy: number; ol: number; ot: number } | null>(null);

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
      // تجاهل
    }
  }

  const [railOpen, setRailOpen] = useState(true);

  const parentItems = [
    { id: '', content: '— مراكز جذرية (بدون أب) —' },
    ...centers
      .filter((c) => !blockedIds.has(c.id))
      .map((c) => ({
        id: c.id,
        content: `${c.code} — ${c.name}`,
      })),
  ];

  if (!open) return null;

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

        {/* هيدر النافذة */}
        <header
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          className="flex h-14 shrink-0 cursor-move touch-none select-none items-center justify-between gap-3 border-b border-border bg-card px-4"
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setRailOpen((v) => !v)}
              className="shrink-0 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label={railOpen ? 'طي قائمة التبويبات' : 'إظهار قائمة التبويبات'}
              title={railOpen ? 'طي قائمة التبويبات' : 'إظهار قائمة التبويبات'}
            >
              {railOpen ? <PanelRightClose className="size-5" /> : <PanelRightOpen className="size-5" />}
            </button>
            <h2 className="truncate text-base font-bold text-foreground">
              {editing ? `مركز كلفة — ${code}` : parent ? 'مركز فرعي جديد' : 'مركز كلفة جديد'}
            </h2>
            {editing && (
              <>
                <Badge tone={editing.is_group ? 'default' : 'success'}>
                  {editing.is_group ? 'تجميعي' : 'حركة'}
                </Badge>
                {editing.is_active && <Badge tone="success">نشط</Badge>}
              </>
            )}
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

        <div className="flex min-h-0 flex-1">
          {/* اللائحة اليمنى للتبويبات */}
          {railOpen && (
            <aside className="flex w-48 shrink-0 flex-col overflow-hidden border-l border-border bg-secondary">
              <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-3" aria-label="تبويبات مركز الكلفة">
                <ul className="space-y-1.5">
                  {TABS.map((t) => {
                    const Icon = t.icon;
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => setTab(t.id)}
                          aria-current={tab === t.id}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-right text-sm font-semibold transition-colors ${
                            tab === t.id
                              ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
                              : 'text-muted-foreground hover:bg-card hover:text-foreground'
                          }`}
                        >
                          <Icon className="size-4 shrink-0" />
                          <span className="truncate">{t.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </aside>
          )}

          {/* المحتوى الرئيسي */}
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex items-center gap-2 border-b border-border px-5 py-3">
              <h3 className="text-sm font-bold text-foreground">
                {TABS.find((t) => t.id === tab)?.title}
              </h3>
              <span className="text-xs text-muted-foreground">
                {TABS.find((t) => t.id === tab)?.subtitle}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
              <div className="flex-1 space-y-4">
                {tab === 'general' && (
                  <div className="space-y-4">
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">
                        الرمز <span className="text-destructive">*</span>
                      </label>
                      <div className="flex gap-1.5">
                        <Input
                          required
                          value={code}
                          onChange={(e) => setCode(e.target.value)}
                          placeholder={suggesting ? 'جارِ التوليد...' : 'مثال: 01'}
                          dir="ltr"
                        />
                        {!editing && (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={suggesting}
                            onClick={() => suggestCode(parentId)}
                          >
                            {suggesting ? '...' : 'توليد'}
                          </Button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">
                        اسم المركز <span className="text-destructive">*</span>
                      </label>
                      <Input
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="مثال: فرع دمشق"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">البيان</label>
                      <Input
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="اختياري — بيان المركز"
                      />
                    </div>
                  </div>
                )}

                {tab === 'structure' && (
                  <div className="space-y-4">
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">المركز الأب</label>
                      <TextSelect
                        items={parentItems}
                        value={parentId}
                        onItemChanged={(item) => setParentId(item.id as string)}
                        placeholder="— مراكز جذرية (بدون أب) —"
                        disabled={Boolean(editing)}
                      />
                      <p className="mt-1 text-xs text-muted-foreground">
                        المركز الأب يُحدَّد عند الإضافة فقط.
                      </p>
                    </div>

                    <label className="flex items-center gap-2 text-sm text-foreground">
                      <input
                        type="checkbox"
                        checked={isGroup}
                        onChange={(e) => setIsGroup(e.target.checked)}
                        disabled={!canToggleGroup}
                        className="h-4 w-4 accent-primary"
                      />
                      مركز تجميعي (له مراكز فرعية وليس عليه حركات)
                      {editing && isGroup && hasChildren && (
                        <span className="text-xs text-muted-foreground">— ملغى: المركز عليه مراكز فرعية</span>
                      )}
                      {editing && !isGroup && hasChildren && (
                        <span className="text-xs text-muted-foreground">— لا يمكن التحويل لتجميعي ولديه مراكز فرعية</span>
                      )}
                    </label>

                    {editing && (
                      <label className="flex items-center gap-2 text-sm text-foreground">
                        <input
                          type="checkbox"
                          checked={isActive}
                          onChange={(e) => setIsActive(e.target.checked)}
                          className="h-4 w-4 accent-primary"
                        />
                        نشط
                      </label>
                    )}
                  </div>
                )}

                {error && <ErrorBox message={error} />}
              </div>

              {/* شريط الحفظ السفلي */}
              <div className="sticky bottom-0 flex shrink-0 justify-end gap-2 border-t border-border bg-background pt-4">
                <Button type="button" variant="outline" onClick={onClose}>
                  إلغاء
                </Button>
                <Button type="submit" disabled={mutation.isPending || !code.trim() || !name.trim()}>
                  {mutation.isPending ? 'جارِ الحفظ...' : 'حفظ'}
                </Button>
              </div>
            </form>
          </main>
        </div>
      </div>
    </div>
  );
}