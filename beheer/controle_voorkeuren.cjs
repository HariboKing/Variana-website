'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '../assets/js', name), 'utf8');
const { key } = require('../assets/js/i18n.js');

function element(attributes = {}) {
  return {
    dataset: {}, hidden: true, focusCount: 0,
    getAttribute: name => attributes[name] ?? null,
    setAttribute: (name, value) => { attributes[name] = value; },
    hasAttribute: name => name in attributes,
    closest: () => null,
    focus() { this.focusCount++; }
  };
}
function themeBrowser(saved, unavailable = false) {
  const documentHandlers = {}, windowHandlers = {}, writes = [];
  const root = { dataset: {}, style: {} }, meta = element(), button = element();
  const window = {
    localStorage: {
      getItem() { if (unavailable) throw Error('Storage disabled'); return saved; },
      setItem(name, value) { if (unavailable) throw Error('Storage disabled'); writes.push([name, value]); }
    },
    addEventListener: (name, handler) => { windowHandlers[name] = handler; }
  };
  const document = {
    documentElement: root,
    querySelector: () => meta,
    querySelectorAll: () => [button],
    addEventListener: (name, handler) => { documentHandlers[name] = handler; }
  };
  vm.runInNewContext(source('theme.js'), { document, window });
  const click = () => documentHandlers.click({ target: { closest: () => button } });
  return { root, meta, button, window, documentHandlers, windowHandlers, writes, click };
}

test('Dark is the default; stored light is applied before DOMContentLoaded', () => {
  const dark = themeBrowser(null), light = themeBrowser('light');
  assert.equal(dark.root.dataset.theme, 'dark');
  assert.equal(light.root.dataset.theme, 'light');
  assert.equal(light.root.style.colorScheme, 'light');
  assert.equal(light.meta.getAttribute('content'), '#f4f6f7');
  assert.equal(light.writes.length, 0);
});
test('Theme toggles update pressed state and save only an appearance preference', () => {
  const b = themeBrowser(null);
  b.click();
  assert.equal(b.root.dataset.theme, 'light');
  assert.equal(b.button.getAttribute('aria-pressed'), 'true');
  assert.equal(b.button.getAttribute('aria-label'), 'Lichte weergave');
  assert.equal(b.button.getAttribute('title'), 'Schakel naar donkere weergave');
  b.click();
  assert.equal(b.button.getAttribute('aria-pressed'), 'false');
  assert.equal(b.meta.getAttribute('content'), '#081322');
  assert.deepEqual(b.writes, [['variana_theme_v1', 'light'], ['variana_theme_v1', 'dark']]);
});
test('Blocked storage still allows the current page to change; invalid preferences use dark', () => {
  const b = themeBrowser(null, true);
  b.click();
  assert.equal(b.root.dataset.theme, 'light');
  assert.equal(b.writes.length, 0);
  assert.equal(themeBrowser('unexpected').root.dataset.theme, 'dark');
});
test('Appearance follows other tabs and resets after storage is cleared', () => {
  const b = themeBrowser('dark');
  b.windowHandlers.storage({ key: 'variana_theme_v1', newValue: 'light' });
  assert.equal(b.root.dataset.theme, 'light');
  b.windowHandlers.storage({ key: 'unrelated', newValue: 'dark' });
  assert.equal(b.root.dataset.theme, 'light');
  b.windowHandlers.storage({ key: null, newValue: null });
  assert.equal(b.root.dataset.theme, 'dark');
  assert.equal(b.writes.length, 0);
});
test('Accessible appearance control labels follow the chosen language', () => {
  const b = themeBrowser('light');
  b.window.VARIANA_I18N = { t: value => ({ 'Lichte weergave': 'Light mode', 'Schakel naar donkere weergave': 'Switch to dark mode' }[value] || value) };
  b.documentHandlers['variana:languagechange']();
  assert.equal(b.button.getAttribute('aria-label'), 'Light mode');
  assert.equal(b.button.getAttribute('title'), 'Switch to dark mode');
});

function languageBrowser(fail = false) {
  const events = {}, menuEvents = {}, changes = [], fetched = [];
  const summary = element(), group = element(), holder = element(), status = element();
  holder.replaceChildren = flag => { holder.flag = flag.code; };
  const buttons = ['nl', 'en', 'fr'].map(code => {
    const b = element();
    b.dataset = { setLanguage: code, languageLabel: { nl: 'Nederlands', en: 'English', fr: 'Français' }[code], languageLocale: { nl: 'nl-NL', en: 'en-GB', fr: 'fr-FR' }[code], languageCatalog: code === 'nl' ? '' : `assets/i18n/${code}.json` };
    b.querySelector = () => ({ firstElementChild: { cloneNode: () => ({ code }) } });
    return b;
  });
  const menu = {
    open: false,
    querySelector: selector => selector === 'summary' ? summary : selector === '.language-options' ? group : holder,
    addEventListener: (name, handler) => { menuEvents[name] = handler; },
    contains: target => [summary, group, holder, ...buttons].includes(target)
  };
  buttons.forEach(b => { b.closest = selector => selector === '[data-set-language]' ? b : selector === '[data-language-switch]' ? menu : null; });
  const text = { nodeValue: 'Hoe het werkt', parentElement: { closest: () => null } };
  const track = element({ src: '/assets/video/variana-concept-rondleiding-nl.vtt' });
  track.tagName = 'TRACK';
  const link = element({ href: '/contact/?onderwerp=analyse#formulier' });
  const root = { isConnected: true, dataset: {} };
  const location = {};
  function navigate(url) { const next = new URL(url); Object.assign(location, { href: next.href, origin: next.origin, protocol: next.protocol, search: next.search }); }
  navigate('https://variana.nl/software/?onderwerp=demo#werkomgeving');
  const document = {
    currentScript: { src: 'https://variana.nl/assets/js/i18n.js', dataset: {} },
    documentElement: root,
    createTreeWalker: () => { let done = false; return { nextNode: () => done ? null : (done = true, text) }; },
    querySelectorAll: selector => selector === '[data-set-language]' ? buttons : selector === 'a[href]' ? [link] : selector === 'a[href],iframe[src],img[src],track[src]' ? [track] : [],
    querySelector: selector => selector === '[data-language-switch]' ? menu : selector === '[data-language-status]' ? status : null,
    addEventListener: (name, handler) => { events[name] = handler; },
    dispatchEvent: event => { changes.push(event.detail.language); }
  };
  const catalogs = {
    en: { strings: { [key('Hoe het werkt')]: 'How it works', [key('Kies taal')]: 'Choose language' }, files: { 'assets/video/variana-concept-rondleiding-nl.vtt': 'assets/video/variana-concept-rondleiding-en.vtt' } },
    fr: { strings: { [key('Hoe het werkt')]: 'Fonctionnement', [key('Kies taal')]: 'Choisir la langue' } }
  };
  const window = { addEventListener() {} };
  vm.runInNewContext(source('i18n.js'), {
    window, document, location, URL, URLSearchParams, NodeFilter: { SHOW_TEXT: 4 },
    history: { replaceState: (state, unused, url) => navigate(url) },
    MutationObserver: class { observe() {} disconnect() {} },
    CustomEvent: class { constructor(type, options) { this.detail = options.detail; } },
    queueMicrotask,
    fetch: async url => { fetched.push(String(url)); return { ok: !fail, json: async () => catalogs[url.pathname.includes('/fr.') ? 'fr' : 'en'] }; }
  });
  const keyboard = (target, key) => menuEvents.keydown({ target, key, preventDefault() {}, stopPropagation() {} });
  return { api: window.VARIANA_I18N, events, menuEvents, menu, buttons, summary, group, holder, status, text, track, link, location, root, changes, fetched, keyboard };
}
test('Language switches preserve other query parameters, anchors and Dutch captions on return', async () => {
  const b = languageBrowser();
  assert.equal(await b.api.setLanguage('en'), true);
  assert.equal(b.root.lang, 'en');
  assert.equal(b.text.nodeValue, 'How it works');
  assert.match(b.location.href, /onderwerp=demo&lang=en#werkomgeving$/);
  assert.match(b.link.getAttribute('href'), /onderwerp=analyse&lang=en#formulier$/);
  assert.match(b.track.getAttribute('src'), /-en\.vtt$/);
  assert.equal(b.holder.flag, 'en');
  assert.equal(await b.api.setLanguage('nl'), true);
  assert.equal(b.text.nodeValue, 'Hoe het werkt');
  assert.match(b.location.href, /\?onderwerp=demo#werkomgeving$/);
  assert.equal(b.track.getAttribute('src'), '/assets/video/variana-concept-rondleiding-nl.vtt');
  assert.equal(b.holder.flag, 'nl');
});
test('Language registry loads another configured catalogue without translator changes', async () => {
  const b = languageBrowser();
  assert.equal(await b.api.setLanguage('fr'), true);
  assert.equal(b.text.nodeValue, 'Fonctionnement');
  assert.match(b.fetched[0], /assets\/i18n\/fr\.json\?v=/);
  assert.equal(b.buttons[2].getAttribute('aria-pressed'), 'true');
  assert.equal(b.summary.getAttribute('aria-label'), 'Choisir la langue: Français');
  assert.equal(await b.api.setLanguage('unknown'), false);
});
test('Dropdown keyboard navigation, Escape and outside click keep focus predictable', async () => {
  const b = languageBrowser();
  b.keyboard(b.summary, 'ArrowDown');
  assert.equal(b.menu.open, true);
  assert.equal(b.buttons[0].focusCount, 1);
  b.keyboard(b.buttons[0], 'End');
  assert.equal(b.buttons[2].focusCount, 1);
  b.keyboard(b.buttons[2], 'Home');
  assert.equal(b.buttons[0].focusCount, 2);
  b.keyboard(b.buttons[0], 'Escape');
  assert.equal(b.menu.open, false);
  assert.equal(b.summary.focusCount, 1);
  b.menu.open = true;
  b.events.click({ target: element() });
  assert.equal(b.menu.open, false);
  b.menu.open = true;
  b.events.click({ target: b.buttons[1] });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(b.menu.open, false);
  assert.equal(b.api.language, 'en');
  assert.equal(b.summary.focusCount, 2);
});
test('A failed language download leaves the working language and form DOM intact', async () => {
  const b = languageBrowser(true);
  assert.equal(await b.api.setLanguage('en'), false);
  assert.equal(b.api.language, 'nl');
  assert.equal(b.text.nodeValue, 'Hoe het werkt');
  assert.match(b.status.textContent, /could not be loaded/);
  assert.equal(b.changes.length, 0);
});
test('Main light-theme text and selected-state colours exceed 4.5:1 contrast', () => {
  const luminance = hex => {
    const [r, g, b] = hex.match(/\w{2}/g).map(value => parseInt(value, 16) / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  for (const [ink, paper] of [['18313e', 'f4f6f7'], ['4b626e', 'f4f6f7'], ['4b626e', 'e1eaef'], ['ffffff', '176d75'], ['224e48', 'd6e8df'], ['294956', 'f4f6f7']]) {
    const a = luminance(ink), b = luminance(paper);
    assert.ok((Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5, `${ink} on ${paper}`);
  }
});
