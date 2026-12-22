/* Apply the saved preference before the stylesheets paint; dark is the default. */
(() => {
  'use strict';
  if (typeof document === 'undefined') return;
  const key = 'variana_theme_v1';
  const root = document.documentElement;
  const valid = value => value === 'light' || value === 'dark';
  let theme = 'dark';
  try { const saved = window.localStorage.getItem(key); if (valid(saved)) theme = saved; } catch (_) { /* Private/offline browsing can disable storage. */ }

  function controls() {
    const light = theme === 'light';
    const label = light ? 'Schakel naar donkere weergave' : 'Schakel naar lichte weergave';
    const translate = window.VARIANA_I18N?.t || (value => value);
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      button.hidden = false;
      button.setAttribute('aria-pressed', String(light));
      button.setAttribute('aria-label', translate('Lichte weergave'));
      button.setAttribute('title', translate(label));
    });
  }
  function apply(next, save = false) {
    theme = valid(next) ? next : 'dark';
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f4f6f7' : '#081322');
    if (save) { try { window.localStorage.setItem(key, theme); } catch (_) { /* The current page still switches. */ } }
    controls();
  }
  apply(theme);
  document.addEventListener('DOMContentLoaded', controls, { once: true });
  document.addEventListener('click', event => {
    if (event.target.closest?.('[data-theme-toggle]')) apply(theme === 'dark' ? 'light' : 'dark', true);
  });
  document.addEventListener('variana:languagechange', controls);
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
})();
