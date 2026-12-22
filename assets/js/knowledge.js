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
