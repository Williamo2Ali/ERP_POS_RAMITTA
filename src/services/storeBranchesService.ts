import { supabase } from '@/lib/supabase';
import { requireBusinessId } from '@/lib/session';
import type { Database } from '@/types/database.types';

/** فرع متجر (تجاري) — جدول branches المستقل */
export type StoreBranchRow = Database['public']['Tables']['branches']['Row'];

export interface StoreBranchInput {
  name: string;
  code: string;
  address: string;
  phone: string;
  is_active: boolean;
}

export interface StoreBranchUsage {
  name: string;
  users: number;
  pos_stations: number;
  open_sessions: number;
  can_delete: boolean;
}

export async function listStoreBranches(): Promise<StoreBranchRow[]> {
  const { data, error } = await supabase
    .from('branches')
    .select('*')
    .eq('business_id', requireBusinessId())
    .order('name');
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createStoreBranch(input: StoreBranchInput): Promise<string> {
  const { data, error } = await supabase
    .from('branches')
    .insert({
      business_id: requireBusinessId(),
      name: input.name.trim(),
      code: input.code.trim() || null,
      address: input.address.trim() || null,
      phone: input.phone.trim() || null,
      is_active: input.is_active,
    })
    .select('id')
    .single();
  if (error) throw new Error(mapStoreBranchError(error));
  return data.id;
}

export async function updateStoreBranch(id: string, input: StoreBranchInput): Promise<void> {
  const { error } = await supabase
    .from('branches')
    .update({
      name: input.name.trim(),
      code: input.code.trim() || null,
      address: input.address.trim() || null,
      phone: input.phone.trim() || null,
      is_active: input.is_active,
    })
    .eq('id', id);
  if (error) throw new Error(mapStoreBranchError(error));
}

function mapStoreBranchError(error: { code?: string; message: string }): string {
  if (error.code === '23505') return 'هذا الكود مستخدم في فرع آخر — اختر كوداً مختلفاً';
  return error.message;
}

export async function storeBranchUsage(id: string): Promise<StoreBranchUsage> {  const { data, error } = await supabase.rpc('can_delete_branch', { p_branch_id: id });
  if (error) throw new Error(error.message);
  return data as unknown as StoreBranchUsage;
}

export async function deleteStoreBranch(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_branch', { p_branch_id: id });
  if (error) throw new Error(error.message);
}
