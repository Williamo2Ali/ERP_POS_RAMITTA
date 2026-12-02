import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Store,
  ArrowLeft,
  ArrowRight,
  Check,
  Minus,
  Plus,
  Info,
  Building2,
  MonitorSmartphone,
  Warehouse,
  ClipboardCheck,
  type LucideIcon,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { registerBusiness, renameMainWarehouse, renameMyBranches, renameMyStations } from '@/services/businessService';
import { getMySignupPlan, type SignupPlan } from '@/services/subscriptionsService';
import { Button, Card, Input, Spinner, ErrorBox, Badge } from '@/components/ui/ui';
import { WindowBar } from '@/components/layout/WindowBar';
import TextSelect from '@/components/Custom/TextSelect';
import { useToast } from '@/components/ui/Toasts';

const CURRENCIES = [
  { value: 'SAR', label: 'ريال سعودي' },
  { value: 'SYP', label: 'ليرة سورية' },
  { value: 'USD', label: 'دولار أمريكي' },
  { value: 'EUR', label: 'يورو' },
  { value: 'EGP', label: 'جنيه مصري' },
  { value: 'AED', label: 'درهم إماراتي' },
  { value: 'JOD', label: 'دينار أردني' },
  { value: 'KWD', label: 'دينار كويتي' },
  { value: 'QAR', label: 'ريال قطري' },
];

const ACCOUNT_CHARTS = [
  { value: 'syria', label: 'سوريا', note: 'الدليل المحاسبي المبسط السوري (افتراضي)' },
  { value: 'saudi', label: 'السعودية', note: 'الدليل المحاسبي المبسط السعودي' },
  { value: 'iraq', label: 'العراق', note: 'الدليل المحاسبي المبسط العراقي' },
  { value: 'lebanon', label: 'لبنان', note: 'الدليل المحاسبي المبسط اللبناني' },
];

type StepDef = {
  n: number;
  title: string;
  description: string;
  icon: LucideIcon;
};

const STEPS: StepDef[] = [
  { n: 1, title: 'المتجر', description: 'الاسم والعملة والدليل', icon: Store },
  { n: 2, title: 'الفروع', description: 'فروع المتجر الإدارية', icon: Building2 },
  { n: 3, title: 'نقاط البيع', description: 'أجهزة الكاشير', icon: MonitorSmartphone },
  { n: 4, title: 'المستودع', description: 'المستودع الرئيسي', icon: Warehouse },
  { n: 5, title: 'الملخص', description: 'راجع ثم أنشئ', icon: ClipboardCheck },
];

const defaultBranchName = (i: number) => (i === 0 ? 'الفرع الرئيسي' : `فرع ${i + 1}`);
const defaultBranchCode = (i: number) => `B0${i + 1}`;
const defaultStationName = (i: number) => `نقطة البيع ${i + 1}`;

function resize<T>(arr: T[], n: number, fill: (i: number) => T): T[] {
  const out = arr.slice(0, n);
  for (let i = out.length; i < n; i++) out.push(fill(i));
  return out;
}

function HintBox({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-primary-200 bg-primary-50 p-3.5 text-sm leading-relaxed text-primary-900">
      <Info className="mt-0.5 size-5 shrink-0 text-primary-600" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export default function CreateStore() {
  const { user, profile, isInitialized, refreshProfile } = useAuthStore();
  const navigate = useNavigate();
  const { success, error } = useToast();

  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('SAR');
  const [chart, setChart] = useState('syria');
  const [branchCount, setBranchCount] = useState(1);
  const [branchNames, setBranchNames] = useState<string[]>([defaultBranchName(0)]);
  const [branchCodes, setBranchCodes] = useState<string[]>([defaultBranchCode(0)]);
  const [branchAddresses, setBranchAddresses] = useState<string[]>(['']);
  const [branchPhones, setBranchPhones] = useState<string[]>(['']);
  const [posCount, setPosCount] = useState(1);
  const [stationNames, setStationNames] = useState<string[]>([defaultStationName(0)]);
  const [warehouseName, setWarehouseName] = useState('المستودع الرئيسي');
  const [warehouseCode, setWarehouseCode] = useState('01');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [plan, setPlan] = useState<SignupPlan | null>(null);

  const maxBranches = plan?.max_warehouses ?? 1;
  const maxPos = plan?.max_pos ?? 1;

  // تحميل حدود خطة المستخدم المعيّنة من الأدمن (أو p1 احتياطاً)
  useEffect(() => {
    if (!isInitialized) return;
    getMySignupPlan()
      .then((p) => setPlan(p))
      .catch(() => {
        /* اترك الافتراضيات */
      });
  }, [isInitialized]);

  // حماية من الداخل: من لديه متجر بالفعل لا يستطيع الوصول هنا
  if (isInitialized && profile?.business_id) {
    return <Navigate to="/dashboard" replace />;
  }

  if (!isInitialized || !user) {
    return <Spinner label="جارِ التحميل..." />;
  }

  function changeBranchCount(n: number) {
    const v = Math.min(Math.max(1, n), maxBranches);
    setBranchCount(v);
    setBranchNames((a) => resize(a, v, defaultBranchName));
    setBranchCodes((a) => resize(a, v, defaultBranchCode));
    setBranchAddresses((a) => resize(a, v, () => ''));
    setBranchPhones((a) => resize(a, v, () => ''));
  }

  function changePosCount(n: number) {
    const v = Math.min(Math.max(1, n), maxPos);
    setPosCount(v);
    setStationNames((a) => resize(a, v, defaultStationName));
  }

  function next() {
    if (step === 1 && !name.trim()) {
      setFormError('يرجى إدخال اسم المتجر');
      return;
    }
    if (step === 2) {
      if (branchNames.some((n) => !n.trim())) {
        setFormError('أدخل اسم كل فرع');
        return;
      }
      if (branchCodes.some((c) => !c.trim())) {
        setFormError('أدخل كود كل فرع');
        return;
      }
    }
    if (step === 3 && stationNames.some((n) => !n.trim())) {
      setFormError('أدخل اسم كل نقطة بيع');
      return;
    }
    if (step === 4 && (!warehouseName.trim() || !warehouseCode.trim())) {
      setFormError('أدخل اسم المستودع الرئيسي وكوده');
      return;
    }
    setFormError(null);
    if (step < 5) setStep(step + 1);
  }

  function back() {
    setFormError(null);
    if (step > 1) setStep(step - 1);
  }

  async function handleCreate() {
    setSubmitting(true);
    setFormError(null);
    try {
      await registerBusiness(name.trim(), currency, branchCount, posCount, chart);
      await refreshProfile();
      await renameMyBranches(
        branchNames.map((n, i) => ({
          name: n,
          code: branchCodes[i] ?? '',
          address: branchAddresses[i] ?? '',
          phone: branchPhones[i] ?? '',
        })),
      );
      await renameMyStations(stationNames);
      await renameMainWarehouse(warehouseName, warehouseCode);
      success('تم إنشاء متجرك بنجاح');
      navigate('/dashboard', { replace: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'حدث خطأ غير متوقع';
      setFormError(msg);
      error(msg);
      setSubmitting(false);
    }
  }

  const activeStep = STEPS[step - 1];
  const ActiveIcon = activeStep.icon;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <WindowBar title="إنشاء متجرك" />
      <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-4 py-8">
        <div className="w-full max-w-4xl">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
            <Store className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-extrabold">إنشاء متجرك</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            خمس خطوات ومتجرك جاهز لإدخال البيانات
            {plan && (
              <span className="font-semibold text-foreground">
                {' '}— خطتك: {plan.plan_name} (حتى {maxBranches} {maxBranches === 1 ? 'فرع' : 'فروع'}، {maxPos}{' '}
                {maxPos === 1 ? 'نقطة بيع' : 'نقاط بيع'})
              </span>
            )}
          </p>
        </div>

        <Card className="overflow-hidden shadow-xl">
          <div className="flex flex-col md:flex-row">
            {/* اللائحة الجانبية للخطوات */}
            <aside className="shrink-0 border-b border-border bg-secondary/60 p-4 md:w-60 md:border-b-0 md:border-l">
              <ol className="flex gap-2 md:flex-col md:gap-1">
                {STEPS.map((s, i) => {
                  const StepIcon = s.icon;
                  const done = step > s.n;
                  const active = step === s.n;
                  return (
                    <li key={s.n} className="flex flex-1 md:flex-col md:items-stretch">
                      <button
                        type="button"
                        onClick={() => {
                          if (s.n < step) {
                            setFormError(null);
                            setStep(s.n);
                          }
                        }}
                        disabled={s.n >= step}
                        className={`flex items-center gap-3 rounded-xl p-2.5 text-right transition-colors ${
                          active ? 'bg-card shadow-sm' : 'hover:bg-card/60'
                        }`}
                      >
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
                            done
                              ? 'bg-success text-white'
                              : active
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-card text-muted-foreground'
                          }`}
                        >
                          {done ? <Check className="h-5 w-5" /> : <StepIcon className="h-5 w-5" />}
                        </span>
                        <span className="hidden min-w-0 sm:block md:block">
                          <span className={`block truncate text-sm font-bold ${active ? 'text-foreground' : 'text-muted-foreground'}`}>
                            {i + 1}. {s.title}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">{s.description}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </aside>

            {/* المحتوى */}
            <div className="min-w-0 flex-1 p-5 sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <ActiveIcon className="h-6 w-6" />
                </span>
                <div>
                  <h2 className="text-lg font-extrabold">{activeStep.title}</h2>
                  <p className="text-sm text-muted-foreground">{activeStep.description}</p>
                </div>
              </div>

              {step === 1 && (
                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-sm font-bold text-foreground">
                      اسم المتجر <span className="text-destructive">*</span>
                    </label>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="مثال: صيدلية النور"
                      autoFocus
                      className="h-11"
                    />
                  </div>
                  <div className="grid gap-4">
                    <div>
                      <label className="mb-1.5 block text-sm font-bold text-foreground">العملة الأساسية</label>
                      <TextSelect
                        className="w-full"
                        value={currency}
                        items={CURRENCIES.map((c) => ({
                          id: c.value,
                          value: c.value,
                          content: (
                            <span className="flex items-center justify-between gap-2">
                              <span>{c.label}</span>
                              <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                                {c.value}
                              </span>
                            </span>
                          ),
                        }))}
                        onItemChanged={(item) => setCurrency(item.value as string)}
                        placeholder="اختر العملة..."
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-bold text-foreground">الدليل المحاسبي</label>
                      <TextSelect
                        className="w-full"
                        value={chart}
                        items={ACCOUNT_CHARTS.map((c) => ({
                          id: c.value,
                          value: c.value,
                          content: (
                            <span className="flex flex-col">
                              <span className="font-semibold">{c.label}</span>
                              <span className="text-xs text-muted-foreground">{c.note}</span>
                            </span>
                          ),
                        }))}
                        onItemChanged={(item) => setChart(item.value as string)}
                        placeholder="اختر الدليل..."
                      />
                    </div>
                  </div>
                  <HintBox>
                    سيُبنى تلقائياً: شجرة الحسابات، العملات، مستويات الأسعار — وستكمل الفروع والنقاط
                    والمستودع في الخطوات التالية.
                  </HintBox>
                </div>
              )}

              {step === 2 && (
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm text-muted-foreground">
                      الفرع <strong>إداري/تجاري</strong> (معرض، كاشير، موظفون) — الأول هو الرئيسي دائماً.
                    </p>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => changeBranchCount(branchCount - 1)}
                        disabled={branchCount <= 1}
                        aria-label="إنقاص الفروع"
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                      <span className="w-8 text-center text-xl font-black tabular-nums">{branchCount}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => changeBranchCount(branchCount + 1)}
                        disabled={branchCount >= maxBranches}
                        aria-label="زيادة الفروع"
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-4 max-h-80 space-y-3 overflow-y-auto pl-1">
                    {branchNames.map((_, i) => (
                      <div
                        key={i}
                        className={`rounded-2xl border bg-card p-4 shadow-sm transition-shadow hover:shadow ${
                          i === 0 ? 'border-primary/40' : 'border-border'
                        }`}
                      >
                        <div className="mb-3 flex items-center gap-2.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-base font-black text-primary-foreground">
                            {i + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-extrabold text-foreground">
                              {i === 0 ? 'الفرع الرئيسي' : `فرع ${i + 1}`}
                            </div>
                            <div className="truncate text-xs text-muted-foreground">
                              {i === 0
                                ? 'الفرع الإداري الرئيسي — تُنسب إليه نقاط البيع والمستخدمون الجدد'
                                : 'فرع إداري تابع بفريق عمل مستقل'}
                            </div>
                          </div>
                          {i === 0 && <Badge tone="warning">رئيسي</Badge>}
                        </div>
                        <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
                          <div>
                            <label className="mb-1 block text-xs font-bold text-foreground">
                              اسم الفرع <span className="text-destructive">*</span>
                            </label>
                            <Input
                              value={branchNames[i] ?? ''}
                              onChange={(e) =>
                                setBranchNames((a) => a.map((v, j) => (j === i ? e.target.value : v)))
                              }
                              placeholder={i === 0 ? 'الفرع الرئيسي' : `فرع ${i + 1}`}
                              className="h-11"
                              aria-label={`اسم الفرع ${i + 1}`}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-bold text-foreground">
                              الكود <span className="text-destructive">*</span>
                            </label>
                            <Input
                              value={branchCodes[i] ?? ''}
                              onChange={(e) =>
                                setBranchCodes((a) => a.map((v, j) => (j === i ? e.target.value : v)))
                              }
                              placeholder="B01"
                              dir="ltr"
                              className="h-11 font-mono"
                              aria-label={`كود الفرع ${i + 1}`}
                            />
                          </div>
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-xs font-bold text-foreground">عنوان الفرع</label>
                            <Input
                              value={branchAddresses[i] ?? ''}
                              onChange={(e) =>
                                setBranchAddresses((a) => a.map((v, j) => (j === i ? e.target.value : v)))
                              }
                              placeholder="المدينة، الشارع... (اختياري)"
                              className="h-10"
                              aria-label={`عنوان الفرع ${i + 1}`}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-bold text-foreground">هاتف الفرع</label>
                            <Input
                              value={branchPhones[i] ?? ''}
                              onChange={(e) =>
                                setBranchPhones((a) => a.map((v, j) => (j === i ? e.target.value : v)))
                              }
                              placeholder="رقم الهاتف (اختياري)"
                              dir="ltr"
                              className="h-10"
                              aria-label={`هاتف الفرع ${i + 1}`}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3">
                    <HintBox>
                      أدخل اسم كل فرع وكوده (مثل <span dir="ltr">B01</span>). الأكواد فريدة داخل متجرك
                      ويمكن تعديل كل البيانات لاحقاً من صفحة «فروع المتجر».
                    </HintBox>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm text-muted-foreground">
                      جهاز الكاشير الذي يبيع منه موظفوك — سترتبط كلها بالفرع الرئيسي ويمكن نقلها لاحقاً.
                    </p>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => changePosCount(posCount - 1)}
                        disabled={posCount <= 1}
                        aria-label="إنقاص نقاط البيع"
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                      <span className="w-8 text-center text-xl font-black tabular-nums">{posCount}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => changePosCount(posCount + 1)}
                        disabled={posCount >= maxPos}
                        aria-label="زيادة نقاط البيع"
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-4 max-h-80 space-y-3 overflow-y-auto pl-1">
                    {stationNames.map((_, i) => (
                      <div
                        key={i}
                        className="rounded-2xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow"
                      >
                        <div className="mb-3 flex items-center gap-2.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                            <MonitorSmartphone className="h-5 w-5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-extrabold text-foreground">جهاز الكاشير {i + 1}</div>
                            <div className="truncate text-xs text-muted-foreground">
                              يعمل على الفرع الرئيسي — ويمكن نقله لأي فرع لاحقاً من الإعدادات
                            </div>
                          </div>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-bold text-foreground">
                            اسم نقطة البيع <span className="text-destructive">*</span>
                          </label>
                          <Input
                            value={stationNames[i] ?? ''}
                            onChange={(e) =>
                              setStationNames((a) => a.map((v, j) => (j === i ? e.target.value : v)))
                            }
                            placeholder={`نقطة البيع ${i + 1}`}
                            className="h-11"
                            aria-label={`اسم نقطة البيع ${i + 1}`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    المستودع <strong>لوجستي</strong> (تخزين بضاعة وأمين مخزن — لا بيع مباشر). هذا هو
                    مستودعك الرئيسي، ويمكنك إضافة مستودعات فرعية تابعة له لاحقاً من صفحة المستودعات.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
                    <div>
                      <label className="mb-1.5 block text-sm font-bold text-foreground">
                        اسم المستودع الرئيسي <span className="text-destructive">*</span>
                      </label>
                      <Input
                        value={warehouseName}
                        onChange={(e) => setWarehouseName(e.target.value)}
                        placeholder="المستودع الرئيسي"
                        className="h-11"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-bold text-foreground">
                        الكود <span className="text-destructive">*</span>
                      </label>
                      <Input
                        value={warehouseCode}
                        onChange={(e) => setWarehouseCode(e.target.value)}
                        placeholder="01"
                        dir="ltr"
                        className="h-11 font-mono"
                      />
                    </div>
                  </div>
                  <HintBox>
                    الكود الافتراضي <span dir="ltr">01</span> — غيّره إن أردت، وستأخذ المستودعات
                    الفرعية أكواداً تابعة له تلقائياً (<span dir="ltr">011</span>، <span dir="ltr">012</span>…).
                  </HintBox>
                </div>
              )}

              {step === 5 && (
                <div>
                  <dl className="space-y-2.5 rounded-2xl border border-border bg-surface/50 p-5 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted-foreground">المتجر</dt>
                      <dd className="font-bold">
                        {name.trim() || '—'} · {CURRENCIES.find((c) => c.value === currency)?.label ?? currency} ·{' '}
                        {ACCOUNT_CHARTS.find((c) => c.value === chart)?.label ?? chart}
                      </dd>
                    </div>
                    <div className="border-t border-border pt-2.5">
                      <dt className="mb-1.5 text-muted-foreground">الفروع الإدارية ({branchCount})</dt>
                      {branchNames.map((n, i) => (
                        <dd key={i} className="rounded-lg bg-surface/60 px-3 py-2">
                          <span className="flex items-center justify-between gap-3 font-semibold">
                            <span>
                              {i === 0 ? '★ ' : ''}{n.trim() || '—'}
                            </span>
                            <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                              {branchCodes[i] || '—'}
                            </span>
                          </span>
                          {(branchAddresses[i]?.trim() || branchPhones[i]?.trim()) && (
                            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                              {[branchAddresses[i]?.trim(), branchPhones[i]?.trim()]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </dd>
                      ))}
                    </div>
                    <div className="border-t border-border pt-2.5">
                      <dt className="mb-1.5 text-muted-foreground">نقاط البيع ({posCount})</dt>
                      {stationNames.map((n, i) => (
                        <dd key={i} className="py-0.5 font-semibold">{n.trim() || '—'}</dd>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-border pt-2.5">
                      <dt className="text-muted-foreground">المستودع الرئيسي</dt>
                      <dd className="font-bold">
                        {warehouseName.trim() || '—'}{' '}
                        <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                          ({warehouseCode.trim() || '—'})
                        </span>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-border pt-2.5">
                      <dt className="text-muted-foreground">جهات افتراضية</dt>
                      <dd className="font-bold">عميل نقدي + مورد نقدي (تلقائياً)</dd>
                    </div>
                  </dl>
                  <div className="mt-4">
                    <HintBox>
                      بالضغط على «إنشاء المتجر» سيُبنى كل شيء دفعة واحدة، ثم تنتقل للوحة التحكم: عرّف
                      منتجاتك، واشترِ بضاعة، وبِع من نقطة البيع.
                    </HintBox>
                  </div>
                </div>
              )}

              {formError && (
                <div className="mt-4">
                  <ErrorBox message={formError} />
                </div>
              )}

              <div className="mt-6 flex items-center justify-between">
                {step > 1 ? (
                  <Button variant="outline" onClick={back} disabled={submitting}>
                    <ArrowRight className="h-4 w-4" />
                    السابق
                  </Button>
                ) : (
                  <span />
                )}
                {step < 5 ? (
                  <Button onClick={next}>
                    التالي
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button onClick={handleCreate} disabled={submitting}>
                    {submitting ? 'جارِ الإنشاء...' : 'إنشاء المتجر'}
                    {!submitting && <Check className="h-4 w-4" />}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Card>
        </div>
      </div>
    </div>
  );
}
