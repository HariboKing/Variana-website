/* Knowledge route navigation, local progress and on-demand public article search. */
(() => {
  'use strict';
  const script = document.currentScript;
  // Retired knowledge URLs once redirected to /blog/. Remove the one-time
  // migration marker after bypassing that older cached redirect document.
  const address = new URL(location.href);
  if (address.searchParams.has('kb_migration')) {
    address.searchParams.delete('kb_migration');
    history.replaceState(history.state, '', address.href);
  }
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

  const t = value => window.VARIANA_I18N?.t(value) ?? value;
  const mobile = window.matchMedia('(max-width: 1150px)');
  const process = document.querySelector('[data-journey-navigation]');
  const layouts = document.querySelectorAll('.knowledge-article-layout .knowledge-navigation, .journey-phase-layout .knowledge-navigation');
  function adaptNavigation() {
    layouts.forEach(menu => { menu.open = !mobile.matches; });
  }
  adaptNavigation();
  mobile.addEventListener('change', adaptNavigation);
  document.querySelector('[data-open-journey]')?.addEventListener('click', () => { if (process) process.open = true; });

  const contextRows = [...document.querySelectorAll('[data-route-context]')];
  const endings = document.querySelectorAll('[data-route-ending]');
  let activePhase = process?.querySelector('[data-route-phase][open]')?.dataset.routePhase;
  function showContext() {
    const requested = location.hash.slice(1);
    const currentUrl = new URL(location.href);
    const stored = currentUrl.searchParams.get('stap');
    const current = contextRows.find(row => row.id === requested) || contextRows.find(row => row.id === stored) || contextRows[0];
    if (!current) return;
    contextRows.forEach(row => { row.hidden = row !== current; });
    endings.forEach(ending => { ending.hidden = ending.dataset.routeEnding !== current.id; });
    if (activePhase !== current.dataset.phase) {
      if (activePhase) {
        const previous = process?.querySelector('[data-route-phase="' + activePhase + '"]');
        if (previous) previous.open = false;
      }
      activePhase = current.dataset.phase;
    }
    process?.querySelectorAll('[data-route-phase]').forEach(group => {
      const isCurrent = group.dataset.routePhase === activePhase;
      const title = group.querySelector('summary');
      if (isCurrent) {
        group.open = true;
        title.setAttribute('aria-current', 'location');
      } else {
        title.removeAttribute('aria-current');
      }
    });
    process?.querySelectorAll('li > a[href]').forEach(link => {
      const target = new URL(link.href, location.href);
      if (target.pathname === location.pathname && target.hash === '#' + current.id) {
        link.setAttribute('aria-current', 'step');
        const support = link.closest('.journey-phase-support');
        if (support) support.open = true;
      } else {
        link.removeAttribute('aria-current');
      }
    });
    if (requested === current.id) {
      currentUrl.searchParams.set('stap', current.id);
      history.replaceState(history.state, '', currentUrl);
      current.scrollIntoView({ block: 'nearest' });
    }
  }
  showContext();
  window.addEventListener('hashchange', showContext);

  const storageKey = 'variana-knowledge-progress-v1';
  const marks = [...document.querySelectorAll('[data-journey-mark]')];
  const progress = [...document.querySelectorAll('[data-journey-count]')].map(element => ({
    element, ids: element.dataset.journeyCount.split(' ').filter(Boolean),
    read: element.querySelector('[data-read-count]'), applied: element.querySelector('[data-applied-count]'),
    totals: element.querySelectorAll('[data-total-count]')
  }));
  function readProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return new Map();
      return new Map(Object.entries(saved).filter(([, value]) => Number.isInteger(value) && value >= 1 && value <= 3));
    } catch {
      return new Map();
    }
  }
  let saved = readProgress();
  function renderProgress() {
    marks.forEach(section => {
      const value = saved.get(section.dataset.journeyMark) || 0;
      section.querySelector('[data-mark="read"]').checked = Boolean(value & 1);
      section.querySelector('[data-mark="applied"]').checked = Boolean(value & 2);
      section.hidden = false;
    });
    progress.forEach(({ element, ids, read, applied, totals }) => {
      read.textContent = ids.filter(id => (saved.get(id) || 0) & 1).length;
      applied.textContent = ids.filter(id => (saved.get(id) || 0) & 2).length;
      totals.forEach(total => { total.textContent = ids.length; });
      element.hidden = false;
    });
    document.querySelectorAll('[data-journey-progress]').forEach(section => { section.hidden = false; });
  }
  function reportProgress(section, success) {
    const status = section.querySelector('[data-journey-status]');
    status.dataset.i18nSkip = '';
    status.dataset.message = success;
    status.textContent = t(success);
  }
  marks.forEach(section => section.addEventListener('change', event => {
    const id = section.dataset.journeyMark;
    const field = event.target.dataset.mark;
    if (!field) return;
    saved = readProgress();
    const flag = field === 'read' ? 1 : 2;
    const before = saved.get(id) || 0;
    const value = event.target.checked ? before | flag : before & ~flag;
    if (value) saved.set(id, value);
    else saved.delete(id);
    try {
      if (saved.size) localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(saved)));
      else localStorage.removeItem(storageKey);
      reportProgress(section, 'Je voortgang is bijgewerkt.');
    } catch {
      reportProgress(section, 'Deze browser kon je voortgang niet bewaren.');
    }
    renderProgress();
  }));
  document.querySelector('[data-journey-reset]')?.addEventListener('click', event => {
    const section = event.target.closest('[data-journey-progress]');
    try {
      localStorage.removeItem(storageKey);
      saved.clear();
      reportProgress(section, 'Je voortgang is gewist.');
    } catch {
      reportProgress(section, 'Deze browser kon je voortgang niet wissen.');
    }
    renderProgress();
  });
  if (marks.length || progress.length) {
    renderProgress();
    window.addEventListener('storage', event => {
      if (event.key === storageKey || event.key === null) {
        saved = readProgress();
        renderProgress();
      }
    });
    document.addEventListener('variana:languagechange', () => {
      document.querySelectorAll('[data-journey-status][data-message]').forEach(
        status => { status.textContent = t(status.dataset.message); });
    });
  }

  document.querySelector('.journey-sidebar-search')?.addEventListener('formdata', event => {
    if (document.documentElement.lang !== 'nl') event.formData.set('lang', document.documentElement.lang);
  });
  const search = document.querySelector('#knowledge-search');
  if (!search) return;
  const results = document.querySelector('#knowledge-results');
  const status = document.querySelector('[data-knowledge-status]');
  results.dataset.i18nSkip = '';
  status.dataset.i18nSkip = '';
  const addressIndex = new URL('knowledge-search-index.json', script.src);
  addressIndex.searchParams.set('v', script.dataset.indexVersion || '1');
  const stop = new Set(('als aan bij dan dat de der deze die dit door een en er ga geef heb het hier hoe ik in is je jij kan kun met mijn na naar nodig om ons op te tot uit van voor waar wat welke wie wil zijn zelf ' +
    'a about an and are as at be by can do does for from get have how i in is it me my need of on or the to use was what when where which who with you your').split(' '));
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const tokens = value => [...new Set(normalize(value).split(' ').filter(term => term.length > 1 && !stop.has(term)))];
  function fieldScore(term, words) {
    return words.has(term) ? 1 : (term.length >= 5 && [...words].some(word => word.startsWith(term)) ? 0.65 : 0);
  }
  function rank(items, query) {
    const words = tokens(query);
    if (!words.length) return [];
    const phrase = normalize(query);
    return items.map(({item, fields}) => {
      const matched = words.filter(word => fields.some(([field]) => fieldScore(word, field))).length;
      if (matched < Math.ceil(words.length * .55)) return null;
      const score = words.reduce((sum, word) => sum + Math.max(...fields.map(
        ([field, weight]) => fieldScore(word, field) * weight)), 0);
      const phraseScore = [['questions',28],['title',22],['keywords',19],['topics',5]].reduce(
        (best, [key, bonus]) => Math.max(best, normalize(item[key]).includes(phrase) ? bonus : 0), 0);
      return { item, score: (score + phraseScore) * matched / words.length };
    }).filter(Boolean).sort((a,b) => b.score - a.score).slice(0,12);
  }
  let indexRequest;
  let revision = 0;
  let cachedLanguage;
  let searchable;
  function localizedIndex(index) {
    const language = document.documentElement.lang;
    if (cachedLanguage === language) return searchable;
    searchable = index.map(item => ({
      item,
      fields: [[item.questions, 15], [item.title + ' ' + t(item.title), 13], [item.keywords, 11],
               [item.topics, 7], [item.summary + ' ' + t(item.summary), 5], [item.content, 1]]
        .map(([value, weight]) => [new Set(tokens(value)), weight])
    }));
    cachedLanguage = language;
    return searchable;
  }
  async function filter() {
    const current = ++revision;
    const query = search.value.trim();
    if (!query) {
      results.replaceChildren();
      status.textContent = '';
      return;
    }
    if (!indexRequest) {
      indexRequest = fetch(addressIndex).then(response => {
        if (!response.ok) throw new Error('Search index unavailable');
        return response.json();
      });
      indexRequest.catch(() => { indexRequest = null; });
    }
    try {
      const index = await indexRequest;
      if (current !== revision) return;
      const matches = rank(localizedIndex(index), query);
      const entries = matches.map(({item}) => {
        const entry = document.createElement('li');
        const anchor = document.createElement('a');
        const summary = document.createElement('p');
        const url = new URL(item.path, location.href);
        if (document.documentElement.lang !== 'nl') url.searchParams.set('lang', document.documentElement.lang);
        anchor.href = url.href;
        anchor.textContent = t(item.title);
        summary.textContent = t(item.summary);
        entry.append(anchor, summary);
        return entry;
      });
      results.replaceChildren(...entries);
      status.textContent = entries.length ? t('Passende artikelen') + ' · ' + entries.length :
        t('Geen artikelen gevonden. Probeer een ander zoekwoord of kies een onderwerp.');
    } catch {
      if (current !== revision) return;
      results.replaceChildren();
      status.textContent = t('Zoeken is nu niet beschikbaar. Gebruik de thema’s om een artikel te vinden.');
    }
  }
  search.closest('.knowledge-search').hidden = false;
  search.value = address.searchParams.get('q')?.slice(0,200) || '';
  if (search.value) filter();
  search.addEventListener('input', filter);
  document.addEventListener('variana:languagechange', filter);
})();

