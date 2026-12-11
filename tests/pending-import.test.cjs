const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { test } = require('node:test');

async function fixture(t, fileSystem = fs) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cijian-import-test-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith('cijian-import-test-'));
    await fs.rm(root, { recursive: true, force: true });
  });
  const profile = path.join(root, 'profile');
  await fs.mkdir(profile);
  const dataPath = path.join(profile, 'lingua-shelf-data.json');
  const pendingPath = path.join(root, 'cijian-import.pending.json');
  const original = {
    entries: [
      { id: 'original-en', language: 'en', type: 'word', text: 'gratify', note: 'Keep my original note', createdAt: '2026-08-29T00:00:00.000Z' },
      { id: 'original-de', language: 'de', type: 'word', text: 'die Adresse', partOfSpeech: 'n. 名词 · 阴性', translation: 'My own definition' }
    ]
  };
  const originalRaw = JSON.stringify(original, null, 2) + '\n';
  await fs.writeFile(dataPath, originalRaw, 'utf8');
  const context = {
    require: (name) => name === 'electron' ? {
      app: { requestSingleInstanceLock: () => false, quit() {}, getPath: (key) => key === 'exe' ? path.join(root, 'Cijian.exe') : profile },
      BrowserWindow: {}, ipcMain: {}, shell: {}
    } : name === 'node:fs/promises' ? fileSystem : require(name),
    __dirname: path.join(__dirname, '..', 'src'),
    process, console
  };
  vm.runInNewContext(await fs.readFile(path.join(context.__dirname, 'main.js'), 'utf8'), context);
  return { root, profile, dataPath, pendingPath, original, originalRaw, context };
}

test('no pending batch leaves saved data untouched', async (t) => {
  const f = await fixture(t);
  assert.equal(await f.context.importPendingEntries(), null);
  assert.equal(await fs.readFile(f.dataPath, 'utf8'), f.originalRaw);
});

test('batch import preserves originals, backs up, deduplicates, and is consumed exactly once', async (t) => {
  const f = await fixture(t);
  const name = { type: 'word', language: 'de', text: 'Name', partOfSpeech: 'n. 名词 · 阳性 der', translation: '名字', note: 'Mein Name ist Nina.\n我的名字是妮娜。\n复数：die Namen' };
  await fs.writeFile(f.pendingPath, JSON.stringify({ batchId: 'test-batch', entries: [
    { type: 'word', language: 'de', text: 'Adresse', partOfSpeech: 'n. 名词 · 阴性 die', translation: 'Do not overwrite' },
    name, name
  ] }), 'utf8');
  const receipt = await f.context.importPendingEntries();
  assert.equal(receipt.before, 2);
  assert.equal(receipt.added, 1);
  assert.equal(receipt.skipped, 2);
  assert.equal(receipt.total, 3);
  assert.equal(receipt.originalEntriesPreserved, true);
  assert.equal(receipt.allIncomingEntriesPresent, true);
  assert.equal(await fs.readFile(receipt.backupPath, 'utf8'), f.originalRaw);
  const saved = JSON.parse(await fs.readFile(f.dataPath, 'utf8'));
  assert.deepEqual(saved.entries.slice(1), f.original.entries);
  assert.equal(saved.entries[0].partOfSpeech, name.partOfSpeech);
  assert.equal(saved.entries[0].note, name.note);
  assert.ok(saved.entries[0].id);
  await assert.rejects(fs.access(f.pendingPath), { code: 'ENOENT' });
  const archiveNames = await fs.readdir(f.root);
  assert.equal(archiveNames.filter(name => name.endsWith('.receipt.json')).length, 1);
  assert.equal(archiveNames.filter(name => name.endsWith('.completed.json')).length, 1);
  // A later deletion must not resurrect imported records on restart.
  await fs.writeFile(f.dataPath, f.originalRaw, 'utf8');
  assert.equal(await f.context.importPendingEntries(), null);
  assert.equal(await fs.readFile(f.dataPath, 'utf8'), f.originalRaw);
});

test('an invalid row rejects the whole batch before a partial write', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(f.pendingPath, JSON.stringify({ entries: [
    { type: 'word', language: 'de', text: 'Name' },
    { type: 'word', language: 'de', text: '  ' }
  ] }), 'utf8');
  await assert.rejects(f.context.importPendingEntries());
  assert.equal(await fs.readFile(f.dataPath, 'utf8'), f.originalRaw);
  assert.deepEqual(await fs.readdir(f.profile), ['lingua-shelf-data.json']);
  await fs.access(f.pendingPath);
});

test('backup failure prevents data changes and retains the pending batch', async (t) => {
  const f = await fixture(t, { ...fs, copyFile: async () => { throw Object.assign(new Error('Backup not writable'), { code: 'EACCES' }); } });
  await fs.writeFile(f.pendingPath, JSON.stringify({ entries: [{ type: 'word', language: 'de', text: 'Name' }] }), 'utf8');
  await assert.rejects(f.context.importPendingEntries(), /Backup not writable/);
  assert.equal(await fs.readFile(f.dataPath, 'utf8'), f.originalRaw);
  await fs.access(f.pendingPath);
});

test('German noun and verb case stays distinct; equivalent articles and Unicode deduplicate', async (t) => {
  const f = await fixture(t);
  const key = (text, partOfSpeech = 'n.') => f.context.entryIdentity({ text, partOfSpeech, language: 'de', type: 'word' });
  assert.notEqual(key('Essen'), key('essen', 'v.'));
  assert.equal(key('der Name'), key('Name'));
  assert.equal(key('die Küche'), key('Ku\u0308che'));
  assert.notEqual(key('Deutsch'), key('deutsch', 'adj.'));
});
