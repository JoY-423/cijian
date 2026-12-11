const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { randomUUID } = require('node:crypto');
const { constants: fsConstants } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');

const DEFAULT_DATA = { entries: [] };
const MAX_TRANSLATION_LENGTH = 2000;
const BUNDLED_IMPORT_PATH = path.join(__dirname, 'import-words-v104.json');
let mutationQueue = Promise.resolve();

const PART_OF_SPEECH_LABELS = {
  noun: 'n. \u540d\u8bcd',
  substantive: 'n. \u540d\u8bcd',
  substantiv: 'n. \u540d\u8bcd',
  verb: 'v. \u52a8\u8bcd',
  adjective: 'adj. \u5f62\u5bb9\u8bcd',
  adjektiv: 'adj. \u5f62\u5bb9\u8bcd',
  adverb: 'adv. \u526f\u8bcd',
  pronoun: 'pron. \u4ee3\u8bcd',
  pronomen: 'pron. \u4ee3\u8bcd',
  preposition: 'prep. \u4ecb\u8bcd',
  präposition: 'prep. \u4ecb\u8bcd',
  conjunction: 'conj. \u8fde\u8bcd',
  konjunktion: 'conj. \u8fde\u8bcd',
  interjection: 'int. \u611f\u53f9\u8bcd',
  interjektion: 'int. \u611f\u53f9\u8bcd',
  determiner: 'det. \u9650\u5b9a\u8bcd',
  article: 'art. \u51a0\u8bcd',
  numeral: 'num. \u6570\u8bcd',
  particle: '\u5c0f\u54c1\u8bcd',
  prefix: '\u524d\u7f00',
  suffix: '\u540e\u7f00',
  abbreviation: '\u7f29\u5199'
};

function dataFilePath() {
  return path.join(app.getPath('userData'), 'lingua-shelf-data.json');
}

function normaliseData(data) {
  if (!data || !Array.isArray(data.entries)) return { entries: [] };

  const knownIds = new Set();
  return {
    entries: data.entries.map((raw) => {
      const entry = raw && typeof raw === 'object' ? { ...raw } : {};
      const id = typeof entry.id === 'string' ? entry.id.trim() : '';
      entry.id = id && !knownIds.has(id) ? id : randomUUID();
      knownIds.add(entry.id);
      return entry;
    })
  };
}

async function readData() {
  try {
    const raw = await fs.readFile(dataFilePath(), 'utf8');
    return normaliseData(JSON.parse(raw));
  } catch (error) {
    if (error.code === 'ENOENT') return DEFAULT_DATA;
    throw error;
  }
}

async function writeData(data) {
  const filePath = dataFilePath();
  const temporaryPath = filePath + '.' + process.pid + '.' + Date.now() + '.tmp';
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(temporaryPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(temporaryPath, filePath);
}

function mutateData(mutator) {
  const operation = mutationQueue.then(async () => {
    const data = await readData();
    const result = await mutator(data);
    await writeData(data);
    return result;
  });
  mutationQueue = operation.catch(() => undefined);
  return operation;
}

function entryIdentity(entry) {
  const type = ['word', 'phrase', 'sentence', 'article'].includes(entry?.type) ? entry.type : 'word';
  const language = entry?.language === 'de' ? 'de' : 'en';
  let text = String(entry?.text || '').trim().normalize('NFC');
  if (language === 'en') text = text.toLocaleLowerCase('en-US');
  if (language === 'de' && type === 'word' && /(^n\.|名词|Substantiv|Nomen)/i.test(String(entry?.partOfSpeech || ''))) {
    text = text.replace(/^(der|die|das)\s+/i, '');
  }
  return [type, language, text].join('\u0000');
}

async function importBundledEntries() {
  let payload;
  try {
    payload = JSON.parse(await fs.readFile(BUNDLED_IMPORT_PATH, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return 0;
    throw error;
  }

  const incomingEntries = Array.isArray(payload?.entries) ? payload.entries : [];
  if (!incomingEntries.length) return 0;

  return mutateData((data) => {
    const knownEntries = new Set(data.entries.map(entryIdentity));
    const additions = [];

    for (const incoming of incomingEntries) {
      const identity = entryIdentity(incoming);
      if (!String(incoming?.text || '').trim() || knownEntries.has(identity)) continue;

      additions.push(cleanEntry(incoming, { createdAt: incoming.createdAt }));
      knownEntries.add(identity);
    }

    data.entries.unshift(...additions);
    return additions.length;
  });
}

async function importPendingEntries() {
  const pendingPath = path.join(path.dirname(app.getPath('exe')), 'cijian-import.pending.json');
  let payload;
  try {
    payload = JSON.parse(await fs.readFile(pendingPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!Array.isArray(payload?.entries) || !payload.entries.length) throw new Error('Import entries must be a non-empty array');
  // Validate the entire batch before changing any saved records.
  const incomingEntries = payload.entries.map((entry) => cleanEntry(entry));
  const importId = randomUUID();
  const result = await mutateData(async (data) => {
    const originalEntries = JSON.stringify(data.entries);
    const before = data.entries.length;
    const knownEntries = new Set(data.entries.map(entryIdentity));
    const additions = incomingEntries.filter((entry) => {
      const identity = entryIdentity(entry);
      if (knownEntries.has(identity)) return false;
      knownEntries.add(identity);
      return true;
    });
    const backupPath = path.join(app.getPath('userData'), 'lingua-shelf-data.before-import-' + importId + '.json');
    await fs.mkdir(path.dirname(backupPath), { recursive: true });
    try {
      await fs.copyFile(dataFilePath(), backupPath, fsConstants.COPYFILE_EXCL);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await fs.writeFile(backupPath, JSON.stringify(data, null, 2), { encoding: 'utf8', flag: 'wx' });
    }
    data.entries.unshift(...additions);
    return { before, originalEntries, added: additions.length, skipped: incomingEntries.length - additions.length, backupPath };
  });
  const saved = await readData();
  const savedIdentities = new Set(saved.entries.map(entryIdentity));
  if (JSON.stringify(saved.entries.slice(result.added)) !== result.originalEntries || !incomingEntries.every((entry) => savedIdentities.has(entryIdentity(entry)))) {
    throw new Error('Import verification failed; the original data backup has been preserved');
  }
  const receipt = {
    batchId: String(payload.batchId || ''), importedAt: new Date().toISOString(),
    dataPath: dataFilePath(), backupPath: result.backupPath,
    before: result.before, added: result.added, skipped: result.skipped, total: saved.entries.length,
    originalEntriesPreserved: true, allIncomingEntriesPresent: true,
    germanWords: saved.entries.filter((entry) => entry.language === 'de' && entry.type === 'word').length,
    germanPhrases: saved.entries.filter((entry) => entry.language === 'de' && entry.type === 'phrase').length
  };
  const completedPath = pendingPath.replace('.pending.json', '.' + importId + '.completed.json');
  const receiptPath = pendingPath.replace('.pending.json', '.' + importId + '.receipt.json');
  await fs.writeFile(receiptPath, JSON.stringify(receipt, null, 2), { encoding: 'utf8', flag: 'wx' });
  // Consume the batch so deleting a word later does not import it again.
  await fs.rename(pendingPath, completedPath);
  return receipt;
}

function cleanEntry(input, { id, createdAt } = {}) {
  const text = String(input.text || '').trim();
  if (!text) throw new Error('\u8bf7\u5148\u586b\u5199\u8981\u4fdd\u5b58\u7684\u5185\u5bb9\u3002');

  return {
    id: id || randomUUID(),
    type: ['word', 'phrase', 'sentence', 'article'].includes(input.type) ? input.type : 'word',
    language: input.language === 'de' ? 'de' : 'en',
    text,
    translation: String(input.translation || '').trim(),
    partOfSpeech: String(input.partOfSpeech || '').trim(),
    note: String(input.note || '').trim(),
    tags: String(input.tags || '').trim(),
    createdAt: createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function isSingleWord(text) {
  return /^[\p{L}][\p{L}\p{M}'’.-]*$/u.test(text);
}

function decodeHtmlEntities(value) {
  return String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function formatPartOfSpeech(parts) {
  const labels = [];
  for (const part of parts) {
    const value = String(part || '').trim();
    if (!value) continue;
    const label = PART_OF_SPEECH_LABELS[value.toLocaleLowerCase('en-US')] || value;
    if (!labels.includes(label)) labels.push(label);
  }
  return labels.slice(0, 3).join(' · ');
}

async function lookupPartOfSpeech(text, language) {
  try {
    const source = language === 'de' ? 'de' : 'en';
    const url = 'https://api.dictionaryapi.dev/api/v2/entries/' + source + '/' + encodeURIComponent(text);
    const result = await fetchJson(url);
    const parts = Array.isArray(result)
      ? result.flatMap((entry) => Array.isArray(entry.meanings) ? entry.meanings.map((meaning) => meaning.partOfSpeech) : [])
      : [];
    return formatPartOfSpeech(parts);
  } catch {
    return '';
  }
}

async function translateWithGoogle(text, source) {
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', source);
  url.searchParams.set('tl', 'zh-CN');
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', text);
  const result = await fetchJson(url);
  const translated = Array.isArray(result?.[0])
    ? result[0].map((segment) => segment?.[0]).filter(Boolean).join('')
    : '';
  if (!translated) throw new Error('No translation returned');
  return decodeHtmlEntities(translated);
}

async function translateWithMyMemory(text, source) {
  const url = new URL('https://api.mymemory.translated.net/get');
  url.searchParams.set('q', text);
  url.searchParams.set('langpair', source + '|zh-CN');
  url.searchParams.set('mt', '1');
  const result = await fetchJson(url);
  const exactMatch = (result?.matches || [])
    .filter((match) => String(match.segment || '').trim().toLocaleLowerCase() === text.toLocaleLowerCase())
    .sort((a, b) => Number(b.match || 0) - Number(a.match || 0))
    .find((match) => match.translation);
  const translated = exactMatch?.translation || result?.responseData?.translatedText;
  if (!translated) throw new Error('No translation returned');
  return decodeHtmlEntities(translated);
}

async function translateContent(text, language) {
  const source = language === 'de' ? 'de' : 'en';
  try {
    return await translateWithGoogle(text, source);
  } catch {
    try {
      return await translateWithMyMemory(text, source);
    } catch {
      throw new Error('\u7ffb\u8bd1\u670d\u52a1\u6682\u65f6\u65e0\u6cd5\u8fde\u63a5\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5\u6216\u624b\u52a8\u586b\u5199\u91ca\u4e49\u3002');
    }
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 980,
    minHeight: 660,
    backgroundColor: '#f8f7f2',
    title: '\u8bcd\u7b3a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  window.loadFile(path.join(__dirname, 'index.html'));
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      await importBundledEntries();
    } catch (error) {
      console.error('Bundled entry import failed:', error);
    }

    try {
      await importPendingEntries();
    } catch (error) {
      console.error('Pending entry import failed:', error);
    }

    ipcMain.handle('entries:read', async () => (await readData()).entries);

    ipcMain.handle('entries:save', async (_event, input = {}) => mutateData((data) => {
      const requestedId = String(input.id || '').trim();
      const existingIndex = input.saveMode === 'update'
        ? data.entries.findIndex((item) => item.id === requestedId)
        : -1;
      const existing = existingIndex >= 0 ? data.entries[existingIndex] : null;
      const entry = cleanEntry(input, {
        id: existing?.id,
        createdAt: existing?.createdAt
      });

      if (existingIndex >= 0) data.entries[existingIndex] = entry;
      else data.entries.unshift(entry);
      return entry;
    }));

    ipcMain.handle('entries:delete', async (_event, id) => mutateData((data) => {
      data.entries = data.entries.filter((entry) => entry.id !== id);
      return true;
    }));

    ipcMain.handle('translate', async (_event, { text, language }) => {
      const content = String(text || '').trim();
      if (!content) throw new Error('\u8bf7\u5148\u8f93\u5165\u8981\u67e5\u8be2\u6216\u7ffb\u8bd1\u7684\u5185\u5bb9\u3002');
      if (content.length > MAX_TRANSLATION_LENGTH) {
        throw new Error('\u4e00\u6b21\u6700\u591a\u81ea\u52a8\u7ffb\u8bd1 ' + MAX_TRANSLATION_LENGTH.toLocaleString() + ' \u4e2a\u5b57\u7b26\u3002\u8f83\u957f\u7684\u6587\u7ae0\u4ecd\u53ef\u4ee5\u4fdd\u5b58\u539f\u6587\uff0c\u8bf7\u5206\u6bb5\u7ffb\u8bd1\u3002');
      }

      const wordLookup = isSingleWord(content);
      const [translation, partOfSpeech] = await Promise.all([
        translateContent(content, language),
        wordLookup ? lookupPartOfSpeech(content, language) : Promise.resolve('')
      ]);
      return { translation, partOfSpeech };
    });

    ipcMain.handle('open:privacy', () => shell.openExternal('https://mymemory.translated.net/doc/spec.php'));

    ipcMain.handle('window:get-always-on-top', (event) => {
      const window = BrowserWindow.fromWebContents(event.sender);
      if (!window || window.isDestroyed()) throw new Error('Window is unavailable');
      return window.isAlwaysOnTop();
    });

    ipcMain.handle('window:toggle-always-on-top', (event) => {
      const window = BrowserWindow.fromWebContents(event.sender);
      if (!window || window.isDestroyed()) throw new Error('Window is unavailable');
      window.setAlwaysOnTop(!window.isAlwaysOnTop());
      return window.isAlwaysOnTop();
    });

    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
