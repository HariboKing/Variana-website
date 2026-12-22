'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, 'rapporten.json'), 'utf8')).reports;
const code = fs.readFileSync(path.join(__dirname, '../assets/js/report-reader.js'), 'utf8');

class Element {
  constructor() { this.dataset = {}; this.children = []; this.attributes = {}; this.events = {}; this.selectors = {}; this.hidden = false; this.textContent = ''; }
  querySelector(selector) { return this.selectors[selector] || null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  addEventListener(name, callback) { this.events[name] = callback; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  focus() { this.focused = true; }
}

function reader({ hash = '', noHighlights = false } = {}) {
  const buttons = catalogue.map(report => Object.assign(new Element(), { id: report.id, dataset: { reportSelect: report.id }, disabled: true }));
  const sources = catalogue.map((report, index) => {
    const source = new Element();
    source.dataset = { reportSource: report.id, reportLabel: report.label, reportDescription: report.description,
      reportPages: report.pages, reportSize: '100 kB', reportAsOf: noHighlights && index === 1 ? '' : report.asOf,
      reportHighlights: noHighlights && index === 1 ? 'invalid optional metadata' : JSON.stringify(report.highlights) };
    source.selectors['[data-report-source-open]'] = { href: 'https://variana.nl/' + report.file };
    const download = new Element(); download.setAttribute('download', report.filename);
    source.selectors['[data-report-source-download]'] = download;
    return source;
  });
  const names = ['[data-report-frame]', '#report-reader-panel', '[data-report-active-title]', '[data-report-description]', '[data-report-meta]',
    '[data-report-open]', '[data-report-download]', '[data-report-keypoints]', '[data-report-highlights]', '[data-report-as-of]', '[data-report-files]'];
  const nodes = Object.fromEntries(names.map(name => [name, new Element()]));
  const frame = nodes['[data-report-frame]'];
  frame.dataset.reportId = catalogue[0].id;
  frame.src = 'https://variana.nl/' + catalogue[0].file + '#view=FitH';
  const root = new Element(); root.selectors = nodes;
  root.querySelectorAll = selector => selector === '[data-report-select]' ? buttons : sources;
  const location = new URL('https://variana.nl/' + hash);
  const handlers = {};
  const document = { querySelectorAll: () => [root], createElement: () => new Element() };
  const window = { location, history: { replaceState: (_state, _unused, url) => { location.href = url.href; } }, addEventListener: (name, fn) => { handlers[name] = fn; } };
  vm.runInNewContext(code, { document, window, URL });
  return { buttons, nodes, frame, root, location, handlers };
}

function checkSelection(view, index) {
  const report = catalogue[index];
  assert.equal(view.nodes['[data-report-active-title]'].textContent, report.label);
  assert.equal(view.nodes['[data-report-description]'].textContent, report.description);
  assert.equal(view.frame.src, 'https://variana.nl/' + report.file + '#view=FitH');
  assert.equal(view.nodes['[data-report-open]'].href, 'https://variana.nl/' + report.file);
  assert.equal(view.nodes['[data-report-download]'].getAttribute('download'), report.filename);
  assert.equal(view.nodes['#report-reader-panel'].getAttribute('aria-labelledby'), report.id);
  for (let i = 0; i < view.buttons.length; i++) assert.equal(view.buttons[i].getAttribute('aria-selected'), String(i === index));
  const items = view.nodes['[data-report-highlights]'].children;
  assert.equal(items.length, report.highlights.length);
  items.forEach((item, i) => {
    assert.equal(item.children[0].textContent, report.highlights[i].title);
    assert.equal(item.children[1].textContent, report.highlights[i].text);
    assert.equal(item.children[2].textContent, 'p. ' + report.highlights[i].page);
  });
}

test('Opening a report deep link keeps the PDF, findings, links and selected tab together', () => {
  const view = reader({ hash: '#omgevingsanalyse' });
  checkSelection(view, 1);
  assert.equal(view.nodes['[data-report-keypoints]'].hidden, false);
  assert.equal(view.nodes['[data-report-files]'].hidden, true);
});

test('Click, keyboard and hash navigation update the findings together with the existing PDF frame', () => {
  const view = reader();
  const originalFrame = view.frame;
  checkSelection(view, 0);
  view.buttons[1].events.click();
  checkSelection(view, 1);
  assert.equal(view.location.hash, '#omgevingsanalyse');
  let prevented = false;
  view.buttons[1].events.keydown({ key: 'ArrowRight', preventDefault() { prevented = true; } });
  checkSelection(view, 0);
  assert.equal(prevented, true);
  assert.equal(view.buttons[0].focused, true);
  view.location.hash = '#omgevingsanalyse';
  view.handlers.hashchange();
  checkSelection(view, 1);
  assert.equal(view.frame, originalFrame);
});

test('A report without optional findings clears the previous summary while keeping its PDF accessible', () => {
  const view = reader({ noHighlights: true });
  assert.equal(view.nodes['[data-report-highlights]'].children.length, 3);
  view.buttons[1].events.click();
  assert.equal(view.nodes['[data-report-highlights]'].children.length, 0);
  assert.equal(view.nodes['[data-report-keypoints]'].hidden, true);
  assert.equal(view.nodes['[data-report-as-of]'].hidden, true);
  assert.ok(view.frame.src.includes('omgevingsanalyse-kattenvoerverpakking.pdf'));
  assert.ok(view.nodes['[data-report-open]'].href.includes('omgevingsanalyse-kattenvoerverpakking.pdf'));
});
