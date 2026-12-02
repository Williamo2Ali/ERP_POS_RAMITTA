import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingCart,
  Calculator,
  Warehouse,
  TrendingUp,
  Phone,
} from 'lucide-react';
import { listPlans, type Plan } from '@/services/subscriptionsService';
import { Button, Card, Spinner } from '@/components/ui/ui';
import { LandingHeader } from '@/components/layout/LandingHeader';

const WHATSAPP_NUMBER = (import.meta.env.VITE_WHATSAPP_NUMBER as string) || '966500000000';
const CURRENCY = 'ر.س';

function whatsappLink(planName?: string, plan?: Plan): string {
  let message: string;
  if (plan) {
    message =
      `أنا أرغب في الاشتراك في باقة ${plan.name} (${plan.price_monthly} ${CURRENCY}/شهرياً).\n\n` +
      `أريد:\n` +
      `• ${plan.max_items} مادة\n` +
      `• ${plan.max_warehouses} فرع/مخزن\n` +
      `• ${plan.max_pos} نقطة بيع\n` +
      `• ${plan.max_users} مستخدم\n\n` +
      `كيف أقوم بالاشتراك والدفع؟`;
  } else {
    message = `أرغب في الاستفسار عن الاشتراك في نظام ERP و نقاط البيع (${planName ?? 'الباقات'}).
كيف أقوم بالاشتراك؟`;
  }
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

const FEATURES = [
  {
    icon: ShoppingCart,
    title: 'نقطة البيع',
    desc: 'بحث سريع بالباركود، سلة مبيعات، طرق دفع متعددة في واجهة واحدة سريعة.',
    color: 'bg-success/15 text-success',
  },
  {
    icon: Calculator,
    title: 'المحاسبة',
    desc: 'قيد مزدوج، دفتر يومية، عمليات بيع ومشتريات مع قيود تلقائية وتقارير مالية.',
    color: 'bg-primary/15 text-primary',
  },
  {
    icon: Warehouse,
    title: 'المخزون',
    desc: 'إدارة المستودعات، تحويلات، جرد، ومجموعات منتجات مع تتبع كامل.',
    color: 'bg-info/15 text-info',
  },
  {
    icon: TrendingUp,
    title: 'التقارير',
    desc: 'قائمة الدخل، الميزانية العمومية، تقارير المبيعات والعمليات بضغطة زر.',
    color: 'bg-warning/15 text-warning',
  },
];

export default function LandingPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    listPlans()
      .then((p) => {
        if (active) setPlans(p.filter((x) => x.max_items < 999999));
      })
      .catch(() => {
        /* تجاهل — الصفحة عامة */
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div dir="rtl" className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      {/* شريط علوي ثابت: العلامة + أزرار النافذة فقط (بلا بروفايل/إشعارات/اتصال) */}
      <LandingHeader />

      {/* المحتوى: يتمرر داخل الصفحة ويبقى الهيدر ثابتاً */}
      <main className="flex-1 overflow-y-auto">
      {/* Hero */}
      <section className="bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:py-24">
          <h1 className="text-3xl font-extrabold sm:text-5xl">
            نظام ERP ونقاط بيع متكامل
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">
            أدر متجرك بسهولة — مبيعات، مخزون، محاسبة، وتقارير في واجهة عربية واحدة.
            بيانات كل متجر معزولة وآمنة تماماً.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a
              href={whatsappLink()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-md bg-success px-5 py-2.5 text-sm font-medium text-success-foreground shadow hover:bg-success/90"
            >
              <Phone className="h-4 w-4" />
              تواصل معنا عبر واتساب
            </a>
            <Link to="/login">
              <Button variant="primary">ابدأ الآن</Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="text-center text-2xl font-bold sm:text-3xl">لماذا تختار النظام؟</h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
          واجهة عربية كاملة، بيانات معزولة، ودعم مباشر عبر واتساب.
        </p>
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <Card key={f.title} className="p-6">
              <div className={`mb-4 inline-flex h-12 w-12 items-center justify-center rounded-lg ${f.color}`}>
                <f.icon className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold">{f.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{f.desc}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Plans */}
      <section className="bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="text-center text-2xl font-bold sm:text-3xl">باقات الاشتراك</h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
            اختر الباقة المناسبة لنشاطك، ثم اشترك عبر واتساب وسنتواصل معك لإتمام الدفع وتفعيل حسابك.
          </p>

          {loading ? (
            <Spinner label="جارِ تحميل الباقات..." />
          ) : (
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {plans.map((p) => (
                <Card key={p.code} className="flex flex-col p-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold">{p.name}</h3>
                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                      {p.code.toUpperCase()}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
                  <div className="mt-4 text-2xl font-extrabold">
                    {p.price_monthly}
                    <span className="text-sm font-normal text-muted-foreground"> {CURRENCY}/شهرياً</span>
                  </div>

                  <ul className="mt-4 flex-1 space-y-2 text-sm">
                    <li>• حتى {p.max_items} مادة</li>
                    <li>• {p.max_warehouses} فرع/مخزن</li>
                    <li>• {p.max_pos} نقطة بيع</li>
                    <li>• {p.max_users} مستخدم</li>
                  </ul>

                  <a
                    href={whatsappLink(p.name, p)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-6 inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow hover:bg-primary/90"
                  >
                    <span className="inline-block h-4 w-4 rounded-full bg-success/30">
                      <Phone className="h-4 w-4 p-0.5" />
                    </span>
                    اشترك عبر واتساب
                  </a>
                </Card>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-background">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted-foreground">
          <a href={whatsappLink()} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 hover:text-foreground">
            <Phone className="h-4 w-4" /> +{WHATSAPP_NUMBER}
          </a>
          <p>© {new Date().getFullYear()} نظام ERP / POS. جميع الحقوق محفوظة.</p>
        </div>
      </footer>
      </main>
    </div>
  );
}
