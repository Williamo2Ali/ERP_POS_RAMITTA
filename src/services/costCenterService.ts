import { supabase } from '@/lib/supabase';
import { requireBusinessId } from '@/lib/session';
import type { Database } from '@/types/database.types';

export type CostCenterRow = Database['public']['Tables']['cost_centers']['Row'];

// ------------------------------------------------------------
// الجلب (شاشة الإدارة)
// ------------------------------------------------------------
export async function listCostCenters(includeInactive = false): Promise<CostCenterRow[]> {
  let q = supabase
    .from('cost_centers')
    .select('*')
    .eq('business_id', requireBusinessId())
    .order('code');
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

// أوراق نشطة فقط (وبلا أبناء) لشاشات الاختيار
export async function listPostingCostCenters(includeInactive = false): Promise<CostCenterRow[]> {
  let q = supabase
    .from('cost_centers')
    .select('*')
    .eq('business_id', requireBusinessId())
    .eq('is_group', false)
    .order('code');
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

// بحث بالاسم/الرمز (بوب أوراق منتقي — أوراق نشطة فقط افتراضياً)
export async function searchCostCenters(term: string, includeInactive = false): Promise<CostCenterRow[]> {
  const businessId = requireBusinessId();
  let q = supabase
    .from('cost_centers')
    .select('*')
    .eq('business_id', businessId)
    .eq('is_group', false)
    .ilike('name', `%${term}%`);
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

// ------------------------------------------------------------
// الإدارة
// ------------------------------------------------------------
export interface NewCostCenterInput {
  code: string;
  name: string;
  description?: string | null;
  parent_id?: string | null;
  is_group?: boolean;
}

export async function createCostCenter(input: NewCostCenterInput): Promise<CostCenterRow> {
  const { data, error } = await supabase
    .from('cost_centers')
    .insert({ business_id: requireBusinessId(), ...input })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as CostCenterRow;
}

export async function updateCostCenter(
  id: string,
  patch: Partial<NewCostCenterInput> & { is_active?: boolean },
): Promise<void> {
  const { error } = await supabase
    .from('cost_centers')
    .update(patch)
    .eq('id', id)
    .eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);
}

export async function setCostCenterActive(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase
    .from('cost_centers')
    .update({ is_active: isActive })
    .eq('id', id)
    .eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);
}

export async function deleteCostCenter(id: string, detachChildren = false): Promise<void> {
  const { error } = await supabase.rpc('delete_cost_center', {
    p_id: id,
    p_detach_children: detachChildren,
  });
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------
// توليد الكود الهرمي التالي (أب اختياري؛ بلا أب = كود جذر)
// ------------------------------------------------------------
export async function nextCostCenterCode(parentId: string | null): Promise<string> {
  const { data, error } = await supabase.rpc('next_cost_center_code', {
    p_parent_id: parentId ?? null,
  });
  if (error) throw new Error(error.message);
  return data as string;
}