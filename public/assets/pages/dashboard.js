import {
  api,
  createView,
  el,
  emptyState,
  expenseRow,
  formatRupiah,
  materiRow,
  projectRow,
  requireAuth,
  todoRow,
} from '../app.js';

await requireAuth();

const view = createView(document.getElementById('content'), () => api('/api/dashboard'), render);
view.load();

async function toggleTodo(todo, done) {
  await api(`/api/todos/${encodeURIComponent(todo.id)}`, { method: 'PATCH', body: { done } });
  await view.refresh();
}

function stat(value, label) {
  return el('div', { class: 'stat' }, el('b', {}, value), el('span', {}, label));
}

function card(title, link, body) {
  return el(
    'section',
    { class: 'card' },
    el('div', { class: 'ch' }, el('h2', {}, title), link),
    body,
  );
}

function render(data) {
  const { stats, today } = data;
  const remaining = stats.today_total - stats.today_done;
  const allDone = stats.today_total > 0 && remaining === 0;

  const agendaPill = el(
    'span',
    { class: allDone || stats.today_total === 0 ? 'pill' : 'pill w' },
    stats.today_total === 0 ? 'Belum ada agenda' : allDone ? 'Semua selesai' : `${remaining} tersisa`,
  );

  const beats = el(
    'div',
    { class: 'beats', 'aria-hidden': 'true' },
    data.agenda.map((t) => el('i', { class: t.done ? 'd' : null, title: t.title })),
  );

  return [
    el(
      'div',
      { class: 'stats' },
      stat(`${stats.today_done}/${stats.today_total}`, 'Agenda hari ini selesai'),
      stat(String(stats.projects_running), 'Project berjalan'),
      stat(String(stats.materi_unfinished), 'Materi belum selesai'),
      stat(formatRupiah(stats.month_expense_total), 'Pengeluaran bulan ini'),
    ),
    card(
      'Agenda Hari ini',
      agendaPill,
      data.agenda.length
        ? [beats, data.agenda.map((t) => todoRow(t, { onToggle: toggleTodo }))]
        : emptyState('Belum ada agenda hari ini'),
    ),
    card(
      'Waiting List Materi Matkul',
      el('a', { class: 'more', href: '/materi' }, 'Lihat semua'),
      data.materi_waiting.length ? data.materi_waiting.map((m) => materiRow(m)) : emptyState('Tidak ada materi yang menunggu'),
    ),
    el(
      'div',
      { class: 'g2' },
      card(
        'Project Schedule',
        el('a', { class: 'more', href: '/project' }, 'Detail'),
        data.projects_upcoming.length
          ? data.projects_upcoming.map((p) => projectRow(p, today))
          : emptyState('Belum ada project berjalan'),
      ),
      card(
        'Pengeluaran terbaru',
        el('a', { class: 'more', href: '/pengeluaran' }, 'Detail'),
        data.expenses_recent.length ? data.expenses_recent.map((e) => expenseRow(e)) : emptyState('Belum ada pengeluaran'),
      ),
    ),
  ];
}
