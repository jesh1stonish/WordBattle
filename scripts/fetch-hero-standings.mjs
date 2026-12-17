#!/usr/bin/env node
/*
 * 批量下载王者荣耀英雄默认皮肤立绘（bigskin-1.jpg）
 *
 * 数据源优先级：
 *   1. heroskinlist.json（官方皮肤列表，含每个皮肤的大图封面 URL）
 *   2. herolist.json + 固定 URL 规律（回退方案）
 *
 * 用法：
 *   node scripts/fetch-hero-standings.mjs
 *   node scripts/fetch-hero-standings.mjs --out assets/heroes --concurrency 6 --force
 *
 * 依赖：Node.js 18+（推荐 22+），无需安装第三方包。
 */
import { createWriteStream } from 'node:fs';
import { mkdir, writeFile, stat, rename, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const HERO_LIST_URL = 'https://pvp.qq.com/web201605/js/herolist.json';
const SKIN_LIST_URL = 'https://pvp.qq.com/zlkdatasys/heroskinlist.json';
const SKIN_BASE = 'https://game.gtimg.cn/images/yxzj/img201606/skin/hero-info';

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Referer': 'https://pvp.qq.com/',
  'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
};

// ---------- 参数 ----------
const argv = process.argv.slice(2);
function getArg(name, fallback) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
}
const OUT_DIR = path.resolve(ROOT, getArg('--out', 'assets/heroes'));
const CONCURRENCY = Math.max(1, Number(getArg('--concurrency', 6)) || 6);
const FORCE = argv.includes('--force');
const TIMEOUT_MS = 30000;
const MAX_RETRY = 3;
const MIN_VALID_BYTES = 1024;

// ---------- 网络工具 ----------
async function fetchWithTimeout(url, opts = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeout || TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...opts,
      headers: { ...HEADERS, ...(opts.headers || {}) },
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url) {
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  const cleaned = text.replace(/^\uFEFF/, '');
  return JSON.parse(cleaned);
}

async function fileExistsAndValid(p) {
  try {
    const st = await stat(p);
    return st.size >= MIN_VALID_BYTES;
  } catch {
    return false;
  }
}

// ---------- 获取英雄与默认立绘映射 ----------
async function loadHeroList() {
  const list = await fetchJson(HERO_LIST_URL);
  if (!Array.isArray(list)) throw new Error('herolist.json 不是数组');
  return list.filter((h) => h && h.ename != null && h.cname);
}

/**
 * 从 heroskinlist.json 提取每个英雄的默认皮肤封面。
 * 返回 Map<ename, coverUrl>，提取不到返回空 Map。
 */
async function loadDefaultCoversFromSkinList() {
  const map = new Map();
  try {
    const data = await fetchJson(SKIN_LIST_URL);
    // heroskinlist.json 结构可能随版本变化，这里做容错遍历。
    const candidates = Array.isArray(data) ? data : (Array.isArray(data.data) ? data.data : []);
    for (const item of candidates) {
      if (!item || typeof item !== 'object') continue;
      const ename = item.ename ?? item.hero_id ?? item.id;
      if (ename == null) continue;
      const cover = item.cover || item.skin_cover || item.bigskin || item.img || '';
      const name = String(item.name || item.skin_name || '');
      const isDefault = name.includes('默认') || name.includes('经典') || name.includes('原皮') || !name;
      if (cover && (isDefault || !map.has(String(ename)))) {
        map.set(String(ename), cover);
      }
    }
  } catch (err) {
    console.warn(`⚠️  读取 heroskinlist.json 失败，回退到 URL 拼接方案：${err.message}`);
  }
  return map;
}

function defaultPortraitUrl(ename, coverMap) {
  const cover = coverMap.get(String(ename));
  if (cover) return cover;
  return `${SKIN_BASE}/${ename}/${ename}-bigskin-1.jpg`;
}

// ---------- 下载 ----------
async function downloadOne(hero, coverMap) {
  const ename = String(hero.ename);
  const file = path.join(OUT_DIR, `${ename}.jpg`);
  const url = defaultPortraitUrl(ename, coverMap);

  if (!FORCE && await fileExistsAndValid(file)) {
    return { ok: true, skipped: true, hero, url };
  }

  let lastErr = null;
  for (let attempt = 1; attempt <= MAX_RETRY; attempt += 1) {
    try {
      const res = await fetchWithTimeout(url);
      if (res.status === 404 || res.status === 403) {
        return { ok: false, status: res.status, hero, url };
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const ct = res.headers.get('content-type') || '';
      if (!/image/i.test(ct)) throw new Error(`返回内容不是图片: ${ct || '未知类型'}`);

      const tmp = `${file}.part`;
      await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));

      const st = await stat(tmp);
      if (st.size < MIN_VALID_BYTES) {
        await unlink(tmp).catch(() => {});
        throw new Error(`文件过小 (${st.size} B)，可能不是有效图片`);
      }
      await rename(tmp, file);
      return { ok: true, hero, url };
    } catch (err) {
      lastErr = err;
      await unlink(`${file}.part`).catch(() => {});
      if (attempt < MAX_RETRY) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  return { ok: false, error: lastErr ? lastErr.message : '未知错误', hero, url };
}

// ---------- 并发池 ----------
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

// ---------- 主流程 ----------
async function main() {
  console.log('📥 拉取英雄列表...');
  const heroes = await loadHeroList();
  console.log(`✅ 共 ${heroes.length} 位英雄`);

  console.log('📥 尝试从 heroskinlist.json 获取默认皮肤封面...');
  const coverMap = await loadDefaultCoversFromSkinList();
  console.log(`✅ 已获取 ${coverMap.size} 个封面映射`);

  await mkdir(OUT_DIR, { recursive: true });
  console.log(`📁 输出目录: ${OUT_DIR}`);
  console.log(`⚙️  并发 ${CONCURRENCY} · 重试 ${MAX_RETRY} · ${FORCE ? '强制覆盖' : '跳过已有'}\n`);

  let done = 0;
  let ok = 0;
  let skipped = 0;
  const failedList = [];

  const results = await runPool(heroes, CONCURRENCY, async (hero) => {
    const r = await downloadOne(hero, coverMap);
    done += 1;
    if (r.ok && r.skipped) {
      skipped += 1;
      console.log(`[${String(done).padStart(3)}/${heroes.length}] ⏭  ${hero.cname} (${hero.ename})`);
    } else if (r.ok) {
      ok += 1;
      console.log(`[${String(done).padStart(3)}/${heroes.length}] ✓  ${hero.cname} (${hero.ename})`);
    } else {
      failedList.push({ hero, reason: r.status || r.error });
      console.log(`[${String(done).padStart(3)}/${heroes.length}] ✗  ${hero.cname} (${hero.ename}) — ${r.status || r.error}`);
    }
    return r;
  });

  // 生成映射
  const byName = {};
  const byEname = {};
  for (const r of results) {
    if (!r || !r.ok) continue;
    const rel = path.relative(ROOT, path.join(OUT_DIR, `${r.hero.ename}.jpg`)).split(path.sep).join('/');
    byName[r.hero.cname] = rel;
    byEname[String(r.hero.ename)] = {
      cname: r.hero.cname,
      skin_name: r.hero.skin_name || '',
      portrait: rel,
      source: r.url
    };
  }

  const meta = {
    generatedAt: new Date().toISOString(),
    source: HERO_LIST_URL,
    total: heroes.length,
    downloaded: ok,
    skipped,
    failed: failedList.length,
    byName,
    byEname
  };

  const jsonPath = path.join(OUT_DIR, 'standings.json');
  const jsPath = path.join(OUT_DIR, 'portraits.js');
  await writeFile(jsonPath, JSON.stringify(meta, null, 2));
  await writeFile(
    jsPath,
    `/* 自动生成，请勿手动修改。运行 node scripts/fetch-hero-standings.mjs 重新生成。 */\n` +
    `window.WordDuelPortraits = ${JSON.stringify(byName, null, 2)};\n`
  );

  console.log('\n──────── 结果 ────────');
  console.log(`下载 ${ok} · 跳过 ${skipped} · 失败 ${failedList.length}`);
  console.log(`清单 JSON: ${jsonPath}`);
  console.log(`清单 JS  : ${jsPath}`);
  if (failedList.length) {
    console.log('\n失败列表:');
    for (const f of failedList) {
      console.log(`  - ${f.hero.cname} (${f.hero.ename}): ${f.reason}`);
    }
  }
}

main().catch((err) => {
  console.error('\n❌ 脚本执行失败:', err);
  process.exit(1);
});