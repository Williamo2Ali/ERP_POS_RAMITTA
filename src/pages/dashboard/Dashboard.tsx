import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { getDashboardData, type RecentTransaction } from '@/services/dashboardService';
import { listCurrencies } from '@/services/currenciesService';
import { useRealtimeSales } from '@/hooks/useRealtimeSales';
import { Badge, Card, EmptyState, Spinner } from '@/components/ui/ui';
import { KpiDelta, LineChart, ProgressBar, DualLineChart } from '@/components/charts/Charts';
import { formatCurrency, formatDate, formatNumber } from '@/lib/formatters';

const currency = 'SAR';

export function Dashboard() {
  const profile = useAuthStore((s) => s.profile);
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: getDashboardData,
    refetchInterval: 60_000,
  });

  // العملة الأساسية للنشاط (للعرض) — تسترجع كود العملة المعتمدة أساسية
  const { data: currencies = [] } = useQuery({
    queryKey: ['currencies'],
    queryFn: listCurrencies,
    staleTime: 60_000,
  });
  const activeCurrency = currencies.find((c) => c.is_base)?.code ?? currency;

  // بث المبيعات: حدّث لوحة التحكم فور تسجيل أي فاتورة في أي فرع
  useRealtimeSales(profile?.business_id, () => {
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  });

  const k = data?.kpis;

  return (
    <div dir="rtl" className="space-y-6">
      {/* العنوان والترحيب */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">لوحة التحكم</h1>
          <p className="text-sm text-muted-foreground">
            مرحباً {profile?.full_name ?? ''} — هذا ملخص أداء نشاطك اليوم. جميع القيم محدّثة لحظياً.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
          <span className="h-2 w-2 animate-pulse rounded-full bg-success" />
          {new Intl.DateTimeFormat('ar', { dateStyle: 'full' }).format(new Date())}
        </span>
      </div>

      {isError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          تعذّر تحميل بيانات اللوحة: {error instanceof Error ? error.message : 'خطأ غير معروف'}
        </div>
      )}

      {isLoading && !data ? (
        <Spinner label="جارِ تحميل لوحة التحكم..." />
      ) : !data ? (
        <EmptyState>لا توجد بيانات بعد لإنشاء لوحة التحكم.</EmptyState>
      ) : (
        <>
          {/* الصف الأول: بطاقات المؤشرات الأربعة (من اليمين لليسار) */}
          {k && <KpiCards k={k} currency={activeCurrency} />}

          {/* الصف الأول-ب: بطاقات نقاط البيع */}
          <PosCards pos={data.pos} />

          {/* الصف الثاني: الرسوم البيانية اليومية والأرباح */}
          <DailySalesProfitCard data={data} />

          {/* الصف الثالث: حركة المبيعات والنواقص — كل منهما 50% */}
          <div dir="rtl" className="grid items-stretch gap-6 lg:grid-cols-2">
            <SalesTrendCard data={data} />
            <LowStockCard items={data.lowStock} />
          </div>

          {/* الصف الرابع: الأكثر مبيعاً والديون المستحقة — كل منهما 50% */}
          <div dir="rtl" className="grid items-stretch gap-6 lg:grid-cols-2">
            <TopProductsCard data={data} currency={activeCurrency} />
            <OverdueCard items={data.overdueInvoices} currency={activeCurrency} />
          </div>

          {/* الصف الخامس: جدول آخر الحركات */}
          <RecentTransactionsCard items={data.recentTransactions} currency={activeCurrency} />
        </>
      )}
    </div>
  );
}

/* ---------- بطاقات المؤشرات ---------- */
interface KpiShape {
  todaySales: number;
  todayGrowthPercent: number;
  monthRevenue: number;
  monthProfit: number;
  monthExpenses: number;
  cashBalance: number;
  invoicesCountToday: number;
}

const kpiCards: {
  key: keyof KpiShape;
  title: string;
  icon: string;
  tone: string;
  money: boolean;
  delta?: (k: KpiShape) => number;
  deltaLabel?: string;
}[] = [
  {
    key: 'todaySales',
    title: 'مبيعات اليوم',
    icon: '₪',
    tone: 'from-indigo-500 to-blue-500',
    money: true,
    delta: (k) => k.todayGrowthPercent,
    deltaLabel: 'مقارنة بأمس',
  },
  {
    key: 'monthProfit',
    title: 'صافي الربح (الشهر)',
    icon: '☰',
    tone: 'from-emerald-500 to-teal-500',
    money: true,
  },
  {
    key: 'monthExpenses',
    title: 'المصروفات التشغيلية (الشهر)',
    icon: '◉',
    tone: 'from-rose-500 to-orange-500',
    money: true,
  },
  {
    key: 'cashBalance',
    title: 'النقدية الحالية (خزينة/بنوك)',
    icon: '●',
    tone: 'from-amber-500 to-yellow-500',
    money: true,
  },
];

function KpiCards({ k, currency }: { k: KpiShape; currency: string }) {
  return (
    <div dir="rtl" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {kpiCards.map((c) => {
        const v = k[c.key];
        const delta = c.delta?.(k);
        return (
          <Card key={c.key} className="relative overflow-hidden p-4">
            <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${c.tone}`} />
            <div className="flex items-start justify-between">
              <p className="text-sm font-medium text-muted-foreground">{c.title}</p>
              <span className={`flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br text-primary-foreground ${c.tone}`}>
                {c.icon}
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold tracking-tight text-foreground">
              {c.money ? formatCurrency(v, currency) : formatNumber(v as number, 0)}
            </p>
            <div className="mt-1 flex items-center gap-2 text-xs">
              {c.delta && delta !== undefined && (
                <>
                  <KpiDelta value={delta} />
                  <span className="text-muted-foreground">{c.deltaLabel}</span>
                </>
              )}
              {c.key === 'monthProfit' && (
                <span className="text-muted-foreground">{formatCurrency(k.monthRevenue, currency)} إيراد</span>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

/* ---------- بطاقات نقاط البيع (POS) ---------- */
export interface PosShape {
  totalTerminals: number;
  openTerminals: number;
  closedTerminals: number;
}

const posCards: {
  key: keyof PosShape;
  title: string;
  subtitle: string;
  icon: string;
  tone: string;
}[] = [
  {
    key: 'totalTerminals',
    title: 'إجمالي نقاط البيع',
    subtitle: 'جميع الجلسات المسجّلة',
    icon: '⊞',
    tone: 'from-violet-500 to-purple-500',
  },
  {
    key: 'openTerminals',
    title: 'نقاط البيع النشطة (مفتوحة)',
    subtitle: 'ساريّة حالياً',
    icon: '●',
    tone: 'from-emerald-500 to-green-500',
  },
  {
    key: 'closedTerminals',
    title: 'نقاط البيع المغلقة',
    subtitle: 'جلسات مُقفلة',
    icon: '◼',
    tone: 'from-slate-500 to-slate-600',
  },
];

function PosCards({ pos }: { pos: PosShape }) {
  return (
    <div dir="rtl" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {posCards.map((c) => {
        const v = pos[c.key] as number;
        return (
          <Card key={c.key} className="relative overflow-hidden p-4">
            <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${c.tone}`} />
            <div className="flex items-start justify-between">
              <p className="text-sm font-medium text-muted-foreground">{c.title}</p>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-primary-foreground ${c.tone}`}>
                {c.icon}
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight text-foreground">{v}</p>
            <p className="mt-1 text-xs text-muted-foreground">{c.subtitle}</p>
          </Card>
        );
      })}
    </div>
  );
}

/* ---------- المبيعات والأرباح اليومية ---------- */
function DailySalesProfitCard({ data }: { data: DashboardDataLike }) {
  const hasData = (data.dailySalesProfit ?? []).some((d) => d.sales > 0 || d.profit > 0);
  return (
    <Card dir="rtl" className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">المبيعات والأرباح اليومية</h2>
          <p className="text-xs text-muted-foreground">مقارنة الإيرادات بصافي الربح خلال آخر 7 أيام</p>
        </div>
        <Badge tone="default">آخر 7 أيام</Badge>
      </div>
      {hasData ? (
        <DualLineChart data={data.dailySalesProfit} />
      ) : (
        <EmptyState>لا توجد بيانات مبيعات بعد — سيعرض الرسم المبيعات والأرباح اليومية فور إدخال فواتير.</EmptyState>
      )}
    </Card>
  );
}

/* ---------- حركة المبيعات ---------- */
interface SalesProfitPoint {
  label: string;
  sales: number;
  profit: number;
}

interface DashboardDataLike {
  weeklySales: { label: string; value: number }[];
  topProducts: { name: string; quantity: number; revenue: number; profit: number }[];
  dailySalesProfit: SalesProfitPoint[];
  hasSales: boolean;
}

function SalesTrendCard({ data }: { data: DashboardDataLike }) {
  return (
    <Card dir="rtl" className="flex h-[430px] flex-col p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground">حركة المبيعات (آخر 7 أيام)</h2>
          <p className="text-xs text-muted-foreground">لتحديد أوقات الذروة</p>
        </div>
        <Badge tone="default">أسبوعي</Badge>
      </div>
      <div className="flex min-h-0 flex-1 items-center">
        {data.hasSales ? (
          <LineChart data={data.weeklySales} />
        ) : (
          <EmptyState>لا توجد مبيعات مسجّلة بعد — أضف عملية بيع أولى من نقطة البيع.</EmptyState>
        )}
      </div>
    </Card>
  );
}

function TopProductsCard({ data, currency }: { data: DashboardDataLike; currency: string }) {
  const maxRevenue = Math.max(...data.topProducts.map((p) => p.revenue), 1);
  return (
    <Card dir="rtl" className="flex h-[430px] flex-col p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground">أكثر المنتجات مبيعاً</h2>
          <p className="text-xs text-muted-foreground">حسب إيرادات الشهر الحالي</p>
        </div>
        <Badge tone="default">أعلى 5</Badge>
      </div>
      <div className="min-h-0 flex-1 flex-col justify-center space-y-4 overflow-y-auto">
        {data.topProducts.length > 0 ? (
          data.topProducts.map((p, i) => (
            <ProgressBar
              key={p.name}
              label={`${i + 1}. ${p.name}`}
              sublabel={`${formatCurrency(p.revenue, currency)} • ${formatNumber(p.quantity, 0)}`}
              value={p.revenue}
              max={maxRevenue}
              color={['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'][i % 5]}
            />
          ))
        ) : (
          <div className="flex min-h-0 flex-1 items-center">
            <EmptyState>لا توجد مبيعات مسجّلة بعد لعرض المنتجات الأكثر مبيعاً.</EmptyState>
          </div>
        )}
      </div>
    </Card>
  );
}

/* ---------- النواقص ---------- */
interface LowStockLike {
  productId: string;
  name: string;
  sku: string | null;
  unit: string | null;
  quantityOnHand: number;
  reorderLevel: number;
  warehouseId: string;
  warehouseName: string | null;
}

function LowStockCard({ items }: { items: LowStockLike[] }) {
  return (
    <Card dir="rtl" className="flex h-[430px] flex-col p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">تنبيهات النواقص (Low Stock)</h2>
        <Badge tone={items.length > 0 ? 'warning' : 'success'}>
          {items.length > 0 ? `${items.length} أصناف` : 'مخزون سليم'}
        </Badge>
      </div>
      {items.length === 0 ? (
        <div className="flex min-h-0 flex-1 items-center">
          <EmptyState>لا توجد أصناف وصلت حد إعادة الطلب.</EmptyState>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
          {items.map((it) => (
            <li key={it.productId} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{it.name}</p>
                <p className="text-xs text-muted-foreground">
                  {it.sku ? `SKU: ${it.sku} • ` : ''}
                  {it.warehouseName ?? ''} • المتبقي {formatNumber(it.quantityOnHand, 2)} {it.unit ?? ''}
                </p>
              </div>
              <span className="shrink-0 text-xs font-semibold text-destructive">
                ≤ {formatNumber(it.reorderLevel, 2)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ---------- الديون المستحقة ---------- */
function OverdueCard({ items, currency }: { items: RecentTransaction[]; currency: string }) {
  return (
    <Card dir="rtl" className="flex h-[430px] flex-col p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">ديون مستحقة</h2>
        <Badge tone={items.length > 0 ? 'danger' : 'success'}>
          {items.length > 0 ? `${items.length} فواتير` : 'لا توجد'}
        </Badge>
      </div>
      {items.length === 0 ? (
        <div className="flex min-h-0 flex-1 items-center">
          <EmptyState>لا توجد فواتير غير مدفوعة بالكامل.</EmptyState>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{it.label}</p>
                <p className="text-xs text-muted-foreground">
                  {it.number} • {formatDate(it.date)}
                </p>
              </div>
              <span className="shrink-0 text-xs font-semibold text-destructive">
                {formatCurrency(it.amount, currency)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ---------- آخر الحركات ---------- */
function txTone(status: RecentTransaction['status']): 'success' | 'warning' | 'default' {
  if (status === 'paid') return 'success';
  if (status === 'pending') return 'warning';
  return 'default';
}

function txStatusLabel(status: RecentTransaction['status']): string {
  if (status === 'paid') return 'مدفوعة';
  if (status === 'pending') return 'معلّقة';
  return 'مسجّلة';
}

function txKindLabel(kind: RecentTransaction['kind']): string {
  if (kind === 'sale') return 'فاتورة بيع';
  if (kind === 'payment_in') return 'سند قبض';
  return 'سند صرف';
}

function RecentTransactionsCard({ items, currency }: { items: RecentTransaction[]; currency: string }) {
  return (
    <Card dir="rtl" className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground">آخر الحركات</h2>
          <p className="text-xs text-muted-foreground">أحدث فواتير المبيعات وسندات القبض/الصرف</p>
        </div>
        <Badge tone="default">{items.length} عملية</Badge>
      </div>

      {items.length === 0 ? (
        <EmptyState>لا توجد حركات بعد — تظهر هنا فواتير البيع وسندات الدفع الحديثة.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border text-right text-xs text-muted-foreground">
                <th className="pb-2 pr-2 font-medium">النوع</th>
                <th className="pb-2 pr-2 font-medium">العميل / الجهة</th>
                <th className="pb-2 pr-2 font-medium">المبلغ</th>
                <th className="pb-2 pr-2 font-medium">التاريخ</th>
                <th className="pb-2 font-medium">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="py-2.5 pr-2">
                    <Badge tone="default">{txKindLabel(it.kind)}</Badge>
                  </td>
                  <td className="py-2.5 pr-2 font-medium text-foreground">
                    {it.label}
                    {it.number && <span className="mr-1 text-xs text-muted-foreground">({it.number})</span>}
                  </td>
                  <td
                    className={`py-2.5 pr-2 font-semibold ${
                      it.kind === 'payment_out' ? 'text-destructive' : 'text-foreground'
                    }`}
                  >
                    {formatCurrency(it.amount, currency)}
                  </td>
                  <td className="py-2.5 pr-2 text-muted-foreground">{formatDate(it.date)}</td>
                  <td className="py-2.5">
                    <Badge tone={txTone(it.status)}>{txStatusLabel(it.status)}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
