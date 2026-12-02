import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useCurrencyStore } from '@/stores/currencyStore';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * عند تسجيل الدخول:
 *  - يحمّل العملة الأساسية للنشاط لعرض رمزها في التطبيق.
 *  - إن كان التحديث التلقائي مفعّلاً وبعد انقضاء 24 ساعة منذ آخر تحديث، يحدّث الأسعار
 *    تلقائياً (للمدير/المشرف فقط). يُنفَّذ مرة واحدة لكل إطلاق تطبيق.
 */
export function useCurrencyInit(): void {
  const profile = useAuthStore((s) => s.profile);
  const ranRef = useRef(false);

  useEffect(() => {
    if (!profile || ranRef.current) return;
    ranRef.current = true;

    void useCurrencyStore.getState().loadBaseCurrency();

    const { autoUpdate, lastAutoUpdate } = useCurrencyStore.getState();
    if (autoUpdate && (!lastAutoUpdate || Date.now() - new Date(lastAutoUpdate).getTime() >= DAY_MS)) {
      void useCurrencyStore.getState().runAutoUpdate();
    }
  }, [profile]);
}
