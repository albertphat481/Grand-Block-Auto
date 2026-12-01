import { BinaryReader, RW_CHUNK } from './binaryReader.js';

const RASTER_FORMAT_MASK = 0x0f00;
const RASTER_565 = 0x0200;
const RASTER_1555 = 0x0100;
const RASTER_4444 = 0x0300;
const RASTER_LUM8 = 0x0400;
const RASTER_8888 = 0x0500;
const RASTER_888 = 0x0600;
const RASTER_555 = 0x0a00;
const RASTER_PAL8 = 0x2000;
const RASTER_PAL4 = 0x4000;

function rgb565ToRgb888(c) {
  const r = ((c >> 11) & 0x1f) * 255 / 31;
  const g = ((c >> 5) & 0x3f) * 255 / 63;
  const b = (c & 0x1f) * 255 / 31;
  return [r | 0, g | 0, b | 0];
}

function decompressDXT1(data, width, height, hasAlpha) {
  const rgba = new Uint8Array(width * height * 4);
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let ptr = 0;

  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      if (ptr + 8 > data.byteLength) break;
      const c0 = view.getUint16(ptr, true);
      const c1 = view.getUint16(ptr + 2, true);
      const code = view.getUint32(ptr + 4, true);
      ptr += 8;

      const rgb0 = rgb565ToRgb888(c0);
      const rgb1 = rgb565ToRgb888(c1);
      const colors = [
        [rgb0[0], rgb0[1], rgb0[2], 255],
        [rgb1[0], rgb1[1], rgb1[2], 255],
        [0, 0, 0, 255],
        [0, 0, 0, 255],
      ];

      if (c0 > c1) {
        colors[2] = [((2 * rgb0[0] + rgb1[0]) / 3) | 0, ((2 * rgb0[1] + rgb1[1]) / 3) | 0, ((2 * rgb0[2] + rgb1[2]) / 3) | 0, 255];
        colors[3] = [((rgb0[0] + 2 * rgb1[0]) / 3) | 0, ((rgb0[1] + 2 * rgb1[1]) / 3) | 0, ((rgb0[2] + 2 * rgb1[2]) / 3) | 0, 255];
      } else {
        colors[2] = [((rgb0[0] + rgb1[0]) >> 1), ((rgb0[1] + rgb1[1]) >> 1), ((rgb0[2] + rgb1[2]) >> 1), 255];
        colors[3] = [0, 0, 0, hasAlpha ? 0 : 255];
      }

      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const idx = (code >> (2 * (py * 4 + px))) & 0x03;
          const outIdx = (y * width + x) * 4;
          const col = colors[idx];
          rgba[outIdx] = col[0];
          rgba[outIdx + 1] = col[1];
          rgba[outIdx + 2] = col[2];
          rgba[outIdx + 3] = col[3];
        }
      }
    }
  }
  return rgba;
}

function decompressDXT3(data, width, height) {
  const rgba = new Uint8Array(width * height * 4);
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let ptr = 0;

  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      if (ptr + 16 > data.byteLength) break;
      const alphaLow = view.getUint32(ptr, true);
      const alphaHigh = view.getUint32(ptr + 4, true);
      const c0 = view.getUint16(ptr + 8, true);
      const c1 = view.getUint16(ptr + 10, true);
      const code = view.getUint32(ptr + 12, true);
      ptr += 16;

      const rgb0 = rgb565ToRgb888(c0);
      const rgb1 = rgb565ToRgb888(c1);
      const colors = [
        rgb0,
        rgb1,
        [((2 * rgb0[0] + rgb1[0]) / 3) | 0, ((2 * rgb0[1] + rgb1[1]) / 3) | 0, ((2 * rgb0[2] + rgb1[2]) / 3) | 0],
        [((rgb0[0] + 2 * rgb1[0]) / 3) | 0, ((rgb0[1] + 2 * rgb1[1]) / 3) | 0, ((rgb0[2] + 2 * rgb1[2]) / 3) | 0],
      ];

      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const bitIdx = py * 4 + px;
          const idx = (code >> (2 * bitIdx)) & 0x03;
          const a4 = bitIdx < 8 ? (alphaLow >> (4 * bitIdx)) & 0x0f : (alphaHigh >> (4 * (bitIdx - 8))) & 0x0f;
          const outIdx = (y * width + x) * 4;
          rgba[outIdx] = colors[idx][0];
          rgba[outIdx + 1] = colors[idx][1];
          rgba[outIdx + 2] = colors[idx][2];
          rgba[outIdx + 3] = (a4 * 17) & 0xff;
        }
      }
    }
  }
  return rgba;
}

function decompressDXT5(data, width, height) {
  const rgba = new Uint8Array(width * height * 4);
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let ptr = 0;

  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      if (ptr + 16 > data.byteLength) break;
      const a0 = data[ptr];
      const a1 = data[ptr + 1];
      const alphas = [a0, a1, 0, 0, 0, 0, 0, 0];
      if (a0 > a1) {
        for (let i = 1; i <= 6; i++) alphas[i + 1] = (((7 - i) * a0 + i * a1) / 7) | 0;
      } else {
        for (let i = 1; i <= 4; i++) alphas[i + 1] = (((5 - i) * a0 + i * a1) / 5) | 0;
        alphas[6] = 0;
        alphas[7] = 255;
      }
      // 48-bit alpha lookup table
      let alphaBits = 0n;
      for (let i = 0; i < 6; i++) {
        alphaBits |= BigInt(data[ptr + 2 + i]) << BigInt(i * 8);
      }

      const c0 = view.getUint16(ptr + 8, true);
      const c1 = view.getUint16(ptr + 10, true);
      const code = view.getUint32(ptr + 12, true);
      ptr += 16;

      const rgb0 = rgb565ToRgb888(c0);
      const rgb1 = rgb565ToRgb888(c1);
      const colors = [
        rgb0,
        rgb1,
        [((2 * rgb0[0] + rgb1[0]) / 3) | 0, ((2 * rgb0[1] + rgb1[1]) / 3) | 0, ((2 * rgb0[2] + rgb1[2]) / 3) | 0],
        [((rgb0[0] + 2 * rgb1[0]) / 3) | 0, ((rgb0[1] + 2 * rgb1[1]) / 3) | 0, ((rgb0[2] + 2 * rgb1[2]) / 3) | 0],
      ];

      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const bitIdx = py * 4 + px;
          const idx = (code >> (2 * bitIdx)) & 0x03;
          const aIdx = Number((alphaBits >> BigInt(3 * bitIdx)) & 7n);
          const outIdx = (y * width + x) * 4;
          rgba[outIdx] = colors[idx][0];
          rgba[outIdx + 1] = colors[idx][1];
          rgba[outIdx + 2] = colors[idx][2];
          rgba[outIdx + 3] = alphas[aIdx];
        }
      }
    }
  }
  return rgba;
}

function decodeUncompressed(data, width, height, depth, rasterFormat, hasAlpha, palette) {
  const count = width * height;
  const rgba = new Uint8Array(count * 4);
  const fmt = rasterFormat & RASTER_FORMAT_MASK;

  if (rasterFormat & RASTER_PAL8) {
    for (let i = 0; i < count; i++) {
      const idx = data[i] * 4;
      rgba[i * 4] = palette[idx];
      rgba[i * 4 + 1] = palette[idx + 1];
      rgba[i * 4 + 2] = palette[idx + 2];
      rgba[i * 4 + 3] = hasAlpha ? palette[idx + 3] : 255;
    }
    return rgba;
  }

  if (rasterFormat & RASTER_PAL4) {
    for (let i = 0; i < count; i++) {
      const byte = data[i >> 1];
      const palIdx = ((i & 1) ? (byte >> 4) : (byte & 0x0f)) * 4;
      rgba[i * 4] = palette[palIdx];
      rgba[i * 4 + 1] = palette[palIdx + 1];
      rgba[i * 4 + 2] = palette[palIdx + 2];
      rgba[i * 4 + 3] = hasAlpha ? palette[palIdx + 3] : 255;
    }
    return rgba;
  }

  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  if (depth === 32 || fmt === RASTER_8888 || fmt === RASTER_888) {
    for (let i = 0; i < count; i++) {
      const p = i * 4;
      if (p + 3 >= data.byteLength) break;
      rgba[p] = data[p + 2];     // R (from BGRA)
      rgba[p + 1] = data[p + 1]; // G
      rgba[p + 2] = data[p];     // B
      rgba[p + 3] = (fmt === RASTER_8888 && hasAlpha) ? data[p + 3] : 255;
    }
    return rgba;
  }

  if (depth === 16) {
    for (let i = 0; i < count; i++) {
      if (i * 2 + 1 >= data.byteLength) break;
      const c = view.getUint16(i * 2, true);
      const p = i * 4;
      if (fmt === RASTER_4444) {
        rgba[p] = ((c >> 8) & 0x0f) * 17;
        rgba[p + 1] = ((c >> 4) & 0x0f) * 17;
        rgba[p + 2] = (c & 0x0f) * 17;
        rgba[p + 3] = hasAlpha ? ((c >> 12) & 0x0f) * 17 : 255;
      } else if (fmt === RASTER_1555) {
        rgba[p] = (((c >> 10) & 0x1f) * 255 / 31) | 0;
        rgba[p + 1] = (((c >> 5) & 0x1f) * 255 / 31) | 0;
        rgba[p + 2] = ((c & 0x1f) * 255 / 31) | 0;
        rgba[p + 3] = hasAlpha ? ((c & 0x8000) ? 255 : 0) : 255;
      } else {
        const [r, g, b] = rgb565ToRgb888(c);
        rgba[p] = r;
        rgba[p + 1] = g;
        rgba[p + 2] = b;
        rgba[p + 3] = 255;
      }
    }
    return rgba;
  }

  if (depth === 8 || fmt === RASTER_LUM8) {
    for (let i = 0; i < count; i++) {
      const l = data[i];
      const p = i * 4;
      rgba[p] = l;
      rgba[p + 1] = l;
      rgba[p + 2] = l;
      rgba[p + 3] = 255;
    }
    return rgba;
  }

  return rgba;
}

/**
 * Parses a RenderWare .txd file into a Map<lowercaseName, { name, maskName, width, height, hasAlpha, rgba }>
 */
export function parseTxd(arrayBuffer) {
  const reader = new BinaryReader(arrayBuffer);
  const root = reader.readRwHeader();
  if (!root || root.type !== RW_CHUNK.TEX_DICTIONARY) {
    throw new Error('Invalid TXD file');
  }

  const textures = new Map();

  while (reader.offset < root.end) {
    const chunk = reader.readRwHeader();
    if (!chunk) break;

    if (chunk.type === RW_CHUNK.STRUCT) {
      // textureCount (u16) + deviceId (u16)
      reader.seek(chunk.end);
    } else if (chunk.type === RW_CHUNK.TEXTURE_NATIVE) {
      const tex = parseTextureNative(reader, chunk.end);
      if (tex) {
        textures.set(tex.name.toLowerCase(), tex);
      }
      reader.seek(chunk.end);
    } else {
      reader.seek(chunk.end);
    }
  }

  return textures;
}

function parseTextureNative(reader, chunkEnd) {
  const structHdr = reader.readRwHeader();
  if (!structHdr || structHdr.type !== RW_CHUNK.STRUCT) return null;

  const platformId = reader.readUint32();
  if (platformId !== 8 && platformId !== 9) {
    // Only D3D8 (8) and D3D9 (9) supported
    reader.seek(chunkEnd);
    return null;
  }

  const filterFlags = reader.readUint32();
  const name = reader.readString(32).trim();
  const maskName = reader.readString(32).trim();
  const rasterFormat = reader.readUint32();
  const d3dFormatOrAlpha = reader.readUint32();
  const width = reader.readUint16();
  const height = reader.readUint16();
  const depth = reader.readUint8();
  const mipmapCount = reader.readUint8();
  const rasterType = reader.readUint8();
  const compression = reader.readUint8();

  let palette = null;
  if (rasterFormat & RASTER_PAL8) {
    palette = reader.readBytes(256 * 4);
  } else if (rasterFormat & RASTER_PAL4) {
    palette = reader.readBytes(16 * 4);
  }

  if (mipmapCount === 0 || width === 0 || height === 0) return null;
  const dataSize = reader.readUint32();
  const raw = reader.readBytes(Math.min(dataSize, reader.remaining()));

  // Detect DXT FourCC (D3D9) vs GTA III D3D8 compression byte
  const fourCC = String.fromCharCode(
    d3dFormatOrAlpha & 0xff,
    (d3dFormatOrAlpha >> 8) & 0xff,
    (d3dFormatOrAlpha >> 16) & 0xff,
    (d3dFormatOrAlpha >> 24) & 0xff
  );

  const hasAlpha =
    d3dFormatOrAlpha === 1 ||
    maskName.length > 0 ||
    compression === 3 ||
    compression === 5 ||
    fourCC === 'DXT3' ||
    fourCC === 'DXT5' ||
    (rasterFormat & RASTER_FORMAT_MASK) === RASTER_8888 ||
    (rasterFormat & RASTER_FORMAT_MASK) === RASTER_4444 ||
    (rasterFormat & RASTER_FORMAT_MASK) === RASTER_1555;

  let rgba;
  if (compression === 1 || fourCC === 'DXT1') {
    rgba = decompressDXT1(raw, width, height, hasAlpha);
  } else if (compression === 3 || fourCC === 'DXT3') {
    rgba = decompressDXT3(raw, width, height);
  } else if (compression === 5 || fourCC === 'DXT5') {
    rgba = decompressDXT5(raw, width, height);
  } else {
    rgba = decodeUncompressed(raw, width, height, depth, rasterFormat, hasAlpha, palette);
  }

  return {
    name,
    maskName,
    width,
    height,
    hasAlpha,
    filterFlags,
    rgba,
  };
}
