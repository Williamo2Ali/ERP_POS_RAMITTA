import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database.types';
import { requireBusinessId } from '@/lib/session';

type WarehouseRow = Database['public']['Tables']['warehouses']['Row'];
export type PriceLevelRow = Database['public']['Tables']['price_levels']['Row'];
type BusinessRow = Database['public']['Tables']['businesses']['Row'];

export async function registerBusiness(
  name: string,
  currency = 'SAR',
  branchCount = 1,
  posCount = 1,
  chart = 'syria'
): Promise<string> {
  const { data, error } = await supabase.rpc('register_business', {
    p_name: name,
    p_currency: currency,
    p_branch_count: branchCount,
    p_pos_count: posCount,
    p_chart: chart,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

/** إعادة تسمية فروع المتجر المنشأة حديثاً بالترتيب (تُستدعى بعد registerBusiness) */
export async function renameMyBranches(
  items: Array<{ name: string; code: string; address: string; phone: string }>,
): Promise<void> {
  const { data, error } = await supabase
    .from('branches')
    .select('id')
    .eq('business_id', requireBusinessId())
    .order('created_at')
    .order('id');
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  for (let i = 0; i < items.length && i < rows.length; i++) {
    const { error: e2 } = await supabase
      .from('branches')
      .update({
        name: items[i].name.trim(),
        code: items[i].code.trim() || null,
        address: items[i].address.trim() || null,
        phone: items[i].phone.trim() || null,
      })
      .eq('id', rows[i].id);
    if (e2) throw new Error(e2.code === '23505' ? 'كود الفرع مكرر — اختر أكواداً مختلفة' : e2.message);
  }
}

/** إعادة تسمية نقاط البيع المنشأة حديثاً بالترتيب */
export async function renameMyStations(names: string[]): Promise<void> {
  const { data, error } = await supabase
    .from('pos_stations')
    .select('id')
    .eq('business_id', requireBusinessId())
    .order('created_at')
    .order('id');
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  for (let i = 0; i < names.length && i < rows.length; i++) {
    const { error: e2 } = await supabase
      .from('pos_stations')
      .update({ name: names[i].trim() })
      .eq('id', rows[i].id);
    if (e2) throw new Error(e2.message);
  }
}

/** إعادة تسمية المستودع الرئيسي (الاسم والكود) */
export async function renameMainWarehouse(name: string, code: string): Promise<void> {
  const { data, error } = await supabase
    .from('warehouses')
    .select('id')
    .eq('business_id', requireBusinessId())
    .eq('is_main', true)
    .order('created_at')
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return;
  const { error: e2 } = await supabase
    .from('warehouses')
    .update({ name: name.trim(), code: code.trim() || null })
    .eq('id', data.id);
  if (e2) throw new Error(e2.code === '23505' ? 'كود المستودع مكرر' : e2.message);
}

export async function listWarehouses(): Promise<WarehouseRow[]> {
  const { data, error } = await supabase
    .from('warehouses')
    .select('*')
    .eq('business_id', requireBusinessId())
    .eq('is_active', true)
    .order('name');
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listPriceLevels(
  opts: { includeInactive?: boolean } = {}
): Promise<PriceLevelRow[]> {
  let q = supabase
    .from('price_levels')
    .select('*')
    .eq('business_id', requireBusinessId());
  if (!opts.includeInactive) q = q.eq('is_active', true);
  q = q.order('is_default', { ascending: false });
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getMyBusiness(): Promise<BusinessRow | null> {
  const { data, error } = await supabase
    .from('businesses')
    .select('*')
    .eq('id', requireBusinessId())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function createPriceLevel(
  name: string,
  factor: number,
  isDefault: boolean
): Promise<string> {
  const businessId = requireBusinessId();
  const trimmed = name.trim();
  if (!trimmed) throw new Error('اسم مستوى السعر مطلوب');

  if (isDefault) {
    const { error: zeroErr } = await supabase
      .from('price_levels')
      .update({ is_default: false })
      .eq('business_id', businessId);
    if (zeroErr) throw new Error(zeroErr.message);
  }

  const { data, error } = await supabase
    .from('price_levels')
    .insert({
      business_id: businessId,
      name: trimmed,
      factor: factor || 1,
      is_default: isDefault,
      is_active: true,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

export async function updatePriceLevel(
  id: string,
  input: { name: string; factor: number; isActive: boolean }
): Promise<void> {
  const trimmed = input.name.trim();
  if (!trimmed) throw new Error('اسم مستوى السعر مطلوب');

  const { error } = await supabase
    .from('price_levels')
    .update({
      name: trimmed,
      factor: input.factor || 1,
      is_active: input.isActive,
    })
    .eq('id', id)
    .eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);
}

export async function setDefaultPriceLevel(id: string): Promise<void> {
  const businessId = requireBusinessId();
  const { error: zeroErr } = await supabase
    .from('price_levels')
    .update({ is_default: false })
    .eq('business_id', businessId);
  if (zeroErr) throw new Error(zeroErr.message);

  const { error } = await supabase
    .from('price_levels')
    .update({ is_default: true })
    .eq('id', id)
    .eq('business_id', businessId);
  if (error) throw new Error(error.message);
}

export async function deletePriceLevel(id: string): Promise<void> {
  const businessId = requireBusinessId();
  const { data: level, error: fetchErr } = await supabase
    .from('price_levels')
    .select('is_default')
    .eq('id', id)
    .eq('business_id', businessId)
    .maybeSingle();
  if (fetchErr) throw new Error(fetchErr.message);
  if (!level) return;

  const { count, error: checkErr } = await supabase
    .from('product_prices')
    .select('id', { count: 'exact', head: true })
    .eq('price_level_id', id)
    .eq('business_id', businessId);
  if (checkErr) throw new Error(checkErr.message);
  if ((count ?? 0) > 0) {
    throw new Error('لا يمكن حذف مستوى السعر لأنه مستخدم في أسعار بعض المواد. عدّل تلك الأسعار أولاً.');
  }

  const { error } = await supabase
    .from('price_levels')
    .delete()
    .eq('id', id)
    .eq('business_id', businessId);
  if (error) throw new Error(error.message);

  if (level.is_default) {
    const { data: next, error: nextErr } = await supabase
      .from('price_levels')
      .select('id')
      .eq('business_id', businessId)
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextErr) throw new Error(nextErr.message);
    if (next) await setDefaultPriceLevel(next.id);
  }
}