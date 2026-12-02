import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database.types';
import { requireBusinessId } from '@/lib/session';

type CategoryRow = Database['public']['Tables']['categories']['Row'];

export async function listCategories(includeInactive = false): Promise<CategoryRow[]> {
  let q = supabase
    .from('categories')
    .select('*')
    .eq('business_id', requireBusinessId())
    .order('name');
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createCategory(name: string, parentId: string | null, code?: string): Promise<CategoryRow> {
  const finalCode = code?.trim() || (parentId ? await nextCategoryCode(parentId) : await nextRootCategoryCode());
  const { data, error } = await supabase
    .from('categories')
    .insert({ business_id: requireBusinessId(), name, parent_id: parentId, code: finalCode })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as CategoryRow;
}

// توليد رمز المجموعة التالية (ابن): رمز الأب + التسلسل التالي (مثل الحسابات)
export async function nextCategoryCode(parentId: string): Promise<string> {
  const { data, error } = await supabase.rpc('next_category_code', { p_parent_id: parentId });
  if (error) throw new Error(error.message);
  return data as string;
}

// توليد رمز مجموعة جذرية جديدة: 1، 2، 3…
export async function nextRootCategoryCode(): Promise<string> {
  const { data, error } = await supabase.rpc('next_root_category_code');
  if (error) throw new Error(error.message);
  return data as string;
}

export async function updateCategory(id: string, name: string, parentId: string | null, isActive: boolean): Promise<void> {
  const { error } = await supabase
    .from('categories')
    .update({ name, parent_id: parentId, is_active: isActive })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteCategory(id: string): Promise<void> {
  const { error } = await supabase.from('categories').delete().eq('id', id);
  if (error) throw new Error(error.message);
}