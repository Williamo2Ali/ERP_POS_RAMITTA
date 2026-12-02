import { useAuthStore } from '@/stores/authStore';

export function requireBusinessId(): string {
  const businessId = useAuthStore.getState().profile?.business_id ?? null;
  if (!businessId) {
    throw new Error('لا يوجد نشاط تجاري مرتبط بحسابك');
  }
  return businessId;
}