import { supabase } from '@/lib/supabase';
import { requireBusinessId } from '@/lib/session';
import type { Database } from '@/types/database.types';

export type SerialRow = Database['public']['Tables']['product_serial_numbers']['Row'];

export interface RegisterSerialsResult {
  inserted: number;
  duplicates: string[];
}

export async function listSerials(
  productId: string,
  status?: 'in_stock' | 'sold'
): Promise<SerialRow[]> {
  let q = supabase
    .from('product_serial_numbers')
    .select('*')
    .eq('product_id', productId)
    .order('created_at', { ascending: false });
  if (status) q = q.eq('status', status);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listAvailableSerials(productId: string): Promise<SerialRow[]> {
  return listSerials(productId, 'in_stock');
}

// إدخال يدوي بحالة in_stock — يرفض الأرقام المكررة (داخل النشاط) برسالة ودّية
export async function registerSerials(
  productId: string,
  serialNos: string[]
): Promise<RegisterSerialsResult> {
  const business_id = requireBusinessId();
  const cleaned = [...new Set(serialNos.map((s) => s.trim()).filter(Boolean))];
  if (cleaned.length === 0) return { inserted: 0, duplicates: [] };

  const { data: existing, error: ex } = await supabase
    .from('product_serial_numbers')
    .select('serial_no')
    .eq('business_id', business_id)
    .in('serial_no', cleaned);
  if (ex) throw new Error(ex.message);

  const taken = new Set((existing ?? []).map((r) => r.serial_no));
  const fresh = cleaned.filter((s) => !taken.has(s));
  const duplicates = cleaned.filter((s) => taken.has(s));

  if (fresh.length > 0) {
    const rows = fresh.map((serial_no) => ({
      business_id,
      product_id: productId,
      serial_no,
      status: 'in_stock' as const,
    }));
    const { error } = await supabase.from('product_serial_numbers').insert(rows);
    if (error) throw new Error(error.message);
  }

  return { inserted: fresh.length, duplicates };
}

// نقل in_stock → sold (تُستهلك من شاشة المبيعات في المرحلة 10)
export async function markSerialSold(productId: string, serialNos: string[]): Promise<void> {
  if (serialNos.length === 0) return;
  const { error } = await supabase
    .from('product_serial_numbers')
    .update({ status: 'sold' })
    .eq('product_id', productId)
    .eq('status', 'in_stock')
    .in('serial_no', serialNos);
  if (error) throw new Error(error.message);
}