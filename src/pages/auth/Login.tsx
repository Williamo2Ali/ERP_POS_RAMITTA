import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { House } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';

export function Login() {
  const { user, profile, isInitialized, signIn } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  if (isInitialized && user) {
    // التحقق بعد تسجيل الدخول: هل يملك المستخدم متجراً؟
    // إن لم يكن له متجر (أو لا ملف شخصي بعد) → إنشاء متجره، وإلا → اللوحة
    const home = !profile?.business_id ? '/create-store' : '/dashboard';
    return <Navigate to={home} replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await signIn(email, password);
      if (result.error) {
        setError('البريد الإلكتروني أو كلمة المرور غير صحيحة');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="relative w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow">
        <button
          onClick={() => navigate('/')}
          className="absolute left-4 top-4 rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          aria-label="العودة للرئيسية"
        >
          <House className="h-5 w-5" />
        </button>

        <h1 className="mb-1 text-2xl font-bold text-foreground">تسجيل الدخول</h1>
        <p className="mb-6 text-sm text-muted-foreground">أدخل بيانات حسابك للمتابعة</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-medium text-foreground">
              البريد الإلكتروني
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-foreground outline-none focus:ring-1 focus:ring-ring"
              placeholder="you@example.com"
              dir="ltr"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-foreground">
              كلمة المرور
            </label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-foreground outline-none focus:ring-1 focus:ring-ring"
              dir="ltr"
            />
          </div>

          {error && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
              className="w-full rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground shadow hover:bg-primary/90 disabled:opacity-50"
          >
            {submitting ? 'جارِ الدخول...' : 'دخول'}
          </button>
        </form>
      </div>
    </div>
  );
}
