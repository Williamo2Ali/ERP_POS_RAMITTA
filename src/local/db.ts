import Database from '@tauri-apps/plugin-sql';
import { SCHEMA_DDL, MIRROR_COLUMN_SQL_TYPES } from './schema';
import { MIRROR_COLUMNS } from './types';

let dbPromise: Promise<Database> | null = null;

export function getLocalDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load('sqlite:erp-local.db');
  }
  return dbPromise;
}

// ترقية قواعد قديمة: إضافة أي أعمدة مرآة مفقودة من الصفوف المحلية
// (مثال: keeper_name الذي أُضيف لاحقاً). أسماء الجداول من ثوابتنا فقط.
async function upgradeMissingColumns(db: Database): Promise<void> {
  for (const [table, columns] of Object.entries(MIRROR_COLUMNS)) {
    const rows = (await db.select<{ name: string }[]>(
      `SELECT name FROM pragma_table_info('${table}')`
    )) as unknown as { name: string }[];
    const existing = new Set(rows.map((r) => r.name));
    const missing = columns.filter((c) => !existing.has(c));
    for (const col of missing) {
      const type = MIRROR_COLUMN_SQL_TYPES[col] ?? 'TEXT';
      await db.execute(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
    }
  }
}

// يُستدعى مرة واحدة عند الإقلاع داخل التطبيق السطحي (Tauri)
export async function initLocalDb(): Promise<void> {
  const db = await getLocalDb();
  await db.execute(SCHEMA_DDL);
  await upgradeMissingColumns(db);
}

export async function getMeta(key: string): Promise<string | null> {
  const db = await getLocalDb();
  const rows = (await db.select<{ v: string }[]>(
    'SELECT v FROM local_meta WHERE k = ?',
    [key]
  )) as unknown as { v: string }[];
  return rows[0]?.v ?? null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  const db = await getLocalDb();
  await db.execute(
    'INSERT INTO local_meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = ?',
    [key, value, value]
  );
}