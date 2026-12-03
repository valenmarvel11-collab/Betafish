-- Beta Fish: contoh data (opsional). Jalankan dengan: npm run db:seed
-- Setiap blok hanya mengisi tabel yang masih kosong, jadi aman dijalankan berulang
-- dan tidak menimpa data asli.

INSERT INTO todos (title, note, priority, is_today, done, created_at)
SELECT v.title, v.note, v.priority, v.is_today, v.done, now() + v.ord * interval '1 millisecond'
FROM (VALUES
  (1, 'Kerjakan latihan Python perulangan for', '', 'Tinggi', true, false),
  (2, 'Rapikan CV untuk wawancara', '', 'Sedang', true, true),
  (3, 'Baca materi pengantar sistem informasi', '', 'Rendah', true, false)
) AS v(ord, title, note, priority, is_today, done)
WHERE NOT EXISTS (SELECT 1 FROM todos);

INSERT INTO projects (name, description, deadline, progress, created_at)
SELECT v.name, v.description, (now() AT TIME ZONE 'Asia/Jakarta')::date + v.days, v.progress,
       now() + v.ord * interval '1 millisecond'
FROM (VALUES
  (1, 'Website Pribadi', 'Dashboard Beta Fish', 5, 60),
  (2, 'Tugas Kelompok Matkul', '', 12, 25)
) AS v(ord, name, description, days, progress)
WHERE NOT EXISTS (SELECT 1 FROM projects);

INSERT INTO expenses (item, amount, category, created_at)
SELECT v.item, v.amount, v.category, now() + v.ord * interval '1 millisecond'
FROM (VALUES
  (1, 'Makan siang', 25000::bigint, 'Makan'),
  (2, 'Kuota internet', 60000::bigint, 'Kebutuhan')
) AS v(ord, item, amount, category)
WHERE NOT EXISTS (SELECT 1 FROM expenses);

INSERT INTO materi (course, topic, status, created_at)
SELECT v.course, v.topic, v.status, now() + v.ord * interval '1 millisecond'
FROM (VALUES
  (1, 'Algoritma', 'Perulangan dan fungsi', 0::smallint),
  (2, 'Sistem Informasi', 'Pengenalan sistem', 1::smallint),
  (3, 'Basis Data', 'Pengantar ERD', 0::smallint)
) AS v(ord, course, topic, status)
WHERE NOT EXISTS (SELECT 1 FROM materi);
