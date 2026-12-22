/*
 * 浏览器图片转码工具（素材构建脚本共用，无第三方依赖）
 *
 * 作用：把浏览器能解码的图片（JPG / WebP 等）转成 PNG Buffer，供只接受 PNG 的
 *      Node 侧图像脚本（如 scripts/build-spine-heroes.mjs）使用。
 * 实现：启动本机 Edge / Chrome 无头模式，通过 CDP 在页面里用 <img> + Canvas 解码并编码 PNG。
 *      PNG 输入应直接走 scripts/png-utils.mjs 的 decodePng，不必调用本工具。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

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
  if (!found) throw new Error('未找到 Edge 或 Chrome，请设置环境变量 BROWSER_PATH 后再运行。');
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

const PAGE_TRANSCODE = `
async (dataUri) => {
  const img = new Image();
  img.src = dataUri;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const dataUrl = canvas.toDataURL('image/png');
  return { base64: dataUrl.slice(dataUrl.indexOf(',') + 1), width: canvas.width, height: canvas.height };
}
`;

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.gif': 'image/gif'
};

/**
 * 把图片文件转码为 PNG（保留原始尺寸与像素，不透明背景原样保留）。
 * @param {string} absPath 图片绝对路径
 * @returns {Promise<{ buffer: Buffer, width: number, height: number }>}
 */
export async function transcodeImageToPng(absPath) {
  const ext = path.extname(absPath).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) throw new Error('不支持的转码格式：' + absPath);
  const dataUri = 'data:' + mime + ';base64,' + fs.readFileSync(absPath).toString('base64');

  const browserPath = findBrowser();
  const debugPort = await getFreePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'word-duel-img-'));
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

    const result = await cdp.send('Runtime.evaluate', {
      expression: '(' + PAGE_TRANSCODE + ')(' + JSON.stringify(dataUri) + ')',
      awaitPromise: true,
      returnByValue: true
    });
    if (result.exceptionDetails) {
      const details = result.exceptionDetails;
      throw new Error('浏览器转码失败：' + (details.exception && details.exception.description ? details.exception.description : details.text));
    }
    const value = result.result.value;
    return { buffer: Buffer.from(value.base64, 'base64'), width: value.width, height: value.height };
  } finally {
    if (cdp) cdp.close();
    if (browser) {
      try { browser.kill(); } catch (error) { /* 已退出 */ }
    }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (error) { /* 忽略清理失败 */ }
  }
}
