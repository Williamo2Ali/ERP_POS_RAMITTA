import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { GitBranch, Layers, PanelRightClose, PanelRightOpen, X, type LucideIcon } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, ErrorBox, Input } from '@/components/ui/ui';
import Toggle from '@/components/ui/Toggle';
import TextSelect from '@/components/Custom/TextSelect';
import AccountAutoSelect from '@/components/Custom/AccountAutoSelect';
import { useResizableModal } from '@/hooks/useResizableModal';
import { useToast } from '@/components/ui/Toasts';
import { localScopeKey } from '@/lib/localScope';
import { TYPE_BADGE } from './accountMeta';
import {
  ACCOUNT_TYPE_LABELS,
  createAccount,
  listAccounts,
  nextAccountCode,
  nextRootAccountCode,
  updateAccount,
  type AccountRow,
  type AccountType,
} from '@/services/accountingService';

const ENTITY_GROUP_CODES = ['121', '221'];

const TYPE_ORDER: AccountType[] = ['asset', 'liability', 'equity', 'income', 'expense'];

type AccountCardMode = 'main' | 'sub';

const MODE_TABS: { id: AccountCardMode; label: string; title: string; subtitle: string; icon: LucideIcon }[] = [
  {
    id: 'main',
    label: 'رئيسي (جذر)',
    title: 'حساب رئيسي',
    subtitle: 'رمز تسلسلي مستقل وترقيم أبناء تلقائي',
    icon: Layers,
  },
  {
    id: 'sub',
    label: 'فرعي',
    title: 'حساب فرعي',
    subtitle: 'ابنه يحدد الأب ويرث النوع منه',
    icon: GitBranch,
  },
];

const PANEL_MARGIN = 4;
const POS_STORAGE_KEY = 'account-card-pos';

interface AccountsCardProps {
  open: boolean;
  editing: AccountRow | null;
  parent?: AccountRow | null;
  onClose: () => void;
}

// بطاقة الحساب — محرر إضافة/تعديل الحساب بنفس قالب بطاقات الأقسام الأخرى
// (قابلة للتحجيم من الزاوية والتحريك من الهيدر، وموقعها محفوظ في localStorage).
export default function AccountsCard({ open, editing, parent, onClose }: AccountsCardProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const { data: accounts = [] } = useQuery({ queryKey: ['accounts'], queryFn: () => listAccounts(true) });

  const [code, setCode] = useState(editing?.code ?? '');
  const [name, setName] = useState(editing?.name ?? '');
  const [type, setType] = useState<AccountType>(editing?.type ?? 'asset');
  const [parentId, setParentId] = useState<string>(editing?.parent_id ?? parent?.id ?? '');
  const [mode, setMode] = useState<AccountCardMode>(
    editing ? (editing.parent_id ? 'sub' : 'main') : parent ? 'sub' : 'sub'
  );
  const [railOpen, setRailOpen] = useState(true);
  const [isCash, setIsCash] = useState(editing?.is_cash ?? false);
  const [isBank, setIsBank] = useState(editing?.is_bank ?? false);
  const [isGroup, setIsGroup] = useState(editing?.is_group ?? false);
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);
  const [suggesting, setSuggesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { size, handleProps } = useResizableModal(
    'account-card-size',
    { width: 640, height: 520 },
    { width: 480, height: 400 }
  );

  const canChooseMode = !editing && !parent;
  const isRootGroup = mode === 'main';
  const selectedParent = accounts.find((a) => a.id === parentId) ?? null;
  const entityParent = Boolean(selectedParent?.is_group && ENTITY_GROUP_CODES.includes(selectedParent.code));
  const displayType: AccountType = selectedParent ? selectedParent.type : type;
  const hasChildren = editing ? accounts.some((c) => c.parent_id === editing.id) : false;
  const locked = Boolean(editing?.is_system || editing?.is_protected);

  const suggestCode = useCallback(
    async (pId: string) => {
      const p = accounts.find((a) => a.id === pId);
      if (!p || editing) return;
      setSuggesting(true);
      try {
        const next = await nextAccountCode(p.id, p.is_group && ENTITY_GROUP_CODES.includes(p.code));
        setCode(next);
        setType(p.type);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذر توليد الكود المقترح');
      } finally {
        setSuggesting(false);
      }
    },
    [accounts, editing]
  );

  const suggestRootCode = useCallback(async () => {
    if (editing) return;
    setSuggesting(true);
    try {
      const next = await nextRootAccountCode();
      setCode(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر توليد الرمز الرئيسي');
    } finally {
      setSuggesting(false);
    }
  }, [editing]);

  // كود مقترح تلقائياً: جذر لحساب رئيسي، أو ابن عند اختيار الأب
  useEffect(() => {
    if (editing) return;
    if (mode === 'main') {
      suggestRootCode();
      return;
    }
    if (!parentId) return;
    suggestCode(parentId);
  }, [mode, parentId, suggestCode, suggestRootCode, editing]);

  const mutation = useMutation({
    mutationFn: async () => {
      const base = {
        code: code.trim(),
        name: name.trim(),
        type: displayType,
        parent_id: parentId || null,
        is_cash: isCash && displayType === 'asset' && !isGroup && !isRootGroup,
        is_bank: isBank && displayType === 'asset' && !isGroup && !isRootGroup,
        is_group: editing
          ? isGroup
          : isRootGroup
            ? true
            : isGroup && entityParent === false && selectedParent?.is_group === true,
      };
      if (editing) {
        await updateAccount(editing.id, { ...base, is_active: isActive });
      } else {
        await createAccount(base);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounts'] });
      toast.success(editing ? 'تم تعديل الحساب' : 'تمت إضافة الحساب');
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'خطأ في الحفظ'),
  });

  const showGroupToggle =
    editing
      ? !editing.is_protected && !editing.is_system
      : Boolean(selectedParent?.is_group) && !entityParent && parentId !== '' && Boolean(selectedParent);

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
      // تجاهل
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  }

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

        {/* هيدر البطاقة — قابل للسحب من أي مكان فيه ما عدا الأزرار */}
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
              aria-label={railOpen ? 'طي قائمة الأنواع' : 'إظهار قائمة الأنواع'}
              title={railOpen ? 'طي قائمة الأنواع' : 'إظهار قائمة الأنواع'}
            >
              {railOpen ? <PanelRightClose className="size-5" /> : <PanelRightOpen className="size-5" />}
            </button>
            <h2 className="truncate text-base font-bold text-foreground">
              {editing ? `حساب — ${code}` : parent ? 'حساب فرعي جديد' : 'حساب جديد'}
            </h2>
            {editing && (
              <>
                <Badge tone={editing.is_active ? 'success' : 'default'}>
                  {editing.is_active ? 'نشط' : 'موقوف'}
                </Badge>
                <Badge tone={editing.is_group ? 'default' : 'success'}>
                  {editing.is_group ? 'تجميعي' : 'حركة'}
                </Badge>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TYPE_BADGE[editing.type]}`}
                >
                  {ACCOUNT_TYPE_LABELS[editing.type]}
                </span>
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

        {/* المحتوى — لائحة الأنواع الجانبية + نموذج */}
        <div className="flex min-h-0 flex-1">
          {railOpen && (
            <aside className="flex w-48 shrink-0 flex-col overflow-hidden border-l border-border bg-secondary">
              <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-3" aria-label="نوع الحساب">
                <ul className="space-y-1.5">
                  {MODE_TABS.map((t) => {
                    const Icon = t.icon;
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (!canChooseMode) return;
                            if (t.id === 'main') setParentId('');
                            setMode(t.id);
                            setCode('');
                            setError(null);
                          }}
                          disabled={!canChooseMode && mode !== t.id}
                          aria-current={mode === t.id}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-right text-sm font-semibold transition-colors ${
                            mode === t.id
                              ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
                              : 'text-muted-foreground hover:bg-card hover:text-foreground'
                          } disabled:cursor-not-allowed disabled:opacity-60`}
                        >
                          <Icon className="size-4 shrink-0" />
                          <span className="truncate">{t.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </nav>
              {!canChooseMode && (
                <p className="px-3 pb-3 text-[11px] leading-relaxed text-muted-foreground">
                  نوع الحساب محدّد تلقائياً ولا يمكن تغييره هنا.
                </p>
              )}
            </aside>
          )}

          <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex items-center gap-2 border-b border-border px-5 py-3">
              <h3 className="text-sm font-bold text-foreground">
                {MODE_TABS.find((t) => t.id === mode)?.title}
              </h3>
              <span className="truncate text-xs text-muted-foreground">
                {MODE_TABS.find((t) => t.id === mode)?.subtitle}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto bg-background p-5">
              <form id="account-card-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">الرمز *</label>
                <div className="flex gap-1.5">
                  <Input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder={suggesting ? 'جارِ التوليد...' : isRootGroup ? 'مثال: 6' : 'مثال: 1223'}
                    disabled={locked}
                    className="bg-field text-sm rounded-lg"
                  />
                  {!editing && isRootGroup && (
                    <Button type="button" variant="outline" disabled={suggesting} onClick={() => suggestRootCode()} className="min-w-20 shrink-0 rounded-lg">
                      {suggesting ? '...' : 'توليد'}
                    </Button>
                  )}
                  {!editing && mode === 'sub' && parentId && (
                    <Button type="button" variant="outline" disabled={suggesting} onClick={() => suggestCode(parentId)} className="min-w-20 shrink-0 rounded-lg">
                      {suggesting ? '...' : 'توليد'}
                    </Button>
                  )}
                </div>
              </div>
              <div>
                <label className="mb-1 flex items-center justify-between gap-2 text-sm font-medium text-foreground">
                  <span>النوع *</span>
                  {(selectedParent || editing?.parent_id) && (
                    <span className="text-[11px] font-normal text-red-600">موروث من الحساب الأب</span>
                  )}
                </label>
                {mode === 'main' && !locked ? (
                  <TextSelect
                    items={TYPE_ORDER.map((t) => ({ id: t, content: ACCOUNT_TYPE_LABELS[t] }))}
                    value={displayType}
                    onItemChanged={(item) => setType(item.id as AccountType)}
                    placeholder={ACCOUNT_TYPE_LABELS[displayType]}
                    className="w-full"
                  />
                ) : (
                  <Input
                    value={ACCOUNT_TYPE_LABELS[displayType]}
                    disabled
                    className="bg-muted text-sm rounded-lg text-muted-foreground"
                  />
                )}
                {mode === 'main' && !editing && (
                  <p className="mt-1 text-[11px] text-muted-foreground">حدد نوع الحساب الرئيسي الجديد</p>
                )}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">اسم الحساب *</label>
              <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: الصندوق الرئيسي" />
            </div>
            {mode === 'sub' && (
              <div>
                <label className="mb-1 flex items-center justify-between gap-2 text-sm font-medium text-foreground">
                  <span>الحساب الأب *</span>
                  {entityParent && selectedParent && (
                    <span className="text-[11px] font-normal text-red-600">
                      حسابات «{selectedParent.name}» تُنشأ تلقائياً عند إضافة الأطراف (زبون/مورد) برمز تسلسلي مثل 121001.
                    </span>
                  )}
                </label>
                <AccountAutoSelect
                  accounts={accounts.filter((a) => a.id !== editing?.id)}
                  value={selectedParent}
                  onSelect={(acc) => {
                    setParentId(acc.id);
                    setType(acc.type);
                    if (acc.is_group && ENTITY_GROUP_CODES.includes(acc.code)) setIsGroup(false);
                  }}
                  onClear={() => setParentId('')}
                  readOnly={locked}
                  placeholder="— اختر الحساب الأب —"
                />
              </div>
            )}
            {isRootGroup && !editing && (
              <p className="rounded-md bg-accent/50 px-3 py-2 text-xs text-muted-foreground">
                سيُنشأ كحساب رئيسي برمز تسلسلي (6، 7، ...) وترقيم أبنائه تلقائياً: 61، 611، 612، 62، 63 ... وهكذا.
              </p>
            )}

            {showGroupToggle && (
              <div className="flex flex-col gap-1.5">
                <Toggle
                  checked={isGroup}
                  onChange={(c) => setIsGroup(c)}
                  disabled={hasChildren}
                  label="حساب تجميعي (أب)"
                  description="حساب يرتبط به حساب فرعي واحد أو أكثر تحت مظلته، ولا تُرحَّل إليه حركات مباشرة — مثل الأصول والإيرادات والمصروفات الرئيسية."
                  className="w-full"
                />
                {editing && isGroup && hasChildren && (
                  <p className="px-1 text-xs text-destructive">الحساب له حسابات فرعية ولا يمكن تحويله إلى حساب حركة.</p>
                )}
              </div>
            )}
            {displayType === 'asset' && !isGroup && !isRootGroup && (
              <div className="flex flex-col gap-3">
                <Toggle
                  checked={isCash}
                  onChange={(c) => setIsCash(c)}
                  label="صندوق نقدي"
                  description="حساب نقدي تُستقبل فيه النقود اليدوية وتُصرف منه — يُستخدم في سندات القبض والدفع والتحويلات النقدية، مثل الصندوق الرئيسي."
                  className="w-full"
                />
                <Toggle
                  checked={isBank}
                  onChange={(c) => setIsBank(c)}
                  label="حساب بنكي"
                  description="حساب جارٍ لدى مصرف أو مؤسسة مالية — تُسجَّل عليه التحويلات المصرفية وسندات الدفع عبر البنك."
                  className="w-full"
                />
              </div>
            )}
            {editing && !locked && (
              <Toggle
                checked={isActive}
                onChange={(c) => setIsActive(c)}
                label="نشط"
                description="الحساب النشط يظهر في القوائم والفلاتر وتُرحَّل إليه الحركات؛ أوقفه لإخفائه ومنع الترحيل إليه مؤقتاً."
                className="w-full"
              />
            )}
            {error && <ErrorBox message={error} />}
              </form>
            </div>
          </main>
        </div>

        {/* تذييل الحفظ */}
        <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-5 py-4">
          <Button type="button" variant="ghost" onClick={onClose} className="h-11 px-6 text-base">
            إغلاق
          </Button>
          <Button
            type="submit"
            form="account-card-form"
            disabled={mutation.isPending || !code.trim() || !name.trim() || (mode === 'sub' && !parentId)}
            className="h-11 px-6 text-base"
          >
            {mutation.isPending ? 'جارِ الحفظ...' : 'حفظ'}
          </Button>
        </footer>
      </div>
    </div>
  );
}