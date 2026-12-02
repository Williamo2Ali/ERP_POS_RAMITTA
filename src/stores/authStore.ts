import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { checkBusinessScope, checkLocalScope } from '@/lib/localScope';

export type UserRole = 'owner' | 'admin' | 'manager' | 'cashier' | 'accountant' | 'viewer';

interface Profile {
  id: string;
  business_id: string;
  full_name: string | null;
  role: UserRole;
  branch_id: string | null;
}

interface AuthState {
  user: User | null;
  profile: Profile | null;
  isLoading: boolean;
  isInitialized: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  init: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, business_id, full_name, role, branch_id')
    .eq('id', userId)
    .single();

  if (error) {
    console.error('فشل جلب الملف الشخصي:', error.message);
    return null;
  }
  return data as Profile;
}

async function getSessionWithTimeout(timeoutMs = 5_000) {
  const sessionPromise = supabase.auth
    .getSession()
    .then(({ data }) => data)
    .catch(() => ({ session: null }));
  const timeoutPromise = new Promise<{ session: null }>((resolve) =>
    setTimeout(() => resolve({ session: null }), timeoutMs),
  );
  return Promise.race([sessionPromise, timeoutPromise]);
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  profile: null,
  isLoading: true,
  isInitialized: false,

  init: async () => {
    // الاستماع لتغيّرات الجلسة (تسجيل دخول/خروج من تبويب آخر، انتهاء صلاحية التوكن...)
    supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        const profile = await fetchProfile(session.user.id);
        set({ user: session.user, profile, isLoading: false });
      } else {
        set({ user: null, profile: null, isLoading: false });
      }
      checkLocalScope();
      checkBusinessScope();
    });

    try {
      // مهلة قصوى لضمان عدم بقاء «isLoading» عالقاً للأبد إن تعّلق طلب الجلسة
      // (وضع سطح المكتب بدون إنترنت/حالة شبكة غير مستقرة)
      const { session } = await getSessionWithTimeout();

      if (session?.user) {
        const profile = await fetchProfile(session.user.id);
        set({ user: session.user, profile });
      } else {
        set({ user: null, profile: null });
      }
    } finally {
      set({ isLoading: false, isInitialized: true });
    }
    checkLocalScope();
    checkBusinessScope();
  },

  signIn: async (email, password) => {
    set({ isLoading: true });
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      set({ isLoading: false });
      return { error: error.message };
    }

    const profile = data.user ? await fetchProfile(data.user.id) : null;
    set({ user: data.user, profile, isLoading: false });
    checkLocalScope();
    checkBusinessScope();
    return { error: null };
  },

  signOut: async () => {
    await supabase.auth.signOut();
    set({ user: null, profile: null });
    checkLocalScope();
    checkBusinessScope();
  },

  refreshProfile: async () => {
    const current = useAuthStore.getState().user;
    if (!current) return;
    const profile = await fetchProfile(current.id);
    set({ profile });
    checkBusinessScope();
  },
}));
