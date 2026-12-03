import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  expenseCreate,
  fieldErrors,
  materiCreate,
  materiPatch,
  projectCreate,
  projectPatch,
  todoCreate,
  todoPatch,
} from '../lib/validate.js';

test('todoCreate: default dan trim', () => {
  const v = todoCreate.parse({ title: '  Belajar  ' });
  assert.deepEqual(v, { title: 'Belajar', note: '', priority: 'Sedang', is_today: false, done: false });
});

test('todoCreate: judul kosong, prioritas salah, dan field asing ditolak', () => {
  const r = todoCreate.safeParse({ title: '   ', priority: 'Urgent', hacker: 1 });
  assert.equal(r.success, false);
  const fields = fieldErrors(r.error!);
  assert.equal(fields.title, 'Nama tugas wajib diisi');
  assert.match(fields.priority!, /Tinggi, Sedang, atau Rendah/);
  assert.equal(fields.hacker, 'Field tidak dikenal');
});

test('todoCreate: judul tidak dikirim → "wajib diisi"', () => {
  const r = todoCreate.safeParse({});
  assert.equal(fieldErrors(r.error!).title, 'Nama tugas wajib diisi');
});

test('todoPatch: minimal satu field, tanpa default', () => {
  assert.equal(todoPatch.safeParse({}).success, false);
  assert.equal(fieldErrors(todoPatch.safeParse({}).error!)._, 'Tidak ada data yang diubah');
  assert.deepEqual(todoPatch.parse({ done: true }), { done: true });
  assert.equal(todoPatch.safeParse({ done: 'ya' }).success, false);
});

test('projectCreate: tanggal mulai tidak boleh setelah deadline', () => {
  const r = projectCreate.safeParse({ name: 'X', start_date: '2026-05-10', deadline: '2026-05-01' });
  assert.equal(r.success, false);
  assert.equal(fieldErrors(r.error!).start_date, 'Tanggal mulai tidak boleh setelah deadline');
  const ok = projectCreate.parse({ name: 'X', deadline: '2026-05-01' });
  assert.deepEqual(ok, { name: 'X', description: '', start_date: null, deadline: '2026-05-01', progress: 0 });
});

test('projectCreate: tanggal tidak valid ditolak', () => {
  for (const deadline of ['2026-02-30', '2026-13-01', '01-05-2026', '']) {
    assert.equal(projectCreate.safeParse({ name: 'X', deadline }).success, false, deadline);
  }
  assert.equal(projectCreate.safeParse({ name: 'X', deadline: '2028-02-29' }).success, true);
});

test('projectPatch: progress 0–100 bilangan bulat', () => {
  assert.equal(projectPatch.safeParse({ progress: 100 }).success, true);
  for (const progress of [-1, 101, 50.5, '50']) {
    assert.equal(projectPatch.safeParse({ progress }).success, false, String(progress));
  }
  assert.equal(projectPatch.safeParse({ progress: 10, name: 'x' }).success, false);
});

test('expenseCreate: amount bilangan bulat >= 0 dan kategori valid', () => {
  assert.equal(expenseCreate.safeParse({ item: 'Makan', amount: 25000, category: 'Makan' }).success, true);
  assert.equal(expenseCreate.safeParse({ item: 'Makan', amount: -1, category: 'Makan' }).success, false);
  assert.equal(expenseCreate.safeParse({ item: 'Makan', amount: 1.5, category: 'Makan' }).success, false);
  assert.equal(expenseCreate.safeParse({ item: 'Makan', amount: 1, category: 'Jajan' }).success, false);
  const r = expenseCreate.safeParse({ item: 'Makan', category: 'Makan' });
  assert.equal(fieldErrors(r.error!).amount, 'Jumlah harus bilangan bulat (Rupiah)');
});

test('materi: status hanya 0, 1, 2', () => {
  assert.equal(materiCreate.parse({ course: 'A', topic: 'B' }).status, 0);
  assert.equal(materiPatch.safeParse({ status: 2 }).success, true);
  assert.equal(materiPatch.safeParse({ status: 3 }).success, false);
  assert.equal(materiPatch.safeParse({ status: '1' }).success, false);
});
