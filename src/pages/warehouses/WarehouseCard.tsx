import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { PanelRightClose, PanelRightOpen, UserCog, Warehouse, X, type LucideIcon } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, ErrorBox, Input } from '@/components/ui/ui';
import TextSelect from '@/components/Custom/TextSelect';
import { useResizableModal } from '@/hooks/useResizableModal';
import { useToast } from '@/components/ui/Toasts';
import {
  createWarehouse,
  listAllWarehouses,
  nextWarehouseCode,
  updateWarehouse,
  type WarehouseInput,
} from '@/services/warehousesService';
import type { Database } from '@/types/database.types';
import { localScopeKey } from '@/lib/localScope';

type WarehouseRow = Database['public']['Tables']['warehouses']['Row'];

type WarehouseCardTab = 'warehouse' | 'keeper';

const TABS: { id: WarehouseCardTab; label: string; title: string; subtitle: string; icon: LucideIcon }[] = [
  {
    id: 'warehouse',
    label: 'المستودع',
    title: 'بيانات المستودع',
    subtitle: 'الاسم والكود والعنوان والملاحظات',
    icon: Warehouse,
  },
  {
    id: 'keeper',
    label: 'أمين المستودع',
    title: 'معلومات أمين المستودع',
    subtitle: 'الاسم والهاتف والملاحظات',
    icon: UserCog,
  },
];

const PANEL_MARGIN = 4;
const POS_STORAGE_KEY = 'warehouse-card-pos';

interface WarehouseCardProps {
  open: boolean;
  editing: WarehouseRow | null;
  onClose: () => void;
}

export default function WarehouseCard({
  open,
  editing,
  onClose,
}: WarehouseCardProps) {
  const qc = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState<WarehouseCardTab>('warehouse');
  const [name, setName] = useState(editing?.name ?? '');
  const [code, setCode] = useState(editing?.code ?? '');
  const [address, setAddress] = useState(editing?.address ?? '');
  const [parentId, setParentId] = useState<string>(editing?.parent_warehouse_id ?? '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [keeperName, setKeeperName] = useState(editing?.keeper_name ?? '');
  const [keeperPhone, setKeeperPhone] = useState(editing?.keeper_phone ?? '');
  const [keeperNotes, setKeeperNotes] = useState(editing?.keeper_notes ?? '');
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);

  const { data: allWarehouses = [] } = useQuery({
    queryKey: ['warehouses-all'],
    queryFn: () => listAllWarehouses(),
  });

  const { data: suggestedCode } = useQuery({
    queryKey: ['next-warehouse-code', parentId || 'root'],
    queryFn: () => nextWarehouseCode(parentId || null),
    enabled: !editing,
  });

  // المستودعات الفرعية التابعة للأب نفسه (تُستثنى الحالية)
  const subWarehouses = parentId
    ? allWarehouses.filter((w) => w.parent_warehouse_id === parentId && w.id !== editing?.id)
    : [];
  // مرشحو الأب: المستودعات الرئيسية فقط (لا مستودع فرعي، ولا نفس المستودع)
  const parentOptions = [
    { id: '', content: '— بدون تبعية (مستودع رئيسي) —' },
    ...allWarehouses
      .filter((w) => w.is_main && w.id !== editing?.id)
      .sort((a, b) => (a.code ?? '').localeCompare(b.code ?? ''))
      .map((w) => ({
        id: w.id,
        content: w.code ? `${w.code} — ${w.name}` : w.name,
      })),
  ];

  useEffect(() => {
    if (!editing && suggestedCode) setCode(suggestedCode);
  }, [editing, suggestedCode]);

  const { size, handleProps } = useResizableModal(
    'warehouse-card-size',
    { width: 640, height: 480 },
    { width: 540, height: 400 },
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const input: WarehouseInput = {
        name: name.trim(),
        code: code.trim(),
        address: address.trim(),
        keeper_name: keeperName.trim(),
        keeper_phone: keeperPhone.trim(),
        keeper_notes: keeperNotes.trim(),
        parent_warehouse_id: parentId || null,
        notes: notes.trim(),
        is_active: isActive,
      };
      if (editing) {
        await updateWarehouse(editing.id, input);
      } else {
        await createWarehouse(input);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses-all'] });
      qc.invalidateQueries({ queryKey: ['warehouses-all-rows'] });
      qc.invalidateQueries({ queryKey: ['warehouses'] });
      toast.success(editing ? 'تم تحديث المستودع' : 'تم إنشاء المستودع');
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'خطأ في الحفظ'),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('اسم المستودع مطلوب');
      return;
    }
    mutation.mutate();
  }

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

  const parentName =
    parentId === ''
      ? ''
      : (allWarehouses.find((w) => w.id === parentId)?.name ?? '');

  useEffect(() => {
    setTab('warehouse');
    setError(null);
  }, [editing?.id]);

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
              {editing ? `مستودع — ${code || name}` : 'مستودع جديد'}
            </h2>
            {editing && (
              <>
                <Badge tone={editing.is_main ? 'warning' : 'default'}>
                  {editing.is_main ? 'مستودع رئيسي' : 'مستودع فرعي'}
                </Badge>
                {parentName !== '' && (
                  <Badge tone="default">تابع لـ {parentName}</Badge>
                )}
                <Badge tone={editing.is_active ? 'success' : 'default'}>
                  {editing.is_active ? 'نشط' : 'موقوف'}
                </Badge>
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
              <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-3" aria-label="تبويبات المستودع">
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

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                {tab === 'warehouse' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="mb-1 block text-sm font-medium text-foreground">
                          اسم المستودع <span className="text-destructive">*</span>
                        </label>
                        <Input
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="مثال: المستودع الرئيسي"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-sm font-medium text-foreground">الكود</label>
                        <Input
                          value={code}
                          onChange={(e) => setCode(e.target.value)}
                          placeholder="مثال: 01"
                          dir="ltr"
                        />
                        <p className="mt-1 text-xs text-muted-foreground">
                          {editing
                            ? 'الكود ترقيم تسلسلي — يمكن تعديله إن أردت.'
                            : 'كود تلقائي: 01 للمستودع الرئيسي، و 011 و 012 للمستودعات التابعة له.'}
                        </p>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">المستودع الأب</label>
                      <TextSelect
                        items={parentOptions}
                        value={parentId}
                        onItemChanged={(item) => setParentId(item.id as string)}
                        placeholder="— بدون تبعية (مستودع رئيسي) —"
                      />
                      <p className="mt-1 text-xs text-muted-foreground">
                        بدون أب = مستودع رئيسي. الاختيار يغيّر الكود التلقائي إلى 011/012/… ولا يمكن اختيار
                        مستودع فرعي كأب.
                      </p>
                    </div>
                    <div>
                      <div className="mb-1 text-sm font-medium text-foreground">
                        مستودعات تحت نفس الأب{parentId ? ` (${subWarehouses.length})` : ''}
                      </div>
                      {!parentId ? (
                        <p className="text-sm text-muted-foreground">
                          هذا مستودع رئيسي — اختر له أباً أعلاه لعرض المستودعات الفرعية الشقيقة.
                        </p>
                      ) : subWarehouses.length === 0 ? (
                        <p className="text-sm text-muted-foreground">لا توجد مستودعات أخرى تحت هذا الأب.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {subWarehouses.map((w) => (
                            <li
                              key={w.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm"
                            >
                              <span className="truncate font-semibold text-foreground">{w.name}</span>
                              {w.code && (
                                <span className="shrink-0 font-mono text-xs text-muted-foreground" dir="ltr">
                                  {w.code}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">العنوان</label>
                      <Input
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="المدينة، المنطقة، الشارع..."
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">ملاحظات المستودع</label>
                      <Input
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="اختياري — ساعات العمل، نوع البضائع..."
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                      <label className="flex items-center gap-2 text-sm text-foreground">
                        <input
                          type="checkbox"
                          checked={isActive}
                          onChange={(e) => setIsActive(e.target.checked)}
                          className="h-4 w-4 accent-primary"
                        />
                        المستودع نشط
                      </label>
                    </div>
                  </div>
                )}

                {tab === 'keeper' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="mb-1 block text-sm font-medium text-foreground">أمين المستودع</label>
                        <Input
                          value={keeperName}
                          onChange={(e) => setKeeperName(e.target.value)}
                          placeholder="اسم المسؤول عن المستودع"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-sm font-medium text-foreground">هاتف الأمين</label>
                        <Input
                          value={keeperPhone}
                          onChange={(e) => setKeeperPhone(e.target.value)}
                          placeholder="رقم الهاتف"
                          dir="ltr"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">ملاحظات الأمين</label>
                      <Input
                        value={keeperNotes}
                        onChange={(e) => setKeeperNotes(e.target.value)}
                        placeholder="اختياري — ملاحظات تخص أمين المستودع"
                      />
                    </div>
                  </div>
                )}

                {error && <ErrorBox message={error} />}
              </div>

              {/* شريط الحفظ السفلي — خارج منطقة السكرول بخلفية معتمة ثابتة */}
              <div className="flex shrink-0 justify-end gap-2 border-t border-border bg-background px-5 py-4">
                <Button type="button" variant="outline" onClick={onClose}>
                  إلغاء
                </Button>
                <Button type="submit" disabled={mutation.isPending || !name.trim()}>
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
