import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  daysUntil,
  deadlineInfo,
  formatDate,
  formatRupiah,
  isSafeNext,
  safeUrl,
  todayWIB,
} from '../public/assets/app.js';

// Intl memakai spasi tak terputus (U+00A0) antara "Rp" dan angka.
const normalize = (s: string) => s.replace(/\s/g, ' ');

test('formatRupiah', () => {
  assert.equal(normalize(formatRupiah(25000)), 'Rp 25.000');
  assert.equal(normalize(formatRupiah(0)), 'Rp 0');
  assert.equal(normalize(formatRupiah(1234567)), 'Rp 1.234.567');
  assert.equal(normalize(formatRupiah('abc')), 'Rp 0');
});

test('formatDate memakai locale id-ID tanpa pergeseran zona waktu', () => {
  assert.equal(formatDate('2026-05-05'), '5 Mei 2026');
  assert.equal(formatDate('2026-01-01'), '1 Jan 2026');
  assert.equal(formatDate(''), '');
});

test('todayWIB: 23:30 UTC sudah tanggal berikutnya di Jakarta', () => {
  assert.equal(todayWIB(new Date('2026-05-04T23:30:00Z')), '2026-05-05');
  assert.equal(todayWIB(new Date('2026-05-04T16:59:00Z')), '2026-05-04');
  assert.equal(todayWIB(new Date('2026-05-04T17:00:00Z')), '2026-05-05');
});

test('daysUntil lintas bulan dan tahun', () => {
  assert.equal(daysUntil('2026-03-01', '2026-02-28'), 1);
  assert.equal(daysUntil('2027-01-01', '2026-12-31'), 1);
  assert.equal(daysUntil('2026-05-01', '2026-05-05'), -4);
});

test('deadlineInfo: batas -1, 0, 3, 4 hari', () => {
  const today = '2026-05-10';
  assert.deepEqual(deadlineInfo('2026-05-09', today), { label: 'Lewat 1 hari', tone: 'danger' });
  assert.deepEqual(deadlineInfo('2026-05-10', today), { label: 'Hari ini', tone: 'warn' });
  assert.deepEqual(deadlineInfo('2026-05-13', today), { label: '3 hari lagi', tone: 'warn' });
  assert.deepEqual(deadlineInfo('2026-05-14', today), { label: '4 hari lagi', tone: 'info' });
});

test('isSafeNext mencegah open redirect', () => {
  for (const ok of ['/', '/todo', '/project?x=1']) assert.equal(isSafeNext(ok), true, ok);
  for (const bad of [null, '', 'https://evil.com', '//evil.com', '/\\evil.com', 'todo', '/login', '/login?next=/', '/x\n']) {
    assert.equal(isSafeNext(bad), false, String(bad));
  }
});

test('safeUrl hanya menerima http dan https', () => {
  assert.equal(safeUrl(' https://contoh.ac.id/materi '), 'https://contoh.ac.id/materi');
  assert.equal(safeUrl('http://a.b'), 'http://a.b/');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'catatan biasa', 'https://a b', '']) {
    assert.equal(safeUrl(bad), null, bad);
  }
});
