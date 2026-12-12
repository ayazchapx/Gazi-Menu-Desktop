'use strict';

function submitKod() {
  const el = document.getElementById('c');
  const kod = String((el && el.value) || '').replace(/\D/g, '').slice(0, 6);
  if (window.gazi2fa && typeof window.gazi2fa.submit === 'function') {
    window.gazi2fa.submit(kod);
  }
}

const ok = document.getElementById('ok');
const input = document.getElementById('c');
if (ok) ok.addEventListener('click', submitKod);
if (input) {
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitKod();
  });
  input.focus();
}
