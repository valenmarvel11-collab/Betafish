// Mengisi contoh data dari db/seed.sql. Hanya tabel yang masih kosong yang diisi.
// Pemakaian: npm run db:seed   (jalankan npm run db:migrate lebih dulu)
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL belum diset. Jalankan "vercel env pull .env.local" atau isi .env.local (lihat .env.example).');
  process.exit(1);
}

const sql = await readFile(new URL('../db/seed.sql', import.meta.url), 'utf8');
const client = new pg.Client({ connectionString });

try {
  await client.connect();
  await client.query('BEGIN');
  await client.query(sql);
  await client.query('COMMIT');
  const { rows } = await client.query<Record<string, number>>(
    `SELECT (SELECT count(*)::int FROM todos)    AS todos,
            (SELECT count(*)::int FROM projects) AS projects,
            (SELECT count(*)::int FROM expenses) AS expenses,
            (SELECT count(*)::int FROM materi)   AS materi`,
  );
  console.log('Seed selesai. Jumlah baris:', rows[0]);
} catch (error) {
  await client.query('ROLLBACK').catch(() => undefined);
  console.error('Seed gagal:', error instanceof Error ? error.message : error);
  console.error('Pastikan "npm run db:migrate" sudah dijalankan.');
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
