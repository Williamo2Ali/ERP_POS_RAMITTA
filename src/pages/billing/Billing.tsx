import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, ErrorBox, Modal, Spinner } from '@/components/ui/ui';
import {
  getMySubscription,
  listPlans,
  type Plan,
  type Subscription,
} from '@/services/subscriptionsService';
import { formatCurrency, formatNumber } from '@/lib/formatters';

export function Billing() {
  const { data: sub, isLoading, isError, error } = useQuery({
    queryKey: ['subscription'],
    queryFn: getMySubscription,
  });
  const { data: plans } = useQuery({ queryKey: ['plans'], queryFn: listPlans });
  const [infoPlan, setInfoPlan] = useState<Plan | null>(null);

  if (isLoading) return <Spinner label="جارِ تحميل بيانات الاشتراك..." />;
  if (isError) return <ErrorBox message={error instanceof Error ? error.message : 'خطأ في تحميل الاشتراك'} />;
  if (!sub) return <ErrorBox message="لا توجد بيانات اشتراك مرتبطة بحسابك." />;

  return (
    <div dir="rtl" className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">الاشتراكات والباقات</h1>
        <p className="text-sm text-muted-foreground">
          أدر خطتك وحدود الاستخدام: عدد المواد ونقاط البيع والمخازن والمستخدمين.
        </p>
      </div>

      <CurrentPlanCard sub={sub} />
      <PlansGrid
        plans={plans ?? []}
        currentPlan={sub.plan}
        onUpgrade={(plan) => {
          const found = (plans ?? []).find((p) => p.code === plan) ?? null;
          setInfoPlan(found);
        }}
      />

      <Modal
        open={!!infoPlan}
        onClose={() => setInfoPlan(null)}
        title={infoPlan ? `باقة ${infoPlan.name}` : 'الاشتراك'}
      >
        <div className="space-y-3 text-sm leading-relaxed">
          <p className="font-bold text-foreground">
            الاشتراكات والترقيات بإدارة الإدارة فقط — لا يوجد اشتراك ذاتي من هنا.
          </p>
          <p className="text-muted-foreground">
            للاشتراك في هذه الباقة أو الترقية إليها: أتمم الدفع ثم تواصل معنا عبر واتساب مع صورة
            إيصال الدفع.
          </p>
          <p className="text-muted-foreground">
            سيضيف لك الأدمن الخطة إلى حسابك، ثم تنشئ متجرك (أو تكمل عليه) بحدودها: الفروع ونقاط
            البيع والمستخدمون والمواد.
          </p>
          <p className="text-xs text-muted-foreground">
            ملاحظة: نحن في مرحلة التصميم — لا مدفوعات حقيقية ولا مستخدمون حقيقيون بعد.
          </p>
          <div className="flex justify-end pt-2">
            <Button onClick={() => setInfoPlan(null)}>فهمت</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function CurrentPlanCard({ sub }: { sub: Subscription }) {
  const usage = [
    { label: 'المواد', used: sub.items_count, max: sub.max_items, maxLabel: sub.max_items >= 999999 ? 'غير محدود' : String(sub.max_items) },
    { label: 'نقاط البيع', used: sub.pos_total, max: sub.max_pos, maxLabel: sub.max_pos >= 999999 ? 'غير محدود' : String(sub.max_pos) },
    { label: 'المستخدمون', used: sub.users_count, max: sub.max_users, maxLabel: sub.max_users >= 999999 ? 'غير محدود' : String(sub.max_users) },
    { label: 'المخازن', used: sub.warehouses_count, max: sub.max_warehouses, maxLabel: sub.max_warehouses >= 999999 ? 'غير محدود' : String(sub.max_warehouses) },
  ];
  const nearLimit =
    (sub.max_pos < 999999 && sub.pos_total > 0 && sub.pos_total >= sub.max_pos - 1) ||
    (sub.max_items < 999999 && sub.items_count > 0 && sub.items_count >= sub.max_items - 5);

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-2xl">
            💳
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-foreground">{sub.plan_name}</span>
              <Badge tone={sub.plan === 'p5' ? 'success' : 'default'}>{planTone(sub.plan)}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">{sub.description}</p>
          </div>
        </div>
        <div className="text-left">
          <p className="text-xs text-muted-foreground">تاريخ انتهاء الاشتراك</p>
          <p className="font-semibold text-foreground">
            {sub.current_period_end ? new Date(sub.current_period_end).toLocaleDateString('ar') : 'غير محدد'}
          </p>
        </div>
      </div>

      {nearLimit && (
        <div className="mt-4 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          ⚠️ على وشك الوصول للحد الأقصى في باقتك الحالية. يُرجى ترقية الباقة لاستيعاب المزيد.
        </div>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {usage.map((u) => (
          <div key={u.label}>
            <div className="mb-1 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{u.label}</span>
              <span className="font-medium text-foreground">
                {formatNumber(u.used)} / {u.maxLabel}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${u.max >= 999999 || u.max <= 0 ? 0 : Math.min((u.used / u.max) * 100, 100)}%`,
                  backgroundColor: u.max >= 999999 ? '#10b981' : u.used >= u.max ? '#ef4444' : '#6366f1',
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function PlansGrid({
  plans,
  currentPlan,
  onUpgrade,
}: {
  plans: Plan[];
  currentPlan: string;
  onUpgrade: (plan: string) => void;
}) {
  return (
    <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
      {plans
        .slice()
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((p) => {
          const isCurrent = p.code === currentPlan;
          return (
            <Card key={p.code} className={`relative flex flex-col p-6 ${isCurrent ? 'border-primary ring-1 ring-primary' : ''}`}>
              {isCurrent && (
                <Badge tone="success" className="mb-2">الباقة الحالية</Badge>
              )}
              <h2 className="mt-2 text-lg font-bold text-foreground">{p.name}</h2>
              <p className="text-xs text-muted-foreground">{p.description}</p>
              <div className="my-4">
                <span className="text-3xl font-bold text-foreground">
                  {formatCurrency(p.price_monthly)}
                </span>
                <span className="text-xs text-muted-foreground"> / شهرياً</span>
              </div>
              <ul className="flex-1 space-y-2 text-sm">
                {(p.features ?? []).map((f) => (
                  <li key={f} className="flex items-center gap-2 text-foreground">
                    <span className="text-primary">{featureIcon(f)}</span>
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2">
                <Button
                  className="flex-1"
                  variant={isCurrent ? 'outline' : 'primary'}
                  disabled={isCurrent}
                  onClick={() => onUpgrade(p.code)}
                >
                  {isCurrent ? 'الباقة الحالية' : 'اشترك في هذه الباقة'}
                </Button>
              </div>
            </Card>
          );
        })}
    </div>
  );
}

function planTone(plan: string): string {
  const map: Record<string, string> = {
    p1: 'ناشئ',
    p2: 'متنامي',
    p3: 'احترافي',
    p4: 'أعمال',
    p5: 'شامل',
  };
  return map[plan] ?? plan.toUpperCase();
}

const planFeatureIcons: Record<string, string> = {
  'حتى 150 مادة': '📦',
  'حتى 300 مادة': '📦',
  'حتى 500 مادة': '📦',
  'حتى 800 مادة': '📦',
  'مواد غير محدودة': '∞',
  'نقطة بيع واحدة': '⊞',
  'نقطتا بيع': '⊞',
  '3 نقاط بيع': '⊞',
  'نقاط بيع غير محدودة': '∞',
  'مستخدم واحد': '👤',
  'مستخدمان': '👥',
  '3 مستخدمين': '👥',
  '5 مستخدمين': '👥',
  'مستخدمون غير محدودون': '∞',
  'مخزن واحد': '🏬',
  'مخزنان': '🏬',
  '3 مخازن': '🏬',
  '5 مخازن': '🏬',
  'مخازن غير محدودة': '∞',
};

function featureIcon(feature: string): string {
  return planFeatureIcons[feature] ?? '✓';
}