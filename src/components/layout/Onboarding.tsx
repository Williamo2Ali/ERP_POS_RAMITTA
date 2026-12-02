import { useState, type FormEvent } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { registerBusiness } from '@/services/businessService';
import { ErrorBox } from '@/components/ui/ui';

export function Onboarding() {
  const { profile, refreshProfile } = useAuthStore();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('SAR');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await registerBusiness(name.trim(), currency);
      await refreshProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء إنشاء النشاط التجاري');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-8 shadow">
        <h1 className="mb-1 text-2xl font-bold text-foreground">مرحباً {profile?.full_name ?? 'بك'}</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          لا يوجد نشاط تجاري مرتبط بحسابك بعد. أنشئ نشاطك التجاري للبدء.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="biz-name" className="mb-1 block text-sm font-medium text-foreground">
              اسم النشاط التجاري
            </label>
            <input
              id="biz-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-foreground outline-none focus:ring-1 focus:ring-ring"
              placeholder="مثال: صيدلية النور"
            />
          </div>

          <div>
            <label htmlFor="currency" className="mb-1 block text-sm font-medium text-foreground">
              العملة
            </label>
            <select
              id="currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-foreground outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="SAR">ريال سعودي (SAR)</option>
              <option value="USD">دولار أمريكي (USD)</option>
              <option value="EUR">يورو (EUR)</option>
              <option value="EGP">جنيه مصري (EGP)</option>
              <option value="AED">درهم إماراتي (AED)</option>
              <option value="JOD">دينار أردني (JOD)</option>
            </select>
          </div>

          {error && <ErrorBox message={error} />}

          <button
            type="submit"
            disabled={loading || !name.trim()}
            className="w-full rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground shadow hover:bg-primary/90 disabled:opacity-50"
          >
            {loading ? 'جارِ الإنشاء...' : 'إنشاء النشاط التجاري'}
          </button>
        </form>
      </div>
    </div>
  );
}