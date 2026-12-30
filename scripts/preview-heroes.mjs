/*
 * 英雄 Spine 动画预览截图工具（无第三方依赖）
 *
 * 作用：用无头浏览器加载单个英雄的 Spine 骨架（data.js + atlas png + spine-canvas.min.js），
 *      渲染指定动画的多个时间帧并逐帧截图，供人工检查关节弯曲 / 切分 / 权重过渡质量。
 *
 * 运行：
 *   node scripts/preview-heroes.mjs hou-yi idle       # 渲染后羿 idle 的 6 帧到 assets/preview/<id>/idle/
 *   node scripts/preview-heroes.mjs lu-ban attack     # 渲染鲁班 attack 的 8 帧
 *   node scripts/preview-heroes.mjs all idle          # 三个英雄（后羿/鲁班/刘禅）的 idle
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const HEROES = ['hou-yi', 'lu-ban', 'liu-shan'];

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

function startStaticServer(port) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.atlas': 'text/plain; charset=utf-8',
    '.css': 'text/css; charset=utf-8'
  };
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    let filePath = path.join(ROOT_DIR, urlPath === '/' ? 'index.html' : urlPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404); res.end('not found'); return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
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

async function waitForHttp(url, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch { /* */ }
    await delay(120);
  }
  throw new Error('等待调试端口超时');
}

// 在页面里渲染英雄动画并抓取当前 canvas 的一帧为 PNG dataURL
const RENDER_FRAME = `
async (heroId, animName, timeSec, fitScale, showLabels) => {
  const spine = window.spine;
  if (!spine || !spine.SkeletonJson) throw new Error('spine runtime 未就绪');
  const data = window.WordDuelSpineData[heroId];
  if (!data) throw new Error('hero data 未就绪: ' + heroId);

  // 加载图集：TextureAtlas 解析文本，再为每个 page 绑定 CanvasTexture
  const atlas = new spine.TextureAtlas(data.atlas);
  for (let i = 0; i < atlas.pages.length; i++) {
    atlas.pages[i].setTexture(new spine.CanvasTexture(window.__heroImage));
  }
  const loader = new spine.AtlasAttachmentLoader(atlas);
  const json = new spine.SkeletonJson(loader);
  json.scale = 1;
  const skeletonData = json.readSkeletonData(data.skeleton);
  const skeleton = new spine.Skeleton(skeletonData);
  skeleton.setToSetupPose();
  const physics = (spine.Physics && spine.Physics.update != null) ? spine.Physics.update : 0;
  skeleton.updateWorldTransform(physics);
  const state = new spine.AnimationState(new spine.AnimationStateData(skeletonData));
  state.setAnimation(0, animName, true);
  state.update(0);
  state.apply(skeleton);
  skeleton.updateWorldTransform(physics);

  // 推进到指定时间
  state.update(timeSec);
  state.apply(skeleton);
  skeleton.updateWorldTransform(physics);

  // 计算画布尺寸：遍历所有 slot 附件，累加世界顶点得到包围盒（Y 向上）
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const scratch = [];
  for (let i = 0; i < skeleton.slots.length; i++) {
    const slot = skeleton.slots[i];
    const att = slot.getAttachment();
    if (!att) continue;
    let verts = null;
    let count = 0;
    if (att.computeWorldVertices) {
      // region 附件用 4 参数签名 (slot, verts, offset, stride)；mesh/其他用 6 参数
      const isRegion = att.worldVerticesLength == null;
      if (isRegion) {
        count = 8;
        verts = new Float32Array(count);
        att.computeWorldVertices(slot, verts, 0, 2);
      } else {
        count = att.worldVerticesLength;
        verts = new Float32Array(count);
        att.computeWorldVertices(slot, 0, count, verts, 0, 2);
      }
    }
    if (!verts) continue;
    for (let k = 0; k < count; k += 2) {
      const x = verts[k], y = verts[k + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (minX === Infinity) { minX = skeleton.x; minY = skeleton.y; maxX = skeleton.x + skeleton.data.width; maxY = skeleton.y + skeleton.data.height; }
  const pad = 20;
  const w = Math.ceil((maxX - minX) * fitScale + pad * 2);
  const h = Math.ceil((maxY - minY) * fitScale + pad * 2);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1b2233';
  ctx.fillRect(0, 0, w, h);
  // 网格参考线
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < w; gx += 40) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke(); }
  for (let gy = 0; gy < h; gy += 40) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); }

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(fitScale, -fitScale);
  ctx.translate(-cx, -cy);

  const renderer = new spine.SkeletonRenderer(ctx);
  renderer.triangleRendering = true;
  renderer.draw(skeleton);
  ctx.restore();

  // 可选：叠加骨骼与关节标签
  if (showLabels) {
    const draw = skeleton.drawOrder;
    const used = {};
    const drawBone = (bone) => {
      if (used[bone.data.name]) return;
      used[bone.data.name] = true;
      const x = bone.worldX, y = bone.worldY;
      const px = w / 2 + (x - cx) * fitScale;
      const py = h / 2 - (y - cy) * fitScale;
      ctx.fillStyle = '#ff4d4d';
      ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd24d';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(bone.data.name, px + 7, py - 5);
      if (bone.parent) {
        const bx = bone.parent.worldX, by = bone.parent.worldY;
        const bpx = w / 2 + (bx - cx) * fitScale;
        const bpy = h / 2 - (by - cy) * fitScale;
        ctx.strokeStyle = 'rgba(255,77,77,0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(bpx, bpy); ctx.stroke();
      }
    };
    for (const s of skeleton.bones) drawBone(s);
  }

  return { base64: canvas.toDataURL('image/png').split(',')[1], width: w, height: h };
}
`;

async function renderHero(cdp, heroId, animName, timeSec, fitScale, showLabels) {
  const expression = '(' + RENDER_FRAME + ')(' + JSON.stringify(heroId) + ',' + JSON.stringify(animName) + ',' +
    timeSec + ',' + fitScale + ',' + (showLabels ? 'true' : 'false') + ')';
  const result = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) {
    const d = result.exceptionDetails;
    throw new Error('渲染失败：' + (d.exception && d.exception.description ? d.exception.description : d.text));
  }
  return result.result.value;
}

async function main() {
  const [,, target, animArg] = process.argv;
  const heroes = target === 'all' ? HEROES : (target ? [target] : HEROES);
  const animName = animArg || 'idle';

  for (const heroId of heroes) {
    if (!HEROES.includes(heroId)) { console.log('跳过未知英雄：' + heroId); continue; }
    await previewOne(heroId, animName);
  }
}

async function previewOne(heroId, animName) {
  console.log(`\n[${heroId}] 渲染 ${animName} ...`);
  const json = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/spine', heroId, heroId + '.json'), 'utf8'));
  const fit = (json.skeleton && json.skeleton.width) ? Math.min(1, 640 / json.skeleton.width) : 0.8;

  const httpPort = await getFreePort();
  const server = await startStaticServer(httpPort);
  const debugPort = await getFreePort();
  const browserPath = findBrowser();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'word-duel-preview-'));
  let browser = null;
  let cdp = null;

  try {
    browser = spawn(browserPath, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking',
      '--user-data-dir=' + profileDir,
      '--remote-debugging-port=' + debugPort,
      'about:blank'
    ], { stdio: 'ignore' });

    const targets = await waitForHttp('http://127.0.0.1:' + debugPort + '/json/list', 20000);
    const pageTarget = targets.find((t) => t.type === 'page');
    cdp = new CDP(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    // 导航到项目根，加载 spine 运行时 + hero data
    const rootUrl = 'http://127.0.0.1:' + httpPort + '/index.html';
    await cdp.send('Page.navigate', { url: rootUrl });
    await delay(800);

    // 注入加载逻辑：加载 spine-canvas.min.js + data.js + 图集 png
    const loadExpr = `
      (async () => {
        const loadScript = (src) => new Promise((res, rej) => {
          const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
        });
        await loadScript('http://127.0.0.1:${httpPort}/assets/spine/spine-canvas.min.js');
        await loadScript('http://127.0.0.1:${httpPort}/assets/spine/${heroId}/data.js');
        if (!window.spine || !window.WordDuelSpineData || !window.WordDuelSpineData['${heroId}']) {
          throw new Error('runtime/data 加载失败');
        }
        // 预加载图集 png
        window.__heroImage = await new Promise((res, rej) => {
          const i = new Image();
          i.onload = () => res(i);
          i.onerror = () => rej(new Error('图集图片加载失败'));
          i.src = 'http://127.0.0.1:${httpPort}/assets/spine/${heroId}/${heroId}.png';
        });
        return true;
      })()
    `;
    const loadRes = await cdp.send('Runtime.evaluate', { expression: loadExpr, awaitPromise: true, returnByValue: true });
    if (loadRes.exceptionDetails) {
      throw new Error('资源加载失败：' + (loadRes.exceptionDetails.exception?.description || loadRes.exceptionDetails.text));
    }

    // 渲染多帧
    const frames = animName === 'attack' ? 8 : 6;
    const duration = animName === 'attack' ? 0.5 : 3.0;
    const outDir = path.join(ROOT_DIR, 'assets', 'preview', heroId, animName);
    fs.mkdirSync(outDir, { recursive: true });

    for (let f = 0; f < frames; f++) {
      const t = (f / frames) * duration;
      const plain = await renderHero(cdp, heroId, animName, t, fit, false);
      const labeled = await renderHero(cdp, heroId, animName, t, fit, true);
      const plainPath = path.join(outDir, `frame-${f}-plain.png`);
      const labeledPath = path.join(outDir, `frame-${f}-bones.png`);
      fs.writeFileSync(plainPath, Buffer.from(plain.base64, 'base64'));
      fs.writeFileSync(labeledPath, Buffer.from(labeled.base64, 'base64'));
      console.log(`  帧 ${f} (t=${t.toFixed(2)}s) → ${plainPath}`);
    }
  } finally {
    if (cdp) cdp.close();
    if (browser) { try { browser.kill(); } catch { /* */ } }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* */ }
    server.close();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
