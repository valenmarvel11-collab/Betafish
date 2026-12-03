import { api, bindForm, isSafeNext } from '../app.js';

const next = new URLSearchParams(location.search).get('next');
const target = isSafeNext(next) ? next : '/';

async function alreadyLoggedIn() {
  try {
    await api('/api/auth/me', { redirectOn401: false });
    return true;
  } catch {
    return false; // Belum login, atau server error: tampilkan form.
  }
}

function setupForm() {
  const form = document.getElementById('login-form');
  const password = form.elements.namedItem('password');
  form.hidden = false;
  password.focus();

  bindForm(
    form,
    async () => {
      try {
        await api('/api/auth/login', {
          method: 'POST',
          body: { password: password.value },
          redirectOn401: false,
        });
      } catch (error) {
        password.value = '';
        password.focus();
        throw error;
      }
      location.replace(target);
    },
    { busyLabel: 'Memeriksa...' },
  );
}

if (await alreadyLoggedIn()) location.replace(target);
else setupForm();
