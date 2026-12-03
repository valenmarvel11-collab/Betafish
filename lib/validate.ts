import { z } from 'zod';

export const PRIORITIES = ['Tinggi', 'Sedang', 'Rendah'] as const;
export const CATEGORIES = ['Makan', 'Transport', 'Kebutuhan', 'Kuliah', 'Lainnya'] as const;
export const MAX_AMOUNT = 1_000_000_000_000;

/** Pesan saat field wajib tidak dikirim, atau dikirim dengan tipe yang salah. */
function base(label: string) {
  return {
    error: (issue: { input?: unknown }) =>
      issue.input === undefined ? `${label} wajib diisi` : `${label} tidak valid`,
  };
}

const text = (label: string, max: number) =>
  z
    .string(base(label))
    .trim()
    .min(1, `${label} wajib diisi`)
    .max(max, `${label} maksimal ${max} karakter`);

const longText = (label: string) =>
  z.string(base(label)).trim().max(2000, `${label} maksimal 2000 karakter`);

const isoDate = (label: string) => z.iso.date({ error: `${label} harus tanggal yang valid (YYYY-MM-DD)` });

const progress = z
  .int({ error: 'Progres harus bilangan bulat 0–100' })
  .min(0, 'Progres harus bilangan bulat 0–100')
  .max(100, 'Progres harus bilangan bulat 0–100');

const materiStatus = z.union([z.literal(0), z.literal(1), z.literal(2)], {
  error: 'Status harus 0 (Menunggu), 1 (Dikerjakan), atau 2 (Selesai)',
});

const notEmpty = (value: object) => Object.keys(value).length > 0;
const NOTHING_TO_UPDATE = { error: 'Tidak ada data yang diubah' };

export const uuid = z.uuid({ error: 'ID tidak valid' });

// ---------- To do ----------
const todoFields = {
  title: text('Nama tugas', 200),
  note: longText('Catatan'),
  priority: z.enum(PRIORITIES, { error: 'Prioritas harus Tinggi, Sedang, atau Rendah' }),
  is_today: z.boolean({ error: 'Agenda hari ini harus true/false' }),
  done: z.boolean({ error: 'Status selesai harus true/false' }),
};

export const todoCreate = z.strictObject({
  title: todoFields.title,
  note: todoFields.note.default(''),
  priority: todoFields.priority.default('Sedang'),
  is_today: todoFields.is_today.default(false),
  done: todoFields.done.default(false),
});

export const todoPatch = z.strictObject(todoFields).partial().refine(notEmpty, NOTHING_TO_UPDATE);

// ---------- Project ----------
export const projectCreate = z
  .strictObject({
    name: text('Nama project', 200),
    description: longText('Catatan').default(''),
    start_date: isoDate('Tanggal mulai').nullable().default(null),
    deadline: isoDate('Deadline'),
    progress: progress.default(0),
  })
  .refine((p) => p.start_date === null || p.start_date <= p.deadline, {
    error: 'Tanggal mulai tidak boleh setelah deadline',
    path: ['start_date'],
  });

export const projectPatch = z.strictObject({ progress });

// ---------- Pengeluaran ----------
const expenseFields = {
  item: text('Keterangan', 200),
  amount: z
    .int({ error: 'Jumlah harus bilangan bulat (Rupiah)' })
    .min(0, 'Jumlah tidak boleh negatif')
    .max(MAX_AMOUNT, 'Jumlah terlalu besar'),
  category: z.enum(CATEGORIES, { error: 'Kategori tidak valid' }),
  spent_on: isoDate('Tanggal'),
};

export const expenseCreate = z.strictObject({
  item: expenseFields.item,
  amount: expenseFields.amount,
  category: expenseFields.category,
  spent_on: expenseFields.spent_on.optional(),
});

export const expensePatch = z.strictObject(expenseFields).partial().refine(notEmpty, NOTHING_TO_UPDATE);

// ---------- Materi ----------
export const materiCreate = z.strictObject({
  course: text('Mata kuliah', 120),
  topic: text('Topik materi', 200),
  status: materiStatus.default(0),
  due_date: isoDate('Tenggat').nullable().default(null),
  note: longText('Catatan').default(''),
});

export const materiPatch = z.strictObject({ status: materiStatus });

// ---------- Auth ----------
export const loginBody = z.strictObject({
  password: z.string(base('Password')).min(1, 'Password wajib diisi').max(200, 'Password terlalu panjang'),
});

/** Mengubah ZodError menjadi { field: pesan } untuk ditampilkan di form. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) fields[key] ??= 'Field tidak dikenal';
      continue;
    }
    const key = issue.path.length > 0 ? String(issue.path[0]) : '_';
    fields[key] ??= issue.message;
  }
  return fields;
}
