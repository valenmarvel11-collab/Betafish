import { api, createView, emptyState, materiRow, notify, requireAuth } from '../app.js';

await requireAuth();

const view = createView(document.getElementById('list'), () => api('/api/materi'), ({ items }) =>
  items.length ? items.map((m) => materiRow(m, { onCycle: cycle, onDelete: remove })) : emptyState('Belum ada materi'),
);
view.load();

// Menunggu (0) → Dikerjakan (1) → Selesai (2) → Menunggu (0)
async function cycle(materi) {
  const status = (materi.status + 1) % 3;
  await api(`/api/materi/${encodeURIComponent(materi.id)}`, { method: 'PATCH', body: { status } });
  await view.refresh();
}

async function remove(materi) {
  await api(`/api/materi/${encodeURIComponent(materi.id)}`, { method: 'DELETE' });
  notify('Materi dihapus', 'ok');
  await view.refresh();
}
