import { useState, type FormEvent, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDeviceActivationStore } from '@/stores/deviceActivationStore';
import { usePosStationsStore } from '@/stores/posStationsStore';
import { Button, Input, Card, Spinner } from '@/components/ui/ui';

export function DeviceActivation() {
  const { activate, isLoading, error, init, stationId } = useDeviceActivationStore();
  const [code, setCode] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    void init();
  }, [init]);

  // بعد التفعيل: حمّل نقاط البيع من السحاب واجعل المفعّلة هي النقطة النشطة
  useEffect(() => {
    if (stationId) {
      void (async () => {
        await usePosStationsStore.getState().bootstrapPosStations();
        usePosStationsStore.getState().setActiveStationId(stationId);
      })();
    }
  }, [stationId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    const ok = await activate(code);
    if (ok) navigate('/pos', { replace: true });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-sm p-6">
        <h1 className="text-xl font-bold text-foreground">تفعيل نقطة البيع</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          أدخل رمز التفعيل الذي يولّده المدير من إعدادات نقطة البيع لربط هذا الجهاز بفرع معيّن.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-foreground">رمز التفعيل</span>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              placeholder="000000"
              inputMode="numeric"
              dir="ltr"
              className="text-center text-lg tracking-[0.5em]"
              autoFocus
            />
          </label>

          {error && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
          )}

          <Button type="submit" disabled={isLoading || code.length !== 6} className="w-full">
            {isLoading ? <Spinner label="جارٍ التفعيل..." /> : 'تفعيل'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
