import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { isFullAccessRole } from '@/routes/roleGuard';
import { changeMyPassword } from '@/services/usersService';
import { Button, Input, Card } from '@/components/ui/ui';

export function AccountPage() {
  const profile = useAuthStore((s) => s.profile);
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const fullAccess = isFullAccessRole(profile?.role);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);
    if (next.length < 6) {
      setError('كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف');
      return;
    }
    if (next !== confirm) {
      setError('تأكيد كلمة المرور غير متطابق');
      return;
    }
    setBusy(true);
    try {
      await changeMyPassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-4">
        <h1 className="text-sm font-bold text-foreground">الحساب</h1>
        <Button
          type="button"
          variant="ghost"
          className="h-8 text-xs"
          onClick={() => navigate(fullAccess ? '/' : '/pos', { replace: true })}
        >
          {fullAccess ? 'العودة للنظام' : 'العودة لنقطة البيع'}
        </Button>
      </header>

      <main className="mx-auto w-full max-w-md px-4 py-8">
        <Card className="p-6">
          <h2 className="text-lg font-bold text-foreground">بيانات الحساب</h2>
          <div className="mt-3 space-y-1 text-sm">
            <p className="text-foreground">
              الاسم: <span className="text-muted-foreground">{profile?.full_name || '—'}</span>
            </p>
            <p className="text-foreground">
              الدور: <span className="text-muted-foreground">{profile?.role}</span>
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-3">
            <h3 className="text-sm font-bold text-foreground">تغيير كلمة المرور</h3>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-foreground">كلمة المرور الحالية</span>
              <Input
                type="password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                required
                dir="ltr"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-foreground">كلمة المرور الجديدة</span>
              <Input
                type="password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                required
                dir="ltr"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-foreground">تأكيد كلمة المرور الجديدة</span>
              <Input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                dir="ltr"
              />
            </label>

            {error && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
            )}
            {done && (
              <p className="rounded-md bg-success/10 px-3 py-2 text-sm text-success">تم تغيير كلمة المرور بنجاح.</p>
            )}

            <Button type="submit" disabled={busy} className="w-full">
              {busy ? 'جارٍ الحفظ...' : 'تغيير كلمة المرور'}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
