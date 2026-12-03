import { api, bindForm, formText, requireAuth } from '../app.js';

await requireAuth();

const form = document.getElementById('todo-form');
bindForm(form, async () => {
  await api('/api/todos', {
    method: 'POST',
    body: {
      title: formText(form, 'title'),
      note: formText(form, 'note'),
      priority: formText(form, 'priority'),
      is_today: form.elements.namedItem('is_today').checked,
    },
  });
  location.assign('/todo');
});
