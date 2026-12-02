import { getLocalDb } from './db';
import type { LocalProductRow, LocalProductUnitRow, LocalWarehouseRow, LocalPosStationRow } from './types';
import type { ProductWithRelations } from '@/services/productsService';

type GenericRow = Record<string, string | number | null>;

const pick = <T extends string>(row: GenericRow, keys: T[]): Record<T, string | number | null> => {
  const out: Record<string, string | number | null> = {};
  for (const k of keys) out[k] = row[k];
  return out;
};

// بحث محلي في وضع عدم الاتصال: بالاسم أو SKU أو barcode (منتج أو وحدة)
// ويدعم فلترة حسب التصنيف (categoryId: null = كل التصنيفات)
// المخفي عن البحث لا يظهر إلا عند تمرير includeHidden = true
export async function localSearchProducts(term: string, categoryId?: string | null, limit = 100, includeHidden = false): Promise<ProductWithRelations[]> {
  const db = await getLocalDb();
  const t = `%${term.trim()}%`;
  const hidden = includeHidden ? '' : ` AND p.is_hidden_in_search = 0`;

  let byFields: GenericRow[];
  let byUnitBarcode: { product_id: string }[];
  if (categoryId) {
    byFields = await db.select<GenericRow[]>(
      `SELECT p.* FROM products p
       WHERE p.is_active = 1 AND p.category_id = ? AND (p.name LIKE ? OR p.name_latin LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ? OR p.code LIKE ?)
       ORDER BY p.name LIMIT ?`,
      [categoryId, t, t, t, t, t, limit]
    );
    byUnitBarcode = await db.select<{ product_id: string }[]>(
      `SELECT DISTINCT pu.product_id FROM product_units pu
       JOIN products p ON p.id = pu.product_id
       WHERE p.is_active = 1${hidden} AND p.category_id = ? AND pu.is_active = 1 AND pu.barcode LIKE ?
       LIMIT ?`,
      [categoryId, t, limit]
    );
  } else {
    byFields = await db.select<GenericRow[]>(
      `SELECT p.* FROM products p
       WHERE p.is_active = 1${hidden} AND (p.name LIKE ? OR p.name_latin LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ? OR p.code LIKE ?)
       ORDER BY p.name LIMIT ?`,
      [t, t, t, t, t, limit]
    );
    byUnitBarcode = await db.select<{ product_id: string }[]>(
      `SELECT DISTINCT pu.product_id FROM product_units pu
       JOIN products p ON p.id = pu.product_id
       WHERE pu.is_active = 1${hidden} AND pu.barcode LIKE ?
       LIMIT ?`,
      [t, limit]
    );
  }

  const ids = Array.from(new Set([...byFields.map((r) => String(r.id)), ...byUnitBarcode.map((r) => String(r.product_id))]));
  return localProductsByIds(ids, limit);
}

// التصنيفات النشطة محلياً
export async function localListCategories(): Promise<Array<{ id: string; name: string; code?: string | null }>> {
  const db = await getLocalDb();
  const rows = await db.select<GenericRow[]>(
    'SELECT id, code, name FROM categories WHERE is_active = 1 ORDER BY name'
  );
  return rows.map((r) => ({ id: String(r.id), code: r.code != null ? String(r.code) : null, name: String(r.name) }));
}

export async function localProductsByIds(ids: string[], limit = 100): Promise<ProductWithRelations[]> {
  if (ids.length === 0) return [];
  const db = await getLocalDb();

  const placeholders = ids.map(() => '?').join(', ');
  const binds = ids;

  const rows = await db.select<GenericRow[]>(
    `SELECT * FROM products WHERE id IN (${placeholders}) AND is_active = 1 AND is_hidden_in_search = 0 ORDER BY name LIMIT ?`,
    [...binds, limit]
  );

  return shapeProducts(rows);
}

// تجميع علاقات (unit/category/product_units/product_prices) بنفس شكل السحابة
async function shapeProducts(rows: GenericRow[]): Promise<ProductWithRelations[]> {
  if (rows.length === 0) return [];
  const db = await getLocalDb();
  const ids = rows.map((r) => String(r.id));
  const ph = ids.map(() => '?').join(', ');

  const [unitRows, categoryRows, unitRelRows, priceRows] = await Promise.all([
    db.select<GenericRow[]>(`SELECT * FROM units WHERE id IN (${ph})`, ids),
    db.select<GenericRow[]>(`SELECT * FROM categories WHERE id IN (${ph})`, ids),
    db.select<GenericRow[]>(
      `SELECT pu.*, u.name AS unit_name, u.abbreviation AS unit_abbreviation
       FROM product_units pu LEFT JOIN units u ON u.id = pu.unit_id
       WHERE pu.product_id IN (${ph})`,
      ids
    ),
    db.select<GenericRow[]>(`SELECT * FROM product_prices WHERE product_id IN (${ph})`, ids),
  ]);

  const unitById = new Map(unitRows.map((u) => [String(u.id), u]));
  const categoryById = new Map(categoryRows.map((c) => [String(c.id), c]));

  const unitsByProduct = new Map<string, LocalProductUnitRow[]>();
  for (const pu of unitRelRows) {
    const pid = String(pu.product_id);
    const unit = pu.unit_id ? unitById.get(String(pu.unit_id)) : undefined;
    const entry: LocalProductUnitRow = {
      ...(pick(pu, [
        'id', 'business_id', 'product_id', 'unit_id', 'is_base', 'is_default', 'factor', 'barcode', 'is_active', 'is_flexible', 'created_at',
      ]) as unknown as LocalProductUnitRow),
      unit: unit
        ? { id: String(unit.id), name: String(unit.name), abbreviation: String(unit.abbreviation) }
        : null,
    };
    const list = unitsByProduct.get(pid) ?? [];
    list.push(entry);
    unitsByProduct.set(pid, list);
  }

  const pricesByProduct = new Map<string, Record<string, string | number | null>[]>();
  for (const pp of priceRows) {
    const pid = String(pp.product_id);
    const list = pricesByProduct.get(pid) ?? [];
    list.push(
      pick(pp, [
        'id', 'business_id', 'product_id', 'unit_id', 'price_level_id', 'price', 'is_active', 'created_at',
      ])
    );
    pricesByProduct.set(pid, list);
  }

  return rows.map((r) => {
    const id = String(r.id);
    const baseUnit = r.unit_id ? unitById.get(String(r.unit_id)) : undefined;
    return {
      ...(pick(r, [
        'id', 'business_id', 'category_id', 'code', 'unit_id', 'name', 'name_latin', 'sku', 'barcode', 'description',
        'image_url', 'spec_size', 'spec_source', 'spec_location', 'spec_manufacturer', 'spec_color', 'spec_origin',
        'spec_quality', 'spec_model',
        'cost_price', 'track_inventory', 'reorder_level', 'min_stock', 'max_stock', 'reorder_quantity',
        'gift_quantity', 'gift_per_quantity', 'item_type', 'has_production_date', 'has_expiry_date',
        'is_hidden_in_search', 'has_serial_number', 'require_serial_in', 'require_serial_out', 'pricing_policy', 'currency', 'exchange_rate', 'vat_rate', 'is_active', 'created_at',
        'revenue_account_id', 'cogs_account_id', 'inventory_account_id', 'purchase_account_id', 'asset_account_id',
        'depreciation_account_id', 'accumulated_depreciation_account_id', 'depreciation_method', 'useful_life',
        'updated_at', 'cost_method',
      ]) as unknown as LocalProductRow),
      category: r.category_id ? (categoryById.get(String(r.category_id)) ? { id: String(r.category_id), name: String(categoryById.get(String(r.category_id))!.name) } : null) : null,
      unit: baseUnit
        ? { id: String(baseUnit.id), name: String(baseUnit.name), abbreviation: String(baseUnit.abbreviation) }
        : null,
      product_prices: (pricesByProduct.get(id) ?? []) as unknown as ProductWithRelations['product_prices'],
      product_units: unitsByProduct.get(id) ?? [],
    } as unknown as ProductWithRelations;
  });
}

// أرصدة المخزون المحلي لمستودع (map: product_id -> quantity)
export async function localGetStock(warehouseId: string): Promise<Record<string, number>> {
  const db = await getLocalDb();
  const rows = await db.select<GenericRow[]>(
    'SELECT product_id, quantity_on_hand FROM inventory WHERE warehouse_id = ?',
    [warehouseId]
  );
  const map: Record<string, number> = {};
  for (const r of rows) map[String(r.product_id)] = Number(r.quantity_on_hand ?? 0);
  return map;
}

// المستودعات النشطة محلياً
export async function localListWarehouses(): Promise<LocalWarehouseRow[]> {
  const db = await getLocalDb();
  const rows = await db.select<GenericRow[]>(
    'SELECT * FROM warehouses WHERE is_active = 1 ORDER BY name'
  );
  return rows.map((r) => pick(r, [
    'id', 'business_id', 'name', 'code', 'address', 'is_active', 'created_at',
  ]) as unknown as LocalWarehouseRow);
}

export async function localCountProducts(): Promise<number> {
  const db = await getLocalDb();
  const rows = await db.select<{ n: number }[]>(
    'SELECT COUNT(*) AS n FROM products'
  );
  return Number(rows[0]?.n ?? 0);
}

export async function localListPosStations(): Promise<LocalPosStationRow[]> {
  const db = await getLocalDb();
  const rows = await db.select<GenericRow[]>(
    'SELECT * FROM pos_stations ORDER BY created_at'
  );
  return rows.map((r) => ({
    id: String(r.id),
    business_id: String(r.business_id),
    branch_id: r.branch_id ? String(r.branch_id) : null,
    name: String(r.name),
    allow_oversell: r.allow_oversell ? 1 : 0,
    payment_methods: r.payment_methods ? String(r.payment_methods) : null,
    is_active: r.is_active ? 1 : 0,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  }));
}