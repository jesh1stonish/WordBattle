#!/usr/bin/env node
/*
 * 扫描 assets/heroes/<英雄id>/audio 与 assets/heroes/<英雄id>/skills，
 * 生成英雄素材清单 assets/heroes/manifest.js（供 hero-assets.js 读取）。
 *
 * 约定：
 *   - 语音放在 assets/heroes/<id>/audio/，按文件名关键字映射到事件：
 *       select（选择/登场语音）、skill（技能）、hit（命中）、win（胜利）；
 *     只有一个语音文件时默认作为 select，在角色选择时播放。
 *   - 技能贴图放在 assets/heroes/<id>/skills/，按文件名关键字映射：
 *       basic（普攻）、skill（大招技能贴图，释放技能时展示）；
 *     只有一个贴图文件时默认作为 skill。
 *
 * 用法：node scripts/build-hero-assets.mjs
 */
import { readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HEROES_DIR = path.join(ROOT, 'assets', 'heroes');
const OUT_FILE = path.join(HEROES_DIR, 'manifest.js');

const AUDIO_EXT = /\.(mp3|wav|ogg|m4a|aac|flac)$/i;
const IMAGE_EXT = /\.(png|jpe?g|webp|svg|gif)$/i;

const AUDIO_EVENTS = [
  { key: 'select', re: /(select|choose|pick|voice|hello|登场|选择|语音|台词|出场)/i },
  { key: 'skill', re: /(skill|ultimate|大招|技能)/i },
  { key: 'hit', re: /(hit|attack|命中|攻击|受击)/i },
  { key: 'win', re: /(win|victory|胜利|获胜|击杀|kill)/i }
];
const AUDIO_FALLBACK = ['select', 'skill', 'hit', 'win'];

const SKILL_KEYS = [
  { key: 'passive', re: /^passive\./i },
  { key: 'skill1', re: /^skill1\./i },
  { key: 'skill2', re: /^skill2\./i },
  { key: 'skill3', re: /^skill3\./i },
  { key: 'basic', re: /(basic|normal|普通攻击|普攻)/i },
  { key: 'skill', re: /(skill|ultimate|大招|技能|终极)/i }
];
// 兼容旧目录里的中文技能名文件（如 火力压制.png）→ 归入 skill（大招）键
const SKILL_FALLBACK = ['skill', 'basic'];

async function listFiles(dir, pattern) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || !pattern.test(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const st = await stat(full);
    if (st.size > 0) files.push(entry.name);
  }
  return files.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
}

function assign(files, rules, fallbackOrder) {
  const result = {};
  const rest = [];
  for (const name of files) {
    const rule = rules.find((item) => item.re.test(name));
    if (rule && !result[rule.key]) result[rule.key] = name;
    else rest.push(name);
  }
  for (const name of rest) {
    const key = fallbackOrder.find((candidate) => !result[candidate]);
    if (!key) break;
    result[key] = name;
  }
  return result;
}

function toUrl(heroId, folder, name) {
  return ['assets', 'heroes', heroId, folder, name].join('/');
}

function stableMap(map) {
  const ordered = {};
  Object.keys(map).sort().forEach((key) => { ordered[key] = map[key]; });
  return ordered;
}

async function main() {
  const dirents = await readdir(HEROES_DIR, { withFileTypes: true });
  const heroIds = dirents
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const manifest = {};
  const summary = [];
  for (const heroId of heroIds) {
    const audioFiles = await listFiles(path.join(HEROES_DIR, heroId, 'audio'), AUDIO_EXT);
    const skillFiles = await listFiles(path.join(HEROES_DIR, heroId, 'skills'), IMAGE_EXT);
    if (!audioFiles.length && !skillFiles.length) continue;

    const entry = {};
    const audioMap = assign(audioFiles, AUDIO_EVENTS, AUDIO_FALLBACK);
    const skillMap = assign(skillFiles, SKILL_KEYS, SKILL_FALLBACK);

    const audio = {};
    Object.keys(audioMap).forEach((key) => { audio[key] = toUrl(heroId, 'audio', audioMap[key]); });
    const skills = {};
    Object.keys(skillMap).forEach((key) => { skills[key] = toUrl(heroId, 'skills', skillMap[key]); });

    if (Object.keys(skills).length) entry.skills = stableMap(skills);
    if (Object.keys(audio).length) entry.audio = stableMap(audio);
    manifest[heroId] = entry;
    summary.push(`${heroId}: audio=[${Object.keys(audio).join(',') || '-'}] skills=[${Object.keys(skills).join(',') || '-'}]`);
  }

  const out = '/* 自动生成，请勿手动修改。运行 node scripts/build-hero-assets.mjs 重新生成。 */\n'
    + 'window.WordDuelHeroAssets = ' + JSON.stringify(manifest, null, 2) + ';\n';
  await writeFile(OUT_FILE, out, 'utf8');
  console.log('已生成', path.relative(ROOT, OUT_FILE));
  summary.forEach((line) => console.log('  ' + line));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
