import { api, createView, emptyState, notify, projectRow, requireAuth, todayWIB } from '../app.js';

await requireAuth();

const view = createView(document.getElementById('list'), () => api('/api/projects'), ({ items }) => {
  const today = todayWIB();
  return items.length
    ? items.map((p) => projectRow(p, today, { onProgress: saveProgress, onDelete: remove }))
    : emptyState('Belum ada project');
});
view.load();

async function saveProgress(project, progress) {
  await api(`/api/projects/${encodeURIComponent(project.id)}`, { method: 'PATCH', body: { progress } });
  notify(`Progres "${project.name}" disimpan`, 'ok');
  await view.refresh();
}

async function remove(project) {
  await api(`/api/projects/${encodeURIComponent(project.id)}`, { method: 'DELETE' });
  notify('Project dihapus', 'ok');
  await view.refresh();
}
