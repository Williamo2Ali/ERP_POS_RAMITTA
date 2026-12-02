import type { Database, Json } from '@/types/database.types';

type ProductRow = Database['public']['Tables']['products']['Row'];
type ProductUnitRow = Database['public']['Tables']['product_units']['Row'];
type PriceRow = Database['public']['Tables']['product_prices']['Row'];
type UnitRow = Database['public']['Tables']['units']['Row'];
type CategoryRow = Database['public']['Tables']['categories']['Row'];
type WarehouseRow = Database['public']['Tables']['warehouses']['Row'];
type ContactRow = Database['public']['Tables']['contacts']['Row'];
type InventoryRow = Database['public']['Tables']['inventory']['Row'];

export type LocalSyncTable =
  | 'products'
  | 'product_units'
  | 'product_prices'
  | 'product_serial_numbers'
  | 'units'
  | 'categories'
  | 'warehouses'
  | 'contacts'
  | 'inventory'
  | 'pos_stations';

// أعمدة كل جدول مرآة بنفس ترتيب to_jsonb في السحابة
// (تُستخدم لتوليد INSERT .. OR REPLACE عام)
export const MIRROR_COLUMNS: Record<LocalSyncTable, string[]> = {
  products: [
    'id',
    'business_id',
    'category_id',
    'code',
    'unit_id',
    'name',
    'name_latin',
    'sku',
    'barcode',
    'description',
    'image_url',
    'spec_size',
    'spec_source',
    'spec_location',
    'spec_manufacturer',
    'spec_color',
    'spec_origin',
    'spec_quality',
    'spec_model',
    'cost_price',
    'track_inventory',
    'reorder_level',
    'min_stock',
    'max_stock',
    'reorder_quantity',
    'gift_quantity',
    'gift_per_quantity',
    'is_active',
    'item_type',
    'has_production_date',
    'has_expiry_date',
    'is_hidden_in_search',
    'has_serial_number',
    'require_serial_in',
    'require_serial_out',
    'pricing_policy',
    'currency',
    'exchange_rate',
    'vat_rate',
    'revenue_account_id',
    'cogs_account_id',
    'inventory_account_id',
    'purchase_account_id',
    'asset_account_id',
    'depreciation_account_id',
    'accumulated_depreciation_account_id',
    'depreciation_method',
    'useful_life',
    'created_at',
    'updated_at',
    'cost_method',
  ],
  product_units: [
    'id',
    'business_id',
    'product_id',
    'unit_id',
    'is_base',
    'is_default',
    'factor',
    'barcode',
    'is_active',
    'is_flexible',
    'created_at',
  ],
  product_prices: [
    'id',
    'business_id',
    'product_id',
    'unit_id',
    'price_level_id',
    'price',
    'is_active',
    'created_at',
  ],
  product_serial_numbers: [
    'id',
    'business_id',
    'product_id',
    'serial_no',
    'status',
    'sold_invoice_id',
    'created_at',
  ],
  units: ['id', 'business_id', 'name', 'abbreviation', 'precision', 'is_active', 'created_at'],
  categories: ['id', 'business_id', 'parent_id', 'code', 'name', 'is_active', 'created_at'],
  warehouses: ['id', 'business_id', 'name', 'code', 'address', 'is_active', 'keeper_name', 'keeper_phone', 'keeper_notes', 'created_at'],
  contacts: [
    'id',
    'business_id',
    'type',
    'name',
    'phone',
    'email',
    'company',
    'address',
    'tax_number',
    'opening_balance',
    'credit_limit',
    'notes',
    'is_active',
    'is_blocked',
    'blocked_reason',
    'created_at',
    'updated_at',
  ],
  inventory: ['business_id', 'product_id', 'warehouse_id', 'quantity_on_hand', 'reserved_quantity', 'reorder_level', 'updated_at'],
  pos_stations: [
    'id',
    'business_id',
    'branch_id',
    'name',
    'allow_oversell',
    'payment_methods',
    'is_active',
    'created_at',
    'updated_at',
  ],
};

const BOOLEAN_COLUMNS = new Set([
  'track_inventory',
  'is_active',
  'is_base',
  'is_default',
  'is_blocked',
  'allow_oversell',
]);

export function coerceCell(column: string, value: Json | undefined): string | number | null {
  if (value === null || value === undefined) return null;
  if (BOOLEAN_COLUMNS.has(column)) return value ? 1 : 0;
  if (column === 'payment_methods') return typeof value === 'string' ? value : JSON.stringify(value);
  return value as string | number;
}

// صفوف محلية معبأة (النتائج كما يرجعها plugin sql)
export interface LocalProductRow extends Omit<ProductRow, 'cost_method' | 'track_inventory' | 'is_active' | 'has_production_date' | 'has_expiry_date' | 'is_hidden_in_search' | 'has_serial_number' | 'require_serial_in' | 'require_serial_out'> {
  track_inventory: 0 | 1;
  is_active: 0 | 1;
  has_production_date: 0 | 1;
  has_expiry_date: 0 | 1;
  is_hidden_in_search: 0 | 1;
  has_serial_number: 0 | 1;
  require_serial_in: 0 | 1;
  require_serial_out: 0 | 1;
  cost_method: 'fifo' | 'average';
  product_prices?: PriceRow[];
  product_units?: LocalProductUnitRow[];
  unit?: Pick<UnitRow, 'id' | 'name' | 'abbreviation'> | null;
  category?: Pick<CategoryRow, 'id' | 'name'> | null;
}

export interface LocalProductUnitRow extends Omit<ProductUnitRow, 'is_base' | 'is_default' | 'is_active' | 'is_flexible'> {
  is_base: 0 | 1;
  is_default: 0 | 1;
  is_active: 0 | 1;
  is_flexible: 0 | 1;
  unit?: Pick<UnitRow, 'id' | 'name' | 'abbreviation'> | null;
}

export interface LocalWarehouseRow extends Omit<WarehouseRow, 'is_active'> {
  is_active: 0 | 1;
}

export interface LocalContactRow extends Omit<ContactRow, 'is_active' | 'is_blocked'> {
  is_active: 0 | 1;
  is_blocked: 0 | 1;
}

export interface LocalInventoryRow extends InventoryRow {
  quantity_on_hand: number;
}

export interface LocalPosStationRow {
  id: string;
  business_id: string;
  branch_id: string | null;
  name: string;
  allow_oversell: 0 | 1;
  payment_methods: string | null;
  is_active: 0 | 1;
  created_at: string;
  updated_at: string;
}

export interface QueueRow {
  id: number;
  local_key: string;
  payload: string;
  status: 'pending' | 'pushed' | 'error';
  error: string | null;
  created_at: string;
}

export { type Json };