// 性能基准：测量待机与整局对战（含连击 / 必杀 / K.O.）期间的 rAF 帧间隔
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const BASE = process.env.WORD_DUEL_URL || 'http://127.0.0.1:8765/index.html';
const BROWSER = process.env.BROWSER_PATH || [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
].find((p) => fs.existsSync(p));
const TEST_BANK = [
  { word: 'alpha', meaning: '甲', phonetic: '/ˈælfə/', pos: 'n.' },
  { word: 'bravo', meaning: '乙', phonetic: '/ˈbrɑːvəʊ/', pos: 'n.' },
  { word: 'charlie', meaning: '丙', phonetic: '/ˈtʃɑːli/', pos: 'n.' },
  { word: 'delta', meaning: '丁', phonetic: '/ˈdeltə/', pos: 'n.' },
  { word: 'echo', meaning: '戊', phonetic: '/ˈekəʊ/', pos: 'n.' },
  { word: 'foxtrot', meaning: '己', phonetic: '/ˈfɒkstrɒt/', pos: 'n.' }
];

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
    s.on('error', reject);
  });
}
async function waitJson(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {}
    await delay(150);
  }
  throw new Error('timeout ' + url);
}

class CDP {
  constructor(url) { this.url = url; this.id = 1; this.pending = new Map(); this.handlers = new Map(); }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
      this.ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: ok, reject: bad } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          msg.error ? bad(new Error(msg.error.message)) : ok(msg.result);
        } else if (msg.method && this.handlers.has(msg.method)) {
          this.handlers.get(msg.method).forEach((h) => h(msg.params));
        }
      });
    });
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-perf-'));
const port = await getFreePort();
const browser = spawn(BROWSER, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync',
  '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--window-size=1440,900', 'about:blank'
], { stdio: 'ignore' });

let cdp;
try {
  await waitJson(`http://127.0.0.1:${port}/json/version`, 20000);
  const targets = await waitJson(`http://127.0.0.1:${port}/json/list`, 5000);
  const page = targets.find((t) => t.type === 'page');
  cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  const evalJs = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  const loaded = new Promise((resolve) => cdp.handlers.set('Page.loadEventFired', [resolve]));
  await cdp.send('Page.navigate', { url: BASE });
  await loaded;
  await evalJs(`localStorage.setItem('wordduel.bank.v1', ${JSON.stringify(JSON.stringify({
    entries: TEST_BANK, label: '性能测试词库', source: { type: 'custom' }
  }))}); localStorage.setItem('wordduel.sound.v1', 'off'); true`);
  const reloaded = new Promise((resolve) => cdp.handlers.set('Page.loadEventFired', [resolve]));
  await cdp.send('Page.reload', { ignoreCache: true });
  await reloaded;
  await delay(300);

  const startSampler = `(() => {
    window.__perf = { deltas: [], last: 0, on: true };
    const loop = (now) => {
      if (!window.__perf.on) return;
      if (window.__perf.last) window.__perf.deltas.push(now - window.__perf.last);
      window.__perf.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return true;
  })()`;
  const stats = async (label) => {
    const out = await evalJs(`(() => {
      window.__perf.on = false;
      const d = window.__perf.deltas.slice().sort((a, b) => a - b);
      const n = d.length;
      const sum = d.reduce((a, b) => a + b, 0);
      const avg = n ? sum / n : 0;
      const p95 = n ? d[Math.min(n - 1, Math.floor(n * 0.95))] : 0;
      const max = n ? d[n - 1] : 0;
      const jank = d.filter((x) => x > 34).length;
      const jankHard = d.filter((x) => x > 60).length;
      return { frames: n, avgMs: +avg.toFixed(1), p95Ms: +p95.toFixed(1), maxMs: +max.toFixed(1), jank, jankHard };
    })()`);
    console.log(label.padEnd(12), JSON.stringify(out));
    return out;
  };

  // 1) 待机 2.5s
  await evalJs(startSampler);
  await delay(2500);
  await stats('idle');

  // 2) 整局对战：p1 连对，触发连击音效 + 第 2/4 题必杀 + 终结 K.O.
  await evalJs(startSampler);
  const t0 = Date.now();
  let answered = 0;
  while (Date.now() - t0 < 16000 && answered < 6) {
    const state = await evalJs(`(() => {
      const play = document.getElementById('screen-play');
      const overlay = document.getElementById('result-overlay');
      if (overlay && !overlay.hidden) return 'result';
      if (!play || play.hidden) return 'wait';
      const opts = Array.from(document.querySelectorAll('.option')).map((row) => ({
        idx: row.dataset.option,
        text: row.querySelector('.option-text')?.textContent || '',
        resolved: row.classList.contains('is-correct')
      }));
      if (!opts.length || document.getElementById('options').classList.contains('is-resolved')) return 'wait';
      const meanings = ${JSON.stringify(Object.fromEntries(TEST_BANK.map((b) => [b.word, b.meaning])))};
      const word = document.getElementById('word').textContent;
      const correct = opts.find((o) => o.text === meanings[word]);
      if (!correct) return 'wait';
      const btn = document.querySelector('.option[data-option="' + correct.idx + '"] .option-side--p1');
      if (!btn || btn.disabled) return 'wait';
      btn.click();
      return 'clicked';
    })()`);
    if (state === 'clicked') answered += 1;
    if (state === 'result') break;
    await delay(120);
  }
  await delay(1200);
  await stats('match');

  await evalJs(startSampler);
  await delay(1500);
  await stats('result');
} finally {
  try { cdp?.ws.close(); } catch {}
  browser.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
}
