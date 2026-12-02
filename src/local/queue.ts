import { getLocalDb } from './db';
import type { QueueRow } from './types';
import type { PushSaleInput } from '@/services/syncService';
import { requireBusinessId } from '@/lib/session';

// تسجيل فاتورة بيع محلية (وضع عدم الاتصال) في طابور الرفع
export async function enqueueSale(sale: PushSaleInput): Promise<QueueRow> {
  const db = await getLocalDb();
  const localKey = sale.local_key;
  const payload = JSON.stringify(sale);
  const now = new Date().toISOString();
  const result = await db.execute(
    `INSERT INTO offline_queue (local_key, payload, status, created_at)
     VALUES (?, ?, 'pending', ?)`,
    [localKey, payload, now]
  );
  return {
    id: Number(result.lastInsertId),
    local_key: localKey,
    payload,
    status: 'pending',
    error: null,
    created_at: now,
  };
}

export async function listPending(): Promise<QueueRow[]> {
  const db = await getLocalDb();
  const rows = await db.select<QueueRow[]>(
    `SELECT id, local_key, payload, status, error, created_at
     FROM offline_queue WHERE status IN ('pending', 'error')
     ORDER BY id`
  );
  return rows;
}

export async function countPending(): Promise<number> {
  const db = await getLocalDb();
  const rows = await db.select<{ n: number }[]>(
    `SELECT COUNT(*) AS n FROM offline_queue WHERE status IN ('pending', 'error')`
  );
  return Number(rows[0]?.n ?? 0);
}

export async function markPushed(localKeys: string[]): Promise<void> {
  if (localKeys.length === 0) return;
  const db = await getLocalDb();
  const ph = localKeys.map(() => '?').join(', ');
  const now = new Date().toISOString();
  await db.execute(
    `UPDATE offline_queue SET status = 'pushed', pushed_at = ?, error = NULL
     WHERE local_key IN (${ph})`,
    [now, ...localKeys]
  );
}

export async function markFailed(localKey: string, message: string): Promise<void> {
  const db = await getLocalDb();
  await db.execute(
    `UPDATE offline_queue SET status = 'error', error = ? WHERE local_key = ?`,
    [message.slice(0, 500), localKey]
  );
}

// خصم الكمية من المخزون المحلي المؤقت (بوحدات الأساس عبر معامل الوحدة)
export async function decrementLocalStock(
  lines: { product_id: string; unit_id: string | null; quantity: number }[],
  warehouseId: string
): Promise<void> {
  const db = await getLocalDb();
  const businessId = requireBusinessId();

  for (const line of lines) {
    let factor = 1;
    if (line.unit_id) {
      const factors = await db.select<{ factor: number }[]>(
        'SELECT factor FROM product_units WHERE product_id = ? AND unit_id = ? AND is_active = 1 LIMIT 1',
        [line.product_id, line.unit_id]
      );
      factor = Number(factors[0]?.factor ?? 1);
    }
    await db.execute(
      `UPDATE inventory
       SET quantity_on_hand = MAX(0, quantity_on_hand - ?), updated_at = ?
       WHERE business_id = ? AND product_id = ? AND warehouse_id = ?`,
      [line.quantity * factor, new Date().toISOString(), businessId, line.product_id, warehouseId]
    );
  }
}