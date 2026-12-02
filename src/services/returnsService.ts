import { supabase } from '@/lib/supabase';
import { requireBusinessId } from '@/lib/session';
import type { Database, Json } from '@/types/database.types';

export interface ReturnLineInput {
  product_id: string;
  unit_id: string | null;
  quantity: number;
  unit_price?: number;
  discount_amount?: number;
}

export interface CreateSalesReturnInput {
  lines: ReturnLineInput[];
  original_sale_invoice_id?: string | null;
  contact_id?: string | null;
  warehouse_id?: string | null;
  refund_method?: 'cash' | 'store_credit';
  notes?: string | null;
}

export interface SalesReturnListItem {
  id: string;
  invoice_number: string;
  return_date: string;
  status: Database['public']['Enums']['return_status'];
  total: number;
  refund_method: string;
  contact_id: string | null;
  contact_name: string | null;
  original_sale_invoice_id: string | null;
  original_invoice_number: string | null;
}

export async function createSalesReturn(input: CreateSalesReturnInput): Promise<string> {
  const { data, error } = await supabase.rpc('create_sales_return', {
    p_original_sale_invoice_id: input.original_sale_invoice_id ?? undefined,
    p_lines: input.lines as unknown as Json,
    p_contact_id: input.contact_id ?? undefined,
    p_warehouse_id: input.warehouse_id ?? undefined,
    p_refund_method: input.refund_method ?? 'cash',
    p_notes: input.notes ?? undefined,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function listSalesReturns(limit = 100): Promise<SalesReturnListItem[]> {
  const { data, error } = await supabase
    .from('sales_returns')
    .select(
      'id, invoice_number, return_date, status, total, refund_method, contact_id, original_sale_invoice_id, contacts:contact_id(name), originals:original_sale_invoice_id(invoice_number)'
    )
    .eq('business_id', requireBusinessId())
    .order('return_date', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const item = row as unknown as { [k: string]: unknown };
    const contactEntry = (item['contacts'] ?? null) as { name?: string | null } | null;
    const originalEntry = (item['originals'] ?? null) as { invoice_number?: string | null } | null;
    return {
      id: item['id'] as string,
      invoice_number: item['invoice_number'] as string,
      return_date: item['return_date'] as string,
      status: item['status'] as SalesReturnListItem['status'],
      total: Number(item['total'] ?? 0),
      refund_method: (item['refund_method'] as string) ?? 'cash',
      contact_id: (item['contact_id'] ?? null) as string | null,
      contact_name: contactEntry?.name ?? null,
      original_sale_invoice_id: (item['original_sale_invoice_id'] ?? null) as string | null,
      original_invoice_number: originalEntry?.invoice_number ?? null,
    };
  });
}

export interface InvoiceReturnLine {
  line_id: string;
  product_id: string;
  product_name: string | null;
  unit_id: string | null;
  unit_price: number;
  sold_quantity: number;
  available_quantity: number;
  gift_available_quantity: number;
}

// الكميات المتبقية القابلة للإرجاع لكل سطر من فاتورة (بوحدات البيع الأصلية)
export async function getInvoiceReturnLines(invoiceId: string): Promise<InvoiceReturnLine[]> {
  const { data, error } = await supabase
    .from('sale_invoice_lines')
    .select(
      'id, product_id, unit_id, unit_price, quantity, products:product_id(name), allocations:sale_invoice_batches(quantity, returned_qty, gift_quantity, returned_gift_qty)'
    )
    .eq('sale_invoice_id', invoiceId);
  if (error) throw new Error(error.message);

  const out: InvoiceReturnLine[] = [];
  for (const row of data ?? []) {
    const item = row as unknown as {
      id: string;
      product_id: string;
      unit_id: string | null;
      unit_price: number;
      quantity: number;
      products?: { name?: string | null } | null;
      allocations?: { quantity: number; returned_qty: number; gift_quantity: number; returned_gift_qty: number }[] | null;
    };

    const allocations = item.allocations ?? [];
    const paidBase = allocations.reduce((s, a) => s + Number(a.quantity ?? 0), 0);
    const returnedBase = allocations.reduce((s, a) => s + Number(a.returned_qty ?? 0), 0);
    const giftTotal = allocations.reduce((s, a) => s + Number(a.gift_quantity ?? 0), 0);
    const giftReturned = allocations.reduce((s, a) => s + Number(a.returned_gift_qty ?? 0), 0);

    let factor = 1;
    if (item.unit_id) {
      const { data: f, error: fErr } = await supabase.rpc('product_unit_factor', {
        p_product_id: item.product_id,
        p_unit_id: item.unit_id,
      });
      if (!fErr && Number(f ?? 0) > 0) factor = Number(f);
    }

    out.push({
      line_id: item.id,
      product_id: item.product_id,
      product_name: item.products?.name ?? null,
      unit_id: item.unit_id,
      unit_price: Number(item.unit_price ?? 0),
      sold_quantity: Number(item.quantity ?? 0),
      available_quantity: paidBase > 0 && factor > 0 ? (paidBase - returnedBase) / factor : 0,
      gift_available_quantity: giftTotal > 0 && factor > 0 ? (giftTotal - giftReturned) / factor : 0,
    });
  }
  return out;
}