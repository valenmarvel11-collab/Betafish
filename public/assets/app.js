// Beta Fish: helper bersama untuk semua halaman.
// Aturan keamanan: data dari API hanya dirender sebagai text node lewat el(), tidak pernah lewat innerHTML.
// Modul ini tidak menyentuh DOM saat di-import, sehingga fungsi murninya bisa diuji di Node.

export const MATERI_STATUS = ['Menunggu', 'Dikerjakan', 'Selesai'];

// ---------- Format tanggal dan Rupiah ----------

const rupiahFormat = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** 25000 → "Rp 25.000" */
export function formatRupiah(value) {
  const n = Number(value);
  return rupiahFormat.format(Number.isFinite(n) ? n : 0);
}

const dateFormat = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "2026-05-05" → "5 Mei 2026". Diproses sebagai UTC agar tanggal tidak bergeser. */
export function formatDate(isoDate) {
  if (!isoDate) return '';
  const ms = Date.parse(`${isoDate}T00:00:00Z`);
  return Number.isNaN(ms) ? String(isoDate) : dateFormat.format(new Date(ms));
}

/** Tanggal hari ini di Asia/Jakarta, format YYYY-MM-DD, tidak bergantung jam perangkat. */
export function todayWIB(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Selisih hari kalender dari `today` ke `date` (keduanya YYYY-MM-DD). */
export function daysUntil(date, today) {
  const diff = Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  return Math.round(diff / 86_400_000);
}

/**
 * Label dan warna pill deadline.
 * Lewat → danger (merah), hari ini atau ≤ 3 hari → warn (oranye), selebihnya → info (biru).
 */
export function deadlineInfo(date, today) {
  const n = daysUntil(date, today);
  if (n < 0) return { label: `Lewat ${-n} hari`, tone: 'danger' };
  if (n === 0) return { label: 'Hari ini', tone: 'warn' };
  if (n <= 3) return { label: `${n} hari lagi`, tone: 'warn' };
  return { label: `${n} hari lagi`, tone: 'info' };
}

/** true jika `next` adalah path relatif di situs ini (mencegah open redirect). */
export function isSafeNext(next) {
  if (typeof next !== 'string' || next.length === 0 || next.length > 500) return false;
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return false;
  if (/[\u0000-\u001f]/.test(next)) return false;
  return !/^\/login(\.html)?(\?|$)/.test(next);
}

/** Mengembalikan URL string jika `text` adalah link http(s) yang valid, atau null. */
export function safeUrl(text) {
  if (typeof text !== 'string') return null;
  const value = text.trim();
  if (!/^https?:\/\/\S+$/i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

// ---------- DOM ----------

/**
 * Membuat elemen. String dan angka di `children` menjadi text node.
 * attrs: class, dataset, on (event listener), boolean → atribut kosong, string → setAttribute.
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'on') for (const [event, fn] of Object.entries(value)) node.addEventListener(event, fn);
    else if (/^on/i.test(key)) throw new Error('Pakai attrs.on untuk event listener');
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  append(node, children);
  return node;
}

function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function emptyState(text) {
  return el('div', { class: 'empty' }, text);
}

function loadingNode() {
  return el('p', { class: 'loading' }, 'Memuat...');
}

export function errorMessage(error) {
  return error?.message || 'Terjadi kesalahan. Coba lagi.';
}

function errorBox(message, retry) {
  return el(
    'div',
    { class: 'error-box', role: 'alert' },
    el('span', {}, message),
    el('button', { type: 'button', on: { click: retry } }, 'Coba lagi'),
  );
}

let noticeTimer;
/** Menampilkan pesan di #notice. type: 'error' (default) atau 'ok'. */
export function notify(message, type = 'error') {
  const box = document.getElementById('notice');
  if (!box) return;
  clearTimeout(noticeTimer);
  const close = el('button', { type: 'button', 'aria-label': 'Tutup pesan', on: { click: () => box.replaceChildren() } }, '✕');
  box.replaceChildren(
    el('div', { class: type === 'ok' ? 'notice ok' : 'notice', role: type === 'ok' ? 'status' : 'alert' }, el('span', {}, message), close),
  );
  if (type === 'ok') noticeTimer = setTimeout(() => box.replaceChildren(), 5000);
}

export function confirmDelete(label) {
  return window.confirm(`Hapus "${label}"?`);
}

// ---------- API ----------

export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function redirectToLogin() {
  if (location.pathname === '/login' || location.pathname === '/login.html') return;
  const next = location.pathname + location.search;
  location.replace(`/login?next=${encodeURIComponent(next)}`);
}

/**
 * fetch ke API. Body dikirim sebagai JSON. 401 → redirect ke login (kecuali redirectOn401: false).
 * Error dilempar sebagai ApiError { status, code, message, fields }.
 */
export async function api(path, { method = 'GET', body, redirectOn401 = true } = {}) {
  const init = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Tidak dapat terhubung ke server. Periksa koneksi internet.');
  }
  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (response.status === 401 && redirectOn401) {
    redirectToLogin();
    throw new ApiError(401, 'UNAUTHORIZED', 'Sesi berakhir. Silakan login lagi.');
  }
  if (!response.ok) {
    const e = data?.error;
    throw new ApiError(
      response.status,
      e?.code ?? `HTTP_${response.status}`,
      e?.message ?? `Server membalas dengan kode ${response.status}. Coba lagi.`,
      e?.fields,
    );
  }
  return data;
}

// ---------- Kerangka halaman ----------

const NAV = [
  { page: 'dashboard', href: '/', label: 'Dashboard' },
  { page: 'todo', href: '/todo', label: 'To do List' },
  { page: 'project', href: '/project', label: 'Project Schedule' },
  { page: 'pengeluaran', href: '/pengeluaran', label: 'Pengeluaran' },
  { page: 'materi', href: '/materi', label: 'List Materi' },
  { group: 'Input Data' },
  { page: 'input-todo', href: '/input-todo', label: 'Input To do List' },
  { page: 'input-project', href: '/input-project', label: 'Input Project' },
  { page: 'input-materi', href: '/input-materi', label: 'Input Materi' },
];

export function renderSidebar(current) {
  const aside = document.getElementById('sidebar');
  if (!aside) return;
  const links = NAV.map((item) =>
    item.group
      ? el('div', { class: 'grp' }, item.group)
      : el(
          'a',
          { href: item.href, class: item.page === current ? 'on' : null, 'aria-current': item.page === current ? 'page' : null },
          item.label,
        ),
  );
  const logout = el('button', { type: 'button', class: 'btn-logout' }, 'Keluar');
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    try {
      await api('/api/auth/logout', { method: 'POST', body: {} });
      location.assign('/login');
    } catch (error) {
      if (error?.status !== 401) notify(errorMessage(error));
      logout.disabled = false;
    }
  });
  aside.replaceChildren(
    el('a', { class: 'logo', href: '/' }, el('span', { class: 'dot', 'aria-hidden': 'true' }), 'Beta Fish'),
    el('nav', { 'aria-label': 'Menu utama' }, links),
    logout,
  );
}

/**
 * Memastikan sesi valid sebelum halaman memuat data, lalu merender sidebar.
 * Jika belum login, halaman diarahkan ke /login dan promise ini tidak pernah selesai.
 */
export async function requireAuth() {
  const page = document.body.dataset.page;
  try {
    await api('/api/auth/me');
  } catch (error) {
    if (error?.status === 401) return new Promise(() => {});
    const content = document.getElementById('content') ?? document.querySelector('main');
    content?.replaceChildren(errorBox(errorMessage(error), () => location.reload()));
    return new Promise(() => {});
  }
  renderSidebar(page);
}

/**
 * Area data dengan loading, error + "Coba lagi", dan refresh.
 * load(): tampilkan "Memuat..." lalu render. refresh(): render ulang tanpa menghapus isi lama;
 * jika gagal, pesan tampil di #notice dan data lama tetap terlihat.
 */
export function createView(container, loader, render) {
  async function load({ quiet = false } = {}) {
    if (!quiet) container.replaceChildren(loadingNode());
    container.setAttribute('aria-busy', 'true');
    try {
      const data = await loader();
      container.replaceChildren();
      append(container, [render(data)]);
    } catch (error) {
      if (error?.status === 401) return;
      if (quiet) notify(errorMessage(error));
      else container.replaceChildren(errorBox(errorMessage(error), () => load()));
    } finally {
      container.removeAttribute('aria-busy');
    }
  }
  return { load, refresh: () => load({ quiet: true }) };
}

/** Menjalankan aksi (toggle, hapus, dll.) dengan kontrol nonaktif selama request. */
export async function runAction(control, action) {
  if (control) control.disabled = true;
  try {
    await action();
    return true;
  } catch (error) {
    if (error?.status !== 401) notify(errorMessage(error));
    return false;
  } finally {
    if (control?.isConnected) control.disabled = false;
  }
}

// ---------- Form ----------

/**
 * Menangani submit form: tombol nonaktif + "Menyimpan...", error di atas form,
 * field yang salah ditandai aria-invalid beserta pesannya.
 */
export function bindForm(form, onSubmit, { busyLabel = 'Menyimpan...' } = {}) {
  const button = form.querySelector('button[type=submit]');
  const idleLabel = button?.textContent ?? '';
  const summary = el('div', { class: 'form-error', role: 'alert', hidden: true });
  form.prepend(summary);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormErrors(form, summary);
    if (button) {
      button.disabled = true;
      button.textContent = busyLabel;
    }
    try {
      await onSubmit(form);
    } catch (error) {
      if (error?.status !== 401) showFormErrors(form, summary, error);
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = idleLabel;
      }
    }
  });
}

function clearFormErrors(form, summary) {
  summary.hidden = true;
  summary.replaceChildren();
  for (const node of form.querySelectorAll('.field-error')) node.remove();
  for (const field of form.querySelectorAll('[aria-invalid]')) {
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
  }
}

function showFormErrors(form, summary, error) {
  const fields = error?.fields ?? {};
  const items = [];
  let first;
  for (const [name, message] of Object.entries(fields)) {
    const field = name === '_' ? null : form.elements.namedItem(name);
    if (field instanceof HTMLElement) {
      const id = `err-${name}`;
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', id);
      field.closest('label')?.append(el('span', { class: 'field-error', id }, message));
      first ??= field;
    } else {
      items.push(el('li', {}, message));
    }
  }
  summary.replaceChildren(el('strong', {}, errorMessage(error)), items.length ? el('ul', {}, items) : null);
  summary.hidden = false;
  (first ?? summary).focus?.();
}

/** Nilai teks dari form (sudah di-trim). */
export function formText(form, name) {
  const value = form.elements.namedItem(name)?.value ?? '';
  return value.trim();
}

/** Angka dari input; kosong → undefined (agar server membalas "wajib diisi"). */
export function formNumber(form, name) {
  const raw = formText(form, name);
  return raw === '' ? undefined : Number(raw);
}

// ---------- Komponen tampilan ----------

function pill(label, tone) {
  const cls = { warn: 'pill w', danger: 'pill e' }[tone] ?? 'pill';
  return el('span', { class: cls }, label);
}

export function deadlinePill(date, today) {
  const { label, tone } = deadlineInfo(date, today);
  return pill(label, tone);
}

export function progressBar(percent) {
  const fill = el('div');
  fill.style.width = `${Math.min(100, Math.max(0, Number(percent) || 0))}%`;
  return el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(percent) }, fill);
}

/** Menggabungkan potongan teks/elemen dengan pemisah " · ". */
function joinMeta(parts) {
  const out = [];
  for (const part of parts.filter((p) => p !== null && p !== undefined && p !== '')) {
    if (out.length) out.push(' · ');
    out.push(part);
  }
  return out;
}

/** Catatan materi: link jika berupa URL http(s), selain itu teks biasa. */
function noteNode(note) {
  const href = safeUrl(note);
  return href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, note.trim()) : note;
}

function deleteButton(label, onDelete) {
  const button = el('button', { type: 'button', class: 'x', 'aria-label': `Hapus ${label}`, title: 'Hapus' }, '✕');
  button.addEventListener('click', () => {
    if (confirmDelete(label)) runAction(button, onDelete);
  });
  return button;
}

/** Baris tugas. handlers: { onToggle(todo, done), onDelete(todo) } (opsional). */
export function todoRow(todo, { onToggle, onDelete } = {}) {
  const checkbox = el('input', { type: 'checkbox', checked: todo.done, 'aria-label': `Tandai selesai: ${todo.title}` });
  if (onToggle) {
    checkbox.addEventListener('change', async () => {
      const target = checkbox.checked;
      const ok = await runAction(checkbox, () => onToggle(todo, target));
      if (!ok) checkbox.checked = !target;
    });
  } else {
    checkbox.disabled = true;
  }
  return el(
    'div',
    { class: todo.done ? 'row done' : 'row' },
    checkbox,
    el(
      'div',
      { class: 't' },
      el('b', {}, todo.title),
      el('small', {}, joinMeta([todo.note, todo.is_today ? null : 'Bukan agenda hari ini'])),
    ),
    pill(todo.priority, todo.priority === 'Tinggi' ? 'warn' : 'info'),
    onDelete ? deleteButton(todo.title, () => onDelete(todo)) : null,
  );
}

/** Baris materi. handlers: { onCycle(materi), onDelete(materi) } (opsional). */
export function materiRow(materi, { onCycle, onDelete } = {}) {
  const meta = joinMeta([
    materi.topic,
    materi.due_date ? `Tenggat ${formatDate(materi.due_date)}` : null,
    materi.note ? noteNode(materi.note) : null,
  ]);
  const actions = [];
  if (onCycle) {
    const cycle = el('button', { type: 'button', class: 's' }, 'Ubah status');
    cycle.addEventListener('click', () => runAction(cycle, () => onCycle(materi)));
    actions.push(cycle);
  }
  if (onDelete) actions.push(deleteButton(`${materi.course}: ${materi.topic}`, () => onDelete(materi)));
  return el(
    'div',
    { class: 'row' },
    el('div', { class: 't' }, el('b', {}, materi.course), el('small', {}, meta)),
    el(
      'div',
      { class: 'row-actions' },
      pill(MATERI_STATUS[materi.status] ?? '?', materi.status === 0 ? 'warn' : 'info'),
      actions,
    ),
  );
}

/** Baris project. handlers: { onProgress(project, value), onDelete(project) } (opsional). */
export function projectRow(project, today, { onProgress, onDelete } = {}) {
  const meta = joinMeta([
    project.start_date ? `Mulai ${formatDate(project.start_date)}` : null,
    `Deadline ${formatDate(project.deadline)}`,
    `${project.progress}%`,
    project.description,
  ]);
  const actions = [];
  if (onProgress) {
    const input = el('input', {
      type: 'number',
      min: '0',
      max: '100',
      step: '1',
      value: String(project.progress),
      'aria-label': `Progres ${project.name} (%)`,
    });
    const save = el('button', { type: 'button', class: 's' }, 'Simpan');
    save.addEventListener('click', () => {
      const value = Number(input.value);
      if (!Number.isInteger(value) || value < 0 || value > 100) {
        notify('Progres harus bilangan bulat 0–100');
        input.focus();
        return;
      }
      runAction(save, () => onProgress(project, value));
    });
    actions.push(el('span', { class: 'progress-edit' }, input, save));
  }
  if (onDelete) actions.push(deleteButton(project.name, () => onDelete(project)));
  return el(
    'div',
    { class: 'row' },
    el('div', { class: 't' }, el('b', {}, project.name), el('small', {}, meta), progressBar(project.progress)),
    el(
      'div',
      { class: 'row-actions' },
      project.progress >= 100 ? pill('Selesai', 'info') : deadlinePill(project.deadline, today),
      actions,
    ),
  );
}

/** Baris pengeluaran. handlers: { onDelete(expense) } (opsional). */
export function expenseRow(expense, { onDelete } = {}) {
  return el(
    'div',
    { class: 'row' },
    el('div', { class: 't' }, el('b', {}, expense.item), el('small', {}, joinMeta([expense.category, formatDate(expense.spent_on)]))),
    el('b', { class: 'amount' }, formatRupiah(expense.amount)),
    onDelete ? deleteButton(expense.item, () => onDelete(expense)) : null,
  );
}
