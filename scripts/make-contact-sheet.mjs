// 把 preview 目录下某英雄某动画的多帧拼接成一张 contact sheet，方便人工检查动画连贯性
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './png-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function contactSheet(heroId, anim) {
  const dir = path.join(ROOT_DIR, 'assets', 'preview', heroId, anim);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('-plain.png')).sort();
  if (!files.length) { console.log('no frames:', dir); return; }
  const frames = files.map((f) => decodePng(fs.readFileSync(path.join(dir, f))));
  // 各帧尺寸可能不同（bounds 随动画变化），取最大宽高作为统一格子，居中贴入
  const fw = Math.max(...frames.map((f) => f.width));
  const fh = Math.max(...frames.map((f) => f.height));
  const gap = 10, label = 24;
  const W = files.length * fw + (files.length + 1) * gap;
  const H = fh + label + gap;
  const out = new Uint8Array(W * H * 4);
  for (let p = 0; p < W * H; p += 1) { out[p * 4] = 24; out[p * 4 + 1] = 27; out[p * 4 + 2] = 38; out[p * 4 + 3] = 255; }
  frames.forEach((fr, i) => {
    const ox = gap + i * (fw + gap) + Math.floor((fw - fr.width) / 2);
    const oy = label + gap + Math.floor((fh - fr.height) / 2);
    for (let y = 0; y < fr.height; y += 1) {
      const src = y * fr.width * 4;
      const dst = ((oy + y) * W + ox) * 4;
      out.set(fr.data.subarray(src, src + fr.width * 4), dst);
    }
  });
  const outPath = path.join(dir, 'contact-sheet.png');
  fs.writeFileSync(outPath, encodePng(W, H, out, { level: 6 }));
  console.log('saved', outPath, `${W}x${H}`);
}

const [,, heroArg, animArg] = process.argv;
const heroes = heroArg === 'all' ? ['liu-shan', 'hou-yi', 'lu-ban'] : [heroArg];
const anims = animArg === 'all' ? ['idle', 'attack'] : [animArg || 'idle'];
for (const h of heroes) for (const a of anims) contactSheet(h, a);
