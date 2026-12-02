import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database.types';
import { requireBusinessId } from '@/lib/session';

type UnitRow = Database['public']['Tables']['units']['Row'];

export async function listUnits(includeInactive = false): Promise<UnitRow[]> {
  let q = supabase
    .from('units')
    .select('*')
    .eq('business_id', requireBusinessId())
    .order('name');
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createUnit(name: string, abbreviation: string, description?: string): Promise<UnitRow> {
  const { data, error } = await supabase
    .from('units')
    .insert({ business_id: requireBusinessId(), name, abbreviation, description: description?.trim() || null, precision: 0 })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as UnitRow;
}

export async function updateUnit(
  id: string,
  patch: { name: string; abbreviation: string; isActive: boolean; description?: string }
): Promise<void> {
  const { error } = await supabase
    .from('units')
    .update({
      name: patch.name,
      abbreviation: patch.abbreviation,
      description: patch.description?.trim() || null,
      is_active: patch.isActive,
    })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteUnit(id: string): Promise<void> {
  const { error } = await supabase.from('units').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export interface UnitUsageInfo {
  /** منتجات بعمود unit_id مساوٍ لهذه الوحدة */
  products: number;
  /** صفوف product_units (وحدات المنتجات) */
  productUnits: number;
  /** صفوف product_prices (أسعار الوحدات) */
  prices: number;
  /** أسطر فواتير (مبيعات + مشتريات + مرتجعات) */
  invoiceLines: number;
}

/** يحصي استخدامات وحدة في المنتجات والأسعار والفواتير — لقرار الحذف الآمن. */
export async function getUnitUsage(unitId: string): Promise<UnitUsageInfo> {
  const businessId = requireBusinessId();

  const [products, productUnits, prices, saleLines, purchaseLines, returnLines] = await Promise.all([
    supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)
      .eq('unit_id', unitId),
    supabase
      .from('product_units')
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)
      .eq('unit_id', unitId),
    supabase
      .from('product_prices')
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)
      .eq('unit_id', unitId),
    supabase
      .from('sale_invoice_lines')
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)
      .eq('unit_id', unitId),
    supabase
      .from('purchase_invoice_lines')
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)
      .eq('unit_id', unitId),
    supabase
      .from('sales_return_lines')
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)
      .eq('unit_id', unitId),
  ]);

  for (const r of [products, productUnits, prices, saleLines, purchaseLines, returnLines]) {
    if (r.error) throw new Error(r.error.message);
  }

  return {
    products: products.count ?? 0,
    productUnits: productUnits.count ?? 0,
    prices: prices.count ?? 0,
    invoiceLines: (saleLines.count ?? 0) + (purchaseLines.count ?? 0) + (returnLines.count ?? 0),
  };
}