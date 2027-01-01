#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert');

const ROOT = path.resolve(__dirname, '..');
const BACKGROUND_JS = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
const TEST_DATA = {
  format: 'si-journal-rank',
  schemaVersion: 1,
  dataVersion: 'test-pack',
  recordCount: 5,
  records: {
    EXAMPLE: { sci: 'Q1', sciCats: [{ category: 'MULTIDISCIPLINARY SCIENCES', quartile: 'Q1' }] },
    'EXAMPLE JOURNAL OF IMAGINARY POLICY': {
      ssci: 'Q1',
      ssciCats: [{ category: 'POLITICAL SCIENCE', quartile: 'Q1' }]
    },
    THE: { sci: 'Q1', sciCats: [{ category: 'MULTIDISCIPLINARY SCIENCES', quartile: 'Q1' }] },
    'EXAMPLE NEBULA & MAPS': { sci: 'Q1', sciCats: [{ category: 'ASTRONOMY & ASTROPHYSICS', quartile: 'Q1' }], sciif: '6.4', xr: '1区' },
    'EXAMPLE NEBULA AND MAPS': { esci: 'Q4', sciif: '0.4', xr: '4区' }
  }
};

let listener = null;
const context = {
  browser: {
    runtime: {
      getURL: (p) => 'https://extension.local/' + p,
      onMessage: {
        addListener: (fn) => { listener = fn; }
      }
    }
  },
  fetch: async () => ({ ok: true, status: 200, json: async () => TEST_DATA })
};
vm.createContext(context);
vm.runInContext(BACKGROUND_JS, context, { filename: 'background.js' });

function send(message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('background did not respond')), 1500);
    const kept = listener(message, {}, (value) => {
      clearTimeout(timer);
      resolve(value);
    });
    if (kept !== true) {
      clearTimeout(timer);
      resolve(undefined);
    }
  });
}

(async () => {
  let passed = 0;
  let failed = 0;
  async function test(name, fn) {
    try {
      await fn();
      passed += 1;
      console.log('  PASS  ' + name);
    } catch (error) {
      failed += 1;
      console.log('  FAIL  ' + name + ' — ' + error.message);
    }
  }

  await test('categories lists each subject in the pack once, by rating', async () => {
    const res = await send({ action: 'categories' });
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(res.categories)), {
      jcr: ['ASTRONOMY & ASTROPHYSICS', 'MULTIDISCIPLINARY SCIENCES', 'POLITICAL SCIENCE'], xr: []
    });
  });

  await test('exact lookup returns the record', async () => {
    const result = await send({ action: 'lookup', items: [{ name: 'EXAMPLE', mode: 'exact' }] });
    assert.equal(result.ok, true);
    assert.equal(result.results[0].record.sci, 'Q1');
  });

  await test('THE prefix and normalized punctuation resolve', async () => {
    const result = await send({ action: 'lookup', items: [{ name: 'The: EXAMPLE.', mode: 'exact' }] });
    assert.equal(result.ok, true);
    assert.equal(result.results[0].name, 'The: EXAMPLE.');
    assert.equal(result.results[0].record.sci, 'Q1');
    const the = await send({ action: 'lookup', items: [{ name: 'The', mode: 'exact' }] });
    assert.equal(the.results[0].record.sci, 'Q1');
  });

  await test('venue lookup strips citation suffixes', async () => {
    const result = await send({
      action: 'lookup',
      items: [{ name: 'Example Journal of Imaginary Policy 12 (3), 123-145', mode: 'venue' }]
    });
    assert.equal(result.ok, true);
    assert.equal(result.results[0].record.ssci, 'Q1');
  });

  await test('auto lookup falls back from exact to venue', async () => {
    const result = await send({
      action: 'lookup',
      items: [{ name: 'EXAMPLE 620, 1-2 (2026)', mode: 'auto' }]
    });
    assert.equal(result.ok, true);
    assert.equal(result.results[0].record.sci, 'Q1');
  });

  await test('stats reports count and data version', async () => {
    const result = await send({ action: 'stats' });
    assert.deepEqual(result, { ok: true, count: 5, dataVersion: 'test-pack' });
  });

  await test('ampersand collision prefers the exact & record', async () => {
    const amp = await send({
      action: 'lookup',
      items: [{ name: 'Example Nebula & Maps 12 (3), 1-20', mode: 'venue' }]
    });
    assert.equal(amp.results[0].record.sciif, '6.4');
    const and = await send({
      action: 'lookup',
      items: [{ name: 'Example Nebula and Maps 12 (3), 1-20', mode: 'venue' }]
    });
    assert.equal(and.results[0].record.sciif, '0.4');
  });

  console.log(`\nbackground.js: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})();
