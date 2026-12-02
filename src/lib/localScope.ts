import { useAuthStore } from '@/stores/authStore';

/**
 * عزل الحالة المحلية (localStorage) لكل مستخدم/متجر.
 *
 * المشكلة: كل المتاجر كانت تحفظ بياناتها في localStorage بمفاتيح ثابتة
 * (erp-pos-tabs, pos-stations ...) فأصبحت الأسطر والتبويبات تتسرب بين الحسابات
 * على نفس المتصفح عند تبديل المستخدم.
 *
 * الحل: نربط كل مفتاح بمُعرّف مستخدم الجلسة الحالية بحيث يملك كل مستخدم
 * نسخته المعزولة من الحالة. عند تبديل المستخدم (تسجيل دخول/خروج أو تغيير
 * الحساب) تُعاد تهيئة المتاجر المشتركة تلقائياً لجلب حالة المستخدم الجديد.
 */

const userListeners = new Set<() => void>();
const businessListeners = new Set<() => void>();

export function currentUid(): string | null {
  try {
    return useAuthStore.getState().user?.id ?? null;
  } catch {
    return null;
  }
}

export function currentBusinessId(): string | null {
  try {
    return useAuthStore.getState().profile?.business_id ?? null;
  } catch {
    return null;
  }
}

// مراقبة التغيّرات في هوية المستخدم وإشعار المشتركين (مرّة واحدة لكل هوية)
let lastUid: string | null | undefined;

export function checkLocalScope() {
  const next = currentUid();
  if (next === lastUid) return;
  lastUid = next;
  userListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* تجاهل */
    }
  });
}

// مراقبة التغيّرات في المتجر (business_id) وإشعار المشتركين (مرّة واحدة لكل متجر)
let lastBusinessId: string | null | undefined;

export function checkBusinessScope() {
  const next = currentBusinessId();
  if (next === lastBusinessId) return;
  lastBusinessId = next;
  businessListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* تجاهل */
    }
  });
}

/** اشتراك في تغيّر هوية المستخدم؛ يُستدعى المُعاد عند التغيير. */
export function subscribeLocalScope(fn: () => void): () => void {
  userListeners.add(fn);
  return () => userListeners.delete(fn);
}

/** اشتراك في تغيّر المتجر (business_id)؛ يُستدعى المُعاد عند التغيير. */
export function subscribeBusinessScope(fn: () => void): () => void {
  businessListeners.add(fn);
  return () => businessListeners.delete(fn);
}

/** يبني مفتاح تخزين مُعزّلاً حسب المستخدم الحالي. */
export function localScopeKey(base: string): string {
  const uid = currentUid() ?? 'guest';
  return `${base}:${uid}`;
}

/**
 * يبني مفتاح تخزين مُعزّلاً حسب المستخدم والمتجر معاً: `base:uid:bid`.
 * يُستخدم لبيانات المتجر (فواتير، مسودات، مفضلات، إعدادات تخص المتجر)
 * لمنع التسرب بين الحسابات وبين متاجر نفس الحساب على نفس المتصفح.
 */
export function businessScopeKey(base: string): string {
  const uid = currentUid() ?? 'guest';
  const bid = currentBusinessId() ?? 'none';
  return `${base}:${uid}:${bid}`;
}
