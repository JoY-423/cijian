const { readEntries, saveEntry, deleteEntry, translate, getAlwaysOnTop, toggleAlwaysOnTop } = window.linguaShelf;

const TYPE_LABELS = {
  word: '\u5355\u8bcd',
  phrase: '\u77ed\u8bed',
  sentence: '\u53e5\u5b50',
  article: '\u6587\u7ae0'
};
const LANGUAGE_LABELS = { en: '\u82f1\u8bed', de: '\u5fb7\u8bed' };
let entries = [];
let activeFilter = 'all';
let activeLanguage = 'all';
let editingEntryId = '';

const dialog = document.querySelector('#editor-dialog');
const form = document.querySelector('#entry-form');
const list = document.querySelector('#entry-list');
const emptyState = document.querySelector('#empty-state');
const searchInput = document.querySelector('#search-input');
const errorMessage = document.querySelector('#form-error');
const formTitle = document.querySelector('#form-title');
const formKicker = document.querySelector('#form-kicker');
const newEntryButton = document.querySelector('#new-entry-button');
const entryTypeMenu = document.querySelector('#entry-type-menu');
const windowPinButton = document.querySelector('#window-pin-button');
const windowPinLabel = document.querySelector('#window-pin-label');

const fields = {
  id: document.querySelector('#entry-id'),
  createdAt: document.querySelector('#created-at'),
  type: document.querySelector('#entry-type'),
  language: document.querySelector('#entry-language'),
  text: document.querySelector('#entry-text'),
  translation: document.querySelector('#entry-translation'),
  partOfSpeech: document.querySelector('#entry-part-of-speech'),
  tags: document.querySelector('#entry-tags'),
  note: document.querySelector('#entry-note')
};

function formatDate(iso) {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  }).format(new Date(iso));
}

function textForSearch(entry) {
  return [
    entry.text,
    entry.translation,
    entry.partOfSpeech,
    entry.note,
    entry.tags,
    TYPE_LABELS[entry.type],
    LANGUAGE_LABELS[entry.language]
  ].join(' ').toLowerCase();
}

function compareWords(a, b) {
  if (a.language !== b.language) return a.language === 'en' ? -1 : 1;
  const locale = a.language === 'de' ? 'de' : 'en';
  return a.text.localeCompare(b.text, locale, { sensitivity: 'base', numeric: true });
}

function compareEntries(a, b) {
  const aIsWord = a.type === 'word';
  const bIsWord = b.type === 'word';
  if (aIsWord && bIsWord) return compareWords(a, b);
  if (aIsWord) return -1;
  if (bIsWord) return 1;
  return new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt);
}

function visibleEntries() {
  const query = searchInput.value.trim().toLowerCase();
  return entries
    .filter((entry) => {
      const typeMatch = activeFilter === 'all' || entry.type === activeFilter;
      const languageMatch = activeLanguage === 'all' || entry.language === activeLanguage;
      const searchMatch = !query || textForSearch(entry).includes(query);
      return typeMatch && languageMatch && searchMatch;
    })
    .sort(compareEntries);
}

function updateCounts() {
  const languageEntries = entries.filter((entry) => activeLanguage === 'all' || entry.language === activeLanguage);
  document.querySelector('#entry-total').textContent = languageEntries.length;
  document.querySelector('#count-all').textContent = languageEntries.length;
  for (const type of Object.keys(TYPE_LABELS)) {
    document.querySelector('#count-' + type).textContent = languageEntries.filter((entry) => entry.type === type).length;
  }
}

function render() {
  updateCounts();
  document.querySelector('#active-language-label').textContent = activeLanguage === 'all'
    ? '\u5168\u90e8\u8bed\u8a00'
    : LANGUAGE_LABELS[activeLanguage] + '\u4e66\u67b6';
  document.querySelector('#sort-indicator').textContent = '\u5355\u8bcd\u6309 A\u2013Z \u81ea\u52a8\u6392\u5e8f\uff1b\u5176\u4ed6\u8bb0\u5f55\u6309\u6700\u8fd1\u4fdd\u5b58\u663e\u793a';

  const matches = visibleEntries();
  list.replaceChildren();
  emptyState.classList.toggle('hidden', matches.length > 0);

  if (!matches.length && entries.length > 0) {
    emptyState.querySelector('h2').textContent = '\u6ca1\u6709\u627e\u5230\u5339\u914d\u5185\u5bb9';
    emptyState.querySelector('p').textContent = '\u6362\u4e2a\u5173\u952e\u8bcd\uff0c\u6216\u5207\u6362\u5185\u5bb9\u7c7b\u578b\u548c\u8bed\u8a00\u7b5b\u9009\u3002';
    emptyState.querySelector('[data-open-editor]').classList.add('hidden');
  } else {
    emptyState.querySelector('h2').textContent = '\u8fd8\u6ca1\u6709\u5185\u5bb9';
    emptyState.querySelector('p').textContent = '\u4fdd\u5b58\u7b2c\u4e00\u4e2a\u5355\u8bcd\u3001\u77ed\u8bed\u3001\u53e5\u5b50\u6216\u6587\u7ae0\uff0c\u5f00\u59cb\u5efa\u7acb\u81ea\u5df1\u7684\u5b66\u4e60\u4e66\u67b6\u3002';
    emptyState.querySelector('[data-open-editor]').classList.remove('hidden');
  }

  const template = document.querySelector('#entry-template');
  for (const entry of matches) {
    const card = template.content.cloneNode(true);
    card.querySelector('.type-badge').textContent = TYPE_LABELS[entry.type];
    card.querySelector('.language-badge').textContent = LANGUAGE_LABELS[entry.language];
    card.querySelector('.entry-text').textContent = entry.text;

    const translation = card.querySelector('.entry-translation');
    translation.textContent = entry.translation || '\u8fd8\u6ca1\u6709\u4e2d\u6587\u91ca\u4e49';
    translation.classList.toggle('hidden', !entry.translation);

    const note = card.querySelector('.entry-note');
    note.textContent = entry.note;
    note.classList.toggle('hidden', !entry.note);

    const grammar = card.querySelector('.entry-grammar');
    grammar.textContent = entry.partOfSpeech;
    grammar.classList.toggle('hidden', !entry.partOfSpeech);

    const tags = card.querySelector('.entry-tags');
    tags.textContent = entry.tags;
    tags.classList.toggle('hidden', !entry.tags);

    card.querySelector('time').textContent = formatDate(entry.updatedAt || entry.createdAt);
    card.querySelector('.edit-button').addEventListener('click', () => openEditor(entry));
    card.querySelector('.delete-button').addEventListener('click', () => removeEntry(entry));
    list.append(card);
  }
}

function openEditor(entry = null, preset = {}) {
  form.reset();
  fields.id.value = '';
  fields.createdAt.value = '';
  errorMessage.textContent = '';

  if (entry) {
    editingEntryId = entry.id;
    formKicker.textContent = '\u7f16\u8f91\u8bb0\u5f55';
    formTitle.textContent = '\u66f4\u65b0\u8fd9\u6761\u5185\u5bb9';
    for (const [key, field] of Object.entries(fields)) field.value = entry[key] || '';
  } else {
    editingEntryId = '';
    formKicker.textContent = '\u65b0\u5efa\u8bb0\u5f55';
    formTitle.textContent = preset.type
      ? '\u65b0\u5efa' + TYPE_LABELS[preset.type]
      : '\u628a\u597d\u5185\u5bb9\u5b58\u4e0b\u6765';
    fields.type.value = preset.type || 'word';
    fields.language.value = preset.language || (activeLanguage === 'de' ? 'de' : 'en');
  }

  dialog.showModal();
  window.setTimeout(() => fields.text.focus(), 80);
}

function closeEditor() {
  dialog.close();
}

function setEntryTypeMenu(open) {
  entryTypeMenu.classList.toggle('hidden', !open);
  newEntryButton.setAttribute('aria-expanded', String(open));
}

async function refresh() {
  entries = await readEntries();
  render();
}

async function removeEntry(entry) {
  if (!window.confirm('\u5220\u9664\u201c' + entry.text.slice(0, 40) + '\u201d\u5417\uff1f')) return;
  await deleteEntry(entry.id);
  await refresh();
}

function renderWindowPin(pinned) {
  windowPinButton.setAttribute('aria-pressed', String(pinned));
  windowPinLabel.textContent = pinned ? '\u53d6\u6d88\u7f6e\u9876' : '\u7a97\u53e3\u7f6e\u9876';
  windowPinButton.title = pinned
    ? '\u5df2\u7f6e\u9876\uff0c\u70b9\u51fb\u6062\u590d\u666e\u901a\u7a97\u53e3'
    : '\u8ba9\u8bcd\u7b3a\u4fdd\u6301\u5728\u5176\u4ed6\u7a97\u53e3\u4e0a\u65b9';
}

windowPinButton.addEventListener('click', async () => {
  if (windowPinButton.disabled) return;
  windowPinButton.disabled = true;
  try {
    renderWindowPin(await toggleAlwaysOnTop());
  } catch {
    window.alert('\u65e0\u6cd5\u5207\u6362\u7a97\u53e3\u7f6e\u9876\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5\u3002');
  } finally {
    windowPinButton.disabled = false;
  }
});

document.querySelector('#new-word-button').addEventListener('click', () => openEditor(null, { type: 'word' }));
newEntryButton.addEventListener('click', (event) => {
  event.stopPropagation();
  setEntryTypeMenu(entryTypeMenu.classList.contains('hidden'));
});
for (const button of entryTypeMenu.querySelectorAll('[data-new-type]')) {
  button.addEventListener('click', () => {
    setEntryTypeMenu(false);
    openEditor(null, { type: button.dataset.newType });
  });
}
document.addEventListener('click', (event) => {
  if (!event.target.closest('.new-entry-menu')) setEntryTypeMenu(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setEntryTypeMenu(false);
});
document.querySelector('[data-open-editor]').addEventListener('click', () => openEditor(null, { type: 'word' }));
document.querySelector('#close-dialog').addEventListener('click', closeEditor);
document.querySelector('#cancel-button').addEventListener('click', closeEditor);
searchInput.addEventListener('input', render);

for (const button of document.querySelectorAll('.filter')) {
  button.addEventListener('click', () => {
    activeFilter = button.dataset.filter;
    document.querySelectorAll('.filter').forEach((item) => item.classList.toggle('active', item === button));
    render();
  });
}

for (const button of document.querySelectorAll('.language-shelf')) {
  button.addEventListener('click', () => {
    activeLanguage = button.dataset.language;
    document.querySelectorAll('.language-shelf').forEach((item) => item.classList.toggle('active', item === button));
    render();
  });
}

document.querySelector('#translate-button').addEventListener('click', async () => {
  errorMessage.textContent = '';
  const button = document.querySelector('#translate-button');
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = '\u67e5\u8be2\u4e2d\u2026';
  try {
    const result = await translate({
      text: fields.text.value,
      language: fields.language.value
    });
    fields.translation.value = result.translation || '';
    if (result.partOfSpeech) fields.partOfSpeech.value = result.partOfSpeech;
  } catch (error) {
    errorMessage.textContent = error.message || '\u67e5\u8be2\u5931\u8d25\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5\u3002';
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorMessage.textContent = '';
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = '\u4fdd\u5b58\u4e2d\u2026';
  try {
    const payload = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value]));
    payload.saveMode = editingEntryId ? 'update' : 'create';
    if (payload.saveMode === 'create') {
      payload.id = '';
      payload.createdAt = '';
    }
    await saveEntry(payload);
    closeEditor();
    await refresh();
  } catch (error) {
    errorMessage.textContent = error.message || '\u4fdd\u5b58\u5931\u8d25\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5\u3002';
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = '\u4fdd\u5b58\u5230\u4e66\u67b6';
  }
});

getAlwaysOnTop().then(renderWindowPin).catch(() => {
  windowPinButton.title = '\u8bfb\u53d6\u7f6e\u9876\u72b6\u6001\u5931\u8d25\uff0c\u70b9\u51fb\u91cd\u8bd5';
}).finally(() => {
  windowPinButton.disabled = false;
});

refresh().catch((error) => {
  errorMessage.textContent = '\u65e0\u6cd5\u8bfb\u53d6\u672c\u5730\u8bb0\u5f55\uff1a' + error.message;
});
