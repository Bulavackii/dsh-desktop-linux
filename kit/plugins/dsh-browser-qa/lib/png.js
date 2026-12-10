/**
 * Minimal PNG decode/encode for visual comparison.
 *
 * Only what Chrome emits and what we need: 8-bit, colour types 0 (gray),
 * 2 (RGB), 6 (RGBA), non-interlaced. Everything else is reported as
 * unsupported instead of being guessed.
 */
import { deflateSync, inflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(buffer) {
  let table = crc32.table;
  if (!table) {
    table = new Int32Array(256);
    for (let index = 0; index < 256; index += 1) {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      table[index] = value;
    }
    crc32.table = table;
  }
  let crc = -1;
  for (const byte of buffer) crc = (crc >>> 8) ^ table[(crc ^ byte) & 0xff];
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

/** Decode a PNG into {width, height, rgba}. Throws when unsupported. */
export function decodePng(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || !buffer.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error("not a PNG");
  }
  let offset = 8;
  let header = null;
  const idat = [];
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === "IHDR") {
      header = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        interlace: data[12],
      };
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
  }
  if (!header) throw new Error("PNG without IHDR");
  if (header.bitDepth !== 8) throw new Error(`unsupported bit depth ${header.bitDepth}`);
  if (header.interlace !== 0) throw new Error("interlaced PNG is not supported");
  const channels = header.colorType === 6 ? 4 : header.colorType === 2 ? 3 : header.colorType === 0 ? 1 : 0;
  if (channels === 0) throw new Error(`unsupported colour type ${header.colorType}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = header.width * channels;
  const out = Buffer.alloc(header.width * header.height * 4);
  let previous = Buffer.alloc(stride);
  let position = 0;
  for (let y = 0; y < header.height; y += 1) {
    const filter = raw[position];
    position += 1;
    const line = Buffer.from(raw.subarray(position, position + stride));
    position += stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? line[x - channels] : 0;
      const up = previous[x];
      const upLeft = x >= channels ? previous[x - channels] : 0;
      if (filter === 1) line[x] = (line[x] + left) & 0xff;
      else if (filter === 2) line[x] = (line[x] + up) & 0xff;
      else if (filter === 3) line[x] = (line[x] + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        line[x] = (line[x] + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft)) & 0xff;
      } else if (filter !== 0) throw new Error(`unknown PNG filter ${filter}`);
    }
    for (let x = 0; x < header.width; x += 1) {
      const source = x * channels;
      const target = (y * header.width + x) * 4;
      if (channels === 4) {
        out[target] = line[source];
        out[target + 1] = line[source + 1];
        out[target + 2] = line[source + 2];
        out[target + 3] = line[source + 3];
      } else if (channels === 3) {
        out[target] = line[source];
        out[target + 1] = line[source + 1];
        out[target + 2] = line[source + 2];
        out[target + 3] = 255;
      } else {
        out[target] = line[source];
        out[target + 1] = line[source];
        out[target + 2] = line[source];
        out[target + 3] = 255;
      }
    }
    previous = line;
  }
  return { width: header.width, height: header.height, rgba: out };
}

/** Encode RGBA as a non-interlaced 8-bit PNG. */
export function encodePng({ width, height, rgba }) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Compare two decoded images. A pixel counts as changed when any of R/G/B
 * differs by more than `tolerance` (antialiasing noise stays below it).
 */
export function compareImages(baseline, current, tolerance = 24) {
  const width = Math.max(baseline.width, current.width);
  const height = Math.max(baseline.height, current.height);
  const diff = Buffer.alloc(width * height * 4);
  let changed = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const target = (y * width + x) * 4;
      const inside = x < baseline.width && x < current.width && y < baseline.height && y < current.height;
      let isChanged = !inside;
      if (inside) {
        const a = (y * baseline.width + x) * 4;
        const b = (y * current.width + x) * 4;
        isChanged =
          Math.abs(baseline.rgba[a] - current.rgba[b]) > tolerance ||
          Math.abs(baseline.rgba[a + 1] - current.rgba[b + 1]) > tolerance ||
          Math.abs(baseline.rgba[a + 2] - current.rgba[b + 2]) > tolerance;
      }
      if (isChanged) {
        changed += 1;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        diff[target] = 255;
        diff[target + 1] = 0;
        diff[target + 2] = 0;
        diff[target + 3] = 255;
      } else {
        const a = (y * baseline.width + x) * 4;
        const gray = Math.round((baseline.rgba[a] * 299 + baseline.rgba[a + 1] * 587 + baseline.rgba[a + 2] * 114) / 1000);
        const faded = Math.min(255, Math.round(gray * 0.35 + 160));
        diff[target] = faded;
        diff[target + 1] = faded;
        diff[target + 2] = faded;
        diff[target + 3] = 255;
      }
    }
  }
  const total = width * height;
  const box = changed === 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  return { width, height, changed, ratio: total === 0 ? 0 : changed / total, box, diff };
}
