import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database.types';
import { requireBusinessId } from '@/lib/session';

type InventoryRow = Database['public']['Tables']['inventory']['Row'];

export type StockSearchField = 'name' | 'barcode' | 'sku';
export type StockStatus = 'all' | 'available' | 'low' | 'out';

export interface StockPagedRow {
  product_id: string;
  warehouse_id: string;
  quantity_on_hand: number;
  reserved_quantity: number;
  reorder_level: number;
  updated_at: string;
  product: {
    id: string;
    name: string;
    name_latin: string | null;
    sku: string | null;
    barcode: string | null;
    category_id: string | null;
    unit: { id: string; name: string; abbreviation: string } | null;
  } | null;
  warehouse: { id: string; name: string } | null;
}

export interface StockStats {
  out: number;
  low: number;
  available: number;
}

export interface StockFilters {
  search: string;
  searchField: StockSearchField;
  warehouseId: string | null;
  categoryId: string | null;
  status: StockStatus;
  page: number;
  pageSize: number;
}

export interface StockPage {
  rows: StockPagedRow[];
  total: number;
  stats: StockStats;
}

// قائمة المخزون من الخادم: ترقيم + فلترة + عدّ دقيق + إحصاءات إجمالية (طلب واحد).
// تحل محل listStock القديمة (كانت تقصّ النتائج عند 500 صف وتفلتر في الواجهة).
export async function listStockPaged(filters: StockFilters): Promise<StockPage> {
  const { data, error } = await supabase.rpc('list_stock_paged', {
    p_search: filters.search,
    p_search_field: filters.searchField,
    p_warehouse_id: filters.warehouseId,
    p_category_id: filters.categoryId,
    p_status: filters.status,
    p_page: filters.page,
    p_page_size: filters.pageSize,
  });
  if (error) throw new Error(error.message);
  const page = (data ?? {}) as unknown as Partial<StockPage>;
  return {
    rows: Array.isArray(page.rows) ? page.rows : [],
    total: Number(page.total ?? 0),
    stats: {
      out: Number(page.stats?.out ?? 0),
      low: Number(page.stats?.low ?? 0),
      available: Number(page.stats?.available ?? 0),
    },
  };
}

export async function lowStockCount(): Promise<number> {
  const { data, error } = await supabase
    .from('inventory')
    .select('product_id')
    .eq('business_id', requireBusinessId());
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as InventoryRow[];
  return rows.filter((r) => Number(r.reorder_level) > 0 && Number(r.quantity_on_hand) <= Number(r.reorder_level)).length;
}

// الكمية الحالية الكلية للمادة (مجموع أرصدة المستودعات)
export async function getProductStock(productId: string): Promise<number> {
  const { data, error } = await supabase
    .from('inventory')
    .select('quantity_on_hand')
    .eq('business_id', requireBusinessId())
    .eq('product_id', productId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as InventoryRow[]).reduce(
    (sum, r) => sum + Number(r.quantity_on_hand ?? 0),
    0
  );
}

export interface WarehouseStockRow {
  warehouse_id: string;
  warehouse_name: string;
  quantity_on_hand: number;
  reserved_quantity: number;
}

// توزيع رصيد مادة على المستودعات
export async function listWarehouseStock(productId: string): Promise<WarehouseStockRow[]> {
  const { data, error } = await supabase
    .from('inventory')
    .select('warehouse_id, quantity_on_hand, reserved_quantity, warehouse:warehouses(id, name)')
    .eq('business_id', requireBusinessId())
    .eq('product_id', productId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as {
    warehouse_id: string;
    quantity_on_hand: number;
    reserved_quantity: number;
    warehouse: { name: string } | null;
  }[]).map((r) => ({
    warehouse_id: r.warehouse_id,
    warehouse_name: r.warehouse?.name ?? '—',
    quantity_on_hand: Number(r.quantity_on_hand ?? 0),
    reserved_quantity: Number(r.reserved_quantity ?? 0),
  }));
}

export interface StockLevelHint {
  belowReorder: boolean;
  aboveMax: boolean;
}

// تلميح حدود المخزون لمادة: هل الكمية التالية تنخفض عن حد إعادة الطلب أو تتجاوز الحد الأعلى؟
export function stockLevelHint(total: number, reorderLevel: number, maxStock: number): StockLevelHint {
  return {
    belowReorder: reorderLevel > 0 && total <= reorderLevel,
    aboveMax: maxStock > 0 && total > maxStock,
  };
}
