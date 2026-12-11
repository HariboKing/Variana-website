'use strict';
document.querySelectorAll('form').forEach(form => form.addEventListener('submit', () => {
  // The backend also enforces idempotency; this is only visual feedback.
  form.querySelectorAll('button').forEach(button => { button.disabled = true; });
}));
document.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => {
  const field = document.getElementById(button.dataset.copy);
  const status = document.getElementById('copy-status');
  try { await navigator.clipboard.writeText(field.value); status.textContent = ' Bericht gekopieerd.'; }
  catch { field.focus(); field.select(); status.textContent = ' Selecteer en kopieer het bericht.'; }
}));
