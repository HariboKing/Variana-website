/* Search only published cards already present in the document. No requests or tracking. */
(() => {
  'use strict';
  // Retired knowledge URLs once redirected to /blog/. Remove the one-time
  // migration marker after bypassing that older cached redirect document.
  const address = new URL(location.href);
  if (address.searchParams.has('kb_migration')) {
    address.searchParams.delete('kb_migration');
    history.replaceState(history.state, '', address.href);
  }
  const navigation = document.querySelector('.knowledge-navigation');
  if (navigation && window.matchMedia('(max-width: 800px)').matches) navigation.open = false;
  document.querySelectorAll('[data-copy-prompt]').forEach(prompt => {
    const button = document.createElement('button');
    const status = document.createElement('span');
    const translate = text => window.VARIANA_I18N?.t(text) ?? text;
    button.type = 'button';
    button.className = 'button secondary';
    status.setAttribute('role', 'status');
    const updateLabel = () => {
      button.textContent = translate('Prompt kopiëren');
      status.textContent = '';
    };
    updateLabel();
    document.addEventListener('variana:languagechange', updateLabel);
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(prompt.innerText.trim());
        status.textContent = translate('Gekopieerd');
      } catch {
        const range = document.createRange();
        range.selectNodeContents(prompt);
        const selection = window.getSelection();
        if (selection) {
          selection.removeAllRanges();
          selection.addRange(range);
        }
        status.textContent = translate('Selecteer de prompt om te kopiëren');
      }
    });
    const actions = document.createElement('div');
    actions.className = 'button-row';
    actions.dataset.i18nSkip = '';
    actions.append(button, status);
    prompt.after(actions);
  });
  function revealLinkedPhase() {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.matches('details.development-phase')) target.open = true;
  }
  revealLinkedPhase();
  window.addEventListener('hashchange', revealLinkedPhase);

  const search = document.querySelector('#knowledge-search');
  if (!search) return;
  const cards = Array.from(document.querySelectorAll('[data-knowledge-article]'));
  const empty = document.querySelector('[data-knowledge-empty]');
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
  function filter() {
    const terms = normalize(search.value).split(/\s+/).filter(Boolean);
    let visible = 0;
    cards.forEach(card => {
      card.hidden = !terms.every(term => normalize(card.textContent).includes(term));
      if (!card.hidden) visible++;
    });
    if (empty) empty.hidden = visible > 0;
  }
  search.closest('.knowledge-search').hidden = false;
  search.addEventListener('input', filter);
  document.addEventListener('variana:languagechange', filter);
})();
