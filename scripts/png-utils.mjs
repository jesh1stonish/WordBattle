/*
 * 极简 PNG 编解码工具（仅 8bit、非隔行，支持灰度 / 灰度+Alpha / RGB / RGBA）。
 * 供素材构建脚本使用，不依赖第三方包。
 */
import zlib from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function readChunks(buffer) {
  if (!buffer.subarray(0, 8).equals(SIGNATURE)) throw new Error('不是合法的 PNG 文件');
  const chunks = [];
  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    chunks.push({ type, data });
    offset += 12 + length;
    if (type === 'IEND') break;
  }
  return chunks;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function unfilter(raw, width, height, bpp) {
  const stride = width * bpp;
  const out = new Uint8Array(stride * height);
  let pos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    const rowStart = y * stride;
    const prevStart = rowStart - stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[pos + x];
      const left = x >= bpp ? out[rowStart + x - bpp] : 0;
      const up = y > 0 ? out[prevStart + x] : 0;
      const upLeft = y > 0 && x >= bpp ? out[prevStart + x - bpp] : 0;
      let result;
      if (filter === 0) result = value;
      else if (filter === 1) result = value + left;
      else if (filter === 2) result = value + up;
      else if (filter === 3) result = value + ((left + up) >> 1);
      else if (filter === 4) result = value + paeth(left, up, upLeft);
      else throw new Error('不支持的 PNG 过滤类型：' + filter);
      out[rowStart + x] = result & 0xff;
    }
    pos += stride;
  }
  return out;
}

export function decodePng(buffer) {
  const chunks = readChunks(buffer);
  const ihdr = chunks.find((chunk) => chunk.type === 'IHDR');
  if (!ihdr) throw new Error('PNG 缺少 IHDR');
  const width = ihdr.data.readUInt32BE(0);
  const height = ihdr.data.readUInt32BE(4);
  const bitDepth = ihdr.data[8];
  const colorType = ihdr.data[9];
  const interlace = ihdr.data[12];
  if (bitDepth !== 8 || interlace !== 0) throw new Error('仅支持 8bit 非隔行 PNG');
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error('不支持的 PNG 颜色类型：' + colorType);

  const idat = Buffer.concat(chunks.filter((chunk) => chunk.type === 'IDAT').map((chunk) => chunk.data));
  const raw = zlib.inflateSync(idat);
  const pixels = unfilter(raw, width, height, channels);

  const data = new Uint8Array(width * height * 4);
  for (let i = 0, count = width * height; i < count; i += 1) {
    const p = i * channels;
    const d = i * 4;
    if (channels === 1) {
      data[d] = data[d + 1] = data[d + 2] = pixels[p];
      data[d + 3] = 255;
    } else if (channels === 2) {
      data[d] = data[d + 1] = data[d + 2] = pixels[p];
      data[d + 3] = pixels[p + 1];
    } else if (channels === 3) {
      data[d] = pixels[p];
      data[d + 1] = pixels[p + 1];
      data[d + 2] = pixels[p + 2];
      data[d + 3] = 255;
    } else {
      data[d] = pixels[p];
      data[d + 1] = pixels[p + 1];
      data[d + 2] = pixels[p + 2];
      data[d + 3] = pixels[p + 3];
    }
  }
  return { width, height, data };
}

function makeChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function filterScanlines(width, height, data) {
  const bpp = 4;
  const stride = width * bpp;
  const out = Buffer.alloc((stride + 1) * height);
  const candidate = Buffer.alloc(stride);
  const best = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    let bestScore = Infinity;
    let bestFilter = 0;
    for (let filter = 0; filter < 5; filter += 1) {
      let score = 0;
      for (let x = 0; x < stride; x += 1) {
        const value = data[rowStart + x];
        const left = x >= bpp ? data[rowStart + x - bpp] : 0;
        const up = y > 0 ? data[rowStart - stride + x] : 0;
        const upLeft = y > 0 && x >= bpp ? data[rowStart - stride + x - bpp] : 0;
        let encoded;
        if (filter === 0) encoded = value;
        else if (filter === 1) encoded = value - left;
        else if (filter === 2) encoded = value - up;
        else if (filter === 3) encoded = value - ((left + up) >> 1);
        else encoded = value - paeth(left, up, upLeft);
        encoded &= 0xff;
        candidate[x] = encoded;
        score += encoded < 128 ? encoded : 256 - encoded;
      }
      if (score < bestScore) {
        bestScore = score;
        bestFilter = filter;
        candidate.copy(best);
      }
    }
    const outStart = y * (stride + 1);
    out[outStart] = bestFilter;
    best.copy(out, outStart + 1);
  }
  return out;
}

export function encodePng(width, height, data, options = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;
  const filtered = filterScanlines(width, height, data);
  const compressed = zlib.deflateSync(filtered, { level: options.level == null ? 9 : options.level });
  return Buffer.concat([
    SIGNATURE,
    makeChunk('IHDR', header),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}
