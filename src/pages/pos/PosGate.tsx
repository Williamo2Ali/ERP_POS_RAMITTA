import { useEffect } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useDeviceActivationStore } from '@/stores/deviceActivationStore';
import { isFullAccessRole } from '@/routes/roleGuard';
import { DeviceActivation } from '@/pages/activation/DeviceActivation';
import { PosFullscreen } from './PosFullscreen';

/**
 * بوابة نقطة البيع:
 * - الكاشير غير المربوط بجهاز/نقطة: يُطلب منه رمز التفعيل أولاً.
 * - الكاشير المربوط أو المدير (الوصول الكامل): يعرض نقطة البيع مباشرة.
 */
export function PosGate() {
  const role = useAuthStore((s) => s.profile?.role);
  const stationId = useDeviceActivationStore((s) => s.stationId);
  const initialized = useDeviceActivationStore((s) => s.initialized);
  const init = useDeviceActivationStore((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  if (initialized && !stationId && !isFullAccessRole(role)) {
    return <DeviceActivation />;
  }

  return <PosFullscreen />;
}
