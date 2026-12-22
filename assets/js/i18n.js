'use strict';

(() => {
  const normalize = value => String(value).replace(/\s+/g, ' ').trim();
  // A compact text index, not a security hash. Source wording stays in the HTML.
  function key(value) {
    const text = normalize(value);
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(16).padStart(8, '0');
  }
  function translate(value, strings, patterns = [], locale = 'en-GB') {
    const source = normalize(value);
    const exact = strings[key(source)];
    if (typeof exact === 'string') return exact;
    if (/\r?\n/.test(value)) return String(value).split(/(\r?\n+)/).map(part => /^\r?\n/.test(part) ? part : translate(part, strings, patterns, locale)).join('');
    for (const [pattern, target] of patterns) {
      const match = source.match(new RegExp(pattern));
      if (match) return target.replace(/\$(\d+)/g, (_, index) => translate(match[Number(index)], strings, patterns, locale));
    }
    if (source.includes(' · ')) return source.split(' · ').map(part => translate(part, strings, patterns, locale)).join(' · ');
    if (source.includes('; ')) return source.split('; ').map(part => translate(part, strings, patterns, locale)).join('; ');
    const labelled = source.match(/^([^:]{1,60}:)\s+(.+)$/);
    if (labelled && strings[key(labelled[1])]) return translate(labelled[1], strings) + ' ' + translate(labelled[2], strings, patterns, locale);
    const step = source.match(/^(\d{2}) (.+)$/);
    if (step) return step[1] + ' ' + translate(step[2], strings, patterns);
    const numbered = source.match(/^(\d+\s*\/\s*)(.+)$/);
    if (numbered) return numbered[1] + translate(numbered[2], strings);
    const output = source.match(/^(Passende output voor) (.+): (.+)\. (Bekijk B voor de output en C voor de route\.)$/);
    if (output) return translate(output[1], strings) + ' ' + translate(output[2], strings) + ': ' + translate(output[3], strings) + '. ' + translate(output[4], strings);
    if (/^€\s*\d+(?:\.\d{3})*(?:,\d{2})?$/.test(source)) {
      const number = Number(source.replace(/[€\s.]/g, '').replace(',', '.'));
      if (Number.isFinite(number)) return new Intl.NumberFormat(locale, {
        style: 'currency', currency: 'EUR', minimumFractionDigits: /,\d{2}$/.test(source) ? 2 : 0,
        maximumFractionDigits: 2
      }).format(number);
    }
    return source;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { normalize, key, translate };
  if (typeof document === 'undefined') return;

  const script = document.currentScript;
  const siteRoot = new URL('../../', script.src);
  const catalogUrl = new URL('../i18n/en.json', script.src);
  catalogUrl.searchParams.set('v', script.dataset.catalogVersion || '1');
  const languageButtons = Array.from(document.querySelectorAll('[data-set-language]'));
  const languages = new Map(languageButtons.map(button => [button.dataset.setLanguage, {
    label: button.dataset.languageLabel || button.dataset.setLanguage.toUpperCase(),
    locale: button.dataset.languageLocale || button.dataset.setLanguage,
    catalog: button.dataset.languageCatalog || '',
    version: button.dataset.languageVersion || script.dataset.catalogVersion || '1'
  }]));
  // Keep the translator compatible with existing embedded pages without a selector.
  if (!languages.size) {
    languages.set('nl', { label: 'Nederlands', locale: 'nl-NL' });
    languages.set('en', { label: 'English', locale: 'en-GB', catalog: catalogUrl.href });
  }
  const excluded = 'script,style,noscript,code,pre:not([data-i18n-legal]),kbd,textarea,[contenteditable]:not([contenteditable="false"]),[data-i18n-skip]';
  const textRecords = new WeakMap();
  const attributeRecords = new WeakMap();
  const attributes = ['aria-label', 'aria-description', 'alt', 'title', 'placeholder'];
  let language = 'nl';
  let catalog = { strings: {} };
  const loads = new Map();
  let revision = 0;
  let queued = false;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; render(); });
  });

  function originalAttribute(element, attribute) {
    let records = attributeRecords.get(element);
    if (!records) { records = new Map(); attributeRecords.set(element, records); }
    const current = element.getAttribute(attribute);
    let record = records.get(attribute);
    if (!record || current !== record.last) { record = { source: current, last: current }; records.set(attribute, record); }
    return record;
  }
  function writeAttribute(element, attribute, record, value) {
    if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
    record.last = value;
  }
  function t(value) { return language === 'nl' ? String(value) : translate(value, catalog.strings, catalog.patterns, languages.get(language)?.locale || 'en-GB'); }
  function translateText(node) {
    const current = node.nodeValue;
    if (!normalize(current) || node.parentElement?.closest(excluded)) return;
    let record = textRecords.get(node);
    if (!record || current !== record.last) { record = { source: current, last: current }; textRecords.set(node, record); }
    let value = record.source;
    if (language !== 'nl') {
      let output = t(value);
      if (language === 'en' && normalize(value) === 'Een') {
        let next = node.nextSibling;
        while (next && !normalize(next.textContent)) next = next.nextSibling;
        output = /^[aeiou]/i.test(t(next?.textContent || '')) ? 'An' : 'A';
      }
      value = value.match(/^\s*/)[0] + output + value.match(/\s*$/)[0];
    }
    if (current !== value) node.nodeValue = value;
    record.last = value;
  }
  function updateLinks() {
    document.querySelectorAll('a[href]').forEach(link => {
      const raw = link.getAttribute('href');
      if (!raw || /^(?:#|mailto:|tel:|javascript:|data:)/i.test(raw) || link.hasAttribute('download')) return;
      let url;
      try { url = new URL(raw, location.href); } catch (_) { return; }
      if (![location.origin, siteRoot.origin].includes(url.origin) || /\/assets\//.test(url.pathname)
        || !/(?:\/|\.html)$/.test(url.pathname)) return;
      const before = url.href;
      if (language !== 'nl') url.searchParams.set('lang', language);
      else url.searchParams.delete('lang');
      if (url.href !== before) link.setAttribute('href', location.protocol === 'file:' || url.origin !== location.origin ? url.href : url.pathname + url.search + url.hash);
    });
  }
  function updateFiles() {
    if (!catalog.files) return;
    document.querySelectorAll('a[href],iframe[src],img[src],track[src]').forEach(element => {
      const attribute = element.hasAttribute('href') ? 'href' : 'src';
      const record = originalAttribute(element, attribute);
      if (!record.source) return;
      let url;
      try { url = new URL(record.source, location.href); } catch (_) { return; }
      if (url.origin !== siteRoot.origin) return;
      const path = url.pathname.slice(siteRoot.pathname.length);
      const replacement = catalog.files[path];
      if (!replacement) return;
      const target = new URL(replacement, siteRoot);
      target.hash = url.hash;
      writeAttribute(element, attribute, record, language !== 'nl' ? target.href : record.source);
      if (element.tagName === 'TRACK') {
        element.srclang = language;
        element.label = languages.get(language)?.label || language;
      }
    });
  }
  function render() {
    const root = document.documentElement;
    if (!root?.isConnected) return;
    observer.disconnect();
    root.lang = language;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) translateText(node);
    document.querySelectorAll('[aria-label],[aria-description],[alt],[title],[placeholder],meta[name="description"],meta[name^="twitter:"],meta[property^="og:"]').forEach(element => {
      if (element.closest('[data-i18n-skip]')) return;
      const names = element.tagName === 'META' ? ['content'] : attributes;
      if (element.tagName === 'META' && !['description', 'og:title', 'og:description', 'og:locale', 'og:image:alt', 'twitter:title', 'twitter:description'].includes(element.name || element.getAttribute('property'))) return;
      names.forEach(attribute => {
        if (!element.hasAttribute(attribute)) return;
        const record = originalAttribute(element, attribute);
        const value = element.getAttribute('property') === 'og:locale' ? ((languages.get(language)?.locale || 'nl-NL').replace('-', '_')) : (language !== 'nl' ? t(record.source) : record.source);
        writeAttribute(element, attribute, record, value);
      });
    });
    document.querySelectorAll('script[type="application/ld+json"]').forEach(element => {
      let record = textRecords.get(element);
      if (!record) { record = { source: element.textContent }; textRecords.set(element, record); }
      try {
        const data = JSON.parse(record.source);
        function translateSchema(item) {
          if (!item || typeof item !== 'object') return;
          for (const [field, value] of Object.entries(item)) {
            if (['name', 'description', 'headline'].includes(field) && typeof value === 'string') item[field] = t(value);
            else if (field === 'inLanguage') item[field] = languages.get(language)?.locale || language;
            else if (value && typeof value === 'object') translateSchema(value);
          }
        }
        if (language !== 'nl') translateSchema(data);
        const value = language !== 'nl' ? JSON.stringify(data) : record.source;
        if (element.textContent !== value) element.textContent = value;
      } catch (_) { /* Other structured data is untouched. */ }
    });
    languageButtons.forEach(button => {
      button.disabled = false;
      button.setAttribute('aria-pressed', String(button.dataset.setLanguage === language));
    });
    const switcher = document.querySelector('[data-language-switch]');
    if (switcher) {
      const current = languages.get(language);
      const summary = switcher.querySelector('summary');
      const group = switcher.querySelector('.language-options');
      if (summary) {
        summary.setAttribute('aria-label', t('Kies taal') + ': ' + current.label);
        summary.setAttribute('title', t('Kies taal') + ': ' + current.label);
      }
      if (group) group.setAttribute('aria-label', t('Beschikbare talen'));
      const holder = switcher.querySelector('[data-language-current]');
      const active = languageButtons.find(button => button.dataset.setLanguage === language);
      const flag = active?.querySelector('[data-language-flag]')?.firstElementChild;
      if (holder && flag && holder.dataset.language !== language) {
        holder.replaceChildren(flag.cloneNode(true));
        holder.dataset.language = language;
      }
    }
    updateLinks();
    updateFiles();
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: [...attributes, 'content', 'href', 'src'] });
  }
  async function setLanguage(next, updateUrl = true) {
    if (!languages.has(next)) return false;
    const request = ++revision;
    const status = document.querySelector('[data-language-status]');
    if (status) status.textContent = '';
    // Keep file mappings when returning to Dutch, so translated captions restore.
    let nextCatalog = next === 'nl' ? catalog : { strings: {} };
    try {
      if (next !== 'nl') {
        const info = languages.get(next);
        if (!info.catalog) throw new Error('Translation unavailable');
        if (!loads.has(next)) {
          const url = new URL(info.catalog, siteRoot);
          url.searchParams.set('v', info.version || '1');
          const promise = fetch(url).then(response => {
            if (!response.ok) throw new Error('Translation unavailable');
            return response.json();
          }).then(data => {
            if (!data || typeof data.strings !== 'object' || Object.values(data.strings).some(value => typeof value !== 'string')) throw new Error('Invalid translations');
            return data;
          }).catch(error => { loads.delete(next); throw error; });
          loads.set(next, promise);
        }
        nextCatalog = await loads.get(next);
      }
    } catch (_) {
      if (request === revision && status) status.textContent = 'The translation could not be loaded. Please try again.';
      return false;
    }
    if (request !== revision) return false;
    catalog = nextCatalog;
    language = next;
    if (updateUrl && script.dataset.managedHistory !== 'true') {
      const url = new URL(location.href);
      if (language !== 'nl') url.searchParams.set('lang', language);
      else url.searchParams.delete('lang');
      history.replaceState(history.state, '', url.href);
    }
    document.querySelectorAll('[data-i18n-validity]').forEach(field => { field.setCustomValidity(''); field.removeAttribute('data-i18n-validity'); });
    render();
    document.dispatchEvent(new CustomEvent('variana:languagechange', { detail: { language } }));
    return true;
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-set-language]');
    if (button) setLanguage(button.dataset.setLanguage).then(changed => {
      if (!changed) return;
      const menu = button.closest('[data-language-switch]');
      if (menu) { menu.open = false; menu.querySelector('summary')?.focus(); }
    });
    const languageMenu = document.querySelector('[data-language-switch]');
    if (languageMenu?.open && !languageMenu.contains(event.target)) languageMenu.open = false;
    const link = event.target.closest('a[download][href$=".txt"]');
    if (link && language !== 'nl') {
      const copy = document.querySelector('main .legal-copy');
      if (!copy) return;
      event.preventDefault();
      const temporary = document.createElement('a');
      const title = document.querySelector('main h1')?.innerText || document.title;
      const date = document.querySelector('main .page-intro .eyebrow')?.innerText || '';
      const blobUrl = URL.createObjectURL(new Blob([title + '\n' + date + '\n\n' + copy.innerText], { type: 'text/plain;charset=utf-8' }));
      temporary.href = blobUrl;
      temporary.download = (link.download || new URL(link.href).pathname.split('/').pop()).replace(/\.txt$/i, '-' + language + '.txt');
      temporary.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    }
  });
  document.addEventListener('invalid', event => {
    const field = event.target;
    if (language !== 'en' || !field.validity || field.validity.customError) return;
    const message = field.validity.valueMissing ? 'Please fill in this field.' : field.validity.typeMismatch && field.type === 'email' ? 'Please enter a valid email address.' : '';
    if (message) { field.setCustomValidity(message); field.setAttribute('data-i18n-validity', ''); }
  }, true);
  document.addEventListener('input', event => {
    const field = event.target;
    if (field.hasAttribute?.('data-i18n-validity')) { field.setCustomValidity(''); field.removeAttribute('data-i18n-validity'); }
  });
  const languageMenu = document.querySelector('[data-language-switch]');
  if (languageMenu) {
    const summary = languageMenu.querySelector('summary');
    languageMenu.addEventListener('keydown', event => {
      const index = languageButtons.indexOf(event.target);
      if (event.key === 'Escape' && languageMenu.open) {
        event.preventDefault(); event.stopPropagation();
        languageMenu.open = false; summary?.focus(); return;
      }
      let next;
      if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % languageButtons.length;
      if (event.key === 'ArrowUp') next = index < 0 ? languageButtons.length - 1 : (index - 1 + languageButtons.length) % languageButtons.length;
      if (index >= 0 && event.key === 'Home') next = 0;
      if (index >= 0 && event.key === 'End') next = languageButtons.length - 1;
      if (next !== undefined && languageButtons[next]) {
        event.preventDefault(); languageMenu.open = true; languageButtons[next].focus();
      }
    });
    languageMenu.addEventListener('focusout', event => {
      if (!languageMenu.contains(event.relatedTarget)) languageMenu.open = false;
    });
  }
  window.VARIANA_I18N = Object.freeze({ t, setLanguage, get language() { return language; } });
  window.addEventListener('pagehide', () => observer.disconnect());
  const initialLanguage = script.dataset.initialLanguage || document.documentElement.dataset.initialLanguage || new URLSearchParams(location.search).get('lang');
  render();
  if (initialLanguage && initialLanguage !== 'nl') setLanguage(initialLanguage, false);
})();
