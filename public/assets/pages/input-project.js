import { api, bindForm, formNumber, formText, requireAuth } from '../app.js';

await requireAuth();

const form = document.getElementById('project-form');
bindForm(form, async () => {
  await api('/api/projects', {
    method: 'POST',
    body: {
      name: formText(form, 'name'),
      description: formText(form, 'description'),
      start_date: formText(form, 'start_date') || null,
      deadline: formText(form, 'deadline') || undefined,
      progress: formNumber(form, 'progress') ?? 0,
    },
  });
  location.assign('/project');
});
