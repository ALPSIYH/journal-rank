'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const load = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const demoText = load('data/demo.json');
const demo = JSON.parse(demoText);
const safariData = 'safari/SIJournalRank/SIJournalRank Extension/Resources/data/demo.json';

function createWorker(custom) {
  let listener;
  const requests = [];
  const runtime = {
    getURL: (file) => file,
    onMessage: { addListener: (fn) => { listener = fn; } }
  };
  const fetch = async (file) => {
    requests.push(file);
    if (file === 'data/demo.json') return { status: 200, json: async () => demo };
    assert.equal(file, 'data/rank-data.json');
    return custom();
  };
  vm.runInNewContext(load('background.js'), { browser: { runtime }, fetch });
  function send(message) {
    return new Promise((resolve) => {
      assert.equal(listener(message, {}, resolve), true);
    });
  }
  return { send, requests };
}

test('Chrome and Safari ship the same fictional title and abbreviation', () => {
  assert.equal(load(safariData), demoText);
  assert.equal(demo.format, 'si-journal-rank');
  assert.equal(demo.schemaVersion, 1);
  assert.equal(demo.dataVersion, 'demo');
  assert.equal(demo.recordCount, Object.keys(demo.records).length);
  assert.equal(demo.recordCount, 2);
  assert.deepEqual(demo.records['J CERUL MAPS'], demo.records['JOURNAL OF CERULEAN MAPS']);
});

for (const [kind, missing] of [
  ['network error', () => { throw new TypeError('missing'); }],
  ['404', () => ({ status: 404, ok: false })]
]) {
  test('absent custom file uses clearly identified demo on ' + kind, async () => {
    const worker = createWorker(missing);
    const stats = await worker.send({ action: 'stats' });
    assert.equal(stats.dataVersion, 'demo');
    assert.equal(stats.count, 2);
    const response = await worker.send({ action: 'lookup', items: [{ name: 'J Cerul Maps' }] });
    assert.equal(response.results[0].record.sci, 'Q2');
    const partial = await worker.send({ action: 'lookup', items: [{ name: 'Journal of' }] });
    assert.equal(partial.results[0].record, null);
    assert.deepEqual(worker.requests, ['data/rank-data.json', 'data/demo.json']);
  });
}

test('a local pack takes priority over demo data', async () => {
  const worker = createWorker(() => ({ status: 200, json: async () => ({...demo, dataVersion: 'custom'}) }));
  const stats = await worker.send({action:'stats'});
  assert.equal(stats.dataVersion, 'custom');
  assert.deepEqual(worker.requests, ['data/rank-data.json']);
});

test('malformed data never silently turns into demo data', async () => {
  const worker = createWorker(() => ({ status: 200, json: async () => JSON.parse('{') }));
  const stats = await worker.send({action:'stats'});
  assert.equal(stats.ok, false);
  assert.deepEqual(worker.requests, ['data/rank-data.json']);
});

test('no public web resource or network permission for local data', () => {
  const manifest = JSON.parse(load('manifest.json'));
  assert.equal(manifest.web_accessible_resources, undefined);
  assert.equal(manifest.host_permissions, undefined);
});
