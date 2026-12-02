// مخطّط قاعدة SQLite المحلية — مرايا لجداول الكتالوج السحابية
// بالإضافة إلى جداول مساعدة: قاموس عام + طابور المبيعات غير المتصلة

export const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS local_meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  category_id TEXT,
  code TEXT NOT NULL DEFAULT '',
  unit_id TEXT,
  name TEXT NOT NULL,
  name_latin TEXT,
  sku TEXT,
  barcode TEXT,
  description TEXT,
  image_url TEXT,
  spec_size TEXT,
  spec_source TEXT,
  spec_location TEXT,
  spec_manufacturer TEXT,
  spec_color TEXT,
  spec_origin TEXT,
  spec_quality TEXT,
  spec_model TEXT,
  cost_price REAL NOT NULL DEFAULT 0,
  track_inventory INTEGER NOT NULL DEFAULT 1,
  reorder_level REAL NOT NULL DEFAULT 0,
  min_stock REAL NOT NULL DEFAULT 0,
  max_stock REAL NOT NULL DEFAULT 0,
  reorder_quantity REAL NOT NULL DEFAULT 0,
  gift_quantity REAL NOT NULL DEFAULT 0,
  gift_per_quantity REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  item_type TEXT NOT NULL DEFAULT 'inventory',
  has_production_date INTEGER NOT NULL DEFAULT 0,
  has_expiry_date INTEGER NOT NULL DEFAULT 0,
  is_hidden_in_search INTEGER NOT NULL DEFAULT 0,
  has_serial_number INTEGER NOT NULL DEFAULT 0,
  require_serial_in INTEGER NOT NULL DEFAULT 0,
  require_serial_out INTEGER NOT NULL DEFAULT 0,
  pricing_policy TEXT NOT NULL DEFAULT 'real',
  currency TEXT,
  exchange_rate REAL NOT NULL DEFAULT 1,
  vat_rate REAL NOT NULL DEFAULT 0,
  revenue_account_id TEXT,
  cogs_account_id TEXT,
  inventory_account_id TEXT,
  purchase_account_id TEXT,
  asset_account_id TEXT,
  depreciation_account_id TEXT,
  accumulated_depreciation_account_id TEXT,
  depreciation_method TEXT NOT NULL DEFAULT 'straight_line',
  useful_life REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  cost_method TEXT NOT NULL DEFAULT 'fifo'
);
CREATE INDEX IF NOT EXISTS idx_local_products_search ON products (business_id, name);
CREATE INDEX IF NOT EXISTS idx_local_products_barcode ON products (barcode);

CREATE TABLE IF NOT EXISTS product_serial_numbers (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  serial_no TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_stock',
  sold_invoice_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_local_serials_product ON product_serial_numbers (product_id, serial_no);

CREATE TABLE IF NOT EXISTS product_units (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  unit_id TEXT,
  is_base INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  factor REAL NOT NULL DEFAULT 1,
  barcode TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_flexible INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_local_pu_product ON product_units (product_id);
CREATE INDEX IF NOT EXISTS idx_local_pu_barcode ON product_units (barcode);

CREATE TABLE IF NOT EXISTS product_prices (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  unit_id TEXT,
  price_level_id TEXT,
  price REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_local_pp_product ON product_prices (product_id);

CREATE TABLE IF NOT EXISTS units (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  name TEXT NOT NULL,
  abbreviation TEXT NOT NULL,
  precision REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  parent_id TEXT,
  code TEXT,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS warehouses (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  name TEXT NOT NULL,
  code TEXT,
  address TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  keeper_name TEXT,
  keeper_phone TEXT,
  keeper_notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'customer',
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  company TEXT,
  address TEXT,
  tax_number TEXT,
  opening_balance REAL NOT NULL DEFAULT 0,
  credit_limit REAL NOT NULL DEFAULT 0,
  notes TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  blocked_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory (
  business_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  quantity_on_hand REAL NOT NULL DEFAULT 0,
  reserved_quantity REAL NOT NULL DEFAULT 0,
  reorder_level REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (business_id, product_id, warehouse_id)
);
CREATE INDEX IF NOT EXISTS idx_local_inventory_wh ON inventory (warehouse_id);

CREATE TABLE IF NOT EXISTS pos_stations (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  branch_id TEXT,
  name TEXT NOT NULL,
  allow_oversell INTEGER NOT NULL DEFAULT 0,
  payment_methods TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_local_pos_stations_business ON pos_stations (business_id);
CREATE INDEX IF NOT EXISTS idx_local_pos_stations_branch ON pos_stations (branch_id);

CREATE TABLE IF NOT EXISTS offline_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  local_key TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error TEXT,
  created_at TEXT NOT NULL,
  pushed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_queue_status ON offline_queue (status);
`;

// أنواع أعمدة المرآة — تُستخدم لترقية قواعد SQLite القديمة بإضافة الأعمدة
// المفقودة (ALTER TABLE ADD COLUMN) كي تبقى المزامنة متوافقة مع مخطط السحابة.
export const MIRROR_COLUMN_SQL_TYPES: Record<string, string> = {
  id: 'TEXT',
  business_id: 'TEXT',
  category_id: 'TEXT',
  product_id: 'TEXT',
  unit_id: 'TEXT',
  warehouse_id: 'TEXT',
  price_level_id: 'TEXT',
  parent_id: 'TEXT',
  name: 'TEXT',
  abbreviation: 'TEXT',
  sku: 'TEXT',
  barcode: 'TEXT',
  description: 'TEXT',
  image_url: 'TEXT',
  code: 'TEXT',
  spec_size: 'TEXT',
  spec_source: 'TEXT',
  spec_location: 'TEXT',
  spec_manufacturer: 'TEXT',
  spec_color: 'TEXT',
  spec_origin: 'TEXT',
  spec_quality: 'TEXT',
  spec_model: 'TEXT',
  address: 'TEXT',
  keeper_name: 'TEXT',
  keeper_phone: 'TEXT',
  keeper_notes: 'TEXT',
  type: 'TEXT',
  phone: 'TEXT',
  email: 'TEXT',
  company: 'TEXT',
  tax_number: 'TEXT',
  notes: 'TEXT',
  blocked_reason: 'TEXT',
  cost_method: 'TEXT',
  item_type: 'TEXT',
  pricing_policy: 'TEXT',
  currency: 'TEXT',
  exchange_rate: 'REAL',
  vat_rate: 'REAL',
  revenue_account_id: 'TEXT',
  cogs_account_id: 'TEXT',
  inventory_account_id: 'TEXT',
  purchase_account_id: 'TEXT',
  asset_account_id: 'TEXT',
  depreciation_account_id: 'TEXT',
  accumulated_depreciation_account_id: 'TEXT',
  depreciation_method: 'TEXT',
  useful_life: 'REAL',
  cost_price: 'REAL',
  reorder_level: 'REAL',
  min_stock: 'REAL',
  max_stock: 'REAL',
  reorder_quantity: 'REAL',
  gift_quantity: 'REAL',
  gift_per_quantity: 'REAL',
  factor: 'REAL',
  price: 'REAL',
  precision: 'REAL',
  opening_balance: 'REAL',
  credit_limit: 'REAL',
  quantity_on_hand: 'REAL',
  reserved_quantity: 'REAL',
  track_inventory: 'INTEGER',
  is_active: 'INTEGER',
  is_base: 'INTEGER',
  is_default: 'INTEGER',
  is_flexible: 'INTEGER',
  is_hidden_in_search: 'INTEGER',
  has_production_date: 'INTEGER',
  has_expiry_date: 'INTEGER',
  has_serial_number: 'INTEGER',
  require_serial_in: 'INTEGER',
  require_serial_out: 'INTEGER',
  is_blocked: 'INTEGER',
  allow_oversell: 'INTEGER',
  payment_methods: 'TEXT',
  created_at: 'TEXT',
  updated_at: 'TEXT',
};