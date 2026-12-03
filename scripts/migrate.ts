// Menjalankan db/schema.sql ke database dalam satu transaksi.
// Pemakaian: npm run db:migrate   (membaca .env.local jika ada)
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL belum diset. Jalankan "vercel env pull .env.local" atau isi .env.local (lihat .env.example).');
  process.exit(1);
}

const sql = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const client = new pg.Client({ connectionString });

try {
  await client.connect();
  await client.query('BEGIN');
  await client.query(sql);
  await client.query('COMMIT');
  const { rows } = await client.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name`,
  );
  console.log('Migrasi selesai. Tabel:', rows.map((r) => r.table_name).join(', '));
} catch (error) {
  await client.query('ROLLBACK').catch(() => undefined);
  console.error('Migrasi gagal:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
