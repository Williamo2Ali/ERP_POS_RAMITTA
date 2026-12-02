import { supabase } from '@/lib/supabase';
import type { UserRole } from '@/stores/authStore';
import { requireBusinessId } from '@/lib/session';

export interface UserLimit {
  allowed: boolean;
  current: number;
  max: number | null;
  usage_pct: number;
  nearLimit: boolean;
  message?: string | null;
}

export async function checkUserLimit(): Promise<UserLimit> {
  const { data, error } = await supabase.rpc('check_user_limit');
  if (error) throw new Error(error.message);
  return data as unknown as UserLimit;
}

export interface AppUser {
  id: string;
  business_id: string;
  branch_id: string | null;
  full_name: string | null;
  role: UserRole;
  is_active: boolean;
  email?: string | null;
}

export async function listUsers(): Promise<Omit<AppUser, 'email'>[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, business_id, branch_id, full_name, role, is_active')
    .eq('business_id', requireBusinessId())
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data as Omit<AppUser, 'email'>[];
}

export async function createUser(input: {
  email: string;
  password: string;
  full_name?: string;
  role?: UserRole;
  branch_id?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc('admin_create_profile_user', {
    p_email: input.email,
    p_password: input.password,
    p_full_name: input.full_name ?? undefined,
    p_role: input.role ?? 'cashier',
    p_branch_id: input.branch_id ?? undefined,
  });
  if (error) throw new Error(error.message);
  return (data ?? '') as string;
}

export async function updateUser(input: {
  user_id: string;
  full_name?: string | null;
  role?: UserRole | null;
  branch_id?: string | null;
}): Promise<void> {
  const { error } = await supabase.rpc('admin_update_profile_user', {
    p_user_id: input.user_id,
    p_full_name: input.full_name ?? undefined,
    p_role: input.role ?? undefined,
    p_branch_id: input.branch_id ?? undefined,
  });
  if (error) throw new Error(error.message);
}

export async function resetUserPassword(userId: string, newPassword: string): Promise<void> {
  const { error } = await supabase.rpc('admin_reset_user_password', {
    p_user_id: userId,
    p_new_password: newPassword,
  });
  if (error) throw new Error(error.message);
}

export async function changeMyPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const { error } = await supabase.rpc('change_my_password', {
    p_current_password: currentPassword,
    p_new_password: newPassword,
  });
  if (error) throw new Error(error.message);
}
