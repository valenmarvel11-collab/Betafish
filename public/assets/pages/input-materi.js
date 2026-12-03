import { api, bindForm, formNumber, formText, requireAuth } from '../app.js';

await requireAuth();

const form = document.getElementById('materi-form');
bindForm(form, async () => {
  await api('/api/materi', {
    method: 'POST',
    body: {
      course: formText(form, 'course'),
      topic: formText(form, 'topic'),
      status: formNumber(form, 'status') ?? 0,
      due_date: formText(form, 'due_date') || null,
      note: formText(form, 'note'),
    },
  });
  location.assign('/materi');
});
