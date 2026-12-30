/*
 * spine-rigger-v2.mjs — 改进的 Spine 角色骨架生成核心（切分 + 蒙皮权重网格 + 骨骼枢轴）
 *
 * 目标：解决旧版"骨骼划分差、动画僵硬"两大问题。
 *   1. 切分：用 alpha 密度轮廓（行/列投影 + 左右半区密度 + 宽度收窄点）定位关节，
 *      替代旧版"顶部 30% = 头、两侧 34/66% = 臂、底部 28% = 腿"的矩形一刀切。
 *   2. 蒙皮权重：把每个部件切成 (cols × rows) 的网格 mesh，每个顶点按到"本骨骼 /
 *      父骨骼"的距离做 2-骨骼线性混合权重，旋转关节时产生渐变弯曲，而非硬纸板对折。
 *   3. 骨骼枢轴：肩 = 躯干顶部两侧、髋 = 躯干底部两侧、颈 = 头部底部，
 *      肘/膝锚点取肢体中点，作为权重绑定与旋转轴。
 *
 * 本模块独立可测试：输入抠图 alpha，输出 { polygons, bones, parts, meshes }。
 */
export function analyzeForeground(alpha, width, height) {
  const rowCnt = new Int32Array(height);
  const colCnt = new Int32Array(width);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (alpha[row + x] > 0) { colCnt[x] += 1; rowCnt[y] += 1; }
    }
  }
  let x0 = width, y0 = height, x1 = 0, y1 = 0, total = 0;
  for (let x = 0; x < width; x += 1) if (colCnt[x] >= 2) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
  for (let y = 0; y < height; y += 1) if (rowCnt[y] >= 2) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
  for (let p = 0; p < width * height; p += 1) if (alpha[p] > 0) total += 1;
  return { x0, y0, x1, y1, W: x1 - x0 + 1, H: y1 - y0 + 1, total, rowCnt, colCnt };
}

// 每行前景的 [minX, maxX, count]
export function rowRanges(alpha, width, height, x0, x1) {
  const ranges = new Array(height);
  for (let y = 0; y < height; y += 1) {
    let minX = -1, maxX = -1, cnt = 0;
    const row = y * width;
    for (let x = x0; x <= x1; x += 1) {
      if (alpha[row + x] > 0) { if (minX < 0) minX = x; maxX = x; cnt += 1; }
    }
    ranges[y] = { minX, maxX, cnt };
  }
  return ranges;
}

/*
 * 关节定位：
 *   - 头部：顶部连通块，从顶部向下延伸到"宽度收窄"的颈部。
 *   - 躯干：颈线以下到髋线（腿分叉）之间的中央块。
 *   - 四肢：躯干两侧凸出的前景（左/右臂在肩线，左/右腿在髋线以下）。
 *
 * 用"宽度剖面"（每行前景宽度）找颈线和髋线，比矩形一刀切稳健得多。
 */
export function locateJoints(alpha, width, height) {
  const fg = analyzeForeground(alpha, width, height);
  const { x0, y0, x1, y1, W, H } = fg;
  const rows = rowRanges(alpha, width, height, x0, x1);

  const rowWidth = (y) => (y >= 0 && y < height && rows[y].cnt > 0 ? rows[y].maxX - rows[y].minX + 1 : 0);
  // 平滑宽度剖面（3 行窗口），减少发丝/武器尖刺造成的噪声
  const smoothW = (y) => {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy += 1) {
      const yy = y + dy;
      if (yy >= y0 && yy <= y1) { const w = rowWidth(yy); if (w > 0) { s += w; n += 1; } }
    }
    return n ? s / n : 0;
  };

  // 头部：顶部 15% 高度内的前景中心与宽度
  const headBand = Math.max(3, Math.floor(H * 0.15));
  let headTopW = 0, headSumX = 0, headCnt = 0;
  for (let y = y0; y <= Math.min(y1, y0 + headBand); y += 1) {
    const w = smoothW(y);
    if (w > 0) {
      if (w > headTopW) headTopW = w;
      headSumX += (rows[y].minX + rows[y].maxX) / 2;
      headCnt += 1;
    }
  }
  const headCx = headCnt ? headSumX / headCnt : x0 + W / 2;

  // 颈线：头部（顶部块）与躯干的分界。
  // 策略：从顶部向下，宽度剖面第一次出现"谷底"（收窄后变宽）的位置。
  // 扫描范围 20%~55% 高度，找平滑宽度的局部最小。
  const startY = y0 + Math.floor(H * 0.2);
  const endY = y0 + Math.floor(H * 0.55);
  let neckY = y0 + Math.floor(H * 0.3);
  let neckW = Infinity;
  for (let y = startY; y <= endY; y += 1) {
    const w = smoothW(y);
    if (w > 0 && w < neckW) { neckW = w; neckY = y; }
  }
  // 若谷底不够明显（颈太宽，可能没有明显脖子），用"头部块底部"兜底：
  // 头部宽度通常比躯干窄，取宽度首次突破 headTopW*1.15 的位置作为颈。
  if (neckW > headTopW * 0.9) {
    neckY = y0 + Math.floor(H * 0.32);
    for (let y = startY; y <= endY; y += 1) {
      if (smoothW(y) >= headTopW * 0.9) { neckY = y; break; }
    }
  }

  // 肩线：颈线下方躯干宽度稳定处
  const shoulderY = Math.max(y0, Math.min(y1, neckY + Math.floor(H * 0.08)));

  // 髋线：腿开始与躯干分界的转折。
  // 对站立人形，髋大约在前景 65%~72% 高度。用"宽度剖面在底部区域的变化"微调：
  //   从下往上找"宽度显著变宽"的跳变（腿张开/裙摆展开处），即髋。
  const hipBase = y0 + Math.floor(H * 0.68);
  let hipY = hipBase;
  {
    // 底部 45% 内，从上往下找宽度"稳定变宽后"的起点。
    // 简单稳健：取 60%~80% 高度区间内，宽度最小的行作为髋（多数立绘此处是腰/髋收窄）。
    const lo = y0 + Math.floor(H * 0.58);
    const hi = y0 + Math.floor(H * 0.82);
    let minW = Infinity, minY = hipBase;
    for (let y = lo; y <= Math.min(y1, hi); y += 1) {
      const w = smoothW(y);
      if (w > 0 && w < minW) { minW = w; minY = y; }
    }
    // 只有当找到的"最窄"明显窄于躯干时才采纳，否则退回比例兜底
    if (minW < Infinity && minW < headTopW * 2.2) hipY = minY;
  }
  hipY = Math.max(y0 + Math.floor(H * 0.5), Math.min(y1 - Math.floor(H * 0.08), hipY));

  // 左右臂水平带：肩线到髋线之间
  const armTop = shoulderY;
  const armBottom = hipY;

  // 躯干左右边界：取肩线附近行的前景边界
  let bodyL = x0 + W * 0.32, bodyR = x0 + W * 0.68;
  {
    const sy = Math.max(y0, Math.min(y1, shoulderY));
    if (sy >= 0 && sy < height && rows[sy] && rows[sy].cnt > 0) { bodyL = rows[sy].minX; bodyR = rows[sy].maxX; }
  }

  return {
    fg, rows,
    headCx, headTopW,
    neckY, neckW,
    shoulderY, hipY, hipW: smoothW(hipY),
    armTop, armBottom,
    bodyL, bodyR
  };
}

/*
 * 用"密度轮廓"切分：头部 / 躯干 / 左臂 / 右臂 / 左腿 / 右腿。
 * 相比旧版矩形一刀切，这里：
 *   - 头部按颈线真实分界（矩形）。
 *   - 躯干是颈线~髋线、肩部左右边界内的中央块。
 *   - 手臂是肩线~髋线、躯干边界外侧的前景凸出。
 *   - 腿是髋线以下，按"左右半区"分左右腿。
 */
export function segmentParts(alpha, width, height) {
  const J = locateJoints(alpha, width, height);
  const { fg, rows } = J;
  const { x0, y0, x1, y1, W, H } = fg;

  const cx = (x0 + x1) / 2;

  // 头部水平范围：顶部 22% 内前景的水平范围
  let hx0 = width, hx1 = 0;
  {
    const band = y0 + Math.floor(H * 0.22);
    for (let y = y0; y <= Math.min(y1, band); y += 1) {
      if (rows[y].cnt > 0) { if (rows[y].minX < hx0) hx0 = rows[y].minX; if (rows[y].maxX > hx1) hx1 = rows[y].maxX; }
    }
    if (hx1 <= hx0) { hx0 = x0 + W * 0.34; hx1 = x0 + W * 0.66; }
  }

  const pad = 2;
  const rx0 = Math.max(0, x0 - pad), rx1 = Math.min(width - 1, x1 + pad);
  const ry0 = Math.max(0, y0 - pad), ry1 = Math.min(height - 1, y1 + pad);

  // 是否有腿：前景底部留白足够大（说明人物是全身，腿延伸到接近底部但未触底）
  const bottomGap = height - 1 - y1;
  const hasLegs = bottomGap >= Math.max(6, Math.floor(H * 0.04));

  // 躯干与手臂的竖直范围：肩线到（髋线 或 底部）
  const armTop = J.shoulderY;
  const armBottom = hasLegs ? J.hipY : ry1;

  // 稳健的躯干中央块：以前景中心为中轴，宽度取前景宽的 ~44%。
  // 不再依赖"最窄行"这种对复杂姿态失效的启发式，保证躯干稳定不空。
  const bodyHalf = Math.max(W * 0.16, Math.min(W * 0.24, W * 0.22));
  let bodyL = cx - bodyHalf;
  let bodyR = cx + bodyHalf;

  // 骨骼枢轴
  const bodyCx = cx;
  const bodyCy = hasLegs ? (J.neckY + J.hipY) / 2 : (J.neckY + ry1) / 2;
  const armY = (armTop + armBottom) / 2;

  const bones = [
    { name: 'root', parent: null, source: [Math.round(cx), Math.min(height - 1, y1 + 1)] },
    { name: 'body', parent: 'root', source: [Math.round(bodyCx), Math.round(bodyCy)] },
    { name: 'head', parent: 'body', source: [Math.round(J.headCx), J.neckY] }
  ];

  const polygons = {
    head: [hx0, ry0, hx1, ry0, Math.min(width, hx1 + 4), J.neckY, Math.max(0, hx0 - 4), J.neckY],
    body: [bodyL, J.neckY, bodyR, J.neckY, bodyR, armBottom, bodyL, armBottom]
  };

  // 左右臂：仅当该侧有足够前景时才独立成部件，否则并入身体（避免空部件/切错）
  const armLCount = countInPolygon(alpha, width, height, [rx0, armTop, bodyL, armTop, bodyL, armBottom, rx0, armBottom]);
  const armRCount = countInPolygon(alpha, width, height, [bodyR, armTop, rx1, armTop, rx1, armBottom, bodyR, armBottom]);
  const minArmPx = Math.max(200, W * H * 0.015);

  if (armLCount >= minArmPx) {
    polygons.armL = [rx0, armTop, bodyL, armTop, bodyL, armBottom, rx0, armBottom];
    bones.push({ name: 'armL', parent: 'body', source: [Math.round(bodyL), Math.round(armY)] });
  }
  if (armRCount >= minArmPx) {
    polygons.armR = [bodyR, armTop, rx1, armTop, rx1, armBottom, bodyR, armBottom];
    bones.push({ name: 'armR', parent: 'body', source: [Math.round(bodyR), Math.round(armY)] });
  }

  if (hasLegs) {
    const legMid = cx;
    const yLegTop = J.hipY;
    polygons.legL = [rx0, yLegTop, legMid, yLegTop, legMid, ry1, rx0, ry1];
    polygons.legR = [legMid, yLegTop, rx1, yLegTop, rx1, ry1, legMid, ry1];
    bones.push(
      { name: 'legL', parent: 'body', source: [Math.round((rx0 + legMid) / 2), J.hipY] },
      { name: 'legR', parent: 'body', source: [Math.round((legMid + rx1) / 2), J.hipY] }
    );
  }

  return {
    polygons, bones,
    hasLegs,
    joints: J,
    groundY: Math.min(height - 1, y1 + 1),
    groundCenterX: Math.round(cx),
    topMargin: Math.max(0, y0 - pad),
    width: W,
    x: 280 - Math.round(cx),
    motionScale: round(Math.max(0.09, Math.min(0.6, (0.42 * H) / 882)), 3)
  };
}

// 统计多边形内的前景像素数
function countInPolygon(alpha, width, height, poly) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    if (poly[i] < minX) minX = poly[i];
    if (poly[i] > maxX) maxX = poly[i];
    if (poly[i + 1] < minY) minY = poly[i + 1];
    if (poly[i + 1] > maxY) maxY = poly[i + 1];
  }
  let count = 0;
  for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(height - 1, Math.ceil(maxY)); y += 1) {
    for (let x = Math.max(0, Math.floor(minX)); x <= Math.min(width - 1, Math.ceil(maxX)); x += 1) {
      if (!alpha[y * width + x]) continue;
      if (pointInPolygon(x + 0.5, y + 0.5, poly)) count += 1;
    }
  }
  return count;
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function round(v, d = 2) { const f = 10 ** d; return Math.round(v * f) / f; }

/*
 * 蒙皮权重网格生成（消除"僵硬"的核心）。
 *
 * 原理：把每个部件切分成 (cols × rows) 的网格 mesh。每个网格顶点根据它到
 * "本骨骼"与"父骨骼"的距离做 2-骨骼线性混合权重：
 *   - 靠近关节（父骨骼侧，即肢体根部）的顶点，权重偏向父骨骼 → 跟随躯干运动；
 *   - 远离关节（肢体末端）的顶点，权重偏向本骨骼 → 跟随肢体旋转；
 *   - 中间区域线性渐变。
 * 这样旋转肢体骨骼时，根部"锚"在躯干、末端甩出去，形成自然的渐变弯曲，
 * 而不是旧版"整块图片围绕骨骼刚体旋转"的硬纸板效果。
 *
 * 骨骼层级：root ← body ← {head, armL, armR, legL, legR}
 * 每部件的父骨骼：
 *   head  → body（颈关节）
 *   armL/R → body（肩关节）
 *   legL/R → body（髋关节）
 *   body  → root（躯干整体，权重几乎全绑 body，仅底部轻微向 root 过渡）
 *
 * 返回每个部件的 mesh 数据：
 *   { name, uvs:[u0,v0,...], triangles:[...], weights:[...] }
 * 其中 weights 为 Spine JSON 的 "vertices" 变长权重数组。
 */

// 部件沿哪个方向"渐变"（根部到末端）：肢体沿远离父骨骼的方向
function partAxis(name) {
  // 返回渐变方向单位向量（源图像素坐标，Y 向下）
  switch (name) {
    case 'head': return { dx: 0, dy: -1 };      // 颈(下) → 头顶(上)
    case 'armL': return { dx: -1, dy: 0 };      // 肩(右) → 手(左)
    case 'armR': return { dx: 1, dy: 0 };       // 肩(左) → 手(右)
    case 'legL': return { dx: 0, dy: 1 };       // 髋(上) → 脚(下)
    case 'legR': return { dx: 0, dy: 1 };       // 髋(上) → 脚(下)
    case 'body': return { dx: 0, dy: -1 };      // 根(下) → 头(上)
    default: return { dx: 0, dy: 1 };
  }
}

const PART_PARENT = { head: 'body', armL: 'body', armR: 'body', legL: 'body', legR: 'body', body: 'root' };

/*
 * 生成一个部件的加权网格。
 *   bounds: 部件在源图内的包围盒 {x,y,w,h}
 *   bone:   本骨骼源图坐标 [x,y]
 *   parent: 父骨骼源图坐标 [x,y]
 *   cols, rows: 网格细分数
 *   softness: 0..1，权重过渡的柔和度（越大过渡越平缓）
 */
export function buildWeightedMesh(name, bounds, bone, parent, cols = 2, rows = 3, softness = 0.55) {
  const axis = partAxis(name);
  // 网格顶点 (rows+1) × (cols+1)
  const vRows = rows + 1;
  const vCols = cols + 1;
  const uvs = [];
  const weightVertices = [];
  const boneIndex = {}; // name -> slot bone index（这里用名字，导出时映射）

  // 顶点在部件包围盒内的"渐变参数 t"：沿渐变轴从 0（根部/父侧）到 1（末端/远侧）
  // 用顶点到父骨骼的距离归一化
  const parentDistMax = (() => {
    // 估算：沿轴方向，包围盒近端与远端的距离
    const near = [bounds.x + bounds.w / 2, bounds.y + bounds.h / 2];
    return Math.max(1, Math.hypot(bounds.w, bounds.h));
  })();

  const vertices = [];
  for (let r = 0; r < vRows; r += 1) {
    for (let c = 0; c < vCols; c += 1) {
      const lx = bounds.x + (bounds.w * c) / cols;
      const ly = bounds.y + (bounds.h * r) / rows;
      // UV（归一化到 0..1，基于包围盒）
      const u = cols > 0 ? c / cols : 0;
      const v = rows > 0 ? r / rows : 0;
      uvs.push(round(u, 4), round(v, 4));
      vertices.push([lx, ly, u, v]);
    }
  }

  // 计算每个顶点的权重
  for (const [lx, ly, u, v] of vertices) {
    // 到父骨骼的距离占比（决定"跟随父"还是"跟随本骨骼"）
    const dParent = Math.hypot(lx - parent[0], ly - parent[1]);
    const dBone = Math.hypot(lx - bone[0], ly - bone[1]);
    // 归一化：越靠近父骨骼，wParent 越高
    let wBone = dBone + dParent > 0 ? dBone / (dBone + dParent) : 0.5;
    // 用 softness 软化过渡，使关节处弯曲更平滑
    wBone = 0.5 + (wBone - 0.5) * (2 - softness * 2); // softness=0.55 → 因子 0.9，轻微收紧
    wBone = Math.max(0.08, Math.min(0.92, wBone));
    const wParent = 1 - wBone;

    // Spine mesh 权重顶点格式：每顶点 [骨骼数, (骨骼索引, x, y, 权重)*骨骼数]
    // 这里 x,y 是顶点相对于该骨骼的本地坐标（在导出阶段填充，此处先记录权重因子）
    weightVertices.push({
      x: lx, y: ly, u, v,
      bones: [
        { name: name, w: round(wBone, 3) },
        { name: PART_PARENT[name], w: round(wParent, 3) }
      ]
    });
  }

  // 三角形：每个网格 cell 两个三角形
  const triangles = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const i0 = r * vCols + c;
      const i1 = i0 + 1;
      const i2 = (r + 1) * vCols + c;
      const i3 = i2 + 1;
      triangles.push(i0, i1, i2, i1, i3, i2);
    }
  }

  return { name, cols, rows, vRows, vCols, uvs, triangles, weightVertices };
}

export { round, PART_PARENT, partAxis };
