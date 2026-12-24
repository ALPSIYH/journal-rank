#!/usr/bin/env node
'use strict';

/* =========================================================================
 * SI Journal Rank — content-style regression tests
 *
 * Dependency-light CDP harness — Node built-ins ONLY (child_process, http,
 * fs, os, path) plus Node's global WebSocket. It drives the installed
 * headless Chrome over the DevTools Protocol:
 *
 *   1. spawn Chrome --headless=new --disable-gpu with a unique
 *      --remote-debugging-port (9400-9800), a unique temp --user-data-dir,
 *      and the hostile publisher fixture
 *   2. poll http://127.0.0.1:PORT/json/list for <= 20s until the page target
 *      appears
 *   3. connect with Node's global WebSocket, enable Runtime, evaluate a
 *      browser expression that returns the fixture's computed styles and
 *      bounding rects by value
 *   4. try/finally: close the WebSocket, SIGKILL Chrome, remove the temp
 *      profile
 *
 * Every polling path and CDP request carries an explicit timeout so the
 * test can never hang (the previous --dump-dom approach hangs on this host).
 *
 * Run:  node tests/content-style.test.js
 *
 * The fixture (tests/fixtures/style-hostile.html) links content.css FIRST,
 * then applies hostile publisher CSS AFTER it with !important rules on
 * plain span / [role=button] (font-size ~24px, padding ~20px, block-level,
 * gray, square). That is the class of CSS that previously blew the Wiley
 * .ljr-more control up to ~90px tall. Every extension-critical declaration
 * in content.css must be scoped under .ljr-badges or .ljr-pop and
 * !important to win.
 * ========================================================================= */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const CSS_FILE = path.join(ROOT, 'content.css');
const FIXTURE = path.join(__dirname, 'fixtures', 'style-hostile.html');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass: !!pass, detail: detail || '' });
}
function between(v, lo, hi) { return typeof v === 'number' && v >= lo && v <= hi; }
function px(v) { return parseFloat(v); }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/* --------------------------------------------------------------------------
 * Bounded async helpers — every path below is timeout-guarded
 * ------------------------------------------------------------------------ */

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('TIMEOUT after ' + ms + 'ms — ' + label)),
      ms
    );
    Promise.resolve(promise).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

function fetchJson(url, ms) {
  return withTimeout(
    new Promise((resolve, reject) => {
      const req = http.get(url, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { body += c; });
        res.on('end', () => {
          try { resolve(JSON.parse(body)); }
          catch (e) { reject(new Error('bad JSON from ' + url + ': ' + e.message)); }
        });
      });
      req.on('error', reject);
    }),
    ms,
    'GET ' + url
  );
}

async function waitForTarget(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const list = await fetchJson('http://127.0.0.1:' + port + '/json/list', 1500);
      const page = (list || []).find(
        (t) => t.type === 'page' && t.url && t.url.indexOf('style-hostile.html') !== -1
      );
      if (page) return page;
    } catch (e) { lastErr = e; }
    await sleep(200);
  }
  throw new Error(
    'Chrome page target did not appear within ' + timeoutMs + 'ms on port ' + port +
    (lastErr ? ' — last poll error: ' + lastErr.message : '')
  );
}

class CdpClient {
  static async connect(wsUrl, timeoutMs) {
    const ws = new WebSocket(wsUrl);
    await withTimeout(
      new Promise((resolve, reject) => {
        ws.addEventListener('open', () => resolve(), { once: true });
        ws.addEventListener('error', (ev) => reject(
          new Error('WebSocket error: ' + (ev && ev.message ? ev.message : 'unknown'))
        ), { once: true });
      }),
      timeoutMs,
      'WebSocket connect ' + wsUrl
    );
    const client = new CdpClient(ws);
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(String(ev.data)); } catch { return; }
      if (msg.id && client.pending.has(msg.id)) {
        const p = client.pending.get(msg.id);
        client.pending.delete(msg.id);
        if (msg.error) p.reject(new Error('CDP ' + (msg.error.code || 'error') + ': ' + msg.error.message));
        else p.resolve(msg.result);
      }
    });
    return client;
  }
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
  }
  send(method, params) {
    const id = ++this.nextId;
    return withTimeout(
      new Promise((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      }),
      10000,
      'CDP ' + method
    );
  }
  close() { try { this.ws.close(); } catch (e) { /* ignore */ } }
}

async function measureViaChrome() {
  for (const f of [CSS_FILE, FIXTURE]) {
    if (!fs.existsSync(f)) throw new Error('missing file: ' + f);
  }
  if (!fs.existsSync(CHROME)) {
    throw new Error('Chrome not found at ' + CHROME + ' (set CHROME_PATH to override)');
  }
  const port = 9400 + Math.floor(Math.random() * 401); // 9400-9800
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ljr-style-'));
  let chrome = null;
  let ws = null;
  try {
    chrome = spawn(CHROME, [
      '--headless=new',
      '--disable-gpu',
      '--remote-debugging-port=' + port,
      '--user-data-dir=' + profile,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1280,900',
      'file://' + FIXTURE
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    chrome.stderr.on('data', (d) => {
      stderr += String(d);
      if (stderr.length > 2000) stderr = stderr.slice(-2000);
    });
    await new Promise((resolve, reject) => {
      chrome.once('error', reject);
      chrome.once('spawn', resolve);
    });

    const target = await withTimeout(waitForTarget(port, 20000), 22000, 'wait for Chrome page target');
    ws = await CdpClient.connect(target.webSocketDebuggerUrl, 10000);
    await withTimeout(ws.send('Runtime.enable'), 12000, 'Runtime.enable');

    const expr = [
      '(function () {',
      '  var pre = document.getElementById("result");',
      '  if (!pre) return { error: "no #result element" };',
      '  var raw = (pre.textContent || "").trim();',
      '  if (!raw) return { error: "#result empty — fixture measurement script did not run" };',
      '  return JSON.parse(atob(raw));',
      '})()'
    ].join('\n');

    let value = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const r = await withTimeout(
          ws.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }),
          12000,
          'Runtime.evaluate'
        );
        if (r.exceptionDetails) {
          const ed = r.exceptionDetails;
          lastErr = new Error('evaluate failed: ' +
            (ed.exception ? ed.exception.description || ed.exception.value : ed.text));
        } else {
          value = r.result && r.result.value;
          if (value && !value.error) return value;
          lastErr = new Error('fixture returned: ' + JSON.stringify(value));
        }
      } catch (e) { lastErr = e; }
      await sleep(250);
    }
    throw new Error('could not read measurements from fixture — ' +
      (lastErr ? lastErr.message : 'unknown') + (stderr ? ' | chrome stderr: ' + stderr : ''));
  } finally {
    if (ws) ws.close();
    if (chrome && chrome.pid) {
      try { chrome.kill('SIGKILL'); } catch (e) { /* ignore */ }
      await Promise.race([new Promise((res) => chrome.once('exit', res)), sleep(1000)]);
    }
    fs.rmSync(profile, { recursive: true, force: true }); // always clean the temp profile
  }
}

/* --------------------------------------------------------------------------
 * Assertions — one quiet line of text, isolated from publisher CSS
 * ------------------------------------------------------------------------ */

const CLEAR = 'rgba(0, 0, 0, 0)';
const ACCENT = 'rgb(154, 52, 18)';
const TEXT = 'rgb(95, 99, 104)';
const STRONG = 'rgb(60, 64, 67)';

function runAssertions(d) {
  const { meta, badge, value, lowValue, more, detail, group, row, cat, q, title, publisher } = d;
  const show = (o, ...keys) => (o ? keys.map((k) => k + '=' + o[k]).join(' ') : 'n/a');
  const bare = (o) => o && o.backgroundColor === CLEAR && o.paddingLeft === 0 && o.paddingTop === 0 && o.borderTopWidth === 0;

  check('Line flows inline inside the metadata and keeps clear of what follows',
    meta && meta.display === 'inline' && meta.marginLeft === 0 && meta.marginRight === 8,
    show(meta, 'display', 'marginLeft', 'marginRight'));
  check('Line stays one text line high', meta && meta.height <= 20, show(meta, 'height'));
  for (const [name, o] of [['Holder', meta], ['Item', badge], ['Value', value], ['Control', more]]) {
    check(name + ' has no fill, padding or border', bare(o), show(o, 'backgroundColor', 'paddingLeft', 'borderTopWidth'));
    check(name + ' keeps the 12px text size', o && o.fontSize === 12, show(o, 'fontSize'));
  }
  check('Items never wrap internally', badge && badge.display === 'inline' && badge.whiteSpace === 'nowrap',
    show(badge, 'display', 'whiteSpace'));
  check('Labels are neutral grey', badge && badge.color === TEXT, show(badge, 'color'));
  check('Q1 is the only accent', value && value.color === ACCENT && value.fontWeight === '600', show(value, 'color', 'fontWeight'));
  check('Q3 stays plain', lowValue && lowValue.color === TEXT && lowValue.fontWeight === '400',
    show(lowValue, 'color', 'fontWeight'));
  check('Control is inline, clickable and not button-like',
    more && more.display === 'inline' && more.cursor === 'pointer' && more.appearance === 'none',
    show(more, 'display', 'cursor', 'appearance'));

  check('Publisher row is a block with no left offset',
    publisher && publisher.display === 'block' && publisher.marginLeft === 0 && publisher.marginTop === 6,
    show(publisher, 'display', 'marginLeft', 'marginTop'));
  check('Publisher row stays one text line high', publisher && publisher.height <= 22, show(publisher, 'height'));

  check('Details float above the page', detail && detail.position === 'absolute' && detail.width <= 340,
    show(detail, 'position', 'width'));
  check('Details card is white with compact text',
    detail && detail.backgroundColor === 'rgb(255, 255, 255)' && detail.fontSize === 12, show(detail, 'backgroundColor', 'fontSize'));
  for (const [name, o] of [['group', group], ['row', row], ['category', cat], ['quartile', q], ['title', title]]) {
    check('Details ' + name + ' rejects publisher span rules', bare(o) && o.fontSize <= 12 && o.boxSizing === 'border-box',
      show(o, 'backgroundColor', 'paddingLeft', 'fontSize', 'boxSizing'));
  }
  check('Details row lays out category and quartile side by side', row && row.display === 'flex' && row.height <= 22,
    show(row, 'display', 'height'));
  check('Details colours: category dark, Q1 accent, title grey',
    cat && q && title && cat.color === STRONG && q.color === ACCENT && title.color === TEXT,
    [cat, q, title].map((o) => o && o.color).join(' / '));

  const cssText = fs.readFileSync(CSS_FILE, 'utf8');
  const start = cssText.indexOf('.ljr-more:focus-visible');
  const block = start >= 0 ? cssText.slice(start, cssText.indexOf('}', start)) : '';
  check('Keyboard focus outline is kept', block.includes('outline') && block.includes('!important'));
}

/* --------------------------------------------------------------------------
 * Report
 * ------------------------------------------------------------------------ */

async function main() {
  console.log('# SI Journal Rank — content-style regression (CDP headless Chrome)');
  console.log('# chrome: ' + CHROME);
  console.log('# fixture: tests/fixtures/style-hostile.html');
  console.log('');
  let d;
  try {
    d = await withTimeout(measureViaChrome(), 40000, 'overall Chrome measurement run');
  } catch (err) {
    console.error('HARNESS ERROR: ' + err.message);
    console.error('(BLOCKED — CDP could not start; content.css was NOT modified)');
    process.exitCode = 2;
    return;
  }
  console.log('MEASURED ' + JSON.stringify(d));
  console.log('');

  runAssertions(d);

  results.forEach((r, i) => {
    const num = String(i + 1).padStart(2, ' ');
    if (r.pass) {
      console.log('  PASS  ' + num + '. ' + r.name);
    } else {
      console.log('  FAIL  ' + num + '. ' + r.name);
      console.log('        ' + r.detail);
    }
  });
  console.log('');
  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  console.log('RESULT: ' + passed + ' passed, ' + failed + ' failed');
  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((err) => {
  console.error('HARNESS ERROR: ' + (err && err.message ? err.message : err));
  process.exitCode = 2;
});
