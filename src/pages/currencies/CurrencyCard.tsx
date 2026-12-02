import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle,
  Coins,
  Pencil,
  Scale,
  Star,
  TrendingUp,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Badge, Button, Card, ErrorBox, Input } from '@/components/ui/ui';
import { useToast } from '@/components/ui/Toasts';
import { useResizableModal } from '@/hooks/useResizableModal';
import { createCurrency, setCurrencyRate, updateCurrency } from '@/services/currenciesService';
import { formatNumber } from '@/lib/formatters';
import type { Database } from '@/types/database.types';
import { localScopeKey } from '@/lib/localScope';

type CurrencyRow = Database['public']['Tables']['currencies']['Row'];

export function upsertCurrencyInCache(qc: QueryClient, row: CurrencyRow): void {
  qc.setQueryData<CurrencyRow[]>(['currencies'], (old) => {
    const list = old ?? [];
    const idx = list.findIndex((c) => c.id === row.id);
    const next =
      idx === -1 ? [...list, row] : list.map((c) => (c.id === row.id ? row : c));
    return next.sort(
      (a, b) => Number(b.is_base) - Number(a.is_base) || a.code.localeCompare(b.code),
    );
  });
}

export function removeCurrencyFromCache(qc: QueryClient, id: string): void {
  qc.setQueryData<CurrencyRow[]>(['currencies'], (old) =>
    (old ?? []).filter((c) => c.id !== id),
  );
}

interface CurrencyCardProps {
  currency: CurrencyRow;
  canManage: boolean;
  onSetRate: (c: CurrencyRow) => void;
  onSetBase: (c: CurrencyRow) => void;
  onToggleActive: (c: CurrencyRow) => void;
  onDelete: (c: CurrencyRow) => void;
  onEdit: (c: CurrencyRow) => void;
  saving: string | null;
}

export function CurrencyCard({
  currency: c,
  canManage,
  onSetRate,
  onSetBase,
  onToggleActive,
  onDelete,
  onEdit,
  saving,
}: CurrencyCardProps) {
  return (
    <>
      <Card className="flex flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-lg font-bold text-foreground">
              {c.is_base && <span className="ml-1 text-primary">★</span>}
              {c.name}
            </div>
            <div className="mt-0.5 text-sm text-muted-foreground" dir="ltr">
              الكود: {c.code}
            </div>
          </div>
          <Badge tone={c.is_base ? 'success' : c.is_active ? 'default' : 'warning'}>
            {c.is_base ? 'أساسية' : c.is_active ? 'نشطة' : 'موقوفة'}
          </Badge>
        </div>

        <div className="mt-2 space-y-1 text-sm text-muted-foreground">
          {c.symbol && <div>الرمز: {c.symbol}</div>}
          <div>
            أجزاء: {c.subunit_name_ar || '—'}
            {c.subunit_name_ar_plural ? ` / ${c.subunit_name_ar_plural}` : ''}
            {c.subunit_symbol ? ` (${c.subunit_symbol})` : ''}
            {c.subunit_divisor && c.subunit_divisor !== 100
              ? ` — ${c.subunit_divisor}`
              : ''}
          </div>
          <div>
            سعر الصرف: <span className="font-semibold text-foreground font-mono">{formatNumber(Number(c.exchange_rate), 6)}</span>
          </div>
        </div>

        <div className="mt-3" />

        {canManage && (
          <div className="mt-auto flex items-center gap-1 border-t border-border pt-3 text-sm">
            {!c.is_base && (
              <button
                type="button"
                onClick={() => onSetRate(c)}
                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                title="سعر الصرف"
              >
                <TrendingUp className="size-4" />
              </button>
            )}
            {!c.is_base && (
              <button
                type="button"
                disabled={saving === c.id}
                onClick={() => onSetBase(c)}
                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
                title="اعتماد كأساسية"
              >
                <Star className="size-4" />
              </button>
            )}
            {!c.is_base && (
              <button
                type="button"
                onClick={() => onToggleActive(c)}
                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                title={c.is_active ? 'تعطيل' : 'تفعيل'}
              >
                {c.is_active ? <Ban className="size-4" /> : <CheckCircle className="size-4" />}
              </button>
            )}
            {!c.is_base && (
              <button
                type="button"
                onClick={() => onEdit(c)}
                className="rounded-md p-1.5 text-primary transition-colors hover:bg-primary hover:text-white"
                title="تعديل"
              >
                <Pencil className="size-4" />
              </button>
            )}
            {!c.is_base && (
              <button
                type="button"
                onClick={() => onDelete(c)}
                className="rounded-md p-1.5 text-destructive transition-colors hover:bg-destructive hover:text-white"
                title="حذف"
              >
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        )}
      </Card>
    </>
  );
}

// ------------------------------------------------------------
// محرر العملة — بطاقة بنافذة قابلة للسحب/التكبير مع تبويبات،
// بنفس قالب محرر الزبائن «تطبيق النتيجة»
// ------------------------------------------------------------
interface CurrencyEditorProps {
  currency?: CurrencyRow | null;
  onClose: () => void;
}

type CurrencyTab = 'general' | 'parts';

const CURRENCY_TABS: {
  id: CurrencyTab;
  label: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
}[] = [
  {
    id: 'general',
    label: 'عام',
    title: 'بيانات العملة',
    subtitle: 'الكود والاسم والرمز وسعر الصرف',
    icon: Coins,
  },
  {
    id: 'parts',
    label: 'الأجزاء',
    title: 'أجزاء العملة',
    subtitle: 'مفرد وجمع الجزء للتفقيط المحاسبي',
    icon: Scale,
  },
];

const CURRENCY_POS_KEY = 'currency-card-pos';
const PANEL_MARGIN = 4;

export function CurrencyEditor({ currency, onClose }: CurrencyEditorProps) {
  const isEdit = Boolean(currency);
  const qc = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState<CurrencyTab>('general');
  const [code, setCode] = useState(currency?.code ?? '');
  const [name, setName] = useState(currency?.name ?? '');
  const [namePlural, setNamePlural] = useState(currency?.name_plural ?? '');
  const [symbol, setSymbol] = useState(currency?.symbol ?? '');
  const [subAr, setSubAr] = useState(currency?.subunit_name_ar ?? '');
  const [subArPlural, setSubArPlural] = useState(
    currency?.subunit_name_ar_plural ?? '',
  );
  const [subEn, setSubEn] = useState(currency?.subunit_name_en ?? '');
  const [subSym, setSubSym] = useState(currency?.subunit_symbol ?? '');
  const [subDiv, setSubDiv] = useState(Number(currency?.subunit_divisor ?? 100));
  const [rate, setRate] = useState(Number(currency?.exchange_rate ?? 1));
  const [error, setError] = useState<string | null>(null);

  const createMut = useMutation({
    mutationFn: () =>
      createCurrency({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        symbol,
        exchange_rate: Number(rate) || 1,
        name_plural: namePlural,
        subunit_name_ar: subAr,
        subunit_name_ar_plural: subArPlural,
        subunit_name_en: subEn,
        subunit_symbol: subSym,
        subunit_divisor: subDiv,
      }),
    onSuccess: (row) => {
      upsertCurrencyInCache(qc, row);
      qc.invalidateQueries({ queryKey: ['currencies'] });
      toast.success('تمت إضافة العملة');
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'خطأ في الإضافة'),
  });

  const updateMut = useMutation({
    mutationFn: async () => {
      const target = currency!;
      await updateCurrency(target.id, {
        name: name.trim(),
        symbol: symbol.trim(),
        code: code.trim().toUpperCase(),
        name_plural: namePlural,
        subunit_name_ar: subAr,
        subunit_name_ar_plural: subArPlural,
        subunit_name_en: subEn,
        subunit_symbol: subSym,
        subunit_divisor: subDiv,
      });
      const newRate = Number(rate);
      if (!target.is_base && newRate > 0 && newRate !== Number(target.exchange_rate)) {
        await setCurrencyRate(target.id, newRate);
      }
    },
    onSuccess: () => {
      const target = currency!;
      const newRate = Number(rate);
      const newSubDiv = subDiv > 0 ? subDiv : 100;
      upsertCurrencyInCache(qc, {
        ...target,
        code: code.trim().toUpperCase(),
        name: name.trim(),
        name_plural: namePlural.trim() || null,
        symbol: symbol.trim(),
        subunit_name_ar: subAr.trim() || null,
        subunit_name_ar_plural: subArPlural.trim() || null,
        subunit_name_en: subEn.trim() || null,
        subunit_symbol: subSym.trim() || null,
        subunit_divisor: newSubDiv,
        exchange_rate:
          !target.is_base && newRate > 0 ? newRate : target.exchange_rate,
      });
      qc.invalidateQueries({ queryKey: ['currencies'] });
      toast.success('تم تحديث العملة');
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'تعذر تحديث العملة'),
  });

  const isLoading = createMut.isPending || updateMut.isPending;
  const baseLocked = isEdit && Boolean(currency!.is_base);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!code.trim()) {
      setError('رمز العملة مطلوب');
      return;
    }
    if (!name.trim()) {
      setError('اسم العملة مطلوب');
      return;
    }
    if (!namePlural.trim()) {
      setError('جمع الاسم مطلوب');
      return;
    }
    if (!subAr.trim()) {
      setTab('parts');
      setError('اسم الجزء (مفرد) مطلوب للتفقيط المحاسبي');
      return;
    }
    if (!subArPlural.trim()) {
      setTab('parts');
      setError('اسم الجزء (جمع) مطلوب للتفقيط المحاسبي');
      return;
    }
    if (!subDiv || subDiv <= 0) {
      setTab('parts');
      setError('عدد الأجزاء في العملة مطلوب (قيمة صحيحة أكبر من صفر)');
      return;
    }
    if (isEdit) {
      updateMut.mutate();
    } else {
      createMut.mutate();
    }
  }

  // --- الحجم (قابل للتحريك من الزاوية) ---
  const { size, handleProps } = useResizableModal(
    'currency-card-size',
    { width: 640, height: 480 },
    { width: 540, height: 400 },
  );

  // --- الموضع (قابل للسحب من الهيدر) ---
  const [pos, setPos] = useState(() => {
    try {
      const raw = localStorage.getItem(localScopeKey(CURRENCY_POS_KEY));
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
      localStorage.setItem(localScopeKey(CURRENCY_POS_KEY), JSON.stringify(posRef.current));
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
            <h2 className="truncate text-base font-bold text-foreground">
              {isEdit ? `بطاقة عملة — ${currency!.code}` : 'عملة جديدة'}
            </h2>
            {isEdit && currency!.is_base && <Badge tone="success">أساسية</Badge>}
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
          <aside className="flex w-44 shrink-0 flex-col overflow-hidden border-l border-border bg-secondary">
            <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-3" aria-label="تبويبات العملة">
              <ul className="space-y-1.5">
                {CURRENCY_TABS.map((t) => {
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

          {/* المحتوى الرئيسي */}
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex items-center gap-2 border-b border-border px-5 py-3">
              <h3 className="text-sm font-bold text-foreground">
                {CURRENCY_TABS.find((t) => t.id === tab)?.title}
              </h3>
              <span className="text-xs text-muted-foreground">
                {CURRENCY_TABS.find((t) => t.id === tab)?.subtitle}
              </span>
            </div>

            <form
              id="currency-card-form"
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5"
            >
              <div className="flex-1 space-y-4">
                {tab === 'general' && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">الرمز (الكود) <span className="text-destructive">*</span></label>
                      <Input
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder="مثال: USD"
                        dir="ltr"
                        maxLength={3}
                        disabled={baseLocked}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">سعر الصرف مقابل الأساسية</label>
                      <Input
                        type="number"
                        step="any"
                        min={0}
                        value={rate}
                        onChange={(e) => setRate(Number(e.target.value))}
                        disabled={baseLocked}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">الاسم <span className="text-destructive">*</span></label>
                      <Input
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="مثال: دولار أمريكي"
                      />
                      <p className="mt-1 text-xs text-muted-foreground">
                        الاسم مفرداً بصيغة التفقيط (درهم / ليرة سورية).
                      </p>
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">جمع الاسم <span className="text-destructive">*</span></label>
                      <Input
                        required
                        value={namePlural}
                        onChange={(e) => setNamePlural(e.target.value)}
                        placeholder="مثال: دراهم / ليرات سورية"
                      />
                      <p className="mt-1 text-xs text-muted-foreground">
                        يُستخدم للمبالغ من 3 إلى 10 (مثال: «خمسة دراهم»).
                      </p>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-sm font-medium text-foreground">الرمز ($)</label>
                      <Input
                        value={symbol}
                        onChange={(e) => setSymbol(e.target.value)}
                        placeholder="مثال: $"
                        dir="ltr"
                      />
                    </div>
                    {baseLocked && (
                      <p className="text-xs text-muted-foreground sm:col-span-2">
                        الكود وسعر الصرف محجوبان للعملة الأساسية.
                      </p>
                    )}
                  </div>
                )}

                {tab === 'parts' && (
                  <div className="space-y-4">
                    <p className="rounded-md bg-secondary/40 p-2 text-xs text-muted-foreground">
                      تُستخدم هذه الحقول في طباعة المبالغ بالتفقيط المحاسبي. مثال:
                      «فقط أربعة وخمسون {name.trim() || 'درهماً'} واثنان وخمسون{' '}
                      {subArPlural.trim() || subAr.trim() || 'فلساً'} لا غير».
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-sm font-medium text-foreground">
                          اسم الجزء (مفرد) <span className="text-destructive">*</span>
                        </label>
                        <Input
                          required
                          value={subAr}
                          onChange={(e) => setSubAr(e.target.value)}
                          placeholder="مثال: قرش / فلس / هللة / سنت"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-sm font-medium text-foreground">
                          اسم الجزء (جمع) <span className="text-destructive">*</span>
                        </label>
                        <Input
                          required
                          value={subArPlural}
                          onChange={(e) => setSubArPlural(e.target.value)}
                          placeholder="مثال: قروش / فلوس / هللات / سنتات"
                        />
                      </div>
                    </div>
                    <div
                      className="grid items-start gap-x-3 gap-y-1"
                      style={{
                        gridTemplateColumns: '7fr 8fr 5fr',
                        gridTemplateAreas: `
                          'subDivLbl subEnLbl subSymLbl'
                          'subDivInp subEnInp subSymInp'
                        `,
                      }}
                    >
                      <label
                        className="mb-1 block text-sm font-medium leading-5 text-foreground"
                        style={{ gridArea: 'subDivLbl' }}
                      >
                        عدد الأجزاء في العملة <span className="text-destructive">*</span>
                      </label>
                      <label
                        className="mb-1 block text-sm font-medium leading-5 text-foreground"
                        style={{ gridArea: 'subEnLbl' }}
                      >
                        اسم الجزء بالإنجليزية
                      </label>
                      <label
                        className="mb-1 block text-sm font-medium leading-5 text-foreground"
                        style={{ gridArea: 'subSymLbl' }}
                      >
                        الرمز الاختصاري
                      </label>
                      <div style={{ gridArea: 'subDivInp' }}>
                        <Input
                          type="number"
                          min={1}
                          step={1}
                          required
                          value={subDiv}
                          onChange={(e) => setSubDiv(Number(e.target.value))}
                          dir="ltr"
                        />
                      </div>
                      <div style={{ gridArea: 'subEnInp' }}>
                        <Input
                          value={subEn}
                          onChange={(e) => setSubEn(e.target.value)}
                          placeholder="مثال: Piastre / Fils / Halala"
                          dir="ltr"
                        />
                      </div>
                      <div style={{ gridArea: 'subSymInp' }}>
                        <Input
                          value={subSym}
                          onChange={(e) => setSubSym(e.target.value)}
                          placeholder="مثال: ¢"
                          dir="ltr"
                        />
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      عدد الأجزاء يشرح تقسيم العملة الواحدة: الريال 100 هللة (100)،
                      والدينار الكويتي 1000 فلس (1000)، وهذه الأجزاء هي ما تُستخدم
                      في التفقيط المحاسبي لكتابة المبالغ.
                    </p>
                  </div>
                )}

                {error && <ErrorBox message={error} />}
              </div>
            </form>
          </main>
        </div>

        {/* شريط الحفظ السفلي */}
        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-card px-4 py-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            type="submit"
            form="currency-card-form"
            disabled={
              isLoading ||
              !name.trim() ||
              !code.trim() ||
              !namePlural.trim() ||
              !subAr.trim() ||
              !subArPlural.trim() ||
              !subDiv ||
              subDiv <= 0
            }
          >
            {isLoading ? 'جارِ الحفظ...' : 'حفظ'}
          </Button>
        </footer>
      </div>
    </div>
  );
}
