import { getLocalDb } from './db';
import type { LocalSyncTable } from './types';
import type { SyncChange } from '@/services/syncService';
import type { Json } from '@/types/database.types';
import { MIRROR_COLUMNS, coerceCell } from './types';

function insertSql(table: LocalSyncTable): string {
  const cols = MIRROR_COLUMNS[table];
  return `INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
}

function values(row: Json | null, table: LocalSyncTable): (string | number | null)[] {
  const cols = MIRROR_COLUMNS[table];
  const obj = (row ?? {}) as Record<string, string | number | boolean | null>;
  return cols.map((c) => coerceCell(c, obj[c] as Json | undefined));
}

async function resetTable(db: Awaited<ReturnType<typeof getLocalDb>>, table: LocalSyncTable): Promise<void> {
  await db.execute(`DELETE FROM ${table}`);
}

// ملء كامل — تُستخدم عند أول جهاز (snapshot) أو عند تبديل النشاط التجاري
// ملاحظة: لا نستخدم BEGIN/COMMIT صراحةً لأن tauri-plugin-sql يعمل ببركة اتصالات
// (connection pool)، وقد ينفّذ كل أمر على اتصال مختلف فيبقى BEGIN عالقاً
// ويسبب "cannot start a transaction within a transaction" عند بدء التالي.
// كل الكتابات هنا idempotent (INSERT OR REPLACE) فالتنفيذ المتوالٍ آمن.
export async function applySnapshot(
  snapshot: Partial<Record<LocalSyncTable, Json[]>> & { cursor?: number }
): Promise<void> {
  const db = await getLocalDb();
  for (const table of Object.keys(MIRROR_COLUMNS) as LocalSyncTable[]) {
    await resetTable(db, table);
    for (const row of snapshot[table] ?? []) {
      await db.execute(insertSql(table), values(row, table));
    }
  }
}

// تطبيق تغيير واحد من sync_changelog (insert/update/delete)
export async function applyOneChange(change: SyncChange): Promise<void> {
  const table = change.table_name as LocalSyncTable;
  if (!MIRROR_COLUMNS[table]) return;
  const db = await getLocalDb();

  if (change.op === 'delete') {
    if (table === 'inventory') {
      const old = (change.old_row ?? {}) as Record<string, string | number>;
      await db.execute(
        'DELETE FROM inventory WHERE business_id = ? AND product_id = ? AND warehouse_id = ?',
        [String(old.business_id ?? ''), String(old.product_id ?? ''), String(old.warehouse_id ?? '')]
      );
    } else if (change.record_id) {
      await db.execute(`DELETE FROM ${table} WHERE id = ?`, [change.record_id]);
    }
    return;
  }

  await db.execute(insertSql(table), values(change.new_row, table));
}

// تطبيق دفعة التغييرات — بلا BEGIN/COMMIT صريحة (نفس السبب أعلاه: بركة اتصالات)
// وكل عملية idempotent (INSERT OR REPLACE / DELETE) فالتنفيذ المتوالٍ آمن.
export async function applyChanges(changes: SyncChange[]): Promise<void> {
  if (changes.length === 0) return;
  for (const change of changes) {
    await applyOneChange(change);
  }
}

// تنظيف الكتالوج المحلي (تبديل النشاط التجاري أو إعادة تهيئة)
export async function resetLocalCatalog(): Promise<void> {
  const db = await getLocalDb();
  for (const table of Object.keys(MIRROR_COLUMNS) as LocalSyncTable[]) {
    await resetTable(db, table);
  }
}