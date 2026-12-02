import { supabase } from '@/lib/supabase';

export type PlanCode = 'p1' | 'p2' | 'p3' | 'p4' | 'p5';

export interface Subscription {
  business_id: string;
  plan: PlanCode;
  plan_name: string;
  description: string;
  price_monthly: number;
  price_yearly: number;
  features: string[];
  status: string;
  started_at: string;
  current_period_start: string;
  current_period_end: string | null;
  auto_renew: boolean;
  max_pos: number;
  max_users: number;
  max_warehouses: number;
  max_items: number;
  max_drafts: number;
  users_count: number;
  warehouses_count: number;
  pos_total: number;
  pos_open: number;
  items_count: number;
}

export interface PosLimit {
  allowed: boolean;
  current: number;
  max: number;
  usage_pct: number;
  nearLimit: boolean;
  message: string | null;
}

export interface ItemLimit {
  allowed: boolean;
  current: number;
  max: number;
  usage_pct: number;
  nearLimit: boolean;
  message: string | null;
}

export interface Plan {
  code: PlanCode;
  name: string;
  description: string;
  price_monthly: number;
  price_yearly: number;
  max_pos: number;
  max_users: number;
  max_warehouses: number;
  max_items: number;
  max_drafts: number;
  features: string[];
  sort_order: number;
}

/** حد مسودات المناقلة المحلية حسب خطة الاشتراك (احتياطي 3 عند تعذّر الجلب) */
const FALLBACK_MAX_DRAFTS = 3;
let maxDraftsCache: { value: number; at: number } | null = null;
const MAX_DRAFTS_CACHE_MS = 5 * 60 * 1000;

export async function getMaxDrafts(): Promise<number> {
  const now = Date.now();
  if (maxDraftsCache && now - maxDraftsCache.at < MAX_DRAFTS_CACHE_MS) {
    return maxDraftsCache.value;
  }
  try {
    const sub = await getMySubscription();
    const raw = Number(sub?.max_drafts);
    const value = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : FALLBACK_MAX_DRAFTS;
    maxDraftsCache = { value, at: now };
    return value;
  } catch {
    return FALLBACK_MAX_DRAFTS;
  }
}

export async function getMySubscription(): Promise<Subscription | null> {
  const { data, error } = await supabase.rpc('get_my_subscription');
  if (error) throw new Error(error.message);
  return (data ?? null) as unknown as Subscription | null;
}

/** خطة المستخدم المعيّنة قبل إنشاء المتجر (تعمل بلا متجر) */
export interface SignupPlan {
  plan: string;
  plan_name: string;
  max_warehouses: number;
  max_pos: number;
  max_users: number;
}

const FALLBACK_SIGNUP_PLAN: SignupPlan = {
  plan: 'p1',
  plan_name: 'الخطة الأساسية',
  max_warehouses: 1,
  max_pos: 1,
  max_users: 1,
};

export async function getMySignupPlan(): Promise<SignupPlan> {
  try {
    const { data, error } = await supabase.rpc('my_signup_plan');
    if (error) throw new Error(error.message);
    if (!data) return FALLBACK_SIGNUP_PLAN;
    const p = data as unknown as Partial<SignupPlan>;
    return {
      plan: p.plan ?? 'p1',
      plan_name: p.plan_name ?? 'الخطة الأساسية',
      max_warehouses: Number(p.max_warehouses ?? 1),
      max_pos: Number(p.max_pos ?? 1),
      max_users: Number(p.max_users ?? 1),
    };
  } catch {
    return FALLBACK_SIGNUP_PLAN;
  }
}

export async function checkPosLimit(): Promise<PosLimit> {
  const { data, error } = await supabase.rpc('check_pos_limit');
  if (error) throw new Error(error.message);
  return (data ?? { allowed: true, current: 0, max: 1, usage_pct: 0, nearLimit: false, message: null }) as unknown as PosLimit;
}

export async function checkItemLimit(): Promise<ItemLimit> {
  const { data, error } = await supabase.rpc('check_item_limit');
  if (error) throw new Error(error.message);
  return (data ?? { allowed: true, current: 0, max: 1, usage_pct: 0, nearLimit: false, message: null }) as unknown as ItemLimit;
}

export async function upgradeSubscription(plan: string, period: 'monthly' | 'yearly'): Promise<Subscription> {
  const { data, error } = await supabase.rpc('upgrade_subscription', { p_plan: plan, p_period: period });
  if (error) throw new Error(error.message);
  return data as unknown as Subscription;
}

export async function listPlans(): Promise<Plan[]> {
  const { data, error } = await supabase
    .from('subscription_plans')
    .select('*')
    .order('sort_order');
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as Plan[];
}