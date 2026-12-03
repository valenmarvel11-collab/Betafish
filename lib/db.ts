import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';

// Kolom `date` dikirim apa adanya ('YYYY-MM-DD'). Tanpa ini pg mengubahnya menjadi
// Date di zona waktu server, yang bisa menggeser tanggal satu hari.
pg.types.setTypeParser(1082, (value: string) => value);
// bigint (amount, count) menjadi number. Nilai amount dibatasi 1e12, jauh di bawah
// Number.MAX_SAFE_INTEGER, jadi konversi ini aman.
pg.types.setTypeParser(20, (value: string) => Number(value));

/** Error konfigurasi server (env belum diset). Dibalas 500 tanpa menampilkan nilai env. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

let pool: pg.Pool | undefined;

/** Pool dibuat saat pertama dipakai agar import modul tidak gagal saat env belum ada. */
export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new ConfigError('DATABASE_URL belum diset');
    const max = Number(process.env.PG_POOL_MAX ?? 5);
    pool = new pg.Pool({
      connectionString,
      max: Number.isInteger(max) && max > 0 ? max : 5,
      idleTimeoutMillis: 5000,
    });
    // Menutup koneksi idle sebelum instance Vercel Fluid compute disuspend.
    attachDatabasePool(pool);
  }
  return pool;
}

/** Menjalankan query terparameter ($1, $2, ...) dan mengembalikan baris hasil. */
export async function query<T = Record<string, unknown>>(
  text: string,
  params: readonly unknown[] = [],
): Promise<T[]> {
  const result = await getPool().query(text, params as unknown[]);
  return result.rows as T[];
}

export type TableName = 'todos' | 'projects' | 'expenses' | 'materi';

/** Kolom yang dikirim ke frontend untuk setiap tabel. */
export const COLUMNS = {
  todos: 'id, title, note, priority, is_today, done, created_at',
  projects: 'id, name, description, start_date, deadline, progress, created_at',
  expenses: 'id, item, amount, category, spent_on, created_at',
  materi: 'id, course, topic, status, due_date, note, created_at',
} as const satisfies Record<TableName, string>;

/** Ekspresi "hari ini" menurut WIB, tidak bergantung zona waktu server. */
export const TODAY_WIB = "(now() AT TIME ZONE 'Asia/Jakarta')::date";

/** Jumlah pengeluaran bulan berjalan (WIB). Perbandingan >= dan < agar index spent_on terpakai. */
export const MONTH_TOTAL_SQL = `
  SELECT coalesce(sum(amount), 0)::bigint AS total
    FROM expenses
   WHERE spent_on >= date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')::date
     AND spent_on <  (date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta') + interval '1 month')::date`;

/** Urutan daftar pengeluaran: terbaru di atas. */
export const EXPENSE_ORDER = 'ORDER BY spent_on DESC, created_at DESC, id';

/**
 * UPDATE sebagian kolom berdasarkan id. Nama kolom hanya diambil dari `allowed`
 * (daftar tetap di kode), nilainya selalu lewat parameter.
 * Mengembalikan baris yang diubah, atau undefined jika id tidak ditemukan.
 */
export async function updateById<T>(
  table: TableName,
  id: string,
  values: Record<string, unknown>,
  allowed: readonly string[],
  returning: string,
): Promise<T | undefined> {
  const keys = allowed.filter((key) => values[key] !== undefined);
  if (keys.length === 0) throw new Error('updateById dipanggil tanpa kolom');
  const set = keys.map((key, i) => `${key} = $${i + 2}`).join(', ');
  const rows = await query<T>(`UPDATE ${table} SET ${set} WHERE id = $1 RETURNING ${returning}`, [
    id,
    ...keys.map((key) => values[key]),
  ]);
  return rows[0];
}

/** DELETE berdasarkan id. true jika ada baris yang terhapus. */
export async function deleteById(table: TableName, id: string): Promise<boolean> {
  const rows = await query(`DELETE FROM ${table} WHERE id = $1 RETURNING id`, [id]);
  return rows.length > 0;
}

/** Hanya untuk test dan server lokal: menutup pool agar proses bisa berhenti. */
export async function closePool(): Promise<void> {
  if (pool) {
    const current = pool;
    pool = undefined;
    await current.end();
  }
}
