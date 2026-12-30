/*
 * 生成英雄 Spine 角色素材（全部有原型图的英雄）：
 *   输入：assets/heroes/<英雄id>/model2d/ 下的 2D 模型原型立绘（PNG 直接读取；JPG 等先经
 *         本机 Edge / Chrome 无头模式转码为 PNG；目录内有多张图时优先取 PNG，按文件名排序取第一张）
 *   输出：assets/spine/<英雄id>/<英雄id>.png    压缩后的图集贴图
 *         assets/spine/<英雄id>/<英雄id>.atlas  libgdx 图集描述
 *         assets/spine/<英雄id>/<英雄id>.json   Spine 4.2 骨架与动画
 *         assets/spine/<英雄id>/data.js         浏览器直接可用的数据包（含 atlas 文本与骨架 JSON，支持 file://）
 *         assets/spine/rigs.js                  骨架清单（window.WordDuelSpineRigs，供 spine-stage.js 判断）
 *
 * 两类配置：
 *   - HERO_CONFIGS：逐英雄定制的 4 位（刘禅 / 后羿 / 鲁班七号 / 狄仁杰），多边形与骨骼手工调整；
 *   - 自动配置：其余在 heroes.js 中且 model2d 目录有原型图的英雄，抠图 alpha 读取后按前景包围盒
 *     推导 head / armL / armR / legL / legR / body 六个部件与骨骼枢轴，按 role 选用
 *     SKILL_SPECS 中的通用职业三档技能（archer / mage / assassin / warrior / tank / support）。
 * 每个角色会被切分为 6 个部件：head / body / armL / armR / legL / legR，
 * 每个部件绑定到独立的 Spine 骨骼上，通过骨骼旋转 / 位移 / 缩放完成动作。
 * 动画：idle / attack / hit / ko / win + 三档技能 skill1（连对 2 题）/ skill2（连对 3 题）/ skill3（连对 4 题）。
 *
 * 运行：
 *   node scripts/build-spine-heroes.mjs              重新生成全部英雄
 *   node scripts/build-spine-heroes.mjs hou-yi lu-ban 只生成指定英雄
 *   SPINE_PREVIEW=1 node scripts/build-spine-heroes.mjs  额外输出部件着色预览图（检查切分范围）
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './png-utils.mjs';
import { transcodeImageToPng } from './browser-image.mjs';
import { segmentParts, buildWeightedMesh, PART_PARENT } from './spine-rigger-v2.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const round = (value, digits = 2) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const SLOT_ORDER = ['legL', 'legR', 'body', 'armL', 'armR', 'head'];
const SLOT_BONE = { legL: 'legL', legR: 'legR', body: 'body', armL: 'armL', armR: 'armR', head: 'head' };

/* -------------------------------------------------------------------------- */
/* 英雄配置（原型图坐标系为源图像素，Y 向下；骨骼坐标在生成时转换为 Spine 世界坐标 Y 向上） */
/* -------------------------------------------------------------------------- */

export const HERO_CONFIGS = [
  {
    id: 'liu-shan',
    name: '刘禅',
    title: '暴走机关',
    hash: 'liu-shan-baozou-v1',
    atlasScale: 0.36,
    atlasWidth: 1024,
    atlasPadding: 2,
    dilateRadius: 3,
    groundY: 2205,
    groundCenterX: 1240,
    topMargin: 96,
    width: 2232,
    x: 125 - 1240,
    motionScale: 1,
    fit: 0.9,
    skillStyle: 'liushan',
    polygons: {
      head: [
        1020, 80, 1120, 60, 1340, 60, 1440, 170, 1520, 200, 1600, 290, 1680, 420, 1740, 560,
        1750, 670, 1690, 700, 1640, 730, 1590, 770, 1550, 830, 1540, 900, 1555, 1020, 1538, 1060,
        1470, 1075, 1320, 1068, 1140, 1060, 1085, 1005, 1062, 950, 1055, 900, 1020, 870, 985, 835,
        965, 790, 950, 730, 935, 670, 925, 610, 900, 580, 830, 540, 880, 500, 900, 400, 880, 320,
        940, 270, 1010, 300, 1050, 230, 1000, 190, 1060, 140
      ],
      armL: [
        330, 1120, 389, 1072, 472, 1042, 622, 1033, 789, 1064, 922, 1111, 989, 1172, 1002, 1267,
        967, 1356, 944, 1467, 900, 1567, 850, 1660, 810, 1710, 730, 1765, 640, 1785, 520, 1760,
        400, 1725, 300, 1715, 220, 1675, 150, 1630, 118, 1530, 118, 1385, 138, 1280, 160, 1195,
        196, 1135, 260, 1100
      ],
      armR: [
        1793, 800, 1860, 753, 1943, 743, 1989, 701, 2082, 707, 2129, 774, 2196, 867,
        2247, 944, 2265, 1037, 2255, 1135, 2232, 1213, 2196, 1265, 2180, 1363, 2129, 1425,
        2061, 1366, 1953, 1355, 1881, 1311, 1824, 1265, 1808, 1213, 1762, 1094, 1762, 1017,
        1796, 996
      ],
      legL: [
        730, 1750, 1000, 1712, 1165, 1706, 1225, 1900, 1235, 2080, 1210, 2200, 1100, 2240,
        900, 2240, 690, 2240, 620, 2195, 628, 2140, 640, 2100, 680, 2060, 735, 2010, 778, 1940,
        792, 1850, 760, 1780
      ],
      legR: [
        1500, 1734, 1780, 1710, 2100, 2070, 2080, 2166, 1900, 2174, 1740, 2230, 1500, 2230,
        1440, 2130, 1440, 1890, 1460, 1790
      ]
    },
    bones: [
      { name: 'root', parent: null, source: [1240, 2205] },
      { name: 'body', parent: 'root', source: [1240, 1585] },
      { name: 'head', parent: 'body', source: [1260, 1075] },
      { name: 'armL', parent: 'body', source: [760, 1325] },
      { name: 'armR', parent: 'body', source: [1920, 1305] },
      { name: 'legL', parent: 'body', source: [1000, 1645] },
      { name: 'legR', parent: 'body', source: [1640, 1645] }
    ]
  },
  {
    // 后羿：左手持巨弓（画面左侧），右手持巨剑 / 灼日箭刃（画面右侧），背后悬浮符文板
    id: 'hou-yi',
    name: '后羿',
    title: '半神之弓',
    hash: 'hou-yi-shen-gong-v1',
    atlasScale: 0.36,
    atlasWidth: 1024,
    atlasPadding: 2,
    dilateRadius: 3,
    groundY: 1860,
    groundCenterX: 970,
    topMargin: 110,
    width: 1512,
    x: 280 - 970,
    motionScale: 0.83,
    fit: 0.9,
    skillStyle: 'houyi',
    polygons: {
      head: [
        575, 570, 640, 510, 700, 470, 790, 405, 880, 355, 960, 350, 1010, 375, 1045, 430,
        1080, 470, 1160, 500, 1230, 560, 1280, 640, 1300, 730, 1295, 810, 1275, 860,
        1340, 890, 1420, 960, 1490, 1040, 1550, 1090, 1600, 1140, 1610, 1200, 1590, 1270,
        1530, 1320, 1470, 1335, 1410, 1290, 1350, 1230, 1290, 1200, 1240, 1165,
        1190, 1160, 1120, 1165, 1040, 1160, 950, 1155, 860, 1145, 780, 1130, 710, 1105,
        645, 1070, 605, 1020, 590, 1070, 550, 1125, 510, 1100, 502, 1020, 510, 930,
        515, 840, 530, 750, 550, 680, 560, 620
      ],
      armL: [
        280, 905, 330, 910, 380, 1000, 455, 1060, 511, 1120, 560, 1140,
        650, 1020, 740, 990, 800, 1060, 830, 1150, 800, 1240, 740, 1310, 690, 1360,
        640, 1420, 640, 1500, 590, 1560, 520, 1550, 440, 1480, 365, 1400, 310, 1250, 282, 1100
      ],
      armR: [
        1030, 1160, 1100, 1100, 1180, 1080, 1260, 1140, 1290, 1220, 1300, 1280,
        1380, 1300, 1540, 1340, 1700, 1400, 1810, 1480, 1810, 1600, 1740, 1660, 1790, 1720,
        1700, 1790, 1520, 1810, 1360, 1780, 1210, 1740, 1040, 1710, 950, 1700, 880, 1660,
        870, 1580, 930, 1500, 990, 1430, 1000, 1350, 1000, 1260
      ],
      legL: [
        620, 1480, 760, 1490, 800, 1560, 760, 1680, 700, 1790, 640, 1850, 560, 1850,
        540, 1760, 560, 1640, 590, 1540
      ],
      legR: [
        1200, 1560, 1340, 1570, 1430, 1640, 1450, 1750, 1400, 1820, 1320, 1860, 1260, 1830,
        1210, 1740, 1160, 1700, 1160, 1640
      ]
    },
    bones: [
      { name: 'root', parent: null, source: [970, 1860] },
      { name: 'body', parent: 'root', source: [960, 1400] },
      { name: 'head', parent: 'body', source: [950, 1120] },
      { name: 'armL', parent: 'body', source: [780, 1130] },
      { name: 'armR', parent: 'body', source: [1100, 1160] },
      { name: 'legL', parent: 'body', source: [760, 1470] },
      { name: 'legR', parent: 'body', source: [1200, 1520] }
    ]
  },
  {
    // 鲁班七号：左手举木制机关弩（画面左侧），右手为巨型鲨嘴炮（画面右侧），跳跃姿态
    id: 'lu-ban',
    name: '鲁班七号',
    title: '机关造物',
    hash: 'lu-ban-jiguan-v1',
    atlasScale: 0.36,
    atlasWidth: 1024,
    atlasPadding: 2,
    dilateRadius: 3,
    groundY: 1712,
    groundCenterX: 1050,
    topMargin: 300,
    width: 1736,
    x: 330 - 1050,
    motionScale: 0.67,
    fit: 0.86,
    skillStyle: 'luban',
    polygons: {
      head: [
        920, 320, 1100, 300, 1300, 300, 1440, 310, 1500, 360, 1520, 450, 1510, 540,
        1545, 610, 1585, 650, 1575, 720, 1520, 760, 1460, 730, 1400, 700, 1370, 760,
        1350, 860, 1320, 980, 1270, 1060, 1200, 1095, 1120, 1110, 980, 1110, 870, 1090,
        800, 1040, 760, 960, 700, 900, 660, 820, 640, 740, 650, 620, 670, 520, 720, 440,
        800, 380, 860, 340
      ],
      armL: [
        330, 1010, 350, 900, 370, 800, 520, 790, 600, 820, 650, 880, 720, 920, 760, 980,
        850, 1060, 960, 1080, 1030, 1120, 1040, 1200, 960, 1250, 860, 1290, 760, 1290,
        700, 1260, 640, 1310, 600, 1280, 620, 1180, 600, 1100, 470, 1110, 360, 1120, 320, 1060
      ],
      armR: [
        1190, 1020, 1240, 940, 1330, 870, 1340, 760, 1500, 720, 1750, 740, 1950, 800,
        2060, 940, 2080, 1100, 2040, 1250, 1920, 1330, 1740, 1360, 1540, 1340, 1380, 1310,
        1260, 1300, 1190, 1220, 1180, 1120
      ],
      legL: [
        950, 1225, 1120, 1235, 1170, 1300, 1175, 1390, 1120, 1450, 1070, 1480, 980, 1485,
        880, 1470, 840, 1440, 850, 1370, 880, 1330, 895, 1270
      ],
      legR: [
        1100, 1380, 1160, 1340, 1230, 1360, 1280, 1430, 1275, 1530, 1240, 1620, 1215, 1690,
        1140, 1720, 1050, 1715, 970, 1680, 935, 1600, 930, 1520, 960, 1450, 1020, 1410
      ]
    },
    bones: [
      { name: 'root', parent: null, source: [1050, 1712] },
      { name: 'body', parent: 'root', source: [1070, 1330] },
      { name: 'head', parent: 'body', source: [1080, 1110] },
      { name: 'armL', parent: 'body', source: [920, 1160] },
      { name: 'armR', parent: 'body', source: [1300, 1150] },
      { name: 'legL', parent: 'body', source: [1010, 1330] },
      { name: 'legR', parent: 'body', source: [1140, 1370] }
    ]
  },
  {
    // 狄仁杰：半身宣传图手工描边抠出的透明 PNG（手抵下巴、右手持卷轴），无腿，
    // 下摆左右两片腰甲充当 legL / legR，用于微小的重心起伏
    id: 'di-renjie',
    name: '狄仁杰',
    title: '断案大师',
    hash: 'di-renjie-duan-an-v1',
    atlasScale: 0.52,
    atlasWidth: 1024,
    atlasPadding: 2,
    dilateRadius: 3,
    groundY: 882,
    groundCenterX: 1150,
    topMargin: 0,
    width: 1538,
    x: 280 - 1150,
    motionScale: 0.42,
    fit: 0.92,
    skillStyle: 'derenjie',
    polygons: {
      head: [
        1290, 290, 1262, 286, 1250, 270, 1230, 258, 1200, 254, 1172, 250, 1152, 250,
        1140, 236, 1130, 208, 1098, 185, 1070, 140, 1066, 100, 1074, 56, 1094, 28,
        1130, 8, 1180, 0, 1235, 0, 1270, 18, 1290, 46, 1297, 92, 1294, 140, 1286, 186,
        1276, 214, 1282, 250
      ],
      armL: [
        1252, 264, 1254, 278, 1235, 288, 1229, 306, 1230, 322, 1220, 338, 1205, 354,
        1188, 380, 1165, 420, 1148, 440, 1142, 480, 1125, 530, 1100, 575, 1085, 610,
        1060, 640, 1030, 670, 1000, 690, 965, 712, 925, 735, 885, 760, 850, 782,
        818, 795, 790, 802, 756, 798, 742, 778, 744, 748, 765, 716, 796, 684,
        828, 650, 858, 616, 880, 586, 896, 552, 908, 516, 924, 484, 944, 452,
        970, 432, 998, 414, 1028, 402, 1060, 378, 1080, 348, 1106, 352, 1128, 328,
        1145, 298, 1165, 272, 1195, 254, 1225, 252
      ],
      armR: [
        1445, 560, 1500, 572, 1560, 556, 1602, 528, 1645, 502, 1700, 496, 1760, 492,
        1810, 490, 1860, 495, 1900, 505, 1910, 512, 1920, 518, 1920, 550, 1912, 554,
        1898, 560, 1884, 567, 1872, 575, 1868, 583, 1858, 592, 1842, 604, 1838, 614,
        1838, 650, 1834, 700, 1828, 760, 1824, 820, 1820, 838, 1836, 845, 1860, 846,
        1885, 847, 1905, 850, 1920, 856, 1920, 882, 1590, 882, 1582, 870, 1568, 850,
        1552, 820, 1538, 790, 1522, 762, 1505, 735, 1490, 712, 1475, 695, 1465, 675,
        1458, 656, 1452, 620, 1448, 590
      ],
      legL: [
        1040, 800, 1090, 800, 1140, 760, 1170, 730, 1220, 720, 1252, 730, 1252, 882,
        1080, 882, 1040, 860
      ],
      legR: [
        1252, 730, 1300, 700, 1360, 690, 1420, 700, 1440, 730, 1444, 882, 1252, 882
      ]
    },
    bones: [
      { name: 'root', parent: null, source: [1150, 882] },
      { name: 'body', parent: 'root', source: [1190, 640] },
      { name: 'head', parent: 'body', source: [1200, 285] },
      { name: 'armL', parent: 'body', source: [1090, 420] },
      { name: 'armR', parent: 'body', source: [1450, 575] },
      { name: 'legL', parent: 'body', source: [1160, 780] },
      { name: 'legR', parent: 'body', source: [1340, 760] }
    ]
  }
];

/* -------------------------------------------------------------------------- */
/* 通用英雄配置（其余有原型图的英雄按 role 自动生成，部件范围在读取抠图后推导）         */
/* -------------------------------------------------------------------------- */

const ROLE_SKILL_STYLE = { '射手': 'archer', '法师': 'mage', '刺客': 'assassin', '战士': 'warrior', '坦克': 'tank', '辅助': 'support' };

function hasPrototypeImage(id) {
  const dir = path.join(ROOT_DIR, 'assets', 'heroes', id, 'model2d');
  try {
    return fs.readdirSync(dir).some((name) => /\.(png|jpe?g|webp)$/i.test(name) && !name.startsWith('.'));
  } catch (error) {
    return false;
  }
}

function autoConfigFor(hero) {
  return {
    id: hero.id,
    name: hero.name,
    title: hero.title,
    hash: `${hero.id}-auto-v1`,
    auto: true,
    atlasScale: 1,
    atlasWidth: 1024,
    atlasPadding: 2,
    dilateRadius: 3,
    groundY: 331,
    groundCenterX: 360,
    topMargin: 0,
    width: 720,
    x: 0,
    motionScale: 0.16,
    fit: 0.92,
    skillStyle: ROLE_SKILL_STYLE[hero.role] || 'warrior'
  };
}

// 按抠图 alpha 推导航：头（顶部）/ 左右臂（中段两侧）/ 左右下摆（底部）/ 身体（其余），
// 以及各部件骨骼枢轴与地面基准点（全部为源图像素）
function deriveAutoParts(alpha, width, height) {
  const colCnt = new Int32Array(width);
  const rowCnt = new Int32Array(height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (alpha[row + x] >= 128) { colCnt[x] += 1; rowCnt[y] += 1; }
    }
  }
  let x0 = width, y0 = height, x1 = 0, y1 = 0;
  for (let x = 0; x < width; x += 1) if (colCnt[x] >= 2) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
  for (let y = 0; y < height; y += 1) if (rowCnt[y] >= 2) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0 || y1 <= y0) throw new Error('抠图结果为空，无法推导部件');
  const W = x1 - x0 + 1;
  const H = y1 - y0 + 1;

  // 头部水平范围：取顶部 30% 高度内前景像素的包围范围，并保证至少 36% 宽
  const topEnd = y0 + Math.floor(H * 0.3);
  let hx0 = width, hx1 = 0;
  for (let y = y0; y <= Math.min(y1, topEnd); y += 1) {
    const row = y * width;
    for (let x = x0; x <= x1; x += 1) {
      if (alpha[row + x] >= 128) { if (x < hx0) hx0 = x; if (x > hx1) hx1 = x; }
    }
  }
  if (hx1 <= hx0) { hx0 = x0 + W * 0.32; hx1 = x0 + W * 0.68; }
  const headCx = (hx0 + hx1) / 2;
  const headW = Math.max(hx1 - hx0, W * 0.36);
  hx0 = Math.max(x0, headCx - headW / 2 - 4);
  hx1 = Math.min(x1, headCx + headW / 2 + 4);

  // 底部左右分界：取底部 28% 高度前景像素的中位 x
  const botStart = y0 + Math.floor(H * 0.72);
  const xs = [];
  for (let y = botStart; y <= y1; y += 1) {
    const row = y * width;
    for (let x = x0; x <= x1; x += 1) if (alpha[row + x] >= 128) xs.push(x);
  }
  let legMid = x0 + W / 2;
  if (xs.length) { xs.sort((a, b) => a - b); legMid = xs[Math.floor(xs.length / 2)]; }
  legMid = Math.max(x0 + W * 0.36, Math.min(x0 + W * 0.64, legMid));

  const yHead = Math.round(y0 + H * 0.36);
  const yArmTop = yHead;
  const yArmBottom = Math.round(y0 + H * 0.70);
  const yLegTop = Math.round(y0 + H * 0.72);
  const splitL = Math.round(x0 + W * 0.34);
  const splitR = Math.round(x0 + W * 0.66);
  const pad = 2;
  const rx0 = Math.max(0, x0 - pad);
  const rx1 = Math.min(width, x1 + 1 + pad);
  const ry0 = Math.max(0, y0 - pad);
  const ry1 = Math.min(height, y1 + 1 + pad);

  const polygons = {
    head: [hx0, ry0, hx1, ry0, Math.min(width, hx1 + 6), yHead, Math.max(0, hx0 - 6), yHead],
    armL: [rx0, yArmTop, splitL, yArmTop, splitL, yArmBottom, rx0, yArmBottom],
    armR: [splitR, yArmTop, rx1, yArmTop, rx1, yArmBottom, splitR, yArmBottom],
    legL: [rx0, yLegTop, legMid, yLegTop, legMid, ry1, rx0, ry1],
    legR: [legMid, yLegTop, rx1, yLegTop, rx1, ry1, legMid, ry1]
  };

  const cx = (x0 + x1) / 2;
  const legLcx = (rx0 + legMid) / 2;
  const legRcx = (legMid + rx1) / 2;
  const groundY = Math.min(height - 1, y1 + 1);
  const groundCenterX = Math.round(legMid);
  const motionScale = Math.max(0.09, Math.min(0.6, (0.42 * H) / 882));
  return {
    polygons,
    bones: [
      { name: 'root', parent: null, source: [groundCenterX, groundY] },
      { name: 'body', parent: 'root', source: [Math.round(cx), Math.round(y0 + H * 0.58)] },
      { name: 'head', parent: 'body', source: [Math.round(headCx), yHead - 6] },
      { name: 'armL', parent: 'body', source: [splitL, yArmTop + 8] },
      { name: 'armR', parent: 'body', source: [splitR, yArmTop + 8] },
      { name: 'legL', parent: 'body', source: [Math.round(legLcx), yLegTop + 4] },
      { name: 'legR', parent: 'body', source: [Math.round(legRcx), yLegTop + 4] }
    ],
    groundY,
    groundCenterX,
    topMargin: Math.max(0, y0 - pad),
    width: W,
    x: 280 - groundCenterX,
    motionScale: round(motionScale, 3)
  };
}

/*
 * 为配置生成蒙皮权重网格（mesh + 2-骨骼权重），消除"硬纸板"僵硬。
 * 自动配置与手工配置（刘禅/后羿/鲁班/狄仁杰）共用。
 */
function buildConfigMesh(config) {
  const boneByName = {};
  for (const bone of config.bones) boneByName[bone.name] = bone.source;

  const _mesh = {};
  for (const name of Object.keys(config.polygons)) {
    const bone = boneByName[name];
    if (!bone) continue;
    const parentName = PART_PARENT[name] || 'body';
    const parent = boneByName[parentName] || bone;
    // 网格细分数：肢体沿长度方向多分几格，让弯曲更平滑
    const cols = 2;
    const rows = (name === 'legL' || name === 'legR' || name === 'armL' || name === 'armR') ? 4 : 3;
    // 用部件多边形包围盒作为网格区域
    const poly = config.polygons[name];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < poly.length; i += 2) {
      if (poly[i] < minX) minX = poly[i];
      if (poly[i] > maxX) maxX = poly[i];
      if (poly[i + 1] < minY) minY = poly[i + 1];
      if (poly[i + 1] > maxY) maxY = poly[i + 1];
    }
    const bounds = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    _mesh[name] = buildWeightedMesh(name, bounds, bone, parent, cols, rows, 0.55);
  }
  return _mesh;
}

/*
 * v2 自动配置：改用密度轮廓切分（沿 alpha 轮廓定位颈/肩/髋），
 * 并额外计算每个部件的蒙皮权重网格（mesh + 2-骨骼权重），消除"硬纸板"僵硬。
 * 返回结构与旧版 deriveAutoParts 兼容（polygons / bones / groundY / ...），
 * 额外带 config._mesh（供 buildHero 生成带权重的 mesh attachment）。
 */
function deriveAutoPartsV2(alpha, width, height) {
  // 二值化 alpha（接受 0-255 原始 alpha，阈值 128）
  const bin = new Uint8Array(width * height);
  for (let p = 0; p < width * height; p += 1) bin[p] = alpha[p] >= 128 ? 1 : 0;

  const result = segmentParts(bin, width, height);
  const { polygons, bones } = result;

  const _mesh = buildConfigMesh({ polygons, bones });

  return {
    polygons,
    bones,
    groundY: result.groundY,
    groundCenterX: result.groundCenterX,
    topMargin: result.topMargin,
    width: result.width,
    x: result.x,
    motionScale: result.motionScale,
    hasLegs: result.hasLegs,
    _mesh
  };
}

/* -------------------------------------------------------------------------- */
/* 图像处理                                                                    */
/* -------------------------------------------------------------------------- */

/*
 * 生成带权重的 mesh attachment JSON（Spine 4.2）。
 *
 * mesh.uvs / mesh.triangles 已在 buildWeightedMesh 中按部件包围盒归一化好；
 * 这里把每个顶点的世界坐标转成"相对绑定骨骼的本地坐标"，并按 2-骨骼权重
 * 输出 Spine 的变长 vertices 数组：
 *   每顶点 = [骨骼数, (骨骼槽位索引, 本地x, 本地y, 权重) × 骨骼数]
 *
 * 关键：uvs 基于"部件图集 region 的左上角为原点"，而 region 是部件包围盒
 * 按 atlasScale 缩放后的图；Spine 用 uvs 在 region 内采样纹理。权重里的
 * 本地坐标则用源图世界单位（未缩放），Spine 渲染时按 mesh 的 width/height
 * （源图尺寸）与 region 尺寸的比例做 UV 映射。
 */
function buildMeshAttachmentJson(name, mesh, bounds, boneWorld, toWorld, boneIndex) {
  const parentName = PART_PARENT[name];
  const bone = boneWorld[SLOT_BONE[name] || name];
  const parentBone = boneWorld[parentName] || bone;

  // 顶点本地坐标（相对各自绑定骨骼）
  const vertices = [];
  for (const v of mesh.weightVertices) {
    // 顶点世界坐标（源图像素 → world，Y 向上）
    const w = toWorld([v.x, v.y]);
    // 绑定骨骼列表：本骨骼 + 父骨骼
    const binds = v.bones; // [{name, w}]
    const out = [binds.length];
    for (const bind of binds) {
      const b = bind.name === name ? bone : parentBone;
      const idx = boneIndex[bind.name] != null ? boneIndex[bind.name] : 0;
      // 本地坐标 = 顶点世界 - 骨骼世界（setup pose 无旋转，直接相减）
      const lx = round(w.x - b.x);
      const ly = round(w.y - b.y);
      out.push(idx, lx, ly, bind.w);
    }
    vertices.push(out);
  }

  // 展平为 Spine vertices 数组（变长）
  const flatVertices = [];
  for (const v of vertices) flatVertices.push(...v);

  return {
    type: 'mesh',
    path: name,
    uvs: mesh.uvs,
    triangles: mesh.triangles,
    vertices: flatVertices,
    hull: 4,
    width: bounds.w,
    height: bounds.h
  };
}

function inPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i];
    const yi = poly[i + 1];
    const xj = poly[j];
    const yj = poly[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// 源图自带透明通道（已手工抠图）：保留半透明边缘，只把极低 alpha 的噪点清零
function imageHasCutout(source) {
  const { width, height, data } = source;
  const total = width * height;
  let transparent = 0;
  for (let p = 0; p < total; p += 1) {
    if (data[p * 4 + 3] < 16) transparent += 1;
  }
  return transparent > total * 0.02;
}

function cutoutTransparentBackground(source) {
  const { width, height, data } = source;
  const alpha = new Uint8Array(width * height);
  for (let p = 0; p < width * height; p += 1) {
    const a = data[p * 4 + 3];
    alpha[p] = a < 24 ? 0 : a;
  }
  return alpha;
}

function cutoutWhiteBackground(source) {
  const { width, height, data } = source;
  const visited = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  let top = 0;
  const nearWhite = (p) => data[p * 4] > 236 && data[p * 4 + 1] > 236 && data[p * 4 + 2] > 236;
  const seed = (x, y) => {
    const p = y * width + x;
    if (visited[p]) return;
    if (nearWhite(p)) {
      visited[p] = 1;
      stack[top++] = p;
    } else {
      visited[p] = 2;
    }
  };
  for (let x = 0; x < width; x += 1) {
    seed(x, 0);
    seed(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    seed(0, y);
    seed(width - 1, y);
  }
  while (top > 0) {
    const p = stack[--top];
    visited[p] = 3;
    const x = p % width;
    const y = (p / width) | 0;
    if (x > 0) seed(x - 1, y);
    if (x < width - 1) seed(x + 1, y);
    if (y > 0) seed(x, y - 1);
    if (y < height - 1) seed(x, y + 1);
  }
  const alpha = new Uint8Array(width * height);
  for (let p = 0; p < width * height; p += 1) {
    alpha[p] = visited[p] === 3 ? 0 : 255;
    data[p * 4 + 3] = alpha[p];
  }
  return alpha;
}

function polygonMask(alpha, width, height, poly) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    minX = Math.min(minX, poly[i]);
    maxX = Math.max(maxX, poly[i]);
    minY = Math.min(minY, poly[i + 1]);
    maxY = Math.max(maxY, poly[i + 1]);
  }
  minX = Math.max(0, Math.floor(minX));
  minY = Math.max(0, Math.floor(minY));
  maxX = Math.min(width - 1, Math.ceil(maxX));
  maxY = Math.min(height - 1, Math.ceil(maxY));
  const mask = new Uint8Array(width * height);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const p = y * width + x;
      if (alpha[p] && inPolygon(x + 0.5, y + 0.5, poly)) mask[p] = 1;
    }
  }
  return mask;
}

function dilateMask(mask, width, height, radius) {
  let current = mask;
  for (let pass = 0; pass < radius; pass += 1) {
    const next = new Uint8Array(current);
    for (let y = 1; y < height - 1; y += 1) {
      const row = y * width;
      for (let x = 1; x < width - 1; x += 1) {
        const p = row + x;
        if (current[p]) continue;
        if (current[p - 1] || current[p + 1] || current[p - width] || current[p + width] ||
          current[p - width - 1] || current[p - width + 1] || current[p + width - 1] || current[p + width + 1]) {
          next[p] = 1;
        }
      }
    }
    current = next;
  }
  return current;
}

function computeBounds(mask, width, height) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (!mask[row + x]) continue;
      count += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (count === 0) throw new Error('部件为空');
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, count };
}

// 带掩膜的预乘 alpha 双线性降采样：只采样掩膜内像素，避免把相邻部件或透明区域的颜色带进边缘
function resampleMasked(source, mask, bounds, scale) {
  const { width, data } = source;
  const outW = Math.max(1, Math.round(bounds.w * scale));
  const outH = Math.max(1, Math.round(bounds.h * scale));
  const out = new Uint8Array(outW * outH * 4);
  const stepX = bounds.w / outW;
  const stepY = bounds.h / outH;
  for (let dy = 0; dy < outH; dy += 1) {
    for (let dx = 0; dx < outW; dx += 1) {
      const sx = bounds.x + (dx + 0.5) * stepX - 0.5;
      const sy = bounds.y + (dy + 0.5) * stepY - 0.5;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;
      for (let oy = 0; oy < 2; oy += 1) {
        for (let ox = 0; ox < 2; ox += 1) {
          const wgt = (ox ? fx : 1 - fx) * (oy ? fy : 1 - fy);
          if (wgt <= 0) continue;
          const px = x0 + ox;
          const py = y0 + oy;
          if (px < 0 || py < 0 || px >= width || py >= source.height) continue;
          const p = py * width + px;
          if (!mask[p]) continue;
          const colorWeight = wgt * (data[p * 4 + 3] / 255);
          accR += data[p * 4] * colorWeight;
          accG += data[p * 4 + 1] * colorWeight;
          accB += data[p * 4 + 2] * colorWeight;
          accA += colorWeight;
        }
      }
      const o = (dy * outW + dx) * 4;
      if (accA > 0.0001) {
        out[o] = Math.round(accR / accA);
        out[o + 1] = Math.round(accG / accA);
        out[o + 2] = Math.round(accB / accA);
        out[o + 3] = Math.round(Math.min(1, accA) * 255);
      }
    }
  }
  return { width: outW, height: outH, data: out };
}

function packAtlas(regions, atlasWidth, padding) {
  const sorted = regions.slice().sort((a, b) => b.height - a.height || b.width - a.width);
  let x = padding;
  let y = padding;
  let rowHeight = 0;
  for (const region of sorted) {
    if (x + region.width + padding > atlasWidth) {
      x = padding;
      y += rowHeight + padding;
      rowHeight = 0;
    }
    region.x = x;
    region.y = y;
    x += region.width + padding;
    rowHeight = Math.max(rowHeight, region.height);
  }
  const usedHeight = y + rowHeight + padding;
  let atlasHeight = 64;
  while (atlasHeight < usedHeight) atlasHeight *= 2;
  return { width: atlasWidth, height: atlasHeight };
}

/* -------------------------------------------------------------------------- */
/* 动画                                                                        */
/* -------------------------------------------------------------------------- */

// 平滑插值（两端缓入缓出）关键帧：points = [[time, ...values], ...]
function samplePoints(points, keys, duration, step = 0.04) {
  const frames = [];
  const count = Math.max(1, Math.round(duration / step));
  for (let i = 0; i <= count; i += 1) {
    const t = i === count ? duration : round((i * duration) / count, 3);
    let index = 0;
    while (index < points.length - 2 && t > points[index + 1][0]) index += 1;
    const a = points[index];
    const b = points[Math.min(points.length - 1, index + 1)];
    const span = Math.max(1e-6, b[0] - a[0]);
    let u = Math.min(1, Math.max(0, (t - a[0]) / span));
    if (t <= a[0]) u = 0;
    if (t >= b[0] && index >= points.length - 2) u = 1;
    const eased = u * u * (3 - 2 * u);
    const frame = { time: t };
    keys.forEach((key, keyIndex) => {
      const from = a[keyIndex + 1] ?? 0;
      const to = b[keyIndex + 1] ?? 0;
      frame[key] = round(from + (to - from) * eased);
    });
    frames.push(frame);
  }
  return frames;
}

// 周期函数采样（用于 loop 动画），保证首尾自然衔接
function sampleLoop(fn, keys, duration, steps = 40) {
  const frames = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i === steps ? duration : round((i * duration) / steps, 3);
    const phase = (i / steps) * Math.PI * 2;
    const values = fn(phase, t);
    const frame = { time: t };
    keys.forEach((key, keyIndex) => {
      frame[key] = round(values[keyIndex] ?? 0);
    });
    frames.push(frame);
  }
  return frames;
}

function buildAnimation(tracks) {
  const bones = {};
  for (const [boneName, groups] of Object.entries(tracks)) {
    const bone = {};
    if (groups.rotate) bone.rotate = groups.rotate;
    if (groups.translate) bone.translate = groups.translate;
    if (groups.scale) bone.scale = groups.scale;
    if (Object.keys(bone).length) bones[boneName] = bone;
  }
  return { bones };
}

function scaleTranslatePoints(points, scale) {
  if (scale === 1) return points;
  return points.map(([t, x, y]) => [t, x * scale, y * scale]);
}

// 一次性动画：按分段关键姿态平滑采样
function buildTimedAnimation(spec, motionScale) {
  const tracks = {};
  for (const [boneName, groups] of Object.entries(spec)) {
    if (boneName === 'duration') continue;
    const bone = {};
    if (groups.rotate) bone.rotate = samplePoints(groups.rotate, ['value'], spec.duration, 0.04);
    if (groups.translate) {
      bone.translate = samplePoints(scaleTranslatePoints(groups.translate, motionScale), ['x', 'y'], spec.duration, 0.04);
    }
    if (groups.scale) bone.scale = samplePoints(groups.scale, ['x', 'y'], spec.duration, 0.04);
    tracks[boneName] = bone;
  }
  return buildAnimation(tracks);
}

// 普攻：蓄力 → 突进撞击 → 收招（各英雄通用，位移按 motionScale 缩放）
const ATTACK_SPEC = {
  duration: 0.82,
  body: {
    translate: [[0, 0, 0], [0.12, -70, 12], [0.24, 520, 30], [0.34, 1260, 4], [0.46, 1320, -6], [0.6, 760, 0], [0.82, 0, 0]],
    rotate: [[0, 0], [0.12, -6], [0.26, 6], [0.34, 9], [0.48, 11], [0.62, 4], [0.82, 0]],
    scale: [[0, 1, 1], [0.12, 1.05, 0.93], [0.26, 0.96, 1.06], [0.34, 1.08, 0.92], [0.48, 1.03, 0.98], [0.82, 1, 1]]
  },
  armR: {
    rotate: [[0, 0], [0.12, 40], [0.24, -40], [0.34, -72], [0.48, -80], [0.62, -32], [0.82, 0]],
    translate: [[0, 0, 0], [0.12, -60, 70], [0.24, 170, 30], [0.34, 400, -70], [0.48, 430, -90], [0.62, 190, -26], [0.82, 0, 0]]
  },
  armL: {
    rotate: [[0, 0], [0.12, -20], [0.26, 22], [0.34, 30], [0.48, 34], [0.62, 10], [0.82, 0]],
    translate: [[0, 0, 0], [0.12, -20, -20], [0.34, 80, 30], [0.48, 90, 20], [0.82, 0, 0]]
  },
  head: {
    rotate: [[0, 0], [0.12, -5], [0.26, 7], [0.34, 9], [0.48, 7], [0.82, 0]],
    translate: [[0, 0, 0], [0.26, 0, -10], [0.34, -10, -24], [0.48, 10, 6], [0.82, 0, 0]]
  },
  legL: {
    rotate: [[0, 0], [0.12, 6], [0.26, -8], [0.34, -12], [0.48, -14], [0.62, -5], [0.82, 0]],
    translate: [[0, 0, 0], [0.12, 0, 0], [0.26, 0, 26], [0.34, 0, 18], [0.48, 0, 12], [0.82, 0, 0]]
  },
  legR: {
    rotate: [[0, 0], [0.12, -5], [0.24, 8], [0.34, 12], [0.48, 14], [0.62, 5], [0.82, 0]],
    translate: [[0, 0, 0], [0.12, 0, 0], [0.26, 0, 18], [0.34, 0, 12], [0.48, 0, 10], [0.82, 0, 0]]
  }
};

const HIT_SPEC = {
  duration: 0.58,
  body: {
    translate: [[0, 0, 0], [0.06, -40, 0], [0.14, -320, 40], [0.3, -190, -10], [0.44, -50, 0], [0.58, 0, 0]],
    rotate: [[0, 0], [0.1, -14], [0.28, -8], [0.44, 4], [0.58, 0]],
    scale: [[0, 1, 1], [0.1, 1.08, 0.9], [0.28, 1.02, 0.98], [0.58, 1, 1]]
  },
  armR: {
    rotate: [[0, 0], [0.12, 38], [0.3, -12], [0.58, 0]],
    translate: [[0, 0, 0], [0.12, 30, 80], [0.3, -40, -20], [0.58, 0, 0]]
  },
  armL: {
    rotate: [[0, 0], [0.12, -40], [0.3, 12], [0.58, 0]],
    translate: [[0, 0, 0], [0.12, -50, 70], [0.3, 20, -20], [0.58, 0, 0]]
  },
  head: {
    rotate: [[0, 0], [0.12, -18], [0.3, 8], [0.58, 0]],
    translate: [[0, 0, 0], [0.12, -20, 10], [0.3, 10, 0], [0.58, 0, 0]]
  },
  legL: { rotate: [[0, 0], [0.14, 12], [0.36, -4], [0.58, 0]] },
  legR: { rotate: [[0, 0], [0.14, 10], [0.36, -4], [0.58, 0]] }
};

const KO_SPEC = {
  duration: 1.15,
  body: {
    translate: [[0, 0, 0], [0.08, -60, 20], [0.26, -760, 150], [0.52, -1500, -30], [0.78, -1780, -170], [1.15, -1840, -190]],
    rotate: [[0, 0], [0.08, -8], [0.26, -28], [0.52, -58], [0.78, -74], [1.15, -78]],
    scale: [[0, 1, 1], [0.26, 1.06, 0.94], [0.52, 1, 0.9], [1.15, 0.96, 0.86]]
  },
  armR: {
    rotate: [[0, 0], [0.26, 46], [0.6, 20], [1.15, 8]],
    translate: [[0, 0, 0], [0.26, 80, 120], [0.6, 40, 40], [1.15, 20, 10]]
  },
  armL: {
    rotate: [[0, 0], [0.26, -42], [0.6, -18], [1.15, -8]],
    translate: [[0, 0, 0], [0.26, -70, 110], [0.6, -30, 30], [1.15, -20, 10]]
  },
  head: { rotate: [[0, 0], [0.26, -16], [0.6, -24], [1.15, -28]] },
  legL: { rotate: [[0, 0], [0.26, 24], [0.6, 36], [1.15, 40]] },
  legR: { rotate: [[0, 0], [0.26, -20], [0.6, -32], [1.15, -36]] }
};

// 按采样网格线性生成密集关键帧（用于高速连续旋转，避免分段缓动造成的顿挫）
function denseLinear(duration, t0, t1, v0, v1, step = 0.04) {
  const count = Math.max(1, Math.round(duration / step));
  const dt = duration / count;
  const pts = [];
  for (let i = 0; i <= count; i += 1) {
    const t = round(i * dt, 3);
    if (t < t0 - 1e-3 || t > t1 + 1e-3) continue;
    const u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    pts.push([t, round(v0 + (v1 - v0) * u)]);
  }
  return pts;
}

/* 三档技能关键姿态（连对 2 / 3 / 4 题分别释放 skill1 / skill2 / skill3） */
const SKILL_SPECS = {
  liushan: {
    // 2 连：小霸王护盾 —— 撑起青金能量护盾 → 俯身顶盾前冲 → 高高跃起 → 双拳砸地（对齐实机视频）
    skill1: {
      duration: 1.12,
      body: {
        translate: [[0, 0, 0], [0.1, 0, -24], [0.22, 460, -34], [0.34, 600, 600], [0.42, 660, -70], [0.5, 660, -96], [0.6, 600, -40], [0.78, 380, -8], [0.95, 120, 0], [1.12, 0, 0]],
        rotate: [[0, 0], [0.1, -3], [0.22, 12], [0.34, 8], [0.42, 16], [0.5, 18], [0.6, 10], [0.78, 4], [1.12, 0]],
        scale: [[0, 1, 1], [0.1, 1.04, 0.95], [0.22, 0.96, 1.06], [0.34, 0.94, 1.1], [0.42, 1.13, 0.88], [0.5, 1.15, 0.84], [0.6, 1.06, 0.94], [0.78, 1.02, 0.98], [1.12, 1, 1]]
      },
      armL: {
        rotate: [[0, 0], [0.1, 18], [0.22, -12], [0.34, 70], [0.42, -26], [0.5, -30], [0.6, -18], [0.78, -6], [0.95, 0], [1.12, 0]],
        translate: [[0, 0, 0], [0.1, -100, 40], [0.22, -170, -16], [0.34, 30, 220], [0.42, 130, -170], [0.5, 138, -184], [0.6, 96, -120], [0.78, 42, -44], [0.95, 12, -8], [1.12, 0, 0]]
      },
      armR: {
        rotate: [[0, 0], [0.1, 18], [0.22, -12], [0.34, 70], [0.42, -26], [0.5, -30], [0.6, -18], [0.78, -6], [0.95, 0], [1.12, 0]],
        translate: [[0, 0, 0], [0.1, 100, 40], [0.22, 170, -16], [0.34, -30, 220], [0.42, -130, -170], [0.5, -138, -184], [0.6, -96, -120], [0.78, -42, -44], [0.95, -12, -8], [1.12, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.1, -4], [0.22, 8], [0.34, -10], [0.42, 10], [0.5, 12], [0.6, 8], [0.78, 2], [1.12, 0]],
        translate: [[0, 0, 0], [0.22, 0, -12], [0.34, 0, -16], [0.42, 0, 12], [0.5, 0, 14], [0.6, 0, 6], [0.78, 0, 4], [1.12, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.1, -4], [0.22, 24], [0.34, 22], [0.42, -18], [0.5, -22], [0.6, -14], [0.78, -6], [1.12, 0]],
        translate: [[0, 0, 0], [0.22, 0, 18], [0.34, 0, 46], [0.42, 0, 26], [0.5, 0, 32], [0.6, 0, 18], [1.12, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.1, 4], [0.22, -24], [0.34, -22], [0.42, 18], [0.5, 22], [0.6, 14], [0.78, 6], [1.12, 0]],
        translate: [[0, 0, 0], [0.22, 0, 18], [0.34, 0, 46], [0.42, 0, 26], [0.5, 0, 32], [0.6, 0, 18], [1.12, 0, 0]]
      }
    },
    // 3 连：机关魔爪 —— 左臂金色机关爪后摆蓄力，齿轮高速旋转并伸长化作巨型飞拳轰出，命中定格后收回
    skill2: {
      duration: 1.4,
      body: {
        translate: [[0, 0, 0], [0.12, -130, 10], [0.24, -80, 0], [0.36, 260, -10], [0.46, 520, 0], [0.56, 560, 6], [0.64, 520, 0], [0.78, 380, 0], [0.92, 160, 0], [1.1, 0, 0], [1.4, 0, 0]],
        rotate: [[0, 0], [0.12, -7], [0.24, -4], [0.36, 6], [0.46, 11], [0.56, 13], [0.64, 10], [0.78, 6], [0.92, 2], [1.4, 0]],
        scale: [[0, 1, 1], [0.12, 1.05, 0.93], [0.24, 1.06, 0.92], [0.36, 0.98, 1.04], [0.46, 1.1, 0.88], [0.56, 1.13, 0.86], [0.64, 1.1, 0.9], [0.78, 1.05, 0.95], [1.4, 1, 1]]
      },
      armL: {
        // 蓄力后摆 → 齿轮高速旋转命中前转满 2 圈（-900° 等价 -180°）→ 巨拳水平前伸定格 → 收回时继续转回原位（终值 -1080° 等价 0°）
        rotate: [[0, 0], [0.12, -30], ...denseLinear(1.4, 0.12, 0.46, -30, -900), [0.56, -896], [0.64, -904], ...denseLinear(1.4, 0.64, 1.1, -904, -1080), [1.4, -1080]],
        translate: [[0, 0, 0], [0.12, -180, 110], [0.24, 200, 130], [0.36, 1100, 70], [0.46, 1560, 40], [0.56, 1620, 36], [0.64, 1560, 40], [0.78, 1150, 60], [0.92, 420, 80], [1.02, 120, 50], [1.18, 0, 0], [1.4, 0, 0]],
        scale: [[0, 1, 1], [0.12, 1.08, 1.05], [0.24, 1.35, 1.12], [0.36, 1.95, 1.2], [0.46, 2.45, 1.3], [0.56, 2.55, 1.32], [0.64, 2.45, 1.3], [0.78, 1.9, 1.2], [0.92, 1.35, 1.1], [1.02, 1.08, 1.04], [1.18, 1, 1], [1.4, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 30], [0.24, 10], [0.36, -30], [0.46, -48], [0.56, -52], [0.78, -30], [0.92, -12], [1.4, 0]],
        translate: [[0, 0, 0], [0.12, -40, 50], [0.24, 20, 20], [0.36, -160, -10], [0.46, -240, -20], [0.56, -260, -24], [0.78, -180, -10], [1.4, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, -8], [0.24, -3], [0.36, 8], [0.46, 14], [0.56, 15], [0.78, 6], [0.92, 2], [1.4, 0]],
        translate: [[0, 0, 0], [0.12, 10, -14], [0.36, -30, -20], [0.46, -60, -30], [0.56, -70, -34], [0.78, -30, -12], [1.4, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.12, 8], [0.24, 4], [0.36, -12], [0.46, -18], [0.78, -8], [0.92, 0], [1.4, 0]],
        translate: [[0, 0, 0], [0.12, 0, 12], [0.36, 0, 0], [0.46, 0, -20], [0.64, 0, -14], [0.9, 0, 0], [1.4, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.12, -8], [0.24, -4], [0.36, 12], [0.46, 18], [0.78, 8], [0.92, 0], [1.4, 0]],
        translate: [[0, 0, 0], [0.12, 0, 12], [0.36, 0, 0], [0.46, 0, -20], [0.64, 0, -14], [0.9, 0, 0], [1.4, 0, 0]]
      }
    },
    // 4 连：暴走熊猫 —— 双臂张开原地高速旋转成旋风，随后停转爆气收势（对齐视频技能形态）
    skill3: {
      duration: 1.52,
      body: {
        translate: [[0, 0, 0], [0.14, 0, -40], [0.2, 0, 10], [0.32, 0, -18], [0.44, 0, 12], [0.56, 0, -18], [0.68, 0, 12], [0.8, 0, -16], [0.92, 0, 6], [0.98, 0, -52], [1.12, 0, -40], [1.28, 0, 8], [1.52, 0, 0]],
        rotate: [[0, 0], [0.14, -6], [0.2, 4], [0.32, -6], [0.44, 6], [0.56, -6], [0.68, 6], [0.8, -5], [0.92, 0], [0.98, -5], [1.12, -3], [1.52, 0]],
        // 高速旋转：通过 scaleX 正负翻转模拟纵向轴旋转（配合旋风特效），结束时恢复 1
        scale: [[0, 1, 1], [0.14, 1.08, 0.9], [0.2, 1.04, 0.94], [0.26, 1.06, 0.98], [0.32, -0.12, 1], [0.38, -1.06, 1.02], [0.44, -0.12, 1], [0.5, 1.06, 1.02], [0.56, 0.12, 1], [0.62, -1.06, 1.02], [0.68, -0.12, 1], [0.74, 1.06, 1.02], [0.8, 0.12, 1], [0.86, -1.06, 1.02], [0.92, -0.12, 1], [0.98, 1.14, 0.88], [1.12, 1.1, 0.9], [1.28, 1.02, 0.99], [1.52, 1, 1]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -22], [0.2, -30], [0.98, -34], [1.12, -32], [1.3, -12], [1.52, 0]],
        translate: [[0, 0, 0], [0.14, -150, 80], [0.2, -200, 70], [0.98, -230, 60], [1.04, -330, 60], [1.12, -300, 64], [1.3, -90, 20], [1.52, 0, 0]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 22], [0.2, 30], [0.98, 34], [1.12, 32], [1.3, 12], [1.52, 0]],
        translate: [[0, 0, 0], [0.14, 150, 80], [0.2, 200, 70], [0.98, 230, 60], [1.04, 330, 60], [1.12, 300, 64], [1.3, 90, 20], [1.52, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, -4], [0.2, -8], [0.98, -10], [1.12, -8], [1.3, 2], [1.52, 0]],
        translate: [[0, 0, 0], [0.2, 0, -8], [0.98, 0, -4], [1.04, 0, 10], [1.12, 0, 8], [1.52, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.14, -8], [0.2, -12], [0.98, -14], [1.12, -12], [1.3, -4], [1.52, 0]],
        translate: [[0, 0, 0], [0.14, -10, 10], [0.98, -16, 0], [1.04, -20, -8], [1.12, -16, -6], [1.52, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.14, 8], [0.2, 12], [0.98, 14], [1.12, 12], [1.3, 4], [1.52, 0]],
        translate: [[0, 0, 0], [0.14, 10, 10], [0.98, 16, 0], [1.04, 20, -8], [1.12, 16, -6], [1.52, 0, 0]]
      }
    }
  },
  houyi: {
    // 2 连：多重箭矢 —— 原地开弓，连续两轮扇形齐射（每次松弦身体后坐）
    skill1: {
      duration: 1.05,
      body: {
        translate: [[0, 0, 0], [0.14, -70, 0], [0.3, -100, 6], [0.4, -160, 12], [0.54, -70, 4], [0.68, -110, 8], [0.78, -170, 14], [0.92, -60, 4], [1.05, 0, 0]],
        rotate: [[0, 0], [0.14, -5], [0.3, -7], [0.4, -10], [0.54, -4], [0.68, -5], [0.78, -11], [0.92, -4], [1.05, 0]],
        scale: [[0, 1, 1], [0.14, 1.04, 0.95], [0.3, 1.06, 0.92], [0.4, 0.97, 1.05], [0.54, 1.04, 0.95], [0.68, 1.06, 0.92], [0.78, 0.97, 1.05], [0.92, 1.02, 0.98], [1.05, 1, 1]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -38], [0.3, -48], [0.4, 24], [0.54, -36], [0.68, -46], [0.78, 26], [0.92, 8], [1.05, 0]],
        translate: [[0, 0, 0], [0.14, -60, 110], [0.3, -80, 140], [0.4, 190, 60], [0.54, -60, 110], [0.68, -80, 140], [0.78, 200, 50], [0.92, 70, 20], [1.05, 0, 0]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 42], [0.3, 58], [0.4, -34], [0.54, 40], [0.68, 56], [0.78, -36], [0.92, -10], [1.05, 0]],
        translate: [[0, 0, 0], [0.14, -130, 130], [0.3, -170, 160], [0.4, 130, 50], [0.54, -120, 120], [0.68, -160, 150], [0.78, 140, 40], [0.92, 50, 10], [1.05, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, -4], [0.3, -6], [0.4, 5], [0.54, -4], [0.68, -6], [0.78, 6], [0.92, 1], [1.05, 0]],
        translate: [[0, 0, 0], [0.3, 0, -8], [0.4, 0, 6], [0.68, 0, -8], [0.78, 0, 6], [1.05, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.3, -8], [0.4, 12], [0.54, 2], [0.68, -8], [0.78, 12], [0.92, 4], [1.05, 0]],
        translate: [[0, 0, 0], [0.3, 0, 16], [0.4, 0, -4], [0.68, 0, 16], [0.78, 0, -4], [1.05, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.3, 8], [0.4, -12], [0.54, -2], [0.68, 8], [0.78, -12], [0.92, -4], [1.05, 0]],
        translate: [[0, 0, 0], [0.3, 0, 16], [0.4, 0, -4], [0.68, 0, 16], [0.78, 0, -4], [1.05, 0, 0]]
      }
    },
    // 3 连：落日余晖 —— 原地举弓向天召唤日之塔，光柱落下时俯身压弓指向目标
    skill2: {
      duration: 1.3,
      body: {
        translate: [[0, 0, 0], [0.12, 0, -28], [0.3, 0, 70], [0.42, 0, 96], [0.48, -20, -54], [0.62, -40, -28], [0.84, -20, 8], [1.3, 0, 0]],
        rotate: [[0, 0], [0.12, 3], [0.3, -8], [0.42, -10], [0.48, 8], [0.62, 5], [0.84, 1], [1.3, 0]],
        scale: [[0, 1, 1], [0.12, 1.05, 0.93], [0.3, 0.98, 1.05], [0.42, 0.99, 1.06], [0.48, 1.05, 0.94], [0.62, 1.02, 0.97], [1.3, 1, 1]]
      },
      armL: {
        rotate: [[0, 0], [0.12, -22], [0.3, -96], [0.42, -108], [0.48, 46], [0.62, 30], [0.84, 10], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, -40, 60], [0.3, -80, 250], [0.42, -90, 280], [0.48, 180, 40], [0.62, 150, 30], [0.84, 50, 20], [1.3, 0, 0]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 20], [0.3, 98], [0.42, 110], [0.48, -52], [0.62, -34], [0.84, -10], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, -30, 50], [0.3, -20, 230], [0.42, -10, 250], [0.48, 170, 50], [0.62, 140, 30], [0.84, 40, 10], [1.3, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, 6], [0.3, -14], [0.42, -18], [0.48, 10], [0.62, 6], [0.84, 2], [1.3, 0]],
        translate: [[0, 0, 0], [0.3, 0, -10], [0.42, 0, -12], [0.48, 0, 8], [1.3, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.12, 6], [0.3, -6], [0.42, -8], [0.48, 14], [0.62, 8], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, 0, 8], [0.3, 0, -8], [0.42, 0, -12], [0.48, 0, 26], [0.62, 0, 14], [1.3, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.12, -6], [0.3, 6], [0.42, 8], [0.48, -14], [0.62, -8], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, 0, 8], [0.3, 0, -8], [0.42, 0, -12], [0.48, 0, 26], [0.62, 0, 14], [1.3, 0, 0]]
      }
    },
    // 4 连：灼日之矢 —— 原地满弓蓄力，松弦射出火焰箭并被后坐力推退
    skill3: {
      duration: 1.45,
      body: {
        translate: [[0, 0, 0], [0.12, -80, 8], [0.34, -200, -10], [0.44, -220, -6], [0.5, -280, 0], [0.58, -560, 24], [0.72, -620, 10], [0.92, -420, 0], [1.12, -180, 0], [1.45, 0, 0]],
        rotate: [[0, 0], [0.12, -4], [0.34, -12], [0.44, -13], [0.5, -10], [0.58, -18], [0.72, -16], [0.92, -9], [1.12, -4], [1.45, 0]],
        scale: [[0, 1, 1], [0.12, 1.03, 0.95], [0.34, 1.04, 0.94], [0.44, 1.05, 0.93], [0.58, 0.96, 1.06], [0.72, 0.98, 1.03], [0.92, 1.01, 0.99], [1.45, 1, 1]]
      },
      armL: {
        rotate: [[0, 0], [0.12, -30], [0.34, -74], [0.44, -82], [0.5, 20], [0.58, 62], [0.72, 44], [0.92, 24], [1.12, 10], [1.45, 0]],
        translate: [[0, 0, 0], [0.12, -50, 90], [0.34, -100, 170], [0.44, -110, 180], [0.5, 140, 90], [0.58, 290, 70], [0.72, 220, 60], [0.92, 110, 40], [1.12, 40, 20], [1.45, 0, 0]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 36], [0.34, 86], [0.44, 92], [0.5, 58], [0.58, -62], [0.72, -40], [0.92, -18], [1.12, -6], [1.45, 0]],
        translate: [[0, 0, 0], [0.12, -110, 100], [0.34, -240, 180], [0.44, -260, 190], [0.5, -100, 150], [0.58, 170, 50], [0.72, 120, 40], [0.92, 40, 20], [1.12, 10, 10], [1.45, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, -3], [0.34, -10], [0.44, -12], [0.5, -6], [0.58, 8], [0.72, 2], [0.92, 0], [1.45, 0]],
        translate: [[0, 0, 0], [0.34, 0, -8], [0.44, 0, -10], [0.58, 0, 8], [0.92, 0, 0], [1.45, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.12, -8], [0.34, -14], [0.44, -16], [0.58, 16], [0.72, 22], [0.92, 12], [1.12, 4], [1.45, 0]],
        translate: [[0, 0, 0], [0.12, 0, 10], [0.34, 0, 20], [0.44, 0, 22], [0.58, 0, 26], [0.72, 0, 20], [0.92, 0, 8], [1.45, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.12, 8], [0.34, 14], [0.44, 16], [0.58, -18], [0.72, -24], [0.92, -12], [1.12, -4], [1.45, 0]],
        translate: [[0, 0, 0], [0.12, 0, 10], [0.34, 0, 20], [0.44, 0, 22], [0.58, 0, 26], [0.72, 0, 20], [0.92, 0, 8], [1.45, 0, 0]]
      }
    }
  },
  luban: {
    // 2 连：河豚手雷 —— 左手后摆蓄力，上步轮臂抛出并轻跳跟随
    skill1: {
      duration: 1.05,
      body: {
        translate: [[0, 0, 0], [0.12, -50, 6], [0.26, -80, 16], [0.38, 100, 120], [0.44, 170, 70], [0.6, 150, -18], [0.78, 70, 4], [1.05, 0, 0]],
        rotate: [[0, 0], [0.12, -7], [0.26, -12], [0.38, 10], [0.44, 15], [0.6, 8], [0.78, 2], [1.05, 0]],
        scale: [[0, 1, 1], [0.12, 1.05, 0.92], [0.26, 1.07, 0.9], [0.38, 0.93, 1.1], [0.44, 0.96, 1.08], [0.6, 1.08, 0.9], [0.78, 1.03, 0.97], [1.05, 1, 1]]
      },
      armL: {
        rotate: [[0, 0], [0.12, -55], [0.26, -92], [0.32, -78], [0.4, 62], [0.44, 96], [0.58, 70], [0.76, 24], [1.05, 0]],
        translate: [[0, 0, 0], [0.12, -70, 110], [0.26, -110, 190], [0.32, -90, 180], [0.4, 220, 150], [0.44, 320, 40], [0.58, 250, 20], [0.76, 100, 10], [1.05, 0, 0]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 16], [0.26, 26], [0.38, -18], [0.44, -26], [0.6, -8], [1.05, 0]],
        translate: [[0, 0, 0], [0.12, -20, 30], [0.26, -30, 50], [0.38, 50, 20], [0.44, 70, 10], [0.6, 30, 0], [1.05, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, -6], [0.26, -10], [0.38, 9], [0.44, 12], [0.6, 4], [1.05, 0]],
        translate: [[0, 0, 0], [0.26, 0, -8], [0.4, 0, 10], [1.05, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.12, 6], [0.26, 8], [0.38, -18], [0.44, -24], [0.6, 10], [0.76, 4], [1.05, 0]],
        translate: [[0, 0, 0], [0.26, 0, 14], [0.38, 0, 24], [0.44, 0, 12], [0.6, 0, -10], [1.05, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.12, -6], [0.26, -8], [0.38, 18], [0.44, 24], [0.6, -10], [0.76, -4], [1.05, 0]],
        translate: [[0, 0, 0], [0.26, 0, 14], [0.38, 0, 24], [0.44, 0, 12], [0.6, 0, -10], [1.05, 0, 0]]
      }
    },
    // 3 连：无敌鲨嘴炮 —— 站稳架炮向前轰击，强烈后坐力把身体推退后滑
    skill2: {
      duration: 1.3,
      body: {
        translate: [[0, 0, 0], [0.14, -100, 18], [0.3, -130, 30], [0.4, 150, 26], [0.48, 290, 12], [0.56, -230, 40], [0.66, -450, 58], [0.82, -310, 30], [1.0, -110, 8], [1.3, 0, 0]],
        rotate: [[0, 0], [0.14, -5], [0.3, -7], [0.4, 9], [0.48, 14], [0.56, -12], [0.66, -18], [0.82, -10], [1.0, -3], [1.3, 0]],
        scale: [[0, 1, 1], [0.14, 1.04, 0.94], [0.3, 1.05, 0.93], [0.4, 0.96, 1.1], [0.48, 1.06, 0.9], [0.56, 1.1, 0.88], [0.66, 1.08, 0.9], [0.82, 1.03, 0.97], [1.3, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 18], [0.3, 24], [0.4, -14], [0.48, -20], [0.56, 34], [0.66, 55], [0.82, 30], [1.0, 10], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, -24, 62], [0.3, -34, 78], [0.4, 130, 24], [0.48, 230, 12], [0.56, -140, -38], [0.66, -260, -78], [0.82, -140, -40], [1.0, -50, -10], [1.3, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -12], [0.3, -20], [0.46, -28], [0.66, 12], [0.9, 4], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, -20, 60], [0.3, -40, 80], [0.46, -60, 100], [0.66, 30, 24], [0.9, 12, 8], [1.3, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, -3], [0.3, -6], [0.48, 5], [0.58, -8], [0.66, -10], [0.9, -3], [1.3, 0]],
        translate: [[0, 0, 0], [0.3, 0, -6], [0.48, 0, -8], [0.66, 0, 16], [1.3, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.14, 5], [0.3, 8], [0.48, -10], [0.58, 20], [0.74, 14], [1.3, 0]],
        translate: [[0, 0, 0], [0.3, 0, 10], [0.48, 0, 16], [0.66, 0, -18], [1.3, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.14, -5], [0.3, -8], [0.48, 10], [0.58, -20], [0.74, -14], [1.3, 0]],
        translate: [[0, 0, 0], [0.3, 0, 10], [0.48, 0, 16], [0.66, 0, -18], [1.3, 0, 0]]
      }
    },
    // 4 连：空中支援 —— 抬头举手指天召唤河豚飞艇，小跳挥臂指挥后落地待命（不再高跃砸地）
    skill3: {
      duration: 1.45,
      body: {
        translate: [[0, 0, 0], [0.12, -20, -26], [0.3, 0, 34], [0.42, 0, 52], [0.5, 20, 96], [0.58, 30, 20], [0.68, 30, -28], [0.84, 20, -8], [1.06, 10, 6], [1.45, 0, 0]],
        rotate: [[0, 0], [0.12, 2], [0.3, -6], [0.42, -7], [0.5, 4], [0.58, 7], [0.68, 5], [0.84, 3], [1.06, 1], [1.45, 0]],
        scale: [[0, 1, 1], [0.12, 1.05, 0.93], [0.3, 0.98, 1.05], [0.42, 0.99, 1.04], [0.5, 0.94, 1.1], [0.58, 1.02, 1], [0.68, 1.08, 0.9], [0.84, 1.02, 0.98], [1.45, 1, 1]]
      },
      armL: {
        rotate: [[0, 0], [0.12, -24], [0.3, -102], [0.42, -112], [0.5, -72], [0.58, 46], [0.68, 66], [0.84, 52], [1.06, 20], [1.45, 0]],
        translate: [[0, 0, 0], [0.12, -30, 70], [0.3, -80, 230], [0.42, -70, 250], [0.5, -20, 200], [0.58, 150, 80], [0.68, 190, 30], [0.84, 150, 20], [1.06, 60, 10], [1.45, 0, 0]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 18], [0.3, 68], [0.42, 78], [0.5, 44], [0.58, -26], [0.68, -38], [0.84, -26], [1.06, -10], [1.45, 0]],
        translate: [[0, 0, 0], [0.12, -10, 50], [0.3, 20, 150], [0.42, 30, 170], [0.5, 30, 140], [0.58, 90, 40], [0.68, 120, 10], [0.84, 90, 10], [1.06, 30, 0], [1.45, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, 6], [0.3, -14], [0.42, -16], [0.5, -12], [0.58, 6], [0.68, 8], [0.84, 2], [1.45, 0]],
        translate: [[0, 0, 0], [0.3, 0, -8], [0.42, 0, -10], [0.58, 0, 8], [1.45, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.12, 6], [0.3, -6], [0.42, -8], [0.5, -18], [0.58, 6], [0.68, 12], [0.84, 6], [1.45, 0]],
        translate: [[0, 0, 0], [0.12, 0, 8], [0.3, 0, -8], [0.42, 0, -10], [0.5, 0, 20], [0.58, 0, 8], [0.68, 0, 10], [1.45, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.12, -6], [0.3, 6], [0.42, 8], [0.5, 18], [0.58, -6], [0.68, -12], [0.84, -6], [1.45, 0]],
        translate: [[0, 0, 0], [0.12, 0, 8], [0.3, 0, -8], [0.42, 0, -10], [0.5, 0, 20], [0.58, 0, 8], [0.68, 0, 10], [1.45, 0, 0]]
      }
    }
  },
  derenjie: {
    // 2 连：六令追凶 —— 持卷轴右臂后摆蓄力，连续两次向前甩出令牌（每次三道扇形），
    // 身体随甩臂先后撤再前送，左手仍抵下巴只做轻微平衡
    skill1: {
      duration: 1.05,
      body: {
        translate: [[0, 0, 0], [0.1, -60, 10], [0.2, -90, 14], [0.3, 70, -2], [0.4, -40, 6], [0.5, -80, 10], [0.6, 80, 0], [0.76, -20, 4], [1.05, 0, 0]],
        rotate: [[0, 0], [0.1, -5], [0.2, -7], [0.3, 6], [0.4, -3], [0.5, -6], [0.6, 7], [0.76, -2], [1.05, 0]],
        scale: [[0, 1, 1], [0.1, 1.04, 0.94], [0.2, 1.05, 0.93], [0.3, 0.96, 1.06], [0.4, 1.03, 0.96], [0.5, 1.05, 0.93], [0.6, 0.96, 1.06], [0.76, 1.02, 0.98], [1.05, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.1, 26], [0.2, 38], [0.3, -32], [0.4, 18], [0.5, 34], [0.6, -38], [0.78, -6], [1.05, 0]],
        translate: [[0, 0, 0], [0.1, -90, 80], [0.2, -130, 110], [0.3, 190, 40], [0.4, -70, 60], [0.5, -100, 90], [0.6, 210, 30], [0.78, 50, 10], [1.05, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.2, 6], [0.3, -8], [0.5, 6], [0.6, -9], [0.8, 2], [1.05, 0]],
        translate: [[0, 0, 0], [0.3, 20, -10], [0.6, 26, -12], [0.8, 8, -4], [1.05, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.1, 4], [0.2, 6], [0.3, -6], [0.5, 5], [0.6, -7], [0.78, -2], [1.05, 0]],
        translate: [[0, 0, 0], [0.2, 0, 8], [0.3, 0, -6], [0.6, 0, -8], [0.78, 0, -2], [1.05, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.2, -4], [0.3, 6], [0.5, -4], [0.6, 6], [0.78, 2], [1.05, 0]],
        translate: [[0, 0, 0], [0.2, 0, -12], [0.3, 0, 10], [0.6, 0, 12], [0.78, 0, 4], [1.05, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.2, 4], [0.3, -6], [0.5, 4], [0.6, -6], [0.78, -2], [1.05, 0]],
        translate: [[0, 0, 0], [0.2, 0, -12], [0.3, 0, 10], [0.6, 0, 12], [0.78, 0, 4], [1.05, 0, 0]]
      }
    },
    // 3 连：逃脱 —— 下沉蓄力后旋身甩出环绕令牌（scaleX 翻转模拟高速转身），
    // 同时向后滑步闪开再滑回原位，双臂张开收势（原技能：净化 + 短暂无敌）
    skill2: {
      duration: 1.3,
      body: {
        translate: [[0, 0, 0], [0.14, -30, -30], [0.3, -210, 60], [0.42, -260, 40], [0.52, -180, 10], [0.66, -60, 6], [0.84, 0, -10], [1.3, 0, 0]],
        rotate: [[0, 0], [0.14, -5], [0.3, -9], [0.42, -6], [0.56, 4], [0.84, 0], [1.3, 0]],
        scale: [[0, 1, 1], [0.14, 1.08, 0.88], [0.2, 0.2, 0.98], [0.27, -1.05, 1.03], [0.34, -0.2, 1], [0.41, 1.05, 1.02], [0.48, 0.2, 1], [0.55, -1.03, 1.02], [0.62, -0.2, 1], [0.7, 1.06, 0.95], [0.84, 1.03, 0.97], [1.3, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 20], [0.26, -70], [0.5, -78], [0.64, -30], [0.82, -6], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, -40, 40], [0.26, 150, 120], [0.5, 180, 100], [0.64, 80, 40], [0.82, 10, 10], [1.3, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -16], [0.26, 64], [0.5, 70], [0.64, 30], [0.82, 6], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, -20, 30], [0.26, -130, 60], [0.5, -150, 50], [0.64, -60, 20], [0.82, -10, 0], [1.3, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, 6], [0.3, -12], [0.42, -10], [0.6, 4], [0.84, 0], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, 0, -6], [0.3, 0, -8], [0.52, 0, 6], [0.84, 0, 0], [1.3, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.14, 6], [0.3, -10], [0.42, 8], [0.66, 4], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, 0, 10], [0.3, 0, -14], [0.42, 0, 8], [0.66, 0, 0], [1.3, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.14, -6], [0.3, 10], [0.42, -8], [0.66, -4], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, 0, 10], [0.3, 0, -14], [0.42, 0, 8], [0.66, 0, 0], [1.3, 0, 0]]
      }
    },
    // 4 连：王朝密令 —— 举臂蓄力把卷轴高扬（金光凝聚），随后猛地前甩掷出金色密令，
    // 左手前指锁定目标，身体被反作用力推得后仰再回正
    skill3: {
      duration: 1.45,
      body: {
        translate: [[0, 0, 0], [0.14, -70, 6], [0.3, -120, -16], [0.38, 120, 6], [0.46, 170, 14], [0.54, -80, 26], [0.7, -140, 16], [0.94, -70, 4], [1.45, 0, 0]],
        rotate: [[0, 0], [0.14, 5], [0.3, 10], [0.38, -8], [0.46, -14], [0.54, 10], [0.7, 6], [0.94, 2], [1.45, 0]],
        scale: [[0, 1, 1], [0.14, 1.05, 0.93], [0.3, 1.07, 0.9], [0.38, 0.94, 1.08], [0.46, 0.95, 1.07], [0.54, 1.08, 0.9], [0.7, 1.04, 0.95], [1.45, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 40], [0.3, 74], [0.38, -38], [0.46, -64], [0.54, -70], [0.86, -54], [1.06, -24], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, -90, 120], [0.3, -150, 190], [0.38, 230, 90], [0.46, 330, 30], [0.54, 360, 10], [0.86, 300, 0], [1.06, 150, 0], [1.45, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -20], [0.3, -46], [0.38, 16], [0.46, 22], [0.7, 14], [1.06, 4], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 60, -10], [0.3, 140, -6], [0.38, 190, 40], [0.46, 220, 30], [0.7, 120, 10], [1.06, 30, 2], [1.45, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, 6], [0.3, 10], [0.38, -8], [0.46, -10], [0.6, -4], [0.86, 2], [1.45, 0]],
        translate: [[0, 0, 0], [0.3, 0, -10], [0.38, 0, -16], [0.46, 0, -20], [0.6, 0, -10], [0.86, 0, -2], [1.45, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.14, 5], [0.3, 8], [0.4, -12], [0.54, -16], [0.82, -6], [1.45, 0]],
        translate: [[0, 0, 0], [0.3, 10, 8], [0.4, -20, 18], [0.54, -30, 10], [0.82, -10, 0], [1.45, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.14, -5], [0.3, -8], [0.4, 10], [0.54, 14], [0.82, 5], [1.45, 0]],
        translate: [[0, 0, 0], [0.3, 10, 8], [0.4, 20, 22], [0.54, 26, 14], [0.82, 8, 0], [1.45, 0, 0]]
      }
    }
  },

  /* ------------------------------------------------------------------------ */
  /* 通用职业动作（按英雄 role 自动选用；平移量随 motionScale 缩放，                   */
  /* 三档时长 1.05s / 1.3s / 1.45s 与 app.js SKILL_END_DELAYS 对齐）                  */
  /* ------------------------------------------------------------------------ */

  // 射手：远距离连续射击 / 后跃齐射 / 蓄力贯穿一击
  archer: {
    // 2 连：连珠快射 —— 后手两次拉弦快射，身体随出箭前后顿挫
    skill1: {
      duration: 1.05,
      body: {
        translate: [[0, 0, 0], [0.1, -50, 8], [0.2, -74, 12], [0.3, 60, 0], [0.4, -30, 6], [0.5, -64, 8], [0.6, 70, -2], [0.78, -10, 2], [1.05, 0, 0]],
        rotate: [[0, 0], [0.1, -4], [0.2, -6], [0.3, 5], [0.5, -5], [0.6, 6], [0.78, -1], [1.05, 0]],
        scale: [[0, 1, 1], [0.1, 1.04, 0.94], [0.2, 1.05, 0.93], [0.3, 0.96, 1.06], [0.5, 1.05, 0.93], [0.6, 0.96, 1.06], [0.78, 1.02, 0.98], [1.05, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.1, 28], [0.2, 42], [0.3, -34], [0.4, 22], [0.5, 38], [0.6, -38], [0.78, -4], [1.05, 0]],
        translate: [[0, 0, 0], [0.1, -66, 60], [0.2, -96, 92], [0.3, 178, 30], [0.4, -56, 48], [0.5, -86, 78], [0.6, 196, 20], [0.78, 40, 6], [1.05, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.1, 14], [0.2, 20], [0.3, -8], [0.5, 18], [0.6, -10], [0.8, 0], [1.05, 0]],
        translate: [[0, 0, 0], [0.2, 40, 18], [0.3, 82, 8], [0.5, 50, 18], [0.6, 92, 8], [0.8, 30, 2], [1.05, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.2, 4], [0.3, -4], [0.5, 4], [0.6, -5], [0.78, -1], [1.05, 0]],
        translate: [[0, 0, 0], [0.2, 0, 6], [0.3, 0, -6], [0.6, 0, -8], [0.78, 0, -2], [1.05, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.2, -3], [0.3, 4], [0.6, 4], [0.78, 1], [1.05, 0]],
        translate: [[0, 0, 0], [0.2, 0, 10], [0.3, 0, -6], [0.6, 0, 10], [0.78, 0, 2], [1.05, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.2, 3], [0.3, -4], [0.6, -4], [0.78, -1], [1.05, 0]],
        translate: [[0, 0, 0], [0.2, 0, 10], [0.3, 0, -6], [0.6, 0, 10], [0.78, 0, 2], [1.05, 0, 0]]
      }
    },
    // 3 连：后跃齐射 —— 向后拉开身位，空中三连速射后落回原位
    skill2: {
      duration: 1.3,
      body: {
        translate: [[0, 0, 0], [0.1, -40, -30], [0.24, -260, 150], [0.4, -280, 90], [0.56, -200, 20], [0.74, -90, 0], [0.94, -40, 6], [1.3, 0, 0]],
        rotate: [[0, 0], [0.1, -6], [0.24, -12], [0.4, -10], [0.56, -6], [0.74, 2], [0.94, 0], [1.3, 0]],
        scale: [[0, 1, 1], [0.1, 1.05, 0.92], [0.24, 0.95, 1.07], [0.4, 0.98, 1.03], [0.56, 0.94, 1.08], [0.74, 1.05, 0.95], [0.94, 1.02, 0.98], [1.3, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.16, 30], [0.28, 44], [0.36, -36], [0.44, 34], [0.52, -40], [0.6, 30], [0.68, -36], [0.86, -8], [1.3, 0]],
        translate: [[0, 0, 0], [0.16, -60, 60], [0.28, -90, 100], [0.36, 150, 50], [0.44, -70, 90], [0.52, 160, 44], [0.6, -60, 80], [0.68, 150, 36], [0.86, 40, 8], [1.3, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.16, 20], [0.28, 30], [0.44, 10], [0.6, 24], [0.78, 4], [1.3, 0]],
        translate: [[0, 0, 0], [0.16, 30, 30], [0.28, 70, 40], [0.44, 100, 20], [0.6, 60, 30], [0.78, 20, 6], [1.3, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.1, 5], [0.24, -8], [0.4, -6], [0.56, 2], [0.74, -2], [1.3, 0]],
        translate: [[0, 0, 0], [0.24, 0, -8], [0.4, 0, -4], [0.74, 0, 4], [1.3, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.1, 8], [0.24, -22], [0.4, -16], [0.56, 6], [0.74, 10], [0.94, -2], [1.3, 0]],
        translate: [[0, 0, 0], [0.24, 0, 26], [0.4, 0, 10], [0.56, 0, -8], [0.74, 0, 10], [1.3, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.1, -8], [0.24, 18], [0.4, 14], [0.56, -6], [0.74, -10], [0.94, 2], [1.3, 0]],
        translate: [[0, 0, 0], [0.24, 0, 22], [0.4, 0, 8], [0.56, 0, -8], [0.74, 0, 10], [1.3, 0, 0]]
      }
    },
    // 4 连：贯穿一击 —— 满弓蓄力身体后仰，松弦瞬间前送并大幅后坐
    skill3: {
      duration: 1.45,
      body: {
        translate: [[0, 0, 0], [0.14, -70, 6], [0.32, -130, -20], [0.42, 190, 6], [0.5, 240, 14], [0.6, -90, 24], [0.76, -150, 14], [1.0, -70, 4], [1.45, 0, 0]],
        rotate: [[0, 0], [0.14, 5], [0.32, 11], [0.42, -8], [0.5, -14], [0.6, 10], [0.76, 6], [1.0, 2], [1.45, 0]],
        scale: [[0, 1, 1], [0.14, 1.05, 0.93], [0.32, 1.08, 0.9], [0.42, 0.94, 1.08], [0.5, 0.95, 1.07], [0.6, 1.08, 0.9], [0.76, 1.04, 0.95], [1.45, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 40], [0.32, 76], [0.42, -40], [0.5, -66], [0.6, -72], [0.92, -50], [1.12, -20], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, -90, 120], [0.32, -160, 190], [0.42, 240, 90], [0.5, 340, 30], [0.6, 370, 10], [0.92, 300, 0], [1.12, 150, 0], [1.45, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -20], [0.32, -48], [0.42, 16], [0.5, 24], [0.76, 14], [1.12, 4], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 56, -10], [0.32, 130, -6], [0.42, 190, 40], [0.5, 230, 30], [0.76, 130, 10], [1.12, 34, 2], [1.45, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, 6], [0.32, 10], [0.42, -8], [0.5, -10], [0.62, -4], [0.9, 2], [1.45, 0]],
        translate: [[0, 0, 0], [0.32, 0, -10], [0.42, 0, -16], [0.5, 0, -20], [0.62, 0, -10], [0.9, 0, -2], [1.45, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.14, 5], [0.32, 8], [0.44, -12], [0.6, -16], [0.88, -6], [1.45, 0]],
        translate: [[0, 0, 0], [0.32, 10, 8], [0.44, -20, 18], [0.6, -30, 10], [0.88, -10, 0], [1.45, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.14, -5], [0.32, -8], [0.44, 10], [0.6, 14], [0.88, 5], [1.45, 0]],
        translate: [[0, 0, 0], [0.32, 10, 8], [0.44, 20, 22], [0.6, 26, 14], [0.88, 8, 0], [1.45, 0, 0]]
      }
    }
  },

  // 法师：单手弹 / 浮空吟唱 / 终焉咏唱
  mage: {
    // 2 连：秘术弹 —— 抬臂凝聚法力向前推射，身体微微后撤再前送
    skill1: {
      duration: 1.05,
      body: {
        translate: [[0, 0, 0], [0.12, -30, 26], [0.26, -50, 44], [0.36, 80, 18], [0.52, 60, 30], [0.72, 20, -8], [1.05, 0, 0]],
        rotate: [[0, 0], [0.12, -4], [0.26, -7], [0.36, 6], [0.52, 4], [0.72, -2], [1.05, 0]],
        scale: [[0, 1, 1], [0.12, 1.04, 0.94], [0.26, 1.06, 0.92], [0.36, 0.95, 1.07], [0.52, 1.04, 0.95], [0.72, 1.01, 0.99], [1.05, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.12, -34], [0.26, -58], [0.36, -22], [0.52, -48], [0.72, -16], [1.05, 0]],
        translate: [[0, 0, 0], [0.12, -40, 120], [0.26, -60, 170], [0.36, 210, 70], [0.52, 170, 110], [0.72, 50, 20], [1.05, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.12, 24], [0.26, 40], [0.36, 12], [0.52, 30], [0.72, 8], [1.05, 0]],
        translate: [[0, 0, 0], [0.12, 20, 40], [0.26, 30, 70], [0.36, 70, 20], [0.52, 50, 30], [0.72, 20, 6], [1.05, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, -5], [0.26, -8], [0.36, 5], [0.52, 3], [0.72, -2], [1.05, 0]],
        translate: [[0, 0, 0], [0.26, 0, 8], [0.36, 0, -6], [0.72, 0, 2], [1.05, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.26, 4], [0.36, -5], [0.72, 2], [1.05, 0]],
        translate: [[0, 0, 0], [0.26, 0, 10], [0.36, 0, -8], [0.72, 0, 2], [1.05, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.26, -4], [0.36, 5], [0.72, -2], [1.05, 0]],
        translate: [[0, 0, 0], [0.26, 0, 10], [0.36, 0, -8], [0.72, 0, 2], [1.05, 0, 0]]
      }
    },
    // 3 连：浮空吟唱 —— 身体离地悬浮、双臂张开引动法力，蓄满后向下释放
    skill2: {
      duration: 1.3,
      body: {
        translate: [[0, 0, 0], [0.12, 0, -26], [0.3, 0, 150], [0.5, 0, 190], [0.7, 0, 170], [0.86, 0, 40], [1.3, 0, 0]],
        rotate: [[0, 0], [0.12, -3], [0.3, 5], [0.5, -5], [0.7, 4], [0.86, -2], [1.3, 0]],
        scale: [[0, 1, 1], [0.12, 1.08, 0.88], [0.3, 0.94, 1.08], [0.5, 0.98, 1.04], [0.7, 1.05, 0.96], [0.86, 0.94, 1.08], [1.0, 1.04, 0.96], [1.3, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 18], [0.3, -64], [0.5, -84], [0.7, -72], [0.84, -24], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, 0, -20], [0.3, 60, 170], [0.5, 80, 210], [0.7, 70, 190], [0.84, 30, 40], [1.3, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.12, -18], [0.3, 60], [0.5, 80], [0.7, 68], [0.84, 22], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, 0, -20], [0.3, -60, 160], [0.5, -80, 200], [0.7, -70, 180], [0.84, -30, 40], [1.3, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.3, -12], [0.5, -8], [0.7, -10], [0.86, 4], [1.3, 0]],
        translate: [[0, 0, 0], [0.3, 0, 8], [0.7, 0, 10], [0.86, 0, -4], [1.3, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.3, -14], [0.5, -8], [0.7, -12], [0.86, 6], [1.3, 0]],
        translate: [[0, 0, 0], [0.3, 0, 16], [0.7, 0, 12], [0.86, 0, -6], [1.3, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.3, 14], [0.5, 8], [0.7, 12], [0.86, -6], [1.3, 0]],
        translate: [[0, 0, 0], [0.3, 0, 16], [0.7, 0, 12], [0.86, 0, -6], [1.3, 0, 0]]
      }
    },
    // 4 连：终焉咏唱 —— 沉身聚能 → 举臂高吟 → 双掌前推倾泻法力，后坐回正
    skill3: {
      duration: 1.45,
      body: {
        translate: [[0, 0, 0], [0.14, 0, -44], [0.34, 0, 130], [0.52, 0, 180], [0.62, 0, 150], [0.72, 190, 30], [0.8, 230, 14], [0.94, 160, 8], [1.18, 60, 2], [1.45, 0, 0]],
        rotate: [[0, 0], [0.14, -4], [0.34, 6], [0.52, 8], [0.62, 4], [0.72, -10], [0.8, -14], [0.94, -8], [1.18, -2], [1.45, 0]],
        scale: [[0, 1, 1], [0.14, 1.09, 0.87], [0.34, 0.94, 1.08], [0.52, 0.96, 1.06], [0.62, 0.94, 1.09], [0.72, 0.95, 1.08], [0.8, 1.08, 0.9], [0.94, 1.03, 0.97], [1.45, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 20], [0.34, -72], [0.52, -96], [0.62, -88], [0.72, -30], [0.8, -24], [0.94, -44], [1.18, -14], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 0, -30], [0.34, 60, 190], [0.52, 80, 240], [0.62, 60, 210], [0.72, 230, 110], [0.8, 290, 80], [0.94, 210, 100], [1.18, 60, 20], [1.45, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -20], [0.34, 64], [0.52, 90], [0.62, 82], [0.72, 26], [0.8, 20], [0.94, 40], [1.18, 12], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 0, -30], [0.34, -60, 180], [0.52, -80, 230], [0.62, -60, 200], [0.72, 190, 100], [0.8, 250, 70], [0.94, 180, 90], [1.18, 50, 20], [1.45, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, 6], [0.34, -12], [0.52, -14], [0.62, -8], [0.72, 6], [0.8, 8], [0.94, 4], [1.18, 0], [1.45, 0]],
        translate: [[0, 0, 0], [0.34, 0, 8], [0.62, 0, 10], [0.72, 0, -10], [0.8, 0, -14], [0.94, 0, -8], [1.18, 0, -2], [1.45, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.14, 5], [0.34, -10], [0.52, -6], [0.72, -12], [0.8, -16], [0.94, -8], [1.45, 0]],
        translate: [[0, 0, 0], [0.34, 0, 14], [0.52, 0, 8], [0.72, -20, -10], [0.8, -28, -14], [0.94, -14, -6], [1.18, -4, 0], [1.45, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.14, -5], [0.34, 10], [0.52, 6], [0.72, 12], [0.8, 16], [0.94, 8], [1.45, 0]],
        translate: [[0, 0, 0], [0.34, 0, 14], [0.52, 0, 8], [0.72, 22, -8], [0.8, 30, -12], [0.94, 16, -4], [1.18, 4, 0], [1.45, 0, 0]]
      }
    }
  },

  // 刺客：闪身突刺 / 回旋斩 / 绝影连斩
  assassin: {
    // 2 连：闪身突刺 —— 压低重心瞬间突进刺击，再退回原位
    skill1: {
      duration: 1.05,
      body: {
        translate: [[0, 0, 0], [0.1, -60, -24], [0.2, 80, -12], [0.3, 700, 6], [0.42, 860, 0], [0.58, 640, -6], [0.78, 220, 0], [1.05, 0, 0]],
        rotate: [[0, 0], [0.1, -8], [0.2, 6], [0.3, 14], [0.42, 16], [0.58, 6], [0.78, 2], [1.05, 0]],
        scale: [[0, 1, 1], [0.1, 1.08, 0.88], [0.2, 1.06, 0.92], [0.3, 0.9, 1.14], [0.42, 0.92, 1.1], [0.58, 1.04, 0.97], [0.78, 1.02, 0.98], [1.05, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.1, 30], [0.2, 42], [0.3, -78], [0.42, -94], [0.58, -70], [0.78, -20], [1.05, 0]],
        translate: [[0, 0, 0], [0.1, -70, 40], [0.2, -60, -30], [0.3, 240, 60], [0.42, 330, 30], [0.58, 200, 10], [0.78, 60, 4], [1.05, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.1, -26], [0.2, -36], [0.3, 40], [0.42, 50], [0.58, 30], [0.78, 8], [1.05, 0]],
        translate: [[0, 0, 0], [0.1, 30, 20], [0.3, -120, 40], [0.42, -180, 20], [0.58, -100, 10], [0.78, -20, 0], [1.05, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.1, -8], [0.3, -10], [0.42, -12], [0.58, -4], [0.78, 0], [1.05, 0]],
        translate: [[0, 0, 0], [0.3, -14, -8], [0.42, -18, -10], [0.58, -6, 0], [1.05, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.1, 10], [0.3, -18], [0.42, -22], [0.58, 10], [0.78, 2], [1.05, 0]],
        translate: [[0, 0, 0], [0.3, -26, 14], [0.42, -36, 10], [0.58, -10, 0], [1.05, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.1, -10], [0.3, 18], [0.42, 22], [0.58, -10], [0.78, -2], [1.05, 0]],
        translate: [[0, 0, 0], [0.3, 22, 12], [0.42, 30, 8], [0.58, 10, 0], [1.05, 0, 0]]
      }
    },
    // 3 连：回旋斩 —— 向前滑步同时整个人高速回旋两周，双臂张开如刃，收势回位
    skill2: {
      duration: 1.3,
      body: {
        translate: [[0, 0, 0], [0.14, -50, -20], [0.24, 60, 60], [0.36, 220, 70], [0.52, 300, 40], [0.68, 240, 10], [0.86, 90, -6], [1.3, 0, 0]],
        rotate: [[0, 0], [0.2, -20], [0.26, -90], [0.32, -150], [0.38, -210], [0.44, -270], [0.5, -330], [0.56, -390], [0.62, -430], [0.68, -420], [0.76, -390], [0.86, -365], [0.98, -360], [1.3, -360]],
        scale: [[0, 1, 1], [0.14, 1.08, 0.88], [0.26, 0.94, 1.08], [0.44, 1.04, 1.02], [0.6, 0.96, 1.05], [0.74, 1.06, 0.95], [0.9, 1, 1], [1.3, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 30], [0.26, -52], [0.5, -76], [0.68, -58], [0.86, -20], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, -30, 30], [0.26, 110, 90], [0.5, 170, 80], [0.68, 120, 40], [0.86, 24, 6], [1.3, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -30], [0.26, 52], [0.5, 76], [0.68, 58], [0.86, 20], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, 20, 30], [0.26, -110, 80], [0.5, -170, 70], [0.68, -120, 36], [0.86, -24, 4], [1.3, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.2, 8], [0.44, -8], [0.68, 4], [0.9, 0], [1.3, 0]],
        translate: [[0, 0, 0], [0.26, 0, -6], [0.68, 0, 4], [0.9, 0, 0], [1.3, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.26, -18], [0.5, -26], [0.74, -10], [0.9, 0], [1.3, 0]],
        translate: [[0, 0, 0], [0.26, -10, 22], [0.5, -14, 26], [0.74, -4, 6], [1.3, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.26, 18], [0.5, 26], [0.74, 10], [0.9, 0], [1.3, 0]],
        translate: [[0, 0, 0], [0.26, 10, 14], [0.5, 14, 16], [0.74, 4, 2], [1.3, 0, 0]]
      }
    },
    // 4 连：绝影连斩 —— 跃起隐入残影，落地瞬间左右手交替三连斩击，最后收刀定格
    skill3: {
      duration: 1.45,
      body: {
        translate: [[0, 0, 0], [0.12, -40, -36], [0.26, 0, 250], [0.4, 60, 210], [0.5, 150, -10], [0.6, 230, 10], [0.72, 120, -8], [0.84, 220, 6], [0.98, 70, 0], [1.2, 0, 0], [1.45, 0, 0]],
        rotate: [[0, 0], [0.12, -8], [0.26, 14], [0.4, 18], [0.52, -12], [0.6, 12], [0.72, -10], [0.84, 10], [0.98, -4], [1.2, 0], [1.45, 0]],
        scale: [[0, 1, 1], [0.12, 1.08, 0.88], [0.26, 0.92, 1.12], [0.4, 0.96, 1.06], [0.52, 0.94, 1.08], [0.6, 1.04, 0.97], [0.72, 0.95, 1.07], [0.84, 1.04, 0.97], [0.98, 1, 1], [1.45, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 34], [0.26, 52], [0.46, -84], [0.56, -40], [0.64, -88], [0.72, -30], [0.8, -92], [0.98, -24], [1.2, 0], [1.45, 0]],
        translate: [[0, 0, 0], [0.12, -60, 30], [0.26, -50, 90], [0.46, 230, 110], [0.56, 130, 20], [0.64, 270, 100], [0.72, 140, 10], [0.8, 280, 90], [0.98, 90, 10], [1.2, 0, 0], [1.45, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.12, -30], [0.26, -46], [0.48, 30], [0.56, 82], [0.66, 36], [0.74, 84], [0.86, 30], [1.02, 12], [1.2, 0], [1.45, 0]],
        translate: [[0, 0, 0], [0.12, 36, 30], [0.26, 40, 80], [0.48, -140, 70], [0.56, -220, 100], [0.66, -140, 40], [0.74, -230, 80], [0.86, -120, 30], [1.02, -30, 6], [1.2, 0, 0], [1.45, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, -6], [0.26, -10], [0.4, -8], [0.52, 6], [0.72, -6], [0.98, 2], [1.2, 0], [1.45, 0]],
        translate: [[0, 0, 0], [0.26, 0, -10], [0.52, -10, -12], [0.72, 8, -10], [0.98, 0, -4], [1.2, 0, 0], [1.45, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.12, 10], [0.26, -20], [0.4, -16], [0.52, 14], [0.72, 12], [0.86, 16], [0.98, -6], [1.2, 0], [1.45, 0]],
        translate: [[0, 0, 0], [0.26, -16, 22], [0.4, -10, 12], [0.52, -12, -6], [0.72, -8, -4], [0.98, -4, 0], [1.2, 0, 0], [1.45, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.12, -10], [0.26, 20], [0.4, 16], [0.52, -14], [0.72, -12], [0.86, -16], [0.98, 6], [1.2, 0], [1.45, 0]],
        translate: [[0, 0, 0], [0.26, 14, 18], [0.4, 8, 10], [0.52, 10, -6], [0.72, 6, -4], [0.98, 4, 0], [1.2, 0, 0], [1.45, 0, 0]]
      }
    }
  },

  // 战士：重斩 / 冲锋斩 / 崩山击
  warrior: {
    // 2 连：重斩 —— 双手举剑过顶蓄势，上步全力下劈，身体前倾收势
    skill1: {
      duration: 1.05,
      body: {
        translate: [[0, 0, 0], [0.12, -60, 16], [0.24, -70, 30], [0.34, 170, 8], [0.44, 230, -8], [0.6, 150, -4], [0.8, 50, 0], [1.05, 0, 0]],
        rotate: [[0, 0], [0.12, -6], [0.24, -10], [0.34, 12], [0.44, 16], [0.6, 8], [0.8, 2], [1.05, 0]],
        scale: [[0, 1, 1], [0.12, 1.04, 0.94], [0.24, 1.07, 0.9], [0.34, 0.94, 1.08], [0.44, 0.96, 1.06], [0.6, 1.06, 0.95], [0.8, 1.01, 0.99], [1.05, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 34], [0.24, 68], [0.34, -74], [0.44, -88], [0.6, -56], [0.8, -16], [1.05, 0]],
        translate: [[0, 0, 0], [0.12, -50, 90], [0.24, -80, 180], [0.34, 200, 60], [0.44, 280, -20], [0.6, 190, -10], [0.8, 60, 0], [1.05, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.12, -26], [0.24, -52], [0.34, 44], [0.44, 52], [0.6, 30], [0.8, 8], [1.05, 0]],
        translate: [[0, 0, 0], [0.12, 30, 70], [0.24, 50, 140], [0.34, -100, 40], [0.44, -140, -10], [0.6, -90, -6], [0.8, -20, 0], [1.05, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, -6], [0.24, -10], [0.34, 10], [0.44, 12], [0.6, 6], [0.8, 2], [1.05, 0]],
        translate: [[0, 0, 0], [0.24, 0, 8], [0.34, 0, -8], [0.44, 0, -12], [0.6, 0, -6], [0.8, 0, -2], [1.05, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.12, 6], [0.24, 8], [0.34, -14], [0.44, -18], [0.6, -6], [0.8, -2], [1.05, 0]],
        translate: [[0, 0, 0], [0.24, 0, 12], [0.34, -16, 14], [0.44, -24, 8], [0.6, -10, 2], [1.05, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.12, -6], [0.24, -8], [0.34, 14], [0.44, 18], [0.6, 6], [0.8, 2], [1.05, 0]],
        translate: [[0, 0, 0], [0.24, 0, 12], [0.34, 20, 16], [0.44, 28, 10], [0.6, 12, 2], [1.05, 0, 0]]
      }
    },
    // 3 连：冲锋斩 —— 后脚蹬地蓄势，拖刀前冲横扫，止步回正
    skill2: {
      duration: 1.3,
      body: {
        translate: [[0, 0, 0], [0.12, -60, -22], [0.26, -110, -8], [0.4, 320, 14], [0.52, 480, 6], [0.66, 360, -6], [0.84, 180, -4], [1.06, 60, 0], [1.3, 0, 0]],
        rotate: [[0, 0], [0.12, -8], [0.26, -12], [0.4, 12], [0.52, 16], [0.66, 10], [0.84, 4], [1.06, 1], [1.3, 0]],
        scale: [[0, 1, 1], [0.12, 1.06, 0.92], [0.26, 1.09, 0.87], [0.4, 0.92, 1.11], [0.52, 0.95, 1.06], [0.66, 1.05, 0.96], [0.84, 1.02, 0.98], [1.3, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 26], [0.26, 42], [0.4, -62], [0.52, -84], [0.66, -60], [0.84, -26], [1.06, -6], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, -50, 40], [0.26, -86, 80], [0.4, 220, 60], [0.52, 320, 10], [0.66, 230, 10], [0.84, 100, 4], [1.06, 30, 0], [1.3, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.12, -22], [0.26, -36], [0.4, 34], [0.52, 46], [0.66, 30], [0.84, 12], [1.06, 2], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, 24, 30], [0.26, 40, 60], [0.4, -110, 40], [0.52, -160, 16], [0.66, -100, 10], [0.84, -40, 2], [1.3, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, -6], [0.26, -10], [0.4, -8], [0.52, -10], [0.66, -4], [0.84, 0], [1.3, 0]],
        translate: [[0, 0, 0], [0.26, 0, 4], [0.4, -10, -8], [0.52, -16, -8], [0.66, -8, -4], [0.84, -2, 0], [1.3, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.12, 8], [0.26, 12], [0.4, -20], [0.52, -26], [0.66, -10], [0.84, -4], [1.3, 0]],
        translate: [[0, 0, 0], [0.26, 0, 10], [0.4, -26, 16], [0.52, -40, 10], [0.66, -24, 4], [0.84, -8, 0], [1.3, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.12, -8], [0.26, -12], [0.4, 20], [0.52, 26], [0.66, 10], [0.84, 4], [1.3, 0]],
        translate: [[0, 0, 0], [0.26, 0, 10], [0.4, 28, 18], [0.52, 44, 12], [0.66, 26, 4], [0.84, 8, 0], [1.3, 0, 0]]
      }
    },
    // 4 连：崩山击 —— 屈膝蓄力纵身跃起，双手重兵器砸向地面，冲击反震起身
    skill3: {
      duration: 1.45,
      body: {
        translate: [[0, 0, 0], [0.14, 0, -50], [0.26, 0, -40], [0.38, 30, 380], [0.48, 60, 430], [0.6, 240, -30], [0.68, 290, -56], [0.8, 250, -40], [0.96, 150, -10], [1.2, 50, 0], [1.45, 0, 0]],
        rotate: [[0, 0], [0.14, -5], [0.26, 4], [0.38, -8], [0.48, -4], [0.6, 14], [0.68, 18], [0.8, 12], [0.96, 4], [1.2, 1], [1.45, 0]],
        scale: [[0, 1, 1], [0.14, 1.1, 0.86], [0.26, 0.96, 1.06], [0.38, 0.9, 1.14], [0.48, 0.94, 1.08], [0.6, 0.92, 1.12], [0.68, 1.14, 0.85], [0.8, 1.08, 0.92], [0.96, 1.03, 0.97], [1.45, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 24], [0.26, 40], [0.38, 74], [0.48, 84], [0.6, -76], [0.68, -92], [0.8, -64], [0.96, -30], [1.2, -8], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, -30, 20], [0.38, -60, 150], [0.48, -40, 170], [0.6, 230, 80], [0.68, 300, -30], [0.8, 220, -10], [0.96, 110, 0], [1.2, 30, 0], [1.45, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -24], [0.26, -40], [0.38, -70], [0.48, -80], [0.6, 70], [0.68, 86], [0.8, 58], [0.96, 26], [1.2, 6], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 20, 20], [0.38, 40, 140], [0.48, 20, 160], [0.6, -190, 70], [0.68, -260, -30], [0.8, -190, -10], [0.96, -90, 0], [1.2, -24, 0], [1.45, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, 6], [0.38, -10], [0.48, -6], [0.6, 12], [0.68, 16], [0.8, 10], [0.96, 4], [1.45, 0]],
        translate: [[0, 0, 0], [0.38, 0, 10], [0.48, 0, 6], [0.6, 0, -14], [0.68, 0, -20], [0.8, 0, -12], [0.96, 0, -4], [1.45, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.14, 8], [0.38, -26], [0.48, -20], [0.6, 16], [0.68, 20], [0.8, 12], [0.96, 4], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 0, 12], [0.38, -24, 26], [0.48, -30, 20], [0.6, -20, 4], [0.68, -30, 0], [0.8, -16, 0], [1.45, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.14, -8], [0.38, 26], [0.48, 20], [0.6, -16], [0.68, -20], [0.8, -12], [0.96, -4], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 0, 12], [0.38, 24, 24], [0.48, 30, 18], [0.6, 22, 4], [0.68, 32, 0], [0.8, 18, 0], [1.45, 0, 0]]
      }
    }
  },

  // 坦克：盾撞 / 震地 / 不动如山
  tank: {
    // 2 连：钢铁盾撞 —— 沉肩架盾向前猛撞，被反作用力弹回
    skill1: {
      duration: 1.05,
      body: {
        translate: [[0, 0, 0], [0.12, -50, -24], [0.24, -30, -14], [0.34, 300, 6], [0.4, 380, 0], [0.52, 240, -8], [0.68, 80, 0], [0.84, 20, 0], [1.05, 0, 0]],
        rotate: [[0, 0], [0.12, -6], [0.24, -8], [0.34, 10], [0.4, 12], [0.52, -4], [0.68, 2], [1.05, 0]],
        scale: [[0, 1, 1], [0.12, 1.06, 0.92], [0.24, 1.08, 0.9], [0.34, 0.92, 1.1], [0.4, 0.94, 1.1], [0.52, 1.06, 0.94], [0.68, 1.02, 0.98], [1.05, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 24], [0.24, 36], [0.34, -46], [0.4, -56], [0.52, -20], [0.68, 4], [1.05, 0]],
        translate: [[0, 0, 0], [0.12, -40, 30], [0.24, -60, 44], [0.34, 130, 40], [0.4, 170, 30], [0.52, 60, 10], [0.68, 10, 0], [1.05, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.12, -24], [0.24, -36], [0.34, 46], [0.4, 56], [0.52, 20], [0.68, -4], [1.05, 0]],
        translate: [[0, 0, 0], [0.12, 40, 30], [0.24, 60, 44], [0.34, 150, 40], [0.4, 190, 30], [0.52, 70, 10], [0.68, 14, 0], [1.05, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, -6], [0.24, -8], [0.34, 8], [0.4, 10], [0.52, -4], [0.68, 0], [1.05, 0]],
        translate: [[0, 0, 0], [0.3, -10, -6], [0.4, -16, -6], [0.52, -8, 0], [1.05, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.24, 6], [0.34, -14], [0.4, -18], [0.52, 8], [0.68, 2], [1.05, 0]],
        translate: [[0, 0, 0], [0.24, 0, 10], [0.34, -20, 16], [0.4, -28, 12], [0.52, -10, 4], [1.05, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.24, -6], [0.34, 14], [0.4, 18], [0.52, -8], [0.68, -2], [1.05, 0]],
        translate: [[0, 0, 0], [0.24, 0, 10], [0.34, 22, 14], [0.4, 30, 10], [0.52, 10, 4], [1.05, 0, 0]]
      }
    },
    // 3 连：震地 —— 蓄力腾起，双拳重砸地面，落地瞬间身体压实
    skill2: {
      duration: 1.3,
      body: {
        translate: [[0, 0, 0], [0.12, 0, -30], [0.22, 0, -22], [0.34, 0, 150], [0.42, 0, 170], [0.52, 0, -36], [0.58, 0, -54], [0.72, 0, -30], [0.9, 0, -10], [1.3, 0, 0]],
        rotate: [[0, 0], [0.12, -4], [0.34, -8], [0.42, -4], [0.52, 6], [0.58, 8], [0.72, 4], [0.9, 1], [1.3, 0]],
        scale: [[0, 1, 1], [0.12, 1.09, 0.87], [0.22, 1.1, 0.86], [0.34, 0.94, 1.09], [0.42, 0.96, 1.06], [0.52, 0.95, 1.08], [0.58, 1.18, 0.8], [0.72, 1.06, 0.93], [0.9, 1.02, 0.98], [1.3, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.12, 30], [0.34, 76], [0.42, 84], [0.52, -58], [0.58, -74], [0.72, -46], [0.9, -14], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, -20, 20], [0.34, 30, 180], [0.42, 40, 210], [0.52, 150, 40], [0.58, 190, -40], [0.72, 120, -20], [0.9, 40, 0], [1.3, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.12, -30], [0.34, -76], [0.42, -84], [0.52, 58], [0.58, 74], [0.72, 46], [0.9, 14], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, 20, 20], [0.34, -30, 170], [0.42, -40, 200], [0.52, -150, 40], [0.58, -190, -40], [0.72, -120, -20], [0.9, -40, 0], [1.3, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.12, 4], [0.34, -8], [0.42, -10], [0.52, 8], [0.58, 12], [0.72, 6], [0.9, 2], [1.3, 0]],
        translate: [[0, 0, 0], [0.12, 0, -6], [0.34, 0, 10], [0.42, 0, 14], [0.52, 0, -10], [0.58, 0, -16], [0.72, 0, -8], [1.3, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.12, 6], [0.34, -12], [0.52, 8], [0.58, 12], [0.72, 6], [1.3, 0]],
        translate: [[0, 0, 0], [0.34, -20, 30], [0.52, 10, 4], [0.58, 14, -4], [0.72, 6, 0], [1.3, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.12, -6], [0.34, 12], [0.52, -8], [0.58, -12], [0.72, -6], [1.3, 0]],
        translate: [[0, 0, 0], [0.34, 20, 30], [0.52, -10, 4], [0.58, -14, -4], [0.72, -6, 0], [1.3, 0, 0]]
      }
    },
    // 4 连：不动如山 —— 扎稳马步沉气，双臂张开怒吼蓄势，随后沉重踏步冲撞
    skill3: {
      duration: 1.45,
      body: {
        translate: [[0, 0, 0], [0.14, -30, -40], [0.34, -50, -30], [0.5, 0, 40], [0.62, 0, 60], [0.74, 240, 10], [0.82, 360, -10], [0.96, 300, -20], [1.18, 160, -6], [1.45, 0, 0]],
        rotate: [[0, 0], [0.14, -4], [0.34, -6], [0.5, -8], [0.62, 4], [0.74, 10], [0.82, 14], [0.96, 10], [1.18, 4], [1.45, 0]],
        scale: [[0, 1, 1], [0.14, 1.1, 0.86], [0.34, 1.12, 0.84], [0.5, 0.94, 1.1], [0.62, 1.08, 0.94], [0.74, 0.93, 1.1], [0.82, 0.96, 1.07], [0.96, 1.06, 0.94], [1.18, 1.02, 0.98], [1.45, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 22], [0.34, 34], [0.5, -40], [0.62, -62], [0.74, -30], [0.82, -44], [0.96, -26], [1.18, -8], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, -30, 20], [0.5, 90, 60], [0.62, 140, 80], [0.74, 180, 50], [0.82, 250, 40], [0.96, 190, 20], [1.18, 70, 4], [1.45, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -22], [0.34, -34], [0.5, 40], [0.62, 62], [0.74, 30], [0.82, 44], [0.96, 26], [1.18, 8], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 30, 20], [0.5, -90, 60], [0.62, -140, 80], [0.74, -170, 50], [0.82, -230, 40], [0.96, -170, 20], [1.18, -60, 4], [1.45, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, 6], [0.5, -12], [0.62, -16], [0.74, 6], [0.82, 10], [0.96, 6], [1.18, 2], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 0, -8], [0.5, 0, 8], [0.62, 0, 12], [0.74, -12, -4], [0.82, -20, -6], [0.96, -14, -4], [1.18, -4, 0], [1.45, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.14, 8], [0.5, -14], [0.62, -18], [0.74, -10], [0.82, -16], [0.96, -8], [1.18, -2], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 0, 8], [0.5, -12, 12], [0.74, -20, 20], [0.82, -34, 12], [0.96, -24, 4], [1.18, -6, 0], [1.45, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.14, -8], [0.5, 14], [0.62, 18], [0.74, 10], [0.82, 16], [0.96, 8], [1.18, 2], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 0, 8], [0.5, 12, 12], [0.74, 24, 18], [0.82, 40, 10], [0.96, 28, 2], [1.18, 6, 0], [1.45, 0, 0]]
      }
    }
  },

  // 辅助：祈福 / 净化之环 / 召唤仪式
  support: {
    // 2 连：祈福 —— 双手托举微光向上送出，身体轻抬再落定
    skill1: {
      duration: 1.05,
      body: {
        translate: [[0, 0, 0], [0.14, 0, -24], [0.34, 0, 70], [0.5, 0, 96], [0.66, 0, 70], [0.84, 0, 20], [1.05, 0, 0]],
        rotate: [[0, 0], [0.14, -3], [0.34, 4], [0.5, -4], [0.66, 3], [0.84, -1], [1.05, 0]],
        scale: [[0, 1, 1], [0.14, 1.06, 0.92], [0.34, 0.96, 1.06], [0.5, 0.95, 1.07], [0.66, 1.04, 0.96], [0.84, 1.01, 0.99], [1.05, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 20], [0.34, -54], [0.5, -76], [0.66, -68], [0.84, -22], [1.05, 0]],
        translate: [[0, 0, 0], [0.14, 0, -16], [0.34, 70, 150], [0.5, 90, 200], [0.66, 80, 180], [0.84, 30, 40], [1.05, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -20], [0.34, 54], [0.5, 76], [0.66, 68], [0.84, 22], [1.05, 0]],
        translate: [[0, 0, 0], [0.14, 0, -16], [0.34, -70, 140], [0.5, -90, 190], [0.66, -80, 170], [0.84, -30, 40], [1.05, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, 4], [0.34, -10], [0.5, -12], [0.66, -8], [0.84, 0], [1.05, 0]],
        translate: [[0, 0, 0], [0.34, 0, 8], [0.5, 0, 10], [0.66, 0, 6], [0.84, 0, 0], [1.05, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.34, -8], [0.5, -10], [0.66, -4], [0.84, 0], [1.05, 0]],
        translate: [[0, 0, 0], [0.34, 0, 12], [0.5, 0, 10], [0.66, 0, 4], [1.05, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.34, 8], [0.5, 10], [0.66, 4], [0.84, 0], [1.05, 0]],
        translate: [[0, 0, 0], [0.34, 0, 12], [0.5, 0, 10], [0.66, 0, 4], [1.05, 0, 0]]
      }
    },
    // 3 连：净化之环 —— 脚尖轻点旋身一周，双臂平展向四周播撒光尘，缓缓落定
    skill2: {
      duration: 1.3,
      body: {
        translate: [[0, 0, 0], [0.14, 0, -20], [0.3, 0, 90], [0.5, 0, 130], [0.7, 0, 90], [0.88, 0, 20], [1.3, 0, 0]],
        rotate: [[0, 0], [0.2, 0], [0.28, -90], [0.36, -180], [0.44, -270], [0.52, -360], [0.6, -450], [0.68, -540], [0.76, -630], [0.84, -690], [0.94, -720], [1.3, -720]],
        scale: [[0, 1, 1], [0.14, 1.06, 0.92], [0.3, 0.95, 1.07], [0.5, 0.97, 1.04], [0.7, 1.04, 0.96], [0.88, 1.02, 0.98], [1.3, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 20], [0.3, -48], [0.5, -66], [0.7, -56], [0.88, -16], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, 0, 0], [0.3, 90, 60], [0.5, 130, 70], [0.7, 100, 50], [0.88, 30, 10], [1.3, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -20], [0.3, 48], [0.5, 66], [0.7, 56], [0.88, 16], [1.3, 0]],
        translate: [[0, 0, 0], [0.14, 0, 0], [0.3, -90, 60], [0.5, -130, 70], [0.7, -100, 50], [0.88, -30, 10], [1.3, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.3, -8], [0.5, 4], [0.7, -6], [0.9, 0], [1.3, 0]],
        translate: [[0, 0, 0], [0.3, 0, 6], [0.5, 0, 8], [0.7, 0, 4], [1.3, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.3, -10], [0.5, -6], [0.7, -10], [0.9, -2], [1.3, 0]],
        translate: [[0, 0, 0], [0.3, 0, 10], [0.5, 0, 6], [0.7, 0, 8], [0.9, 0, 0], [1.3, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.3, 10], [0.5, 6], [0.7, 10], [0.9, 2], [1.3, 0]],
        translate: [[0, 0, 0], [0.3, 0, 10], [0.5, 0, 6], [0.7, 0, 8], [0.9, 0, 0], [1.3, 0, 0]]
      }
    },
    // 4 连：召唤仪式 —— 沉气结印，缓缓升至半空双手高举召唤法阵，降下后双手前送祝福
    skill3: {
      duration: 1.45,
      body: {
        translate: [[0, 0, 0], [0.14, 0, -40], [0.26, 0, -30], [0.42, 0, 130], [0.6, 0, 210], [0.76, 0, 230], [0.9, 0, 120], [1.04, 60, 20], [1.2, 40, 10], [1.45, 0, 0]],
        rotate: [[0, 0], [0.14, -4], [0.42, 4], [0.6, -3], [0.76, 5], [0.9, 8], [1.04, -6], [1.2, -2], [1.45, 0]],
        scale: [[0, 1, 1], [0.14, 1.08, 0.9], [0.26, 1.06, 0.92], [0.42, 0.95, 1.08], [0.6, 0.96, 1.06], [0.76, 0.95, 1.07], [0.9, 1.02, 1], [1.04, 0.96, 1.06], [1.2, 1.03, 0.97], [1.45, 1, 1]]
      },
      armR: {
        rotate: [[0, 0], [0.14, 26], [0.26, 40], [0.42, -62], [0.6, -94], [0.76, -102], [0.9, -78], [1.04, -32], [1.2, -40], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, -20, -10], [0.26, -10, 0], [0.42, 40, 170], [0.6, 70, 240], [0.76, 80, 260], [0.9, 60, 190], [1.04, 190, 90], [1.2, 230, 70], [1.45, 0, 0]]
      },
      armL: {
        rotate: [[0, 0], [0.14, -26], [0.26, -40], [0.42, 62], [0.6, 94], [0.76, 102], [0.9, 78], [1.04, 32], [1.2, 40], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 20, -10], [0.26, 10, 0], [0.42, -40, 160], [0.6, -70, 230], [0.76, -80, 250], [0.9, -60, 180], [1.04, -160, 80], [1.2, -200, 60], [1.45, 0, 0]]
      },
      head: {
        rotate: [[0, 0], [0.14, 5], [0.42, -10], [0.6, -16], [0.76, -18], [0.9, -6], [1.04, 6], [1.2, 4], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 0, -8], [0.42, 0, 8], [0.6, 0, 14], [0.76, 0, 16], [0.9, 0, 6], [1.04, 0, -8], [1.2, 0, -4], [1.45, 0, 0]]
      },
      legL: {
        rotate: [[0, 0], [0.14, 6], [0.42, -12], [0.6, -8], [0.76, -14], [0.9, 4], [1.04, -8], [1.2, -2], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 0, 10], [0.42, 0, 14], [0.6, 0, 10], [0.76, 0, 12], [0.9, 0, -6], [1.04, -10, 6], [1.45, 0, 0]]
      },
      legR: {
        rotate: [[0, 0], [0.14, -6], [0.42, 12], [0.6, 8], [0.76, 14], [0.9, -4], [1.04, 8], [1.2, 2], [1.45, 0]],
        translate: [[0, 0, 0], [0.14, 0, 10], [0.42, 0, 14], [0.6, 0, 10], [0.76, 0, 12], [0.9, 0, -6], [1.04, 10, 8], [1.45, 0, 0]]
      }
    }
  }
};

function buildHeroAnimations(config) {
  const ms = config.motionScale;
  const animations = {};

  // 待机：呼吸起伏 + 重心转移 + 手臂自然摆动 + 头部轻点（相位错开、幅度放大，层次更自然）
  animations.idle = buildAnimation({
    body: {
      // 呼吸：整体上下起伏（幅度明显放大），伴随左右重心转移 + 轻微侧倾，模拟"活物"的微晃
      translate: sampleLoop((p) => [
        (10 * ms) * Math.sin(p * 0.5 + 0.3),
        (30 * ms) * Math.sin(p)
      ], ['x', 'y'], 3.0, 36),
      rotate: sampleLoop((p) => [2.6 * Math.sin(p + 0.4)], ['value'], 3.0, 36),
      scale: sampleLoop((p) => [1 - 0.022 * Math.sin(p), 1 + 0.034 * Math.sin(p)], ['x', 'y'], 3.0, 36)
    },
    head: {
      // 头部点头 + 侧倾，相位略滞后于身体，形成"跟随"的次级运动
      rotate: sampleLoop((p) => [-4.8 * Math.sin(p + 0.6)], ['value'], 3.0, 36),
      translate: sampleLoop((p) => [0, (12 * ms) * Math.sin(p + 0.9)], ['x', 'y'], 3.0, 36)
    },
    armL: {
      // 左臂自然垂摆，幅度更大，与右臂相位错开
      rotate: sampleLoop((p) => [-9 * Math.sin(p + 0.5)], ['value'], 3.0, 36),
      translate: sampleLoop((p) => [0, (20 * ms) * Math.sin(p + 1.1)], ['x', 'y'], 3.0, 36)
    },
    armR: {
      rotate: sampleLoop((p) => [9 * Math.sin(p + 0.2)], ['value'], 3.0, 36),
      translate: sampleLoop((p) => [0, (20 * ms) * Math.sin(p + 1.5)], ['x', 'y'], 3.0, 36)
    }
  });
  // 腿（若存在）屈伸，模拟重心起伏；相位与身体呼吸错开
  if (config.bones && config.bones.some((b) => b.name === 'legL')) {
    animations.idle.bones.legL = { rotate: sampleLoop((p) => [3.4 * Math.sin(p + 0.3)], ['value'], 3.0, 36) };
    animations.idle.bones.legR = { rotate: sampleLoop((p) => [-3.4 * Math.sin(p + 0.3)], ['value'], 3.0, 36) };
  }

  // 胜利：欢呼跳跃 + 双拳上举
  animations.win = buildAnimation({
    body: {
      translate: sampleLoop((p) => [0, (60 * ms) * Math.abs(Math.sin(p * 1.5))], ['x', 'y'], 1.1, 36),
      rotate: sampleLoop((p) => [3.2 * Math.sin(p * 1.5)], ['value'], 1.1, 36),
      scale: sampleLoop((p) => [1 + 0.02 * Math.sin(p * 3), 1 + 0.03 * Math.cos(p * 3)], ['x', 'y'], 1.1, 36)
    },
    armR: {
      rotate: sampleLoop((p) => [-22 + 20 * Math.sin(p * 3)], ['value'], 1.1, 36),
      translate: sampleLoop((p) => [0, (40 + 46 * Math.sin(p * 3)) * ms], ['x', 'y'], 1.1, 36)
    },
    armL: {
      rotate: sampleLoop((p) => [18 - 16 * Math.sin(p * 3)], ['value'], 1.1, 36),
      translate: sampleLoop((p) => [0, (32 + 40 * Math.sin(p * 3 + 0.4)) * ms], ['x', 'y'], 1.1, 36)
    },
    head: { rotate: sampleLoop((p) => [-4 + 5 * Math.sin(p * 3 + 0.5)], ['value'], 1.1, 36) },
    legL: { rotate: sampleLoop((p) => [-4 + 8 * Math.sin(p * 1.5)], ['value'], 1.1, 36) },
    legR: { rotate: sampleLoop((p) => [4 - 8 * Math.sin(p * 1.5)], ['value'], 1.1, 36) }
  });

  animations.attack = buildTimedAnimation(ATTACK_SPEC, ms);
  animations.hit = buildTimedAnimation(HIT_SPEC, ms);
  animations.ko = buildTimedAnimation(KO_SPEC, ms);

  const skills = SKILL_SPECS[config.skillStyle];
  for (const name of ['skill1', 'skill2', 'skill3']) {
    animations[name] = buildTimedAnimation(skills[name], ms);
  }

  // 只保留实际存在的骨骼的动画轨道，避免引用不存在的骨骼（半身像无 legL/legR）
  const boneNames = new Set(config.bones.map((bone) => bone.name));
  for (const animName of Object.keys(animations)) {
    const bones = animations[animName].bones;
    for (const trackName of Object.keys(bones)) {
      if (!boneNames.has(trackName)) delete bones[trackName];
    }
  }
  return animations;
}

/* -------------------------------------------------------------------------- */
/* 构建单个英雄                                                                */
/* -------------------------------------------------------------------------- */

function findPrototypeImage(id) {
  const dir = path.join(ROOT_DIR, 'assets', 'heroes', id, 'model2d');
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((name) => /\.(png|jpe?g|webp)$/i.test(name) && !name.startsWith('.'));
  } catch (error) {
    /* 目录不存在时下面统一报错 */
  }
  if (!names.length) throw new Error(`未找到原型图：请把 2D 原型立绘放到 assets/heroes/${id}/model2d/`);
  names.sort((a, b) => {
    const aPng = /\.png$/i.test(a);
    const bPng = /\.png$/i.test(b);
    if (aPng !== bPng) return aPng ? -1 : 1; // PNG 优先，免去转码
    return a.localeCompare(b);
  });
  return path.join(dir, names[0]);
}

async function loadSourceImage(filePath) {
  if (/\.png$/i.test(filePath)) return decodePng(fs.readFileSync(filePath));
  console.log('原型图为非 PNG 格式，使用本机浏览器转码：' + path.basename(filePath));
  const converted = await transcodeImageToPng(filePath);
  return decodePng(converted.buffer);
}

function writePreview(config, source, alpha, coreMasks) {
  const { width, height, data } = source;
  const palette = {
    head: [255, 214, 102], body: [90, 200, 120], armL: [255, 120, 120],
    armR: [120, 160, 255], legL: [220, 130, 255], legR: [255, 160, 90]
  };
  const out = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p += 1) {
    const o = p * 4;
    if (!alpha[p]) {
      out[o] = 18; out[o + 1] = 20; out[o + 2] = 28; out[o + 3] = 255;
      continue;
    }
    let color = [255, 255, 255];
    for (const [name, mask] of Object.entries(coreMasks)) {
      if (mask[p]) { color = palette[name]; break; }
    }
    out[o] = Math.round(data[o] * 0.35 + color[0] * 0.65);
    out[o + 1] = Math.round(data[o + 1] * 0.35 + color[1] * 0.65);
    out[o + 2] = Math.round(data[o + 2] * 0.35 + color[2] * 0.65);
    out[o + 3] = 255;
  }
  const previewDir = process.env.SPINE_PREVIEW_DIR || path.join(ROOT_DIR, 'assets', 'spine', config.id);
  fs.mkdirSync(previewDir, { recursive: true });
  const outPath = path.join(previewDir, `${config.id}-parts-preview.png`);
  fs.writeFileSync(outPath, encodePng(width, height, out, { level: 6 }));
  console.log('部件覆盖预览：' + outPath);
}

async function buildHero(config) {
  const outDir = path.join(ROOT_DIR, 'assets', 'spine', config.id);
  const sourcePath = findPrototypeImage(config.id);
  console.log(`\n[${config.id}] 读取源图：${sourcePath}`);
  const source = await loadSourceImage(sourcePath);
  const { width, height } = source;
  console.log(`[${config.id}] 源图 ${width}×${height}`);

  const alpha = imageHasCutout(source) ? cutoutTransparentBackground(source) : cutoutWhiteBackground(source);
  if (config.auto) Object.assign(config, deriveAutoPartsV2(alpha, width, height));
  // 手工配置（刘禅/后羿/鲁班/狄仁杰）也补上蒙皮权重网格，消除僵硬
  if (!config.auto && !config._mesh) config._mesh = buildConfigMesh(config);

  // 实际部件顺序（半身像无腿）：body 放中间层，四肢/头是覆盖层
  const partNames = Object.keys(config.polygons);
  const slotOrder = ['legL', 'legR', 'body', 'armL', 'armR', 'head'].filter((n) => partNames.includes(n));
  if (!slotOrder.includes('body')) slotOrder.push('body');

  const coreMasks = {};
  for (const [name, poly] of Object.entries(config.polygons)) {
    if (name === 'body') continue; // body 稍后由"前景-肢体"推导
    coreMasks[name] = polygonMask(alpha, width, height, poly);
  }

  // 自动推导的部件区域可能落在空白处（如人物姿态偏斜导致某一侧手臂区域没有前景），
  // 此时从该部件骨骼位置附近取一小块前景像素作为替身，保证每个部件都非空
  if (config.auto) {
    const boneSource = {};
    for (const bone of config.bones) boneSource[bone.name] = bone.source;
    for (const name of slotOrder) {
      if (name === 'body') continue;
      if (!coreMasks[name]) continue;
      let count = 0;
      for (let p = 0; p < width * height; p += 1) if (coreMasks[name][p]) count += 1;
      if (count > 0) continue;
      const mask = new Uint8Array(width * height);
      const src = boneSource[name] || [width / 2, height / 2];
      let radius = Math.max(24, Math.round(width * 0.05));
      let found = false;
      while (!found && radius < width) {
        for (let y = Math.max(0, Math.floor(src[1] - radius)); y <= Math.min(height - 1, Math.ceil(src[1] + radius)); y += 1) {
          for (let x = Math.max(0, Math.floor(src[0] - radius)); x <= Math.min(width - 1, Math.ceil(src[0] + radius)); x += 1) {
            if (alpha[y * width + x]) { mask[y * width + x] = 1; found = true; }
          }
        }
        radius *= 2;
      }
      coreMasks[name] = mask;
    }
  }

  // 身体 = 前景 - 各肢体部件（向外膨胀 2px 以吞掉轮廓毛边，避免部件移动时留下残影）
  const coveredByLimbs = new Uint8Array(width * height);
  for (const name of slotOrder) {
    if (name === 'body' || !coreMasks[name]) continue;
    const expanded = dilateMask(coreMasks[name], width, height, 2);
    for (let p = 0; p < width * height; p += 1) {
      if (expanded[p]) coveredByLimbs[p] = 1;
    }
  }
  const bodyCore = new Uint8Array(width * height);
  for (let p = 0; p < width * height; p += 1) {
    if (alpha[p] && !coveredByLimbs[p]) bodyCore[p] = 1;
  }
  coreMasks.body = bodyCore;

  if (process.env.SPINE_PREVIEW) writePreview(config, source, alpha, coreMasks);

  const parts = {};
  for (const name of slotOrder) {
    const extractionMask = name === 'body' ? coreMasks.body : dilateMask(coreMasks[name], width, height, config.dilateRadius);
    const bounds = computeBounds(coreMasks[name], width, height);
    const image = resampleMasked(source, extractionMask, bounds, config.atlasScale);
    parts[name] = { name, bounds, image };
    console.log(`[${config.id}] 部件 ${name}: 源区域 ${bounds.w}×${bounds.h} @(${bounds.x},${bounds.y}) → 图集 ${image.width}×${image.height}（${bounds.count} 像素）`);
  }

  const regions = slotOrder.map((name) => ({
    name,
    width: parts[name].image.width,
    height: parts[name].image.height,
    data: parts[name].image.data
  }));
  const atlasSize = packAtlas(regions, config.atlasWidth, config.atlasPadding);
  console.log(`[${config.id}] 图集尺寸 ${atlasSize.width}×${atlasSize.height}`);

  const atlasPixels = new Uint8Array(atlasSize.width * atlasSize.height * 4);
  for (const region of regions) {
    for (let y = 0; y < region.height; y += 1) {
      const srcStart = y * region.width * 4;
      const dstStart = ((region.y + y) * atlasSize.width + region.x) * 4;
      atlasPixels.set(region.data.subarray(srcStart, srcStart + region.width * 4), dstStart);
    }
  }

  const atlasLines = [
    `${config.id}.png`,
    `size: ${atlasSize.width},${atlasSize.height}`,
    'format: RGBA8888',
    'filter: Linear,Linear',
    'repeat: none'
  ];
  for (const name of slotOrder) {
    const region = regions.find((item) => item.name === name);
    atlasLines.push(
      name,
      '  rotate: false',
      `  xy: ${region.x}, ${region.y}`,
      `  size: ${region.width}, ${region.height}`,
      `  orig: ${region.width}, ${region.height}`,
      '  offset: 0, 0',
      '  index: -1'
    );
  }
  const atlasText = atlasLines.join('\n') + '\n';

  // 骨骼（Spine 世界坐标：Y 向上，原点在角色脚下地面中心）
  const toWorld = ([sx, sy]) => ({ x: sx - config.groundCenterX, y: config.groundY - sy });
  const boneWorld = {};
  const bonesJson = config.bones.map((bone) => {
    const world = toWorld(bone.source);
    boneWorld[bone.name] = world;
    if (!bone.parent) return { name: bone.name, x: 0, y: 0 };
    const parentWorld = boneWorld[bone.parent];
    return {
      name: bone.name,
      parent: bone.parent,
      x: round(world.x - parentWorld.x),
      y: round(world.y - parentWorld.y)
    };
  });

  const slotsJson = slotOrder.map((name) => ({ name, bone: SLOT_BONE[name] || name, attachment: name }));
  const boneIndex = {};
  config.bones.forEach((bone, i) => { boneIndex[bone.name] = i; });
  const skinAttachments = {};
  for (const name of slotOrder) {
    const { bounds } = parts[name];
    const bone = boneWorld[SLOT_BONE[name] || name];
    const center = toWorld([bounds.x + bounds.w / 2, bounds.y + bounds.h / 2]);

    // 有蒙皮权重网格 → 生成带权重的 mesh attachment（消除僵硬的关键）
    const mesh = config._mesh && config._mesh[name];
    if (mesh) {
      skinAttachments[name] = { [name]: buildMeshAttachmentJson(name, mesh, bounds, boneWorld, toWorld, boneIndex) };
      continue;
    }

    skinAttachments[name] = {
      [name]: {
        x: round(center.x - bone.x),
        y: round(center.y - bone.y),
        rotation: 0,
        width: bounds.w,
        height: bounds.h
      }
    };
  }

  const skeletonHeight = config.groundY - config.topMargin;
  const skeleton = {
    skeleton: {
      hash: config.hash,
      spine: '4.2.42',
      x: config.x,
      y: 0,
      width: config.width,
      height: skeletonHeight,
      images: './',
      audio: './audio'
    },
    bones: bonesJson,
    slots: slotsJson,
    skins: [{ name: 'default', attachments: skinAttachments }],
    animations: buildHeroAnimations(config)
  };

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${config.id}.png`), encodePng(atlasSize.width, atlasSize.height, atlasPixels, { level: 9 }));
  fs.writeFileSync(path.join(outDir, `${config.id}.atlas`), atlasText);
  fs.writeFileSync(path.join(outDir, `${config.id}.json`), JSON.stringify(skeleton));
  const dataJs = '/* 自动生成，请勿手动修改。运行 node scripts/build-spine-heroes.mjs 重新生成。 */\n' +
    'window.WordDuelSpineData = window.WordDuelSpineData || {};\n' +
    'window.WordDuelSpineData[' + JSON.stringify(config.id) + '] = ' + JSON.stringify({
      kind: 'character',
      name: config.name,
      title: config.title,
      image: `assets/spine/${config.id}/${config.id}.png`,
      fit: config.fit,
      atlas: atlasText,
      skeleton
    }) + ';\n';
  fs.writeFileSync(path.join(outDir, 'data.js'), dataJs);

  const pngSize = fs.statSync(path.join(outDir, `${config.id}.png`)).size;
  const dataSize = fs.statSync(path.join(outDir, 'data.js')).size;
  console.log(`[${config.id}] 输出完成：${config.id}.png ${(pngSize / 1024).toFixed(1)} KB，data.js ${(dataSize / 1024).toFixed(1)} KB`);
}

/* -------------------------------------------------------------------------- */
/* 主流程                                                                      */
/* -------------------------------------------------------------------------- */

function listHeroes() {
  try {
    const heroes = require(path.join(ROOT_DIR, 'heroes.js'));
    return Array.isArray(heroes) ? heroes : [];
  } catch (error) {
    console.warn('读取 heroes.js 失败，跳过通用英雄：' + error.message);
    return [];
  }
}

// 生成运行时清单：列出所有存在 data.js 的多部件角色骨架，供 spine-stage.js 判断是否走角色骨架
function writeRigManifest() {
  const dir = path.join(ROOT_DIR, 'assets', 'spine');
  let ids = [];
  try {
    ids = fs.readdirSync(dir).filter((name) => {
      try {
        return fs.statSync(path.join(dir, name, 'data.js')).isFile();
      } catch (error) {
        return false;
      }
    }).sort();
  } catch (error) {
    ids = [];
  }
  const map = {};
  for (const id of ids) map[id] = true;
  const out = '/* 自动生成，请勿手动修改。运行 node scripts/build-spine-heroes.mjs 重新生成。 */\n' +
    'window.WordDuelSpineRigs = ' + JSON.stringify(map, null, 2) + ';\n';
  fs.writeFileSync(path.join(dir, 'rigs.js'), out);
  console.log(`骨架清单：assets/spine/rigs.js（${ids.length} 个角色骨架）`);
}

async function main() {
  const requested = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
  const explicitIds = new Set(HERO_CONFIGS.map((config) => config.id));
  const autoConfigs = listHeroes()
    .filter((hero) => hero && hero.id && !explicitIds.has(hero.id) && hasPrototypeImage(hero.id))
    .map(autoConfigFor);
  const allConfigs = HERO_CONFIGS.concat(autoConfigs);
  const targets = requested.length
    ? allConfigs.filter((config) => requested.includes(config.id))
    : allConfigs;
  if (requested.length && !targets.length) {
    throw new Error('未知英雄 id：' + requested.join(', ') + '（可选：' + allConfigs.map((c) => c.id).join(', ') + '）');
  }
  for (const config of targets) {
    await buildHero(config);
  }
  writeRigManifest();
  console.log(`\n全部完成（${targets.length} 个）：${targets.map((c) => c.id).join('、')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('构建失败：' + (error && error.stack ? error.stack : error));
    process.exitCode = 1;
  });
}

export { buildHeroAnimations, buildHero };
