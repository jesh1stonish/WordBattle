/*
 * 12 类元素技能特效 CSS 预览（开发调试工具，无第三方依赖）
 *
 * 打开本地 index.html，在页面内注入 12 个 .hero-fx 预览格并截图，
 * 用于快速检查 hero-fx 样式（flash/aura/ring/sign/trails/sparks）是否正常渲染。
 *
 * 用法：先启动本地静态服务器（python -m http.server 8765），再运行
 *   node scripts/preview-skill-fx.mjs [tier=1|2|3] [--out file.png]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WORD_DUEL_URL || 'http://127.0.0.1:8765/index.html';

function findBrowser() {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) throw new Error('未找到 Edge 或 Chrome');
  return found;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch { /* */ }
    await delay(120);
  }
  throw new Error('等待调试端口超时');
}

class CDP {
  constructor(url) { this.url = url; this.nextId = 1; this.pending = new Map(); this.ws = null; }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', (e) => reject(new Error('CDP 连接失败：' + (e.message || 'unknown'))));
      this.ws.addEventListener('message', (e) => this.onMessage(e.data));
    });
  }
  onMessage(data) {
    let message;
    try { message = JSON.parse(typeof data === 'string' ? data : Buffer.from(data).toString('utf8')); } catch { return; }
    if (!message.id) return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    if (message.error) pending.reject(new Error(pending.method + ' 失败：' + message.error.message));
    else pending.resolve(message.result);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch { /* */ } }
}

const args = process.argv.slice(2);
const tierArg = Number(args[0] || 3);
const tier = [1, 2, 3].includes(tierArg) ? tierArg : 3;
const outIdx = args.indexOf('--out');
const outPath = outIdx >= 0 ? path.resolve(ROOT, args[outIdx + 1]) : path.join(ROOT, 'assets', 'preview', `skill-fx-tier${tier}.png`);

const INJECT = `
(() => {
  const types = ['arrow','ice','blade','arcane','fire','thunder','shadow','light','shield','wind','beast','gun'];
  const palette = {
    arrow: ['#ff9b3d', '#ffe4ad'], gun: ['#ffcf6b', '#fff3cf'], ice: ['#46bdf5', '#d6f4ff'],
    arcane: ['#b38cff', '#ece0ff'], fire: ['#ff6a3d', '#ffe0b0'], thunder: ['#9b7bff', '#efe4ff'],
    shadow: ['#8c6bff', '#d9ccff'], light: ['#ffd166', '#fff6d6'], shield: ['#6fb8ff', '#dff2ff'],
    wind: ['#7ee0b0', '#e0fff2'], beast: ['#ff8f5a', '#ffe0cc'], blade: ['#ff5a7a', '#ffdbe2']
  };
  const hexToRgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  };
  const old = document.getElementById('fx-preview');
  if (old) old.remove();
  const wrap = document.createElement('div');
  wrap.id = 'fx-preview';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0b1020;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(4,1fr);gap:8px;padding:10px;box-sizing:border-box;';
  types.forEach((type) => {
    const cell = document.createElement('div');
    cell.style.cssText = 'position:relative;overflow:hidden;border:1px solid rgba(255,255,255,.12);border-radius:12px;background:#0d1326;';
    const root = document.createElement('div');
    root.className = 'hero-fx hero-fx--' + type + ' hero-fx--tier-' + ${tier} + ' hero-fx--p1';
    root.style.cssText = 'position:absolute;inset:0;';
    root.style.setProperty('--hx', '50%');
    root.style.setProperty('--fx-dir', '1');
    root.style.setProperty('--fx-accent', palette[type][0]);
    root.style.setProperty('--fx-bright', palette[type][1]);
    root.style.setProperty('--fx-rgb', hexToRgb(palette[type][0]));
    let trails = '';
    for (let i = 0; i < 7; i += 1) trails += '<i style="--i:' + i + '"></i>';
    let sparks = '';
    for (let j = 0; j < 15; j += 1) sparks += '<i style="--i:' + j + '"></i>';
    let rings = '<span class="hero-fx__ring"></span>';
    if (${tier} >= 2) rings += '<span class="hero-fx__ring hero-fx__ring--b"></span>';
    if (${tier} >= 3) rings += '<span class="hero-fx__ring hero-fx__ring--c"></span>';
    root.innerHTML = '<span class="hero-fx__flash"></span><span class="hero-fx__aura"></span>' + rings +
      '<span class="hero-fx__sign"></span><span class="hero-fx__trails">' + trails + '</span>' +
      '<span class="hero-fx__sparks">' + sparks + '</span>';
    cell.appendChild(root);
    const label = document.createElement('span');
    label.textContent = type + ' · tier ' + ${tier};
    label.style.cssText = 'position:absolute;left:8px;top:6px;color:#fff;font:700 12px/1.2 system-ui,sans-serif;z-index:2;opacity:.8;';
    cell.appendChild(label);
    wrap.appendChild(cell);
  });
  document.body.appendChild(wrap);
  return types.length;
})()
`;

async function main() {
  const debugPort = await getFreePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'word-duel-fx-'));
  let browser = null;
  let cdp = null;
  try {
    browser = spawn(findBrowser(), [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking',
      '--user-data-dir=' + profileDir,
      '--window-size=1400,900',
      '--remote-debugging-port=' + debugPort,
      'about:blank'
    ], { stdio: 'ignore' });

    const targets = await waitForHttp('http://127.0.0.1:' + debugPort + '/json/list', 20000);
    const pageTarget = targets.find((t) => t.type === 'page');
    cdp = new CDP(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: BASE_URL });
    await delay(1600);

    const res = await cdp.send('Runtime.evaluate', { expression: INJECT, awaitPromise: false, returnByValue: true });
    if (res.exceptionDetails) throw new Error('注入失败：' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
    await delay(320);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    console.log('saved', outPath);
  } finally {
    if (cdp) cdp.close();
    if (browser) { try { browser.kill(); } catch { /* */ } }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* */ }
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
