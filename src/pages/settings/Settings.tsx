import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Circle, Download, FileText, Moon, Pencil, Plus, Sun, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Input, EmptyState, Select } from '@/components/ui/ui';
import {
  DEFAULT_PAYMENT_METHODS,
  usePosStationsStore,
  type PosStation,
  type PaymentMethodOption,
} from '@/stores/posStationsStore';
import { listBranches, type BranchOption } from '@/services/syncService';
import {
  listPriceLevels,
  createPriceLevel,
  updatePriceLevel,
  setDefaultPriceLevel,
  deletePriceLevel,
  type PriceLevelRow,
} from '@/services/businessService';
import {
  listUsers,
  createUser,
  updateUser,
  resetUserPassword,
  checkUserLimit,
  type UserLimit,
} from '@/services/usersService';
import { useThemeStore } from '@/stores/themeStore';
import {
  DEFAULT_INVOICE_PAYMENT_METHODS,
  INVOICE_SECTIONS,
  EMPTY_DEFAULT_ACCOUNT_IDS,
  useSettingsStore,
  type InvoiceSectionId,
  type DefaultAccountIds,
} from '@/stores/settingsStore';
import { useCurrencyStore } from '@/stores/currencyStore';
import { useAuthStore } from '@/stores/authStore';
import { isFullAccessRole } from '@/routes/roleGuard';
import { listPostingAccounts, type AccountRow } from '@/services/accountingService';
import AccountAutoSelect from '@/components/Custom/AccountAutoSelect';
import {
  getAutoJournalSettings,
  updateAutoJournalSettings,
  type AutoJournalSettings,
} from '@/services/accountingService';
import { useVoucherTypesStore, DEFAULT_VOUCHER_TYPES, type CustomVoucherType } from '@/stores/voucherTypesStore';

interface ToggleProps {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: string;
}

function Toggle({ checked, onChange, label, hint }: ToggleProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-foreground">{label}</div>
        {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-border'}`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-background shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

function StationMethods({ station }: { station: PosStation }) {
  const addPaymentMethod = usePosStationsStore((s) => s.addStationPaymentMethod);
  const removePaymentMethod = usePosStationsStore((s) => s.removeStationPaymentMethod);
  const [label, setLabel] = useState('');

  const enabledIds = new Set(station.paymentMethods.map((m) => m.id));
  const customMethods = station.paymentMethods.filter(
    (m) => !DEFAULT_PAYMENT_METHODS.some((d) => d.id === m.id)
  );

  const togglePreset = (preset: PaymentMethodOption) => {
    if (enabledIds.has(preset.id)) {
      if (station.paymentMethods.length > 1) removePaymentMethod(station.id, preset.id);
    } else {
      addPaymentMethod(station.id, preset.label);
    }
  };

  const submit = () => {
    if (!label.trim()) return;
    addPaymentMethod(station.id, label);
    setLabel('');
  };

  return (
    <div className="rounded-xl border border-border p-3">
      <h4 className="text-sm font-bold text-foreground">طرق الدفع</h4>
      <p className="mt-0.5 text-xs text-muted-foreground">
        اختر من الطرق الجاهزة أدناه أو أضف طريقة مخصصة. تُظهر شاشة الدفع بهذه النقطة الطرق المُفعّلة. إن بقيَت طريقة
        واحدة فقط صار تسديد الفاتورة فورياً دون نافذة تأكيد.
      </p>

      <div className="mt-3 space-y-1.5">
        {DEFAULT_PAYMENT_METHODS.map((preset) => {
          const checked = enabledIds.has(preset.id);
          return (
            <button
              key={preset.id}
              type="button"
              role="checkbox"
              aria-checked={checked}
              onClick={() => togglePreset(preset)}
              disabled={checked && station.paymentMethods.length <= 1}
              className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-sm transition-colors ${
                checked ? 'border-primary bg-primary/5 text-foreground' : 'border-border text-muted-foreground hover:bg-accent/50'
              } disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <span className="font-medium">{preset.label}</span>
              {checked && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                  مفعّلة
                </span>
              )}
            </button>
          );
        })}
      </div>

      {customMethods.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-xs font-semibold text-muted-foreground">طرق مخصصة</div>
          <div className="flex flex-wrap gap-2">
            {customMethods.map((m: PaymentMethodOption) => (
              <span
                key={m.id}
                className="flex items-center gap-1.5 rounded-full border border-border bg-background py-1 pl-1.5 pr-3 text-sm text-foreground"
              >
                {m.label}
                <button
                  type="button"
                  aria-label={`حذف طريقة الدفع ${m.label}`}
                  title="حذف"
                  onClick={() => removePaymentMethod(station.id, m.id)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 flex gap-2">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
          placeholder="إضافة طريقة مخصصة — مثال: NFC، QR، محفظة رقمية..."
        />
        <Button type="button" onClick={submit} disabled={!label.trim()} className="shrink-0">
          <Plus className="h-4 w-4" />
          إضافة
        </Button>
      </div>
    </div>
  );
}

type SettingsTab = 'general' | 'pos' | 'users' | 'invoice' | 'inventory' | 'printing' | 'currency' | 'voucherTypes';

interface SettingsTabDef {
  id: SettingsTab;
  label: string;
}

const TABS: SettingsTabDef[] = [
  { id: 'general', label: 'إعدادات عامة' },
  { id: 'pos', label: 'نقاط البيع' },
  { id: 'users', label: 'المستخدمون' },
  { id: 'currency', label: 'العملات' },
  { id: 'invoice', label: 'الفاتورة' },
  { id: 'inventory', label: 'المخزون' },
  { id: 'voucherTypes', label: 'أنواع السندات' },
  { id: 'printing', label: 'الطباعة' },
];

function PriceLevelsCard() {
  const qc = useQueryClient();
  const { data: levels, isLoading, isError, error } = useQuery({
    queryKey: ['price-levels'],
    queryFn: () => listPriceLevels({ includeInactive: true }),
  });

  const [draftName, setDraftName] = useState('');
  const [draftFactor, setDraftFactor] = useState(1);
  const [draftDefault, setDraftDefault] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editFactor, setEditFactor] = useState(1);
  const [editActive, setEditActive] = useState(true);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['price-levels'] });

  const createMut = useMutation({
    mutationFn: async () => createPriceLevel(draftName, draftFactor, draftDefault),
    onSuccess: () => {
      setDraftName('');
      setDraftFactor(1);
      setDraftDefault(false);
      invalidate();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'تعذر إنشاء مستوى السعر'),
  });

  const updateMut = useMutation({
    mutationFn: async () => {
      if (!editingId) return;
      await updatePriceLevel(editingId, {
        name: editName,
        factor: editFactor,
        isActive: editActive,
      });
    },
    onSuccess: () => {
      setEditingId(null);
      invalidate();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'تعذر تعديل مستوى السعر'),
  });

  const defaultMut = useMutation({
    mutationFn: async (id: string) => setDefaultPriceLevel(id),
    onSuccess: invalidate,
    onError: (err) => toast.error(err instanceof Error ? err.message : 'تعذر تعيين المستوى الافتراضي'),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => deletePriceLevel(id),
    onSuccess: invalidate,
    onError: (err) => toast.error(err instanceof Error ? err.message : 'تعذر حذف مستوى السعر'),
  });

  function startEdit(level: PriceLevelRow) {
    setEditingId(level.id);
    setEditName(level.name);
    setEditFactor(Number(level.factor));
    setEditActive(level.is_active);
  }

  if (isLoading) return <p className="text-sm text-muted-foreground">جارِ التحميل...</p>;
  if (isError)
    return <p className="text-sm text-destructive">{error instanceof Error ? error.message : 'خطأ في تحميل المستويات'}</p>;

  const sorted = [...(levels ?? [])].sort(
    (a, b) => Number(b.is_default) - Number(a.is_default)
  );

  return (
    <div className="space-y-3">
      {sorted.length === 0 ? (
        <EmptyState>
          لا توجد مستويات أسعار. أضف مستوى سعر أولاً.
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-secondary text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-right font-semibold">الاسم</th>
                <th className="px-3 py-2 text-right font-semibold">المعامل</th>
                <th className="px-3 py-2 text-right font-semibold">الحالة</th>
                <th className="px-3 py-2 text-right font-semibold">افتراضي</th>
                <th className="px-3 py-2" />
                <th className="px-3 py-2" />
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sorted.map((level) =>
                editingId === level.id ? (
                  <tr key={level.id} className="bg-accent/40">
                    <td className="px-3 py-2">
                      <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        min={0}
                        step="0.0001"
                        value={editFactor}
                        onChange={(e) => setEditFactor(Number(e.target.value))}
                        className="w-28"
                        dir="ltr"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Select value={editActive ? 'active' : 'inactive'} onChange={(e) => setEditActive(e.target.value === 'active')}>
                        <option value="active">نشط</option>
                        <option value="inactive">موقوف</option>
                      </Select>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{level.is_default ? 'نعم' : '—'}</td>
                    <td className="px-2 py-2">
                      <Button type="button"
                          onClick={() => updateMut.mutate()}
                          variant="outline">
                        حفظ
                      </Button>
                    </td>
                    <td className="px-2 py-2">
                      <Button type="button"
                          variant="ghost"
                          onClick={() => setEditingId(null)}
                        >
                        إلغاء
                      </Button>
                    </td>
                    <td className="px-2 py-2" />
                  </tr>
                ) : (
                  <tr key={level.id}>
                    <td className="px-3 py-2 font-medium text-foreground">{level.name}</td>
                    <td className="px-3 py-2 text-muted-foreground" dir="ltr">
                      {Number(level.factor)}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {level.is_active ? 'نشط' : 'موقوف'}
                    </td>
                    <td className="px-3 py-2">
                      {level.is_default ? (
                        <span className="text-xs font-semibold text-primary">افتراضي</span>
                      ) : (
                        <Button type="button"
                          variant="outline"
                          onClick={() => defaultMut.mutate(level.id)}
                        >
                          تعيين افتراضي
                        </Button>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <Button type="button" variant="ghost" onClick={() => startEdit(level)} aria-label="تعديل">
                        <Pencil className="size-4" />
                      </Button>
                    </td>
                    <td className="px-2 py-2">
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => deleteMut.mutate(level.id)}
                        aria-label="حذف"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </td>
                    <td className="px-2 py-2" />
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="rounded-lg border border-border p-3">
        <h4 className="mb-2 text-xs font-semibold text-muted-foreground">إضافة مستوى سعر</h4>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-40 flex-1">
            <Input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="اسم المستوى — مثال: سعر خاص"
            />
          </div>
          <div className="w-28">
            <Input
              type="number"
              min={0}
              step="0.0001"
              value={draftFactor}
              onChange={(e) => setDraftFactor(Number(e.target.value))}
              placeholder="المعامل"
              dir="ltr"
            />
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={draftDefault}
              onChange={(e) => setDraftDefault(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            افتراضي
          </label>
          <Button
            type="button"
            variant="outline"
            onClick={() => createMut.mutate()}
            disabled={!draftName.trim() || createMut.isPending}
          >
            <Plus className="size-4" />
            إضافة
          </Button>
        </div>
      </div>
    </div>
  );
}

function GeneralSettings() {
  const qc = useQueryClient();
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const monthNamesStyle = useSettingsStore((s) => s.monthNamesStyle);
  const setMonthNamesStyle = useSettingsStore((s) => s.setMonthNamesStyle);

  const { data: accounts = [] } = useQuery({
    queryKey: ['posting-accounts'],
    queryFn: () => listPostingAccounts(true),
  });
  const { data: journalSettings } = useQuery({
    queryKey: ['auto-journal-settings'],
    queryFn: getAutoJournalSettings,
  });

  const updateMutation = useMutation({
    mutationFn: (patch: Partial<AutoJournalSettings>) => {
      if (!journalSettings) return Promise.resolve();
      return updateAutoJournalSettings({ ...journalSettings, ...patch });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auto-journal-settings'] }),
  });

  const MAPPING_LABELS: Record<string, string> = {
    cash_account_id: 'الصندوق',
    inventory_account_id: 'المخزون',
    sales_income_account_id: 'المبيعات',
    cogs_account_id: 'تكلفة البضاعة',
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">المظهر</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          اختر ثيم التطبيق (فاتح أو داكن) أو استخدم إعدادات النظام تلقائياً.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => theme === 'dark' && toggleTheme()}
            className={`flex flex-col items-center gap-2 rounded-xl border p-4 transition-colors ${
              theme === 'light' ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent'
            }`}
          >
            <Sun className="h-6 w-6" />
            <span className="text-sm font-semibold">فاتح</span>
          </button>
          <button
            type="button"
            onClick={() => theme === 'light' && toggleTheme()}
            className={`flex flex-col items-center gap-2 rounded-xl border p-4 transition-colors ${
              theme === 'dark' ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent'
            }`}
          >
            <Moon className="h-6 w-6" />
            <span className="text-sm font-semibold">داكن</span>
          </button>
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">أسماء الشهور</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          اختر الصيغة المعروضة في منتقيات وتقاويم التواريخ (الفاتورة، التقارير، المواعيد...).
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => monthNamesStyle === 'western' && setMonthNamesStyle('levantine')}
            className={`flex flex-col items-center gap-1 rounded-xl border p-4 transition-colors ${
              monthNamesStyle === 'levantine'
                ? 'border-primary bg-primary/5'
                : 'border-border hover:bg-accent'
            }`}
          >
            <span className="text-sm font-semibold">مشرقية</span>
            <span className="text-xs text-muted-foreground">
              كانون الثاني، شباط، آذار
            </span>
          </button>
          <button
            type="button"
            onClick={() => monthNamesStyle === 'levantine' && setMonthNamesStyle('western')}
            className={`flex flex-col items-center gap-1 rounded-xl border p-4 transition-colors ${
              monthNamesStyle === 'western'
                ? 'border-primary bg-primary/5'
                : 'border-border hover:bg-accent'
            }`}
          >
            <span className="text-sm font-semibold">غربية</span>
            <span className="text-xs text-muted-foreground">
              يناير، فبراير، مارس
            </span>
          </button>
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">القيد التلقائي</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          اربط الحسابات التي تُستخدم تلقائياً في القيود المحاسبية عند تنفيذ عمليات البيع والشراء.
        </p>

        <div className="mt-4 space-y-3">
          {Object.entries(MAPPING_LABELS).map(([key, label]) => (
            <div key={key} className="flex items-center gap-3">
              <label className="w-32 shrink-0 text-sm font-medium text-foreground">{label}</label>
              <AccountAutoSelect
                accounts={accounts}
                value={accounts.find((a) => a.id === journalSettings?.[key as keyof AutoJournalSettings]) ?? null}
                onSelect={(acc) => updateMutation.mutate({ [key]: acc.id })}
                onClear={() => updateMutation.mutate({ [key]: null })}
                placeholder="لا تخصيص..."
                className="flex-1"
              />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function ActivationCode({ stationId }: { stationId: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setBusy(true);
    setError(null);
    setCode(null);
    try {
      const { generatePosActivationCode } = await import('@/services/syncService');
      const value = await generatePosActivationCode(stationId);
      setCode(value);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
 }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-border p-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-foreground">رمز تفعيل الجهاز</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          مرّره لموظفي نقطة البيع؛ ينتهي بعد 30 دقيقة ويُستهلك بعد أول استخدام.
        </p>
        {error && <p className="mt-1 text-[11px] text-destructive">{error}</p>}
        {code && (
          <p className="mt-1 text-lg font-bold tracking-[0.4em] text-primary" dir="ltr">
            {code}
          </p>
        )}
      </div>
      <Button type="button" variant="outline" onClick={generate} disabled={busy} className="shrink-0 px-3 py-1.5 text-xs">
        {busy ? 'جارٍ التوليد...' : 'توليد رمز'}
      </Button>
    </div>
  );
}

function StationBranch({ station }: { station: PosStation }) {
  const updateStation = usePosStationsStore((s) => s.updateStation);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { listBranches } = await import('@/services/syncService');
        const list = await listBranches();
        if (!cancelled) setBranches(list);
      } catch {
        // تجاهل — أبقِ القائمة فارغة
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!loaded) return null;
  if (branches.length === 0) return null;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <label className="block min-w-0 flex-1">
        <span className="mb-1 block text-xs font-semibold text-foreground">الفرع</span>
        <Select
          value={station.branch_id ?? ''}
          onChange={(e) => updateStation(station.id, { branch_id: e.target.value || null })}
          className="h-9 text-sm"
          aria-label="فرع نقطة البيع"
        >
          <option value="">
            {station.branch_id ? '' : '— اختر الفرع —'}
          </option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </label>
      {station.branch_id && (
        <button
          type="button"
          onClick={() => updateStation(station.id, { branch_id: null })}
          className="mt-5 inline-flex h-9 shrink-0 items-center rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          إزالة الفرع
        </button>
      )}
    </div>
  );
}

function PosSettings() {
  const stations = usePosStationsStore((s) => s.stations);
  const activeStationId = usePosStationsStore((s) => s.activeStationId);
  const addStation = usePosStationsStore((s) => s.addStation);
  const updateStation = usePosStationsStore((s) => s.updateStation);
  const removeStation = usePosStationsStore((s) => s.removeStation);
  const setActiveStationId = usePosStationsStore((s) => s.setActiveStationId);

  return (
    <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-foreground">نقاط الدفع</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              لكل نقطة بيع اسمها وطرق دفعها وإعداداتها الخاصة، ثم تتحدد النقطة المستخدمة من شاشة نقطة البيع.
            </p>
          </div>
          <Button type="button" onClick={addStation} className="shrink-0">
            <Plus className="h-4 w-4" />
            إضافة نقطة بيع
          </Button>
        </div>

        <div className="mt-4 space-y-4">
          {stations.map((station) => {
            const isActive = station.id === activeStationId;
            return (
              <div key={station.id} className="rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    title={isActive ? 'النقطة النشطة' : 'تعيين كنقطة نشطة'}
                    aria-label={isActive ? 'النقطة النشطة' : 'تعيين كنقطة نشطة'}
                    onClick={() => !isActive && setActiveStationId(station.id)}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                      isActive ? 'text-success' : 'text-muted-foreground hover:text-primary'
                    }`}
                  >
                    {isActive ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5" />}
                  </button>

                  <Input
                    value={station.name}
                    onChange={(e) => updateStation(station.id, { name: e.target.value })}
                    className="h-9 min-w-0 flex-1 text-sm font-semibold"
                    aria-label="اسم نقطة البيع"
                  />

                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      isActive ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {isActive ? 'النقطة النشطة' : 'غير نشطة'}
                  </span>

                  <button
                    type="button"
                    aria-label={`حذف ${station.name}`}
                    title="حذف النقطة"
                    onClick={() => removeStation(station.id)}
                    disabled={stations.length <= 1}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-1 divide-y divide-border">
                  <Toggle
                    checked={station.allowOversell}
                    onChange={(v) => updateStation(station.id, { allowOversell: v })}
                    label="السماح ببيع كمية أكبر من المخزون"
                    hint="Allow Sale More From Stock — عند التعطيل يُمْنع بيع كمية تتجاوز المخزون المتاح."
                  />
                </div>

                <StationMethods station={station} />
                <StationBranch station={station} />
                <ActivationCode stationId={station.id} />
              </div>
            );
          })}

          {stations.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">لا توجد نقاط دفع. أضف نقطة بيع أولاً.</p>
          )}
        </div>
    </Card>
  );
}

function EmptyTab({ title }: { title: string }) {
  return (
    <Card className="p-6">
      <EmptyState>
        <h3 className="mb-1 text-base font-bold text-foreground">{title}</h3>
        <p className="mx-auto max-w-sm text-sm text-muted-foreground">
          ستُضاف إعدادات هذه القسم قريباً في المراحل القادمة من التطبيق.
        </p>
      </EmptyState>
    </Card>
  );
}

const ROLE_LABELS: Record<string, string> = {
  manager: 'مدير',
  admin: 'مشرف',
  owner: 'مالك',
  cashier: 'كاشير',
  accountant: 'محاسب',
  viewer: 'مشاهد',
};

function UsersSettings() {
  const [users, setUsers] = useState<import('@/services/usersService').AppUser[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [limit, setLimit] = useState<UserLimit | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'manager' | 'cashier'>('cashier');
  const [branchId, setBranchId] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [u, b, l] = await Promise.all([listUsers(), listBranches(), checkUserLimit()]);
      setUsers(u);
      setBranches(b);
      setLimit(l);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  async function handleAddUser(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await createUser({
        email,
        password,
        full_name: fullName || undefined,
        role,
        branch_id: branchId || null,
      });
      setEmail('');
      setPassword('');
      setFullName('');
      setBranchId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <Card className="p-4">
      <div>
        <h2 className="text-sm font-bold text-foreground">المستخدمون</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          أضف كاشيراً ليعمل على نقطة بيع في أحد الفروع. كل مستخدم لديه اسم مستخدم وكلمة مرور خاصة به، ولا يصل إلا
          لنقطة البيع.
        </p>
        {limit && limit.max !== null && limit.max > 0 && (
          <div className="mt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">استهلاك عدد المستخدمين</span>
              <span className="text-muted-foreground">
                {limit.current} / {limit.max}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full ${limit.nearLimit ? 'bg-warning' : 'bg-primary'}`}
                style={{ width: `${Math.min(100, limit.usage_pct)}%` }}
              />
            </div>
            {!limit.allowed && (
              <p className="mt-1 text-[11px] text-destructive">{limit.message}</p>
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleAddUser} className="mt-4 grid grid-cols-2 gap-3">
        <Input
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="الاسم الكامل"
          className="col-span-2"
        />
        <Input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          required
          placeholder="البريد (اسم المستخدم)"
          dir="ltr"
        />
        <Input
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          required
          placeholder="كلمة المرور"
          dir="ltr"
        />
        <Select value={role} onChange={(e) => setRole(e.target.value as 'manager' | 'cashier')}>
          <option value="cashier">كاشير</option>
          <option value="manager">مدير</option>
        </Select>
        <Select value={branchId} onChange={(e) => setBranchId(e.target.value)}>
          <option value="">— الفرع —</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
        <Button type="submit" className="col-span-2" disabled={limit ? !limit.allowed : false}>
          {limit && !limit.allowed ? 'الحد الأقصى للمستخدمين مستنفد' : 'إضافة مستخدم'}
        </Button>
      </form>

      {error && <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <div className="mt-5 space-y-2">
        {loading && <p className="py-4 text-center text-sm text-muted-foreground">جارِ التحميل...</p>}
        {!loading && users.length === 0 && (
          <p className="py-4 text-center text-sm text-muted-foreground">لا يوجد مستخدمون بعد.</p>
        )}
        {users.map((u) => (
          <UserRow key={u.id} user={u} branches={branches} onChanged={() => void load()} />
        ))}
      </div>
    </Card>
  );
}

function UserRow({
  user,
  branches,
  onChanged,
}: {
  user: import('@/services/usersService').AppUser;
  branches: BranchOption[];
  onChanged: () => void;
}) {
  const [fullName, setFullName] = useState(user.full_name ?? '');
  const [role, setRole] = useState<string>(user.role);
  const [branchId, setBranchId] = useState(user.branch_id ?? '');
  const [passOpen, setPassOpen] = useState(false);
  const [newPass, setNewPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const saveDisabled =
    fullName === (user.full_name ?? '') && role === user.role && branchId === (user.branch_id ?? '');

  async function handleSave() {
    setBusy(true);
    setMsg(null);
    try {
      await updateUser({ user_id: user.id, full_name: fullName, role: role as never, branch_id: branchId || null });
      setMsg('تم الحفظ');
      onChanged();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPass() {
    setBusy(true);
    setMsg(null);
    try {
      await resetUserPassword(user.id, newPass);
      setNewPass('');
      setPassOpen(false);
      setMsg('تمت إعادة تعيين كلمة المرور');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
          {user.full_name || 'بدون اسم'}
          <span className="mx-1 text-muted-foreground">·</span>
          <span className="text-xs text-muted-foreground">{ROLE_LABELS[user.role] ?? user.role}</span>
        </p>
        <Button type="button" variant="outline" className="shrink-0 px-2.5 py-1 text-xs" onClick={() => setPassOpen((v) => !v)}>
          تغيير كلمة المرور
        </Button>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="الاسم" className="h-8 text-xs" />
        <Select value={role} onChange={(e) => setRole(e.target.value)} className="h-8 text-xs">
          <option value="manager">مدير</option>
          <option value="cashier">كاشير</option>
          <option value="admin">مشرف</option>
          <option value="accountant">محاسب</option>
        </Select>
        <Select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="h-8 text-xs">
          <option value="">— الفرع —</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <Button type="button" onClick={handleSave} disabled={busy || saveDisabled} className="h-8 px-3 text-xs">
          حفظ
        </Button>
        {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      </div>

      {passOpen && (
        <div className="mt-3 flex items-center gap-2">
          <Input
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            type="password"
            placeholder="كلمة مرور جديدة (6 أحرف فأكثر)"
            dir="ltr"
            className="h-8 flex-1 text-xs"
          />
          <Button type="button" onClick={handleResetPass} disabled={busy || newPass.length < 6} className="h-8 px-3 text-xs">
            تعيين
          </Button>
        </div>
      )}
    </div>
  );
}


function CurrencySettings() {
  const role = useAuthStore((s) => s.profile?.role);
  const canManage = isFullAccessRole(role);
  const base = useCurrencyStore((s) => s.base);
  const autoUpdate = useCurrencyStore((s) => s.autoUpdate);
  const lastAutoUpdate = useCurrencyStore((s) => s.lastAutoUpdate);
  const setAutoUpdate = useCurrencyStore((s) => s.setAutoUpdate);
  const [seeding, setSeeding] = useState(false);

  async function handleSeed() {
    setSeeding(true);
    try {
      const { seedMyCurrencies } = await import('@/services/currenciesService');
      await seedMyCurrencies();
      toast.success('تمت إضافة العملات الافتراضية');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر إضافة العملات الافتراضية');
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">العملة الأساسية للعرض</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          تُستخدَم هذه العملة في عرض الأسعار في جميع الشاشات (نقطة البيع، الفواتير، التقارير). يمكن للمدير تغييرها من صفحة
          "العملات".
        </p>
        {base ? (
          <div className="mt-3 flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
            <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">{base.code}</span>
            <span className="font-medium text-foreground">{base.name}</span>
            {base.symbol && <span className="text-muted-foreground">({base.symbol})</span>}
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">جارِ تحميل العملة الأساسية...</p>
        )}
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">التحديث التلقائي للأسعار</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          جلب سعر صرف اليوم تلقائياً من مصدر فرنكفورتر المجاني عند فتح التطبيق (مرة كل 24 ساعة).
        </p>

        <Toggle
          checked={autoUpdate}
          onChange={(v) => {
            if (!canManage) return;
            setAutoUpdate(v);
          }}
          label="السماح بالتحديث التلقائي لأسعار الصرف"
          hint="عند التفعيل سيُحدَّث سعر الصرف تلقائياً سواءً ارتفع أو انخفض، مما قد يغيّر القيم المعروضة في التطبيق دون تدخل يدوي."
        />

        {!canManage && (
          <p className="mt-2 rounded-md bg-warning/10 px-3 py-2 text-xs text-warning">
            هذه الخاصية متاحة للمدير والمشرف فقط.
          </p>
        )}

        {lastAutoUpdate && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            آخر تحديث تلقائي: {new Date(lastAutoUpdate).toLocaleString('ar')}
          </p>
        )}
      </Card>

      {canManage && (
        <Card className="p-4">
          <h2 className="text-sm font-bold text-foreground">العملات الافتراضية</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            إضافة مجموعة العملات الافتراضية (العربية + العالمية) إلى نظامك.
          </p>
          <Button type="button" variant="outline" onClick={handleSeed} disabled={seeding} className="mt-3">
            <Download className={`ml-1 size-4 ${seeding ? 'animate-spin' : ''}`} />
            {seeding ? 'جارِ الإضافة...' : 'إضافة عملات افتراضية'}
          </Button>
        </Card>
      )}
    </div>
  );
}

function EditableTagList({
  items,
  onAdd,
  onRemove,
  placeholder,
  onRestore,
  minCount = 1,
}: {
  items: string[];
  onAdd: (label: string) => void;
  onRemove: (label: string) => void;
  placeholder: string;
  onRestore?: () => void;
  minCount?: number;
}) {
  const [label, setLabel] = useState('');

  const submit = () => {
    if (!label.trim()) return;
    onAdd(label.trim());
    setLabel('');
  };

  return (
    <div>
      {items.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {items.map((m) => (
            <span
              key={m}
              className="flex items-center gap-1.5 rounded-full border border-border bg-background py-1 pl-1.5 pr-3 text-sm text-foreground"
            >
              {m}
              <button
                type="button"
                aria-label={`حذف ${m}`}
                title="حذف"
                onClick={() => onRemove(m)}
                disabled={items.length <= minCount}
                className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">لا توجد عناصر بعد.</p>
      )}

      <div className="mt-3 flex gap-2">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
          placeholder={placeholder}
        />
        <Button type="button" onClick={submit} disabled={!label.trim()} className="shrink-0">
          <Plus className="h-4 w-4" />
          إضافة
        </Button>
        {onRestore && (
          <Button type="button" variant="outline" onClick={onRestore} className="shrink-0">
            استعادة الافتراضي
          </Button>
        )}
      </div>
    </div>
  );
}

function SectionScopeSetting({
  sections,
  onChange,
  label,
  hint,
}: {
  sections: InvoiceSectionId[];
  onChange: (next: InvoiceSectionId[]) => void;
  label: string;
  hint: string;
}) {
  const enabled = sections.length > 0;
  const selected = new Set(sections);

  const toggleSwitch = (value: boolean) => {
    if (value) onChange(['sales']);
    else onChange([]);
  };

  const toggleSection = (id: InvoiceSectionId) => {
    const next = selected.has(id)
      ? sections.filter((s) => s !== id)
      : [...sections, id];
    if (next.length > 0) onChange(next);
  };

  return (
    <div className="py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-foreground">{label}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={label}
          onClick={() => toggleSwitch(!enabled)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${enabled ? 'bg-primary' : 'bg-border'}`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-background shadow transition-transform ${
              enabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {enabled && (
        <div className="mt-3 border-t border-border pt-3">
          <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
            يطبَّق على الأقسام:
          </div>
          <div className="flex flex-wrap gap-2">
            {INVOICE_SECTIONS.map((sec) => {
              const active = selected.has(sec.id);
              const isLast = active && sections.length === 1;
              return (
                <button
                  key={sec.id}
                  type="button"
                  role="checkbox"
                  aria-checked={active}
                  onClick={() => toggleSection(sec.id)}
                  disabled={isLast}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:bg-accent/50'
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  <span
                    className={`flex h-3.5 w-3.5 items-center justify-center rounded-full border ${
                      active ? 'border-primary bg-primary' : 'border-border'
                    }`}
                  >
                    {active && <CheckCircle2 className="h-3 w-3 text-white" />}
                  </span>
                  {sec.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function DefaultAccountsCard() {
  const defaultAccountIds = useSettingsStore((s) => s.defaultAccountIds);
  const setDefaultAccountIds = useSettingsStore((s) => s.setDefaultAccountIds);
  const { data: accounts = [] } = useQuery({
    queryKey: ['posting-accounts'],
    queryFn: () => listPostingAccounts(),
  });

  function update(key: keyof DefaultAccountIds, value: string | null) {
    const next: DefaultAccountIds = {
      ...defaultAccountIds,
      [key]: value === '' ? null : value,
    };
    setDefaultAccountIds(next);
  }

  function accountOf(id: string | null | undefined): AccountRow | null {
    if (!id) return null;
    return accounts.find((a) => a.id === id) ?? null;
  }

  const DEFAULT_ACCOUNTS_MAPPING: Array<{
    key: keyof DefaultAccountIds;
    label: string;
  }> = [
    { key: 'revenue_account_id', label: 'حساب إيراد المبيعات' },
    { key: 'cogs_account_id', label: 'حساب تكلفة البضاعة (COGS)' },
    { key: 'inventory_account_id', label: 'حساب المخزون' },
    { key: 'purchase_account_id', label: 'حساب المشتريات' },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {DEFAULT_ACCOUNTS_MAPPING.map(({ key, label }) => (
        <div key={key}>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">{label}</label>
          <AccountAutoSelect
            accounts={accounts}
            value={accountOf(defaultAccountIds[key])}
            onSelect={(acc) => update(key, acc.id)}
            onClear={() => update(key, null)}
            placeholder="لا تخصيص..."
          />
        </div>
      ))}
      <div className="sm:col-span-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => setDefaultAccountIds(EMPTY_DEFAULT_ACCOUNT_IDS)}
        >
          مسح الحسابات الافتراضية
        </Button>
      </div>
    </div>
  );
}

function InvoiceSettings() {
  const oversellSections = useSettingsStore((s) => s.oversellSections);
  const setOversellSections = useSettingsStore((s) => s.setOversellSections);
  const nonStockItemSections = useSettingsStore((s) => s.nonStockItemSections);
  const setNonStockItemSections = useSettingsStore((s) => s.setNonStockItemSections);
  const paymentMethods = useSettingsStore((s) => s.paymentMethods);
  const setPaymentMethods = useSettingsStore((s) => s.setPaymentMethods);
  const defaultCostMethod = useSettingsStore((s) => s.defaultCostMethod);
  const setDefaultCostMethod = useSettingsStore((s) => s.setDefaultCostMethod);
  const defaultVatRate = useSettingsStore((s) => s.defaultVatRate);
  const setDefaultVatRate = useSettingsStore((s) => s.setDefaultVatRate);

  const addPaymentMethod = (label: string) => {
    if (paymentMethods.includes(label)) return;
    setPaymentMethods([...paymentMethods, label]);
  };
  const removePaymentMethod = (label: string) =>
    setPaymentMethods(paymentMethods.filter((m) => m !== label));

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">البيع والمخزون</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          اختر لكل إعداد أقسام الفواتير التي يُطبَّق عليها. عندما يكون الإعداد مغلقاً لا يُسمح به في أي قسم.
        </p>
        <div className="mt-2 divide-y divide-border">
          <SectionScopeSetting
            sections={oversellSections}
            onChange={setOversellSections}
            label="السماح بالبيع أكثر من الكمية المستودعية"
            hint="السماح بتجاوز الكمية المتوفرة في المستودع في الأقسام المحددة."
          />
          <SectionScopeSetting
            sections={nonStockItemSections}
            onChange={setNonStockItemSections}
            label="السماح ببيع مادة ليست في المستودع"
            hint="السماح بإدخال مادة غير مدرجة في سجل المستودع في الأقسام المحددة."
          />
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">طريقة التكلفة الافتراضية</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          تُطبق عند إضافة مادة جديدة، وتبقى قابلة للتعديل لكل مادة من بطاقة المادة.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="radio"
              checked={defaultCostMethod === 'fifo'}
              onChange={() => setDefaultCostMethod('fifo')}
              className="h-4 w-4 accent-primary"
            />
            FIFO — الوارد أولاً يُصرف أولاً
          </label>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="radio"
              checked={defaultCostMethod === 'average'}
              onChange={() => setDefaultCostMethod('average')}
              className="h-4 w-4 accent-primary"
            />
            المتوسط المرجح (WAC)
          </label>
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">نسبة الضريبة الافتراضية</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          تُطبق على المواد الجديدة عند إنشائها، وتبقى قابلة للتعديل لكل مادة من بطاقة المادة.
        </p>
        <div className="mt-3 flex max-w-52 items-center gap-2">
          <input
            type="number"
            min={0}
            max={100}
            step="0.001"
            value={defaultVatRate}
            onChange={(e) => setDefaultVatRate(Math.max(0, Number(e.target.value)))}
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
          />
          <span className="text-sm text-muted-foreground">%</span>
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">طرائق الدفع</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          حدد طرائق الدفع المتاحة في الفاتورة (نقدي، آجل، جزئي، تحويل بنكي، QR...) أو أضف ما تريد واحذف ما لا تحتاجه.
        </p>
        <EditableTagList
          items={paymentMethods}
          onAdd={addPaymentMethod}
          onRemove={removePaymentMethod}
          placeholder="إضافة طريقة دفع — مثال: NFC، بطاقة ائتمان، محفظة رقمية..."
          onRestore={() => setPaymentMethods(DEFAULT_INVOICE_PAYMENT_METHODS)}
        />
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">مستويات الأسعار</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          أدر مستويات أسعار البيع المتاحة للمواد (سعر البيع، الجملة، المستهلك...) من قاعدة البيانات. تُحفظ مستويات الأسعار على الخادم وتُستخدم في بطاقة المادة.
        </p>
        <div className="mt-3">
          <PriceLevelsCard />
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">الحسابات الافتراضية للمواد</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          تُطبق هذه الحسابات على المواد الجديدة عند إنشائها، وتبقى قابلة للتعديل لكل مادة من بطاقة المادة (تبويب الخيارات).
        </p>
        <div className="mt-3">
          <DefaultAccountsCard />
        </div>
      </Card>
    </div>
  );
}

function InventorySettings() {
  const allowDelete = useSettingsStore((s) => s.allowDeleteWarehouseWithStock);
  const setAllowDelete = useSettingsStore((s) => s.setAllowDeleteWarehouseWithStock);

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h2 className="text-sm font-bold text-foreground">المستودعات</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          إعدادات عامة تتعلق بإدارة المستودعات والمخزون.
        </p>
        <div className="mt-3 divide-y divide-border">
          <Toggle
            checked={allowDelete}
            onChange={setAllowDelete}
            label="السماح بحذف المستودع حتى لو يحتوي على منتجات أو مخزون"
            hint="عند التعطيل، يُمنع حذف أي مستودع فيه أرصدة أو منتجات مرتبطة."
          />
        </div>
      </Card>
    </div>
  );
}

function VoucherTypesSettings() {
  const { customTypes, addType, updateType, removeType, resetToDefaults } = useVoucherTypesStore();
  const defaults = DEFAULT_VOUCHER_TYPES;

  const [newTitle, setNewTitle] = useState('');
  const [newPrefix, setNewPrefix] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newLines, setNewLines] = useState(2);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPrefix, setEditPrefix] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editLines, setEditLines] = useState(2);

  function handleAdd() {
    if (!newTitle.trim() || !newPrefix.trim()) return;
    addType({
      title: newTitle.trim(),
      description: newDesc.trim(),
      prefix: newPrefix.trim().toUpperCase(),
      initialLines: Math.max(2, newLines),
    });
    setNewTitle('');
    setNewPrefix('');
    setNewDesc('');
    setNewLines(2);
  }

  function startEdit(t: CustomVoucherType) {
    setEditingId(t.id);
    setEditTitle(t.title);
    setEditPrefix(t.prefix);
    setEditDesc(t.description);
    setEditLines(t.initialLines);
  }

  function saveEdit() {
    if (!editingId || !editTitle.trim() || !editPrefix.trim()) return;
    updateType(editingId, {
      title: editTitle.trim(),
      description: editDesc.trim(),
      prefix: editPrefix.trim().toUpperCase(),
      initialLines: Math.max(2, editLines),
    });
    setEditingId(null);
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h3 className="mb-3 text-sm font-bold text-foreground">أنواع السندات</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          أنشئ أنواعاً مخصصة للسندات المحاسبية. الأنواع الافتراضية لا يمكن حذفها.
        </p>

        {/* إضافة نوع جديد */}
        <div className="mb-4 rounded-lg border border-border/50 bg-muted/30 p-3">
          <div className="mb-2 text-xs font-semibold text-foreground">إضافة نوع جديد</div>
          <div className="grid gap-2 sm:grid-cols-4">
            <Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="اسم النوع" />
            <Input value={newPrefix} onChange={(e) => setNewPrefix(e.target.value)} placeholder="البادئة (مثل: JE)" maxLength={4} />
            <Input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="الوصف" />
            <Input
              type="number"
              value={newLines}
              onChange={(e) => setNewLines(Math.max(2, Number(e.target.value)))}
              min={2}
              max={10}
              placeholder="عدد الأسطر"
            />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Button onClick={handleAdd} disabled={!newTitle.trim() || !newPrefix.trim()}>
              <Plus className="h-4 w-4" /> إضافة
            </Button>
            <span className="text-[10px] text-muted-foreground">البادئة تظهر في رقم السند (مثل: INV-001)</span>
          </div>
        </div>

        {/* قائمة الأنواع */}
        <div className="space-y-2">
          {defaults.map((t) => (
            <div key={t.id} className="flex items-center gap-3 rounded-lg border border-border/70 bg-card px-3 py-2.5">
              <span className="shrink-0 text-primary-foreground bg-primary rounded-md p-1.5">
                <FileText className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">{t.title}</span>
                <span className="block text-xs text-muted-foreground">{t.description}</span>
              </div>
              <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-[10px] font-mono text-muted-foreground">{t.prefix}</span>
              <span className="shrink-0 text-[10px] text-muted-foreground">{t.initialLines} أسطر</span>
              <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">افتراضي</span>
            </div>
          ))}
          {customTypes.map((t) => (
            <div key={t.id} className="flex items-center gap-3 rounded-lg border border-border/70 bg-card px-3 py-2.5">
              <span className="shrink-0 text-primary-foreground bg-primary rounded-md p-1.5">
                <FileText className="h-4 w-4" />
              </span>
              {editingId === t.id ? (
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex gap-2">
                    <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="الاسم" className="h-7 text-xs" />
                    <Input value={editPrefix} onChange={(e) => setEditPrefix(e.target.value)} placeholder="البادئة" maxLength={4} className="h-7 w-20 text-xs" />
                    <Input
                      type="number"
                      value={editLines}
                      onChange={(e) => setEditLines(Math.max(2, Number(e.target.value)))}
                      min={2}
                      max={10}
                      className="h-7 w-16 text-xs"
                    />
                  </div>
                  <Input value={editDesc} onChange={(e) => setEditDesc(e.target.value)} placeholder="الوصف" className="h-7 text-xs" />
                </div>
              ) : (
                <div className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">{t.title}</span>
                  <span className="block text-xs text-muted-foreground">{t.description}</span>
                </div>
              )}
              <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-[10px] font-mono text-muted-foreground">{t.prefix}</span>
              <span className="shrink-0 text-[10px] text-muted-foreground">{t.initialLines} أسطر</span>
              <div className="flex shrink-0 items-center gap-1">
                {editingId === t.id ? (
                  <>
                    <Button variant="outline" onClick={() => setEditingId(null)} className="h-7 px-2 text-xs">إلغاء</Button>
                    <Button onClick={saveEdit} className="h-7 px-2 text-xs">حفظ</Button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => startEdit(t)}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                      title="تعديل"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeType(t.id)}
                      className="rounded-md p-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      title="حذف"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        {customTypes.length > 0 && (
          <div className="mt-3 flex justify-end">
            <Button variant="outline" onClick={resetToDefaults} className="text-xs">
              استعادة الافتراضي
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

export function Settings() {
  const [tab, setTab] = useState<SettingsTab>('general');
  return (
    <div className="mx-auto max-w-5xl p-4">
      <header className="mb-4">
        <h1 className="text-2xl font-bold">إعدادات التطبيق</h1>
        <p className="text-sm text-muted-foreground">تُحفظ الإعدادات محلياً على هذا الجهاز.</p>
      </header>

      <div role="tablist" aria-label="إعدادات التطبيق" className="mb-4 flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`relative -mb-px rounded-t-md px-4 py-2 text-sm font-semibold transition-colors ${
              tab === t.id
                ? 'text-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.label}
            {tab === t.id && <span className="absolute inset-x-2 -bottom-px h-0.5 bg-primary" />}
          </button>
        ))}
      </div>

      {tab === 'general' && <GeneralSettings />}
      {tab === 'pos' && <PosSettings />}
      {tab === 'users' && <UsersSettings />}
      {tab === 'currency' && <CurrencySettings />}
      {tab === 'invoice' && <InvoiceSettings />}
      {tab === 'inventory' && <InventorySettings />}
      {tab === 'voucherTypes' && <VoucherTypesSettings />}
      {tab === 'printing' && <EmptyTab title="إعدادات الطباعة" />}
    </div>
  );
}