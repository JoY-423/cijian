const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const rendererSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer.js'), 'utf8');

function element(dataset = {}) {
  const children = new Map();
  const listeners = new Map();
  return {
    dataset, value: '', textContent: '', disabled: false,
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener: (event, listener) => listeners.set(event, listener),
    emit: (event) => listeners.get(event)?.(),
    querySelector(selector) {
      if (!children.has(selector)) children.set(selector, element());
      return children.get(selector);
    },
    querySelectorAll: () => [],
    content: { cloneNode: () => element() },
    setAttribute() {}, replaceChildren() {}, append() {}
  };
}

async function loadRenderer(initialEntries) {
  let savedEntries = initialEntries;
  const document = element();
  const languages = ['all', 'en', 'de'].map(language => element({ language }));
  const filters = ['all', 'word', 'phrase', 'sentence', 'article'].map(filter => element({ filter }));
  document.querySelectorAll = selector => selector === '.language-shelf' ? languages : selector === '.filter' ? filters : [];
  const context = vm.createContext({
    document,
    window: {
      linguaShelf: {
        readEntries: async () => savedEntries,
        getAlwaysOnTop: async () => false,
        saveEntry: () => assert.fail('Counting must not save learning data'),
        deleteEntry: () => assert.fail('Counting must not delete learning data')
      }
    }
  });
  vm.runInContext(rendererSource, context);
  await new Promise(setImmediate);
  assert.equal(document.querySelector('#form-error').textContent, '');
  return {
    counts: () => Object.fromEntries(['entry-total', 'count-all', 'count-word', 'count-phrase', 'count-sentence', 'count-article']
      .map(id => [id, Number(document.querySelector('#' + id).textContent)])),
    language: value => languages.find(item => item.dataset.language === value).emit('click'),
    filter: value => filters.find(item => item.dataset.filter === value).emit('click'),
    search(value) {
      document.querySelector('#search-input').value = value;
      document.querySelector('#search-input').emit('input');
    },
    visibleCount: () => vm.runInContext('visibleEntries().length', context),
    async replaceEntries(value) {
      savedEntries = value;
      await vm.runInContext('refresh()', context);
    }
  };
}

function records(language, type, count) {
  return Array.from({ length: count }, (_, index) => ({
    id: `${language}-${type}-${index}`, language, type, text: `${language}-${type}-${index}`,
    translation: '', partOfSpeech: '', note: '', tags: '', createdAt: '2026-09-01T00:00:00Z'
  }));
}

function expectCounts(app, all, word, phrase, sentence = 0, article = 0) {
  assert.deepEqual(app.counts(), {
    'entry-total': all, 'count-all': all, 'count-word': word,
    'count-phrase': phrase, 'count-sentence': sentence, 'count-article': article
  });
}

test('language shelf clicks update every sidebar count and the header total', async () => {
  const entries = [...records('en', 'word', 20), ...records('de', 'word', 104), ...records('de', 'phrase', 1)];
  const original = JSON.stringify(entries);
  const app = await loadRenderer(entries);
  expectCounts(app, 125, 124, 1);
  app.language('en');
  expectCounts(app, 20, 20, 0);
  app.language('de');
  expectCounts(app, 105, 104, 1);
  app.language('all');
  expectCounts(app, 125, 124, 1);
  assert.equal(JSON.stringify(entries), original, 'counting preserves all records');
});

test('type filters and search retain the selected language totals for all four content types', async () => {
  const app = await loadRenderer([
    ...records('en', 'word', 2), ...records('en', 'phrase', 3), ...records('en', 'sentence', 4), ...records('en', 'article', 1),
    ...records('de', 'word', 1), ...records('de', 'phrase', 1), ...records('de', 'sentence', 1), ...records('de', 'article', 2)
  ]);
  app.language('en');
  app.filter('phrase');
  expectCounts(app, 10, 2, 3, 4, 1);
  assert.equal(app.visibleCount(), 3);
  app.search('en-phrase-0');
  assert.equal(app.visibleCount(), 1);
  expectCounts(app, 10, 2, 3, 4, 1);
  app.language('de');
  expectCounts(app, 5, 1, 1, 1, 2);
  assert.equal(app.visibleCount(), 0);
  app.search('');
  app.filter('all');
  assert.equal(app.visibleCount(), 5);
});

test('refresh after record changes and empty language shelves resets counts without stale totals', async () => {
  const english = records('en', 'word', 2);
  const app = await loadRenderer(english);
  app.language('de');
  expectCounts(app, 0, 0, 0);
  await app.replaceEntries([...english, ...records('de', 'sentence', 1)]);
  expectCounts(app, 1, 0, 0, 1);
  await app.replaceEntries([...english, ...records('en', 'sentence', 1)]);
  expectCounts(app, 0, 0, 0);
  app.language('en');
  expectCounts(app, 3, 2, 0, 1);
  await app.replaceEntries([]);
  expectCounts(app, 0, 0, 0);
  app.language('all');
  expectCounts(app, 0, 0, 0);
});
