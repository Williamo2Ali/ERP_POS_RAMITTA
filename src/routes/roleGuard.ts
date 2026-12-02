import type { UserRole } from '@/stores/authStore';

// الأدوار ذات الوصول الكامل للتطبيق: المدير والمشرف (مَن يدفع الاشتراك)
// الكاشير والمحاسب: وصول لنقطة البيع فقط
//
// ⚠️ 2026: التطبيق حاليّاً لتسجيل المدير فقط (نقطة البيع فقط سيأتي لاحقاً)،
// لذلك أُلغي كل تحقق من الدور — كل مستخدم يُعامَل على أنه مدير بوصول كامل.
export function isFullAccessRole(_role?: UserRole | null | undefined): boolean {
  return true;
}

export function isCashierRole(_role?: UserRole | null | undefined): boolean {
  return false;
}

export function roleHome(role?: UserRole | null | undefined): string {
  return isFullAccessRole(role) ? '/' : '/pos';
}
