import { api, createView, emptyState, notify, requireAuth, todoRow } from '../app.js';

await requireAuth();

const view = createView(document.getElementById('list'), () => api('/api/todos'), ({ items }) =>
  items.length ? items.map((t) => todoRow(t, { onToggle: toggle, onDelete: remove })) : emptyState('Belum ada tugas'),
);
view.load();

async function toggle(todo, done) {
  await api(`/api/todos/${encodeURIComponent(todo.id)}`, { method: 'PATCH', body: { done } });
  await view.refresh();
}

async function remove(todo) {
  await api(`/api/todos/${encodeURIComponent(todo.id)}`, { method: 'DELETE' });
  notify('Tugas dihapus', 'ok');
  await view.refresh();
}
