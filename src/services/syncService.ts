import { supabase } from '@/lib/supabase';
import type { Json } from '@/types/database.types';

export type SyncOp = 'insert' | 'update' | 'delete';

export interface SyncChange {
  changelog_id: number;
  table_name: string;
  record_id: string | null;
  op: SyncOp;
  old_row: Json | null;
  new_row: Json | null;
  changed_at: string;
}

export type SyncTable =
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

export interface PushSaleLine {
  product_id: string;
  unit_id?: string | null;
  quantity: number;
  unit_price: number;
  discount_amount?: number;
}

export interface PushSaleInput {
  local_key: string;
  warehouse_id: string;
  lines: PushSaleLine[];
  contact_id?: string | null;
  branch_id?: string | null;
  pos_session_id?: string | null;
  payment_method: 'cash' | 'card' | 'bank_transfer' | 'credit';
  amount_received?: number | null;
  sold_at?: string | null;
}

export interface PushSaleResult {
  local_key: string | null;
  status: 'ok' | 'error';
  invoice_id?: string | null;
  message?: string | null;
}

export interface Device {
  id: string;
  business_id: string;
  name: string;
  platform: string;
  license_token: string | null;
  last_seen_at: string | null;
  is_active: boolean;
}

export interface CatalogSnapshot {
  products: Json[];
  product_units: Json[];
  product_prices: Json[];
  product_serial_numbers: Json[];
  units: Json[];
  categories: Json[];
  warehouses: Json[];
  contacts: Json[];
  inventory: Json[];
  pos_stations: Json[];
  cursor: number;
}

export async function pullCatalogSnapshot(): Promise<CatalogSnapshot> {
  const { data, error } = await supabase.rpc('pull_catalog_snapshot');
  if (error) throw new Error(error.message);
  return data as unknown as CatalogSnapshot;
}

export async function pullSyncChanges(
  lastChangelogId = 0,
  batchSize = 500
): Promise<SyncChange[]> {
  const { data, error } = await supabase.rpc('pull_sync_changes', {
    p_last_changelog_id: lastChangelogId,
    p_batch_size: batchSize,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as SyncChange[];
}

export async function pushSalesBatch(sales: PushSaleInput[]): Promise<PushSaleResult[]> {
  const { data, error } = await supabase.rpc('push_sales_batch', {
    p_sales: sales as unknown as Json,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as PushSaleResult[];
}

export async function registerDevice(name: string, platform = 'tauri'): Promise<Device> {
  const { data, error } = await supabase.rpc('register_device', {
    p_name: name,
    p_platform: platform,
  });
  if (error) throw new Error(error.message);
  return data as unknown as Device;
}

export async function pingDevice(deviceId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('ping_device', { p_device_id: deviceId });
  if (error) throw new Error(error.message);
  return (data ?? false) as boolean;
}

export interface PushPosStationInput {
  local_id?: string;
  id?: string;
  name: string;
  branch_id?: string | null;
  allow_oversell: boolean;
  payment_methods: { id: string; label: string }[];
  deleted?: boolean;
}

export interface PushPosStationResult {
  local_id?: string;
  status: 'ok' | 'error';
  id?: string;
  deleted?: boolean;
  message?: string | null;
}

export async function pushPosStations(
  stations: PushPosStationInput[],
  branchId?: string | null
): Promise<PushPosStationResult[]> {
  const { data, error } = await supabase.rpc('push_pos_stations', {
    p_stations: stations as unknown as Json,
    p_branch_id: branchId ?? undefined,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as PushPosStationResult[];
}

export interface ActivatedPosInfo {
  id: string;
  branch_id: string | null;
  name: string;
}

export async function generatePosActivationCode(stationId: string): Promise<string> {
  const { data, error } = await supabase.rpc('generate_pos_activation_code', {
    p_station_id: stationId,
  });
  if (error) throw new Error(error.message);
  return (data ?? '') as string;
}

export async function activatePosDevice(code: string): Promise<ActivatedPosInfo> {
  const { data, error } = await supabase.rpc('activate_pos_device', { p_code: code });
  if (error) throw new Error(error.message);
  return data as unknown as ActivatedPosInfo;
}

export interface BranchOption {
  id: string;
  name: string;
  code: string | null;
}

export async function listBranches(): Promise<BranchOption[]> {
  const { data, error } = await supabase.rpc('list_branches');
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as BranchOption[];
}