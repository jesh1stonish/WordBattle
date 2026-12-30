#!/usr/bin/env node
/*
 * 批量下载王者荣耀官方英雄技能图标（被动 / 技能1 / 技能2 / 技能3）
 *
 * 数据来源：
 *   - 英雄 ename 映射：assets/heroes/portraits.json 的 byEname（{ ename: { cname, ... } }）
 *   - 图标 URL：https://game.gtimg.cn/images/yxzj/img201606/heroimg/<ename>/<ename><NN>.png
 *       NN = 00 被动、10 一技能、20 二技能、30 三技能
 *
 * 输出：assets/heroes/<heroId>/skills/{passive,skill1,skill2,skill3}.png
 *       并生成 assets/heroes/skills-fetch.json 抓取报告。
 *
 * 用法：
 *   node scripts/fetch-hero-skills.mjs
 *   node scripts/fetch-hero-skills.mjs --force        # 覆盖已存在的图标
 *   node scripts/fetch-hero-skills.mjs --only lu-ban  # 只抓某个英雄
 *   node scripts/fetch-hero-skills.mjs --concurrency 8
 *
 * 依赖：Node.js 18+，无需第三方包。
 */
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HEROES_DIR = path.join(ROOT, 'assets', 'heroes');

const SKILL_BASE = 'https://game.gtimg.cn/images/yxzj/img201606/heroimg';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Referer': 'https://pvp.qq.com/',
  // 明确要求 PNG（官方 CDN 会按 Accept 返回 WebP）
  'Accept': 'image/png,image/*;q=0.8,*/*;q=0.5'
};

const SLOTS = [
  { key: 'passive', nn: '00' },
  { key: 'skill1', nn: '10' },
  { key: 'skill2', nn: '20' },
  { key: 'skill3', nn: '30' }
];

const MIN_VALID_BYTES = 512;
const TIMEOUT_MS = 20000;
const MAX_RETRY = 3;

// ---------- 参数 ----------
const argv = process.argv.slice(2);
function getArg(name, fallback) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
}
const CONCURRENCY = Math.max(1, Number(getArg('--concurrency', 6)) || 6);
const FORCE = argv.includes('--force');
const ONLY = getArg('--only', '');

// ---------- 工具 ----------
async function fetchWithTimeout(url, opts = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeout || TIMEOUT_MS);
  try {
    return await fetch(url, { ...opts, headers: { ...HEADERS, ...(opts.headers || {}) }, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isPng(buf) {
  return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
}

async function fileExistsAndValid(p) {
  try {
    const st = await stat(p);
    return st.size >= MIN_VALID_BYTES;
  } catch {
    return false;
  }
}

import { readFileSync } from 'node:fs';

function heroListFromHeroesJs() {
  // 直接解析 heroes.js 的 RAW 数组（[id, name, title, role, glyph, fx, accent, bright, ...]）
  const src = readFileSync(path.join(ROOT, 'heroes.js'), 'utf8');
  const out = [];
  const re = /\[\s*'([a-z0-9-]+)'\s*,\s*'([^']+)'\s*,/g;
  let m;
  while ((m = re.exec(src))) out.push({ id: m[1], name: m[2] });
  return out;
}

async function loadEnameMap() {
  const portraits = JSON.parse(readFileSync(path.join(HEROES_DIR, 'portraits.json'), 'utf8'));
  const byName = {};
  for (const [ename, info] of Object.entries(portraits.byEname || {})) {
    if (info && info.cname) byName[info.cname] = String(ename);
  }
  return byName;
}

function iconUrl(ename, nn) {
  return `${SKILL_BASE}/${ename}/${ename}${nn}.png`;
}

async function downloadIcon(url, outFile) {
  let lastErr = null;
  for (let attempt = 1; attempt <= MAX_RETRY; attempt += 1) {
    try {
      const res = await fetchWithTimeout(url);
      if (res.status === 404 || res.status === 403) return { ok: false, status: res.status };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < MIN_VALID_BYTES) throw new Error(`文件过小 (${buf.length} B)`);
      if (!isPng(buf)) throw new Error('返回内容不是 PNG');
      const tmp = outFile + '.part';
      await writeFile(tmp, buf);
      await rename(tmp, outFile);
      return { ok: true, bytes: buf.length };
    } catch (err) {
      lastErr = err;
      await unlink(outFile + '.part').catch(() => {});
      if (attempt < MAX_RETRY) await new Promise((r) => setTimeout(r, 350 * attempt));
    }
  }
  return { ok: false, error: lastErr ? lastErr.message : '未知错误' };
}

async function runPool(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (true) {
      const i = cursor;
      cursor += 1;
      if (i >= items.length) return;
      results[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, next));
  return results;
}

async function main() {
  const heroes = heroListFromHeroesJs();
  const enameByName = await loadEnameMap();
  const targets = heroes.filter((h) => (!ONLY || h.id === ONLY));

  console.log(`共 ${targets.length} 位待处理英雄；已映射 ename：${Object.keys(enameByName).length} 个`);
  const tasks = [];
  const report = { generatedAt: new Date().toISOString(), source: SKILL_BASE, heroes: {} };

  for (const hero of targets) {
    const ename = enameByName[hero.name];
    if (!ename) {
      report.heroes[hero.id] = { name: hero.name, ename: null, skipped: '无官方 ename 映射（无原画）' };
      continue;
    }
    report.heroes[hero.id] = { name: hero.name, ename, slots: {} };
    for (const slot of SLOTS) {
      tasks.push({ hero, ename, slot });
    }
  }

  let done = 0;
  const failed = [];
  await runPool(tasks, CONCURRENCY, async (task) => {
    const dir = path.join(HEROES_DIR, task.hero.id, 'skills');
    await mkdir(dir, { recursive: true });
    const outFile = path.join(dir, task.slot.key + '.png');
    const url = iconUrl(task.ename, task.slot.nn);
    const entry = report.heroes[task.hero.id].slots;
    if (!FORCE && await fileExistsAndValid(outFile)) {
      entry[task.slot.key] = { url, status: 'skipped' };
      done += 1;
      return;
    }
    const r = await downloadIcon(url, outFile);
    done += 1;
    if (r.ok) {
      entry[task.slot.key] = { url, bytes: r.bytes };
    } else {
      entry[task.slot.key] = { url, error: r.status ? `HTTP ${r.status}` : r.error };
      failed.push({ hero: task.hero, slot: task.slot.key, reason: r.status ? `HTTP ${r.status}` : r.error });
    }
    if (done % 20 === 0 || done === tasks.length) {
      console.log(`进度 ${done}/${tasks.length}`);
    }
  });

  // 统计
  let okCount = 0;
  let skipCount = 0;
  let errCount = 0;
  for (const info of Object.values(report.heroes)) {
    for (const s of Object.values(info.slots || {})) {
      if (s.error) errCount += 1;
      else if (s.status === 'skipped') skipCount += 1;
      else okCount += 1;
    }
  }
  report.summary = { heroes: targets.length, downloaded: okCount, skipped: skipCount, failed: errCount };
  await writeFile(path.join(HEROES_DIR, 'skills-fetch.json'), JSON.stringify(report, null, 2));

  console.log('\n──────── 结果 ────────');
  console.log(`下载 ${okCount} · 跳过 ${skipCount} · 失败 ${errCount}`);
  if (failed.length) {
    console.log('失败明细（前 30 条）：');
    for (const f of failed.slice(0, 30)) console.log(`  - ${f.hero.name}(${f.hero.id}) ${f.slot}: ${f.reason}`);
  }
  const noMap = Object.entries(report.heroes).filter(([, v]) => !v.ename);
  if (noMap.length) console.log('无 ename 映射：' + noMap.map(([id, v]) => `${v.name}(${id})`).join('、'));
}

main().catch((err) => { console.error(err); process.exit(1); });
