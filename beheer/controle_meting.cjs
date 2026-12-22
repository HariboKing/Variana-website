'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../assets/js/metrics.js'), 'utf8');

function browser(config) {
  const scripts = [], handlers = {}, cookies = [];
  let reloads = 0;
  const document = {
    referrer: 'https://example.com/ref?email=private@example.com',
    createElement: () => ({}), head: { append: script => scripts.push(script) },
    addEventListener: (name, callback) => { handlers[name] = callback; }
  };
  Object.defineProperty(document, 'cookie', { get: () => '_ga=example; functional=keep', set: value => cookies.push(value) });
  const location = { origin: 'https://variana.nl', hostname: 'variana.nl', pathname: '/contact/', href: 'https://variana.nl/contact/?email=private@example.com#secret', reload: () => { reloads++; } };
  const window = { VARIANA_CONFIG: config };
  vm.runInNewContext(source, { window, document, location, URL });
  return { window, scripts, handlers, cookies, reloads: () => reloads };
}

test('No IDs means no measurement scripts, listeners or data layer', () => {
  const b = browser({});
  b.window.VARIANA_METRICS.consent(true);
  assert.equal(b.window.VARIANA_METRICS.configured, false);
  assert.equal(b.scripts.length, 0);
  assert.equal(Object.keys(b.handlers).length, 0);
  assert.equal(b.window.dataLayer, undefined);
});

test('Google tags remain absent until consent and initialise only once', () => {
  const b = browser({ googleAnalyticsId: 'G-TEST12345' });
  b.window.VARIANA_METRICS.consent(false);
  assert.equal(b.scripts.length, 0);
  assert.equal(b.window.dataLayer, undefined);
  b.window.VARIANA_METRICS.consent(true);
  b.window.VARIANA_METRICS.consent(true);
  assert.equal(b.scripts.length, 1);
  const payload = JSON.stringify(b.window.dataLayer);
  assert.ok(payload.includes('analytics_storage'));
  assert.ok(payload.includes('denied'));
  assert.ok(!payload.includes('private@example.com'));
  assert.ok(!payload.includes('#secret'));
  assert.ok(payload.includes('https://variana.nl/contact/'));
});

test('A Tag Manager container takes precedence, preventing two pageview installations', () => {
  const b = browser({ googleTagManagerId: 'GTM-TEST123', googleAnalyticsId: 'G-TEST12345' });
  b.window.VARIANA_METRICS.consent(true);
  assert.equal(b.scripts.length, 1);
  assert.ok(b.scripts[0].src.includes('/gtm.js?id=GTM-TEST123'));
  assert.ok(!JSON.stringify(b.window.dataLayer).includes('"config"'));
});

test('Withdrawing consent stops custom events, clears only Analytics cookies and reloads', () => {
  const b = browser({ googleAnalyticsId: 'G-TEST12345' });
  b.window.VARIANA_METRICS.consent(true);
  b.handlers['variana:contactsent']();
  const count = b.window.dataLayer.length;
  b.window.VARIANA_METRICS.consent(false);
  b.handlers['variana:contactsent']();
  assert.equal(b.window.dataLayer.length, count);
  assert.equal(b.window['ga-disable-G-TEST12345'], true);
  assert.equal(b.reloads(), 1);
  assert.ok(b.cookies.every(value => value.startsWith('_ga=')));
});

test('Report events contain only the public filename, never a URL query or form input', () => {
  const b = browser({ googleAnalyticsId: 'G-TEST12345' });
  b.window.VARIANA_METRICS.consent(true);
  const link = { href: 'https://variana.nl/assets/downloads/voorbeeld.pdf?email=private@example.com', hasAttribute: name => name === 'download' };
  b.handlers.click({ target: { closest: () => link } });
  const event = b.window.dataLayer.at(-1);
  assert.equal(event[1], 'report_download');
  assert.equal(event[2].file_name, 'voorbeeld.pdf');
  assert.ok(!JSON.stringify(event).includes('private@example.com'));
});

test('A later non-report event does not retain the previous report filename in GTM', () => {
  const b = browser({ googleTagManagerId: 'GTM-TEST123' });
  b.window.VARIANA_METRICS.consent(true);
  const link = { href: 'https://variana.nl/assets/downloads/voorbeeld.pdf', hasAttribute: name => name === 'download' };
  b.handlers.click({ target: { closest: () => link } });
  assert.equal(b.window.dataLayer.at(-1).file_name, 'voorbeeld.pdf');
  b.handlers['variana:contactsent']();
  assert.equal(b.window.dataLayer.at(-1).event, 'contact_request_sent');
  assert.equal(b.window.dataLayer.at(-1).file_name, undefined);
});
