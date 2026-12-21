/*
 * 图片资源瘦身脚本（开发工具，可选）
 *
 * 作用：
 *   1. 将地图背景大图压缩为轻量 JPEG：assets/map/arena-bg.jpg（由 王者峡谷_顶视图.png 生成）
 *   2. 为所有 assets/heroes/<编号>.jpg 生成两档优化图：
 *        assets/heroes/opt/<编号>.jpg        英雄主立绘（最长边 720，用于出战卡片 / 必杀分镜）
 *        assets/heroes/opt/thumb-<编号>.jpg  英雄缩略图（最长边 420 的正方形，用于英雄选择网格 / 头像）
 *   原图保持不动，页面只引用生成后的轻量版本。
 *
 * 运行：
 *   node scripts/optimize-assets.mjs
 *   node scripts/optimize-assets.mjs --force   （忽略已存在的输出文件，全部重算）
 *
 * 实现：借助本机 Edge / Chrome 无头模式的 Canvas 做缩放与 JPEG 编码，无需安装任何图像库。
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const HERO_DIR = path.join(ROOT_DIR, 'assets', 'heroes');
const OPT_DIR = path.join(HERO_DIR, 'opt');
const MAP_PNG = path.join(ROOT_DIR, 'assets', 'map', '王者峡谷_顶视图.png');
const MAP_OUT = path.join(ROOT_DIR, 'assets', 'map', 'arena-bg.jpg');
const FORCE = process.argv.includes('--force');

const THUMB_MAX = 420;
const THUMB_QUALITY = 0.72;
const PORTRAIT_MAX = 720;
const PORTRAIT_QUALITY = 0.78;
const MAP_MAX = 1600;
const MAP_QUALITY = 0.62;

function findBrowser() {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('未找到 Edge 或 Chrome，请设置环境变量 BROWSER_PATH。');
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

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8'
};

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(String(req.url || '/').split('?')[0]);
    if (urlPath === '/__opt__') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>optimize</title>');
      return;
    }
    const filePath = path.normalize(path.join(ROOT_DIR, urlPath));
    if (!filePath.startsWith(ROOT_DIR)) {
      console.error('[opt] forbidden:', urlPath);
      res.writeHead(403);
      res.end();
      return;
    }
    fs.readFile(filePath, (error, data) => {
      if (error) {
        if (urlPath !== '/favicon.ico') console.error('[opt] 404:', filePath, error.code);
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, {
        'content-type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'content-length': data.length,
        'cache-control': 'no-store'
      });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

class CDP {
  constructor(webSocketUrl) {
    this.webSocketUrl = webSocketUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.ws = null;
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.webSocketUrl);
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (event) => reject(new Error('CDP WebSocket 连接失败：' + (event.message || 'unknown'))));
      this.ws.addEventListener('message', (event) => this.onMessage(event.data));
    });
  }

  onMessage(data) {
    let message;
    try {
      message = JSON.parse(typeof data === 'string' ? data : Buffer.from(data).toString('utf8'));
    } catch (error) {
      return;
    }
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

  close() {
    try {
      this.ws.close();
    } catch (error) {
      /* 已关闭 */
    }
  }
}

async function waitForHttp(url, timeoutMs) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
      lastError = new Error('HTTP ' + response.status);
    } catch (error) {
      lastError = error;
    }
    await delay(120);
  }
  throw new Error('等待调试端口超时：' + (lastError && lastError.message));
}

// 在页面内用 Canvas 缩放并编码为 JPEG，返回 base64
// 用 <img> 解码原图（同源，canvas 不会被污染），避免 fetch 大文件时的内存问题
const PAGE_ENCODE = `
async (url, maxSide, quality, square) => {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  const sw = img.naturalWidth, sh = img.naturalHeight;
  const baseSide = square ? Math.min(sw, sh) : Math.max(sw, sh);
  const scale = Math.min(1, maxSide / baseSide);
  const w = Math.max(1, Math.round(square ? Math.min(sw, sh) * scale : sw * scale));
  const h = Math.max(1, Math.round(square ? Math.min(sw, sh) * scale : sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (square) {
    // 居中裁切为正方形（英雄卡牌网格用）
    const side = Math.min(sw, sh);
    ctx.drawImage(img, (sw - side) / 2, (sh - side) / 2, side, side, 0, 0, w, h);
  } else {
    ctx.drawImage(img, 0, 0, w, h);
  }
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return { base64, width: w, height: h, srcWidth: sw, srcHeight: sh, size: Math.floor(base64.length * 3 / 4) };
}
`;

async function main() {
  fs.mkdirSync(OPT_DIR, { recursive: true });
  const browserPath = findBrowser();
  const { server, port } = await startStaticServer();
  const debugPort = await getFreePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'word-duel-opt-'));
  let browser = null;
  let cdp = null;

  try {
    browser = spawn(browserPath, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--user-data-dir=' + profileDir,
      '--remote-debugging-port=' + debugPort,
      'about:blank'
    ], { stdio: 'ignore' });

    const targets = await waitForHttp('http://127.0.0.1:' + debugPort + '/json/list', 20000);
    const pageTarget = targets.find((target) => target.type === 'page');
    if (!pageTarget) throw new Error('未找到可调试的浏览器页面');
    cdp = new CDP(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/__opt__' });
    // 等待页面真正切到本地静态服务的源，否则 fetch 会因跨源失败
    for (let i = 0; i < 60; i += 1) {
      const ready = await cdp.send('Runtime.evaluate', {
        expression: 'location.protocol === "http:" && location.pathname === "/__opt__" && document.readyState === "complete"',
        returnByValue: true
      });
      if (ready.result && ready.result.value) break;
      if (i === 59) {
        const href = await cdp.send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
        throw new Error('本地优化页面未就绪：' + JSON.stringify(href.result));
      }
      await delay(100);
    }

    async function encode(absFile, maxSide, quality, square) {
      const rel = path.relative(ROOT_DIR, absFile).split(path.sep).join('/');
      const result = await cdp.send('Runtime.evaluate', {
        expression: '(' + PAGE_ENCODE + ')(' + JSON.stringify(encodeURI(rel)) + ', ' + maxSide + ', ' + quality + ', ' + !!square + ')',
        awaitPromise: true,
        returnByValue: true
      });
      if (result.exceptionDetails) {
        const details = result.exceptionDetails;
        throw new Error('处理失败 ' + rel + '：' + (details.exception && details.exception.description ? details.exception.description : details.text));
      }
      return result.result.value;
    }

    const report = { map: null, thumbs: [], portraits: [] };

    // 1. 地图背景
    if (fs.existsSync(MAP_PNG)) {
      const before = fs.statSync(MAP_PNG).size;
      if (FORCE || !fs.existsSync(MAP_OUT)) {
        const out = await encode(MAP_PNG, MAP_MAX, MAP_QUALITY, false);
        fs.writeFileSync(MAP_OUT, Buffer.from(out.base64, 'base64'));
        report.map = { before, after: out.size, width: out.width, height: out.height, srcWidth: out.srcWidth, srcHeight: out.srcHeight };
      } else {
        report.map = { before, after: fs.statSync(MAP_OUT).size, skipped: true };
      }
      console.log('地图背景: ' + (report.map.before / 1024 / 1024).toFixed(2) + 'MB -> ' + (report.map.after / 1024).toFixed(0) + 'KB' + (report.map.width ? ' (' + report.map.srcWidth + 'x' + report.map.srcHeight + ' -> ' + report.map.width + 'x' + report.map.height + ')' : ''));
    }

    // 2. 英雄立绘（assets/heroes/*.jpg）
    const heroFiles = fs.readdirSync(HERO_DIR).filter((name) => /\.jpe?g$/i.test(name)).sort();
    let beforeTotal = 0;
    let thumbTotal = 0;
    let portraitTotal = 0;
    let maxSrc = { w: 0, h: 0 };
    for (const name of heroFiles) {
      const base = name.replace(/\.jpe?g$/i, '');
      const src = path.join(HERO_DIR, name);
      const thumbOut = path.join(OPT_DIR, 'thumb-' + base + '.jpg');
      const portraitOut = path.join(OPT_DIR, base + '.jpg');
      beforeTotal += fs.statSync(src).size;

      if (FORCE || !fs.existsSync(thumbOut)) {
        const out = await encode(src, THUMB_MAX, THUMB_QUALITY, true);
        fs.writeFileSync(thumbOut, Buffer.from(out.base64, 'base64'));
        maxSrc = { w: out.srcWidth, h: out.srcHeight };
        report.thumbs.push({ name, before: fs.statSync(src).size, after: out.size, w: out.width, h: out.height, srcW: out.srcWidth, srcH: out.srcHeight });
      }
      if (FORCE || !fs.existsSync(portraitOut)) {
        const out = await encode(src, PORTRAIT_MAX, PORTRAIT_QUALITY, false);
        fs.writeFileSync(portraitOut, Buffer.from(out.base64, 'base64'));
        maxSrc = { w: out.srcWidth, h: out.srcHeight };
        report.portraits.push({ name, before: fs.statSync(src).size, after: out.size, w: out.width, h: out.height, srcW: out.srcWidth, srcH: out.srcHeight });
      }
      thumbTotal += fs.statSync(thumbOut).size;
      portraitTotal += fs.statSync(portraitOut).size;
      if (heroFiles.indexOf(name) % 20 === 0) process.stdout.write('  处理英雄图片 ' + (heroFiles.indexOf(name) + 1) + '/' + heroFiles.length + '\r');
    }
    console.log('\n英雄原图 ' + heroFiles.length + ' 张: ' + (beforeTotal / 1024 / 1024).toFixed(1) + 'MB（单张示例 ' + (maxSrc.w || '?') + 'x' + (maxSrc.h || '?') + '）');
    console.log('  缩略图 thumb-*.jpg（≤' + THUMB_MAX + 'px）: ' + (thumbTotal / 1024).toFixed(0) + 'KB');
    console.log('  主立绘 opt/*.jpg（≤' + PORTRAIT_MAX + 'px）: ' + (portraitTotal / 1024).toFixed(0) + 'KB');

    const sample = report.thumbs[0] || {};
    if (sample.name) {
      console.log('  示例 ' + sample.name + ': ' + sample.srcW + 'x' + sample.srcH + ' -> thumb ' + sample.w + 'x' + sample.h + ' ' + Math.round(sample.after / 1024) + 'KB');
    }
  } finally {
    if (cdp) cdp.close();
    if (browser) {
      try { browser.kill(); } catch (error) { /* 已退出 */ }
    }
    server.close();
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (error) { /* 忽略清理失败 */ }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
