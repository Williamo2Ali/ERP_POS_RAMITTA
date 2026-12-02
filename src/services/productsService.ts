import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database.types';
import { requireBusinessId } from '@/lib/session';
import { checkItemLimit } from '@/services/subscriptionsService';
import { useSettingsStore } from '@/stores/settingsStore';

type ProductRow = Database['public']['Tables']['products']['Row'];
type CategoryRow = Database['public']['Tables']['categories']['Row'];
type UnitRow = Database['public']['Tables']['units']['Row'];
type PriceRow = Database['public']['Tables']['product_prices']['Row'];
type ProductUnitRow = Database['public']['Tables']['product_units']['Row'];
type InventoryRow = Database['public']['Tables']['inventory']['Row'];

export interface ProductUnitWithRelations extends ProductUnitRow {
  unit: Pick<UnitRow, 'id' | 'name' | 'abbreviation'> | null;
}

export interface ProductWithRelations extends ProductRow {
  category: Pick<CategoryRow, 'id' | 'name'> | null;
  unit: Pick<UnitRow, 'id' | 'name' | 'abbreviation'> | null;
  product_prices: PriceRow[];
  product_units: ProductUnitWithRelations[];
  total_stock: number;
}

export interface ProductInput {
  code: string;
  name: string;
  name_latin?: string;
  sku: string;
  barcode: string;
  description: string;
  image_url: string;
  spec_size?: string;
  spec_source?: string;
  spec_location?: string;
  spec_manufacturer?: string;
  spec_color?: string;
  spec_origin?: string;
  spec_quality?: string;
  spec_model?: string;
  category_id: string | null;
  unit_id: string | null;
  cost_method: 'fifo' | 'average';
  cost_price: number;
  sale_price: number;
  track_inventory: boolean;
  reorder_level: number;
  min_stock?: number;
  max_stock?: number;
  reorder_quantity?: number;
  gift_quantity?: number;
  gift_per_quantity?: number;
  item_type?: Database['public']['Enums']['item_type'];
  has_production_date?: boolean;
  has_expiry_date?: boolean;
  is_hidden_in_search?: boolean;
  has_serial_number?: boolean;
  require_serial_in?: boolean;
  require_serial_out?: boolean;
  pricing_policy?: Database['public']['Enums']['pricing_policy'];
  currency?: string;
  exchange_rate?: number;
  vat_rate?: number;
  revenue_account_id?: string | null;
  cogs_account_id?: string | null;
  inventory_account_id?: string | null;
  purchase_account_id?: string | null;
  asset_account_id?: string | null;
  depreciation_account_id?: string | null;
  accumulated_depreciation_account_id?: string | null;
  depreciation_method?: string;
  useful_life?: number | null;
  is_active: boolean;
  unitRows?: ProductUnitInput[];
  default_unit_id?: string | null;
}

export interface ProductUnitInput {
  unit_id: string;
  factor: number;
  barcode: string;
  price: number;
  is_base: boolean;
  is_active: boolean;
  is_flexible?: boolean;
  is_default?: boolean;
}

export interface SalePriceRow {
  price_level_id: string | null;
  price: number;
}

export type ProductSearchField = 'name' | 'barcode' | 'code' | 'sku';

export interface ProductFilters {
  search: string;
  categoryId: string | null;
  page: number;
  pageSize: number;
  /** فلترة الحالة: الكل افتراضياً، أو نشطة فقط، أو معطلة فقط */
  status?: 'all' | 'active' | 'inactive';
  /** نطاق البحث: عند غيابه يُبحث في كل الحقول (سلوك قديم لباقي الشاشات) */
  searchField?: ProductSearchField;
}

const productSelect = `
  id, business_id, category_id, code, unit_id, name, name_latin, sku, barcode, description,
  image_url, spec_size, spec_source, spec_location, spec_manufacturer, spec_color, spec_origin,
  spec_quality, spec_model,
  cost_price, cost_method, track_inventory, reorder_level, min_stock, max_stock,
  reorder_quantity, gift_quantity, gift_per_quantity, item_type, has_production_date, has_expiry_date,
  is_hidden_in_search, has_serial_number, require_serial_in, require_serial_out,
  pricing_policy, currency, exchange_rate, vat_rate, is_active, created_at, updated_at,
  category:categories(id, name),
  unit:units(id, name, abbreviation),
  product_prices(*),
  product_units(*, unit:units(id, name, abbreviation)),
  inventory(quantity_on_hand)
`;

const PRODUCT_CODE_MAX = 20;

// تحقق من رمز المادة: مطلوب، لا يتجاوز 20 حرفاً، ويُقصّ الأطراف
function assertValidCode(raw: string): string {
  const code = raw.trim();
  if (!code) throw new Error('رمز المادة مطلوب');
  if (code.length > PRODUCT_CODE_MAX) throw new Error('رمز المادة يجب ألا يتجاوز 20 حرفاً');
  return code;
}

// رسالة ودّية عند مخالفة القيود (رمز مكرر...)
function throwProductError(error: { code?: string; message: string }): never {
  if (error.code === '23505') {
    throw new Error('رمز المادة مستخدم بالفعل لمادة أخرى — اختر رمزاً مختلفاً');
  }
  throw new Error(error.message);
}

// توليد رمز المادة التالية داخل مجموعتها: رمز المجموعة + التسلسل التالي
// (مثل شجرة الحسابات: المجموعة 12 ← المواد 121، 122…)
export async function nextProductCode(categoryId: string): Promise<string> {
  const { data, error } = await supabase.rpc('next_product_code', { p_category_id: categoryId });
  if (error) throw new Error(error.message);
  return data as string;
}

// فحص فوري لتفرد الرمز (للواجهة) — تجاهل المادة نفسها عند التعديل
export async function productCodeExists(code: string, ignoreProductId?: string): Promise<boolean> {
  const raw = code.trim();
  if (!raw) return false;
  let q = supabase
    .from('products')
    .select('id')
    .eq('business_id', requireBusinessId())
    .eq('code', raw)
    .limit(1);
  if (ignoreProductId) q = q.neq('id', ignoreProductId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

function mapProducts(data: unknown): ProductWithRelations[] {
  return ((data as unknown as Record<string, unknown>[]) ?? []).map((row) => {
    const inventory = (row.inventory ?? []) as InventoryRow[];
    const base = { ...(row as unknown as ProductRow) };
    return {
      ...base,
      category: (row.category as ProductWithRelations['category']) ?? null,
      unit: (row.unit as ProductWithRelations['unit']) ?? null,
      product_prices: (row.product_prices as PriceRow[]) ?? [],
      product_units: (row.product_units as ProductUnitWithRelations[]) ?? [],
      total_stock: inventory.reduce((sum, inv) => sum + Number(inv.quantity_on_hand ?? 0), 0),
    };
  });
}

export async function listProducts(filters: ProductFilters, includeHidden = false): Promise<{ rows: ProductWithRelations[]; total: number }> {
  const from = (filters.page - 1) * filters.pageSize;
  const term = filters.search.trim();

  let q1 = supabase.from('products').select(productSelect, { count: 'exact' }).eq('business_id', requireBusinessId());
  if (!includeHidden) q1 = q1.eq('is_hidden_in_search', false);
  if (filters.status === 'active') q1 = q1.eq('is_active', true);
  if (filters.status === 'inactive') q1 = q1.eq('is_active', false);

  if (term) {
    // القيم تحتوي على أحرف خاصة (% أو فاصلة أو أقواس) يجب تنصيصها بين علامتي اقتباس داخل or()
    // wildcard في PostgREST هو `*` وليس %
    const clean = term.replace(/["\\]/g, '');
    const field = filters.searchField;
    const scope =
      field === 'barcode'
        ? `barcode.ilike.*${clean}*`
        : field === 'code'
          ? `code.ilike.*${clean}*`
          : field === 'sku'
            ? `sku.ilike.*${clean}*`
            : field === 'name'
              ? `name.ilike.*${clean}*,name_latin.ilike.*${clean}*`
              : `name.ilike.*${clean}*,name_latin.ilike.*${clean}*,sku.ilike.*${clean}*,barcode.ilike.*${clean}*,code.ilike.*${clean}*`;
    q1 = q1.or(scope);
  }
  if (filters.categoryId) {
    q1 = q1.eq('category_id', filters.categoryId);
  }

  q1 = term ? q1.order('name', { ascending: true }) : q1.order('created_at', { ascending: false });
  const r1 = await q1.range(from, from + filters.pageSize - 1);
  if (r1.error) throw new Error(r1.error.message);

  const rows: Array<Record<string, unknown>> = (r1.data as unknown as Record<string, unknown>[]) ?? [];
  let count = r1.count ?? 0;

  // بحث إضافي على باركود الوحدات الفرعية (product_units.barcode) — لنطاق الباركود فقط
  if (term && (!filters.searchField || filters.searchField === 'barcode')) {
    let q2 = supabase.from('products').select(productSelect).eq('business_id', requireBusinessId());
    if (!includeHidden) q2 = q2.eq('is_hidden_in_search', false);
    if (filters.status === 'active') q2 = q2.eq('is_active', true);
    if (filters.status === 'inactive') q2 = q2.eq('is_active', false);
    q2 = q2.filter('product_units.barcode', 'ilike', `%${term}%`);
    if (filters.categoryId) {
      q2 = q2.eq('category_id', filters.categoryId);
    }
    const r2 = await q2.order('name', { ascending: true }).limit(Math.min(50, filters.pageSize * 3));
    if (!r2.error && r2.data) {
      const seen = new Set(rows.map((r) => r.id));
      for (const row of r2.data as unknown as Array<Record<string, unknown>>) {
        if (!seen.has(row.id)) {
          seen.add(row.id);
          rows.push(row);
        }
      }
      count = Math.max(count, seen.size);
    }
  }

  const merged = term ? rows.sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')) : rows;
  return { rows: mapProducts(merged), total: count };
}

// بحث البيع للفواتير: رقم (باركود) → مطابقة تامة على الباركود فقط، نص → بحث جزئي يحتوي (أي جزء من الاسم)
export async function searchSaleProducts(term: string): Promise<ProductWithRelations[]> {
  const raw = term.trim();
  if (!raw) return [];
  const biz = requireBusinessId();

  if (/^\d+$/.test(raw)) {
    const { data, error } = await supabase
      .from('products')
      .select(productSelect)
      .eq('business_id', biz)
      .eq('barcode', raw)
      .eq('is_active', true)
      .eq('is_hidden_in_search', false)
      .limit(50);
    if (error) throw new Error(error.message);
    return mapProducts(data);
  }

  const clean = raw.replace(/["\\]/g, '');
  const { data, error } = await supabase
    .from('products')
    .select(productSelect)
    .eq('business_id', biz)
    .eq('is_active', true)
    .eq('is_hidden_in_search', false)
    .or(`name.ilike.*${clean}*,name_latin.ilike.*${clean}*,sku.ilike.*${clean}*,code.ilike.*${clean}*`)
    .order('name', { ascending: true })
    .limit(50);
  if (error) throw new Error(error.message);
  return mapProducts(data);
}

// السعر الأساسي للبيع للمنتج (صف السعر الخالي من قائمة الأسعار)
export function getBaseSalePrice(p: ProductWithRelations): number {
  const target = p.product_units?.find((u) => u.is_base)?.unit_id ?? p.unit_id;
  const row = p.product_prices?.find((x) => x.price_level_id === null && x.unit_id === target);
  return row ? Number(row.price) : Number(p.cost_price) || 0;
}

// جلب مواد محددة حسب المعرفات (التصنيف المخصص في نقطة البيع)
export async function listProductsByIds(ids: string[], limit = 30): Promise<ProductWithRelations[]> {
  const slice = ids.slice(0, limit);
  if (slice.length === 0) return [];

  const { data, error } = await supabase
    .from('products')
    .select(productSelect)
    .eq('business_id', requireBusinessId())
    .eq('is_hidden_in_search', false)
    .in('id', slice)
    .order('name', { ascending: true })
    .limit(limit);

  if (error) throw new Error(error.message);
  return mapProducts(data);
}

export async function createProduct(input: ProductInput): Promise<string> {
  const limit = await checkItemLimit();
  if (!limit.allowed) {
    throw new Error(limit.message ?? 'وصلت للحد الأقصى من المواد في باقتك الحالية');
  }

  const code = assertValidCode(input.code);
  const businessId = requireBusinessId();

  let currency = input.currency?.trim() || null;
  if (!currency) {
    const { data: biz } = await supabase
      .from('businesses')
      .select('currency')
      .eq('id', businessId)
      .maybeSingle();
    currency = biz?.currency ?? null;
  }
  const vatRate = input.vat_rate ?? useSettingsStore.getState().defaultVatRate;

  const { data: prod, error } = await supabase
    .from('products')
    .insert({
      business_id: businessId,
      code,
      name: input.name,
      name_latin: input.name_latin || null,
      sku: input.sku || null,
      barcode: input.barcode || null,
      description: input.description || null,
      image_url: input.image_url || null,
      spec_size: input.spec_size || null,
      spec_source: input.spec_source || null,
      spec_location: input.spec_location || null,
      spec_manufacturer: input.spec_manufacturer || null,
      spec_color: input.spec_color || null,
      spec_origin: input.spec_origin || null,
      spec_quality: input.spec_quality || null,
      spec_model: input.spec_model || null,
      category_id: input.category_id,
      unit_id: input.unit_id,
      cost_method: input.cost_method,
      cost_price: input.cost_price,
      accumulated_depreciation_account_id: input.accumulated_depreciation_account_id || null,
      asset_account_id: input.asset_account_id || null,
      cogs_account_id: input.cogs_account_id || null,
      depreciation_account_id: input.depreciation_account_id || null,
      depreciation_method: input.depreciation_method || 'straight_line',
      inventory_account_id: input.inventory_account_id || null,
      purchase_account_id: input.purchase_account_id || null,
      revenue_account_id: input.revenue_account_id || null,
      useful_life: input.useful_life ?? null,
      track_inventory: input.track_inventory,
      reorder_level: input.reorder_level,
      min_stock: input.min_stock ?? 0,
      max_stock: input.max_stock ?? 0,
      reorder_quantity: input.reorder_quantity ?? 0,
      gift_quantity: input.gift_quantity ?? 0,
      gift_per_quantity: input.gift_per_quantity ?? 0,
      item_type: input.item_type ?? 'inventory',
      has_production_date: input.has_production_date ?? false,
      has_expiry_date: input.has_expiry_date ?? false,
      is_hidden_in_search: input.is_hidden_in_search ?? false,
      has_serial_number: input.has_serial_number ?? false,
      require_serial_in: input.require_serial_in ?? false,
      require_serial_out: input.require_serial_out ?? false,
      pricing_policy: input.pricing_policy ?? 'real',
      currency,
      exchange_rate: input.exchange_rate ?? 1,
      vat_rate: vatRate,
      is_active: input.is_active,
    })
    .select('id')
    .single();

  if (error) throwProductError(error);
  const productId = prod.id;

  if (input.unit_id) {
    await saveProductUnits(productId, [
      {
        unit_id: input.unit_id,
        factor: 1,
        barcode: input.barcode,
        price: input.sale_price,
        is_base: true,
        is_active: true,
        is_default: !!input.default_unit_id && input.default_unit_id === input.unit_id,
      },
      ...(input.unitRows ?? []),
    ]);
  }

  return productId;
}

export async function updateProduct(
  id: string,
  input: ProductInput
): Promise<void> {
  const code = assertValidCode(input.code);

  const { error } = await supabase
    .from('products')
    .update({
      code,
      name: input.name,
      name_latin: input.name_latin || null,
      sku: input.sku || null,
      barcode: input.barcode || null,
      description: input.description || null,
      image_url: input.image_url || null,
      spec_size: input.spec_size || null,
      spec_source: input.spec_source || null,
      spec_location: input.spec_location || null,
      spec_manufacturer: input.spec_manufacturer || null,
      spec_color: input.spec_color || null,
      spec_origin: input.spec_origin || null,
      spec_quality: input.spec_quality || null,
      spec_model: input.spec_model || null,
      category_id: input.category_id,
      unit_id: input.unit_id,
      cost_method: input.cost_method,
      cost_price: input.cost_price,
      accumulated_depreciation_account_id: input.accumulated_depreciation_account_id || null,
      asset_account_id: input.asset_account_id || null,
      cogs_account_id: input.cogs_account_id || null,
      depreciation_account_id: input.depreciation_account_id || null,
      depreciation_method: input.depreciation_method || 'straight_line',
      inventory_account_id: input.inventory_account_id || null,
      purchase_account_id: input.purchase_account_id || null,
      revenue_account_id: input.revenue_account_id || null,
      useful_life: input.useful_life ?? null,
      track_inventory: input.track_inventory,
      reorder_level: input.reorder_level,
      min_stock: input.min_stock ?? 0,
      max_stock: input.max_stock ?? 0,
      reorder_quantity: input.reorder_quantity ?? 0,
      gift_quantity: input.gift_quantity ?? 0,
      gift_per_quantity: input.gift_per_quantity ?? 0,
      item_type: input.item_type ?? 'inventory',
      has_production_date: input.has_production_date ?? false,
      has_expiry_date: input.has_expiry_date ?? false,
      is_hidden_in_search: input.is_hidden_in_search ?? false,
      has_serial_number: input.has_serial_number ?? false,
      require_serial_in: input.require_serial_in ?? false,
      require_serial_out: input.require_serial_out ?? false,
      pricing_policy: input.pricing_policy ?? 'real',
      currency: input.currency?.trim() || null,
      exchange_rate: input.exchange_rate ?? 1,
      vat_rate: input.vat_rate ?? 0,
      is_active: input.is_active,
    })
    .eq('id', id);
  if (error) throwProductError(error);

  if (input.unit_id) {
    await saveProductUnits(id, [
      {
        unit_id: input.unit_id,
        factor: 1,
        barcode: input.barcode,
        price: input.sale_price,
        is_base: true,
        is_active: true,
        is_default: !!input.default_unit_id && input.default_unit_id === input.unit_id,
      },
      ...(input.unitRows ?? []),
    ]);
  }
}

export async function saveSalePrices(
  productId: string,
  unitId: string,
  rows: SalePriceRow[]
): Promise<void> {
  const biz = requireBusinessId();
  for (const r of rows ?? []) {
    const price = Number.isFinite(r.price) && r.price > 0 ? r.price : 0;
    if (r.price_level_id) {
      const { error } = await supabase.from('product_prices').upsert(
        {
          business_id: biz,
          product_id: productId,
          unit_id: unitId,
          price_level_id: r.price_level_id,
          price,
          is_active: true,
        },
        { onConflict: 'product_id,unit_id,price_level_id' }
      );
      if (error) throw new Error(error.message);
    } else {
      const { error: del } = await supabase
        .from('product_prices')
        .delete()
        .eq('product_id', productId)
        .eq('unit_id', unitId)
        .is('price_level_id', null);
      if (del) throw new Error(del.message);
      if (price > 0) {
        const { error: ins } = await supabase.from('product_prices').insert({
          business_id: biz,
          product_id: productId,
          unit_id: unitId,
          price_level_id: null,
          price,
        });
        if (ins) throw new Error(ins.message);
      }
    }
  }
}

export async function listProductPrices(productId: string): Promise<PriceRow[]> {
  const { data, error } = await supabase
    .from('product_prices')
    .select('*')
    .eq('business_id', requireBusinessId())
    .eq('product_id', productId);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function deleteProduct(id: string): Promise<void> {
  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function toggleProductActive(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('products').update({ is_active: isActive }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function saveProductUnits(productId: string, unitRows: ProductUnitInput[]): Promise<void> {
  const biz = requireBusinessId();

  const { error: clearErr } = await supabase
    .from('product_units')
    .update({ is_base: false })
    .eq('product_id', productId)
    .eq('is_base', true);
  if (clearErr) throw new Error(clearErr.message);

  const rows = unitRows ?? [];
  const setsDefault = rows.some((u) => u.is_active && u.unit_id && u.is_default);

  if (setsDefault) {
    const { error: clearDefaultErr } = await supabase
      .from('product_units')
      .update({ is_default: false })
      .eq('product_id', productId)
      .eq('is_default', true);
    if (clearDefaultErr) throw new Error(clearDefaultErr.message);
  }

  for (const u of rows) {
    if (!u.unit_id) continue;

    if (!u.is_active) {
      const { error } = await supabase
        .from('product_units')
        .update({ is_active: false })
        .eq('product_id', productId)
        .eq('unit_id', u.unit_id);
      if (error) throw new Error(error.message);
      continue;
    }

    const payload = {
      business_id: biz,
      product_id: productId,
      unit_id: u.unit_id,
      factor: Math.max(u.factor, 0) || 1,
      barcode: u.barcode || null,
      is_base: u.is_base,
      is_active: true,
      is_flexible: u.is_flexible ?? false,
      ...(setsDefault ? { is_default: !!u.is_default } : {}),
    };

    const { error } = await supabase
      .from('product_units')
      .upsert(payload, { onConflict: 'product_id,unit_id' });
    if (error) throw new Error(error.message);
  }
}

export async function deleteProductUnits(productId: string, unitIds: string[]): Promise<void> {
  const ids = (unitIds ?? []).filter(Boolean);
  if (!ids.length) return;
  const { error: priceErr } = await supabase
    .from('product_prices')
    .delete()
    .eq('product_id', productId)
    .in('unit_id', ids);
  if (priceErr) throw new Error(priceErr.message);
  const { error } = await supabase
    .from('product_units')
    .delete()
    .eq('product_id', productId)
    .in('unit_id', ids);
  if (error) throw new Error(error.message);
}

type InventoryTxType = Database['public']['Enums']['inventory_tx_type'];

export interface ProductMovementRow {
  id: string;
  type: InventoryTxType;
  quantity: number;
  unit_cost: number;
  reference: string | null;
  warehouse_name: string;
  created_at: string;
}

export interface ProductMovement {
  totals: Record<InventoryTxType, number>;
  lastCost: number | null;
  minCost: number | null;
  maxCost: number | null;
  avgCost: number | null;
  rows: ProductMovementRow[];
}

// ملخص حركة المادة من سجل inventory_transactions (بيع/شراء/إدخال/إخراج/تسوية) + إحصاء التكلفة
export async function getProductMovement(productId: string, limit = 1000): Promise<ProductMovement> {
  const { data, error } = await supabase
    .from('inventory_transactions')
    .select('id, type, quantity, unit_cost, reference, created_at, warehouse:warehouses(name)')
    .eq('business_id', requireBusinessId())
    .eq('product_id', productId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);

  const rows: ProductMovementRow[] = ((data ?? []) as unknown as {
    id: string;
    type: InventoryTxType;
    quantity: number;
    unit_cost: number;
    reference: string | null;
    created_at: string;
    warehouse: { name: string } | null;
  }[]).map((r) => ({
    id: r.id,
    type: r.type,
    quantity: Number(r.quantity ?? 0),
    unit_cost: Number(r.unit_cost ?? 0),
    reference: r.reference,
    warehouse_name: r.warehouse?.name ?? '—',
    created_at: r.created_at,
  }));

  const totals = {
    purchase: 0,
    sale: 0,
    transfer_in: 0,
    transfer_out: 0,
    adjustment: 0,
    stocktake: 0,
    opening: 0,
  } as Record<InventoryTxType, number>;

  const costs: number[] = [];
  for (const r of rows) {
    totals[r.type] = (totals[r.type] ?? 0) + r.quantity;
    if (r.unit_cost > 0) costs.push(r.unit_cost);
  }

  const lastCost = rows.find((r) => r.unit_cost > 0)?.unit_cost ?? null;
  const minCost = costs.length ? Math.min(...costs) : null;
  const maxCost = costs.length ? Math.max(...costs) : null;
  const avgCost = costs.length ? costs.reduce((s, c) => s + c, 0) / costs.length : null;

  return { totals, lastCost, minCost, maxCost, avgCost, rows };
}