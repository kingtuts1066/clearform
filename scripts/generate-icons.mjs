/**
 * Generates clean, valid PNG and ICO application icons for ClearForm
 * (used by Tauri v2 bundler on Windows and macOS, plus browser favicon).
 * Zero external image dependencies — uses Node's built-in zlib.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const ICON_DIR = path.join(ROOT, 'src-tauri', 'icons');
const PUBLIC_DIR = path.join(ROOT, 'public');
fs.mkdirSync(ICON_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.44;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = x / size;
      const ny = y / size;

      // Rounded square background in accessible deep navy (#1B4368)
      const dx = Math.max(Math.abs(x - cx) - (size * 0.32), 0);
      const dy = Math.max(Math.abs(y - cy) - (size * 0.32), 0);
      const dist = Math.hypot(dx, dy);
      const cornerR = size * 0.14;

      if (dist > cornerR) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        continue;
      }

      // Base navy gradient
      let r = Math.round(24 + ny * 18);
      let g = Math.round(67 + ny * 34);
      let b = Math.round(112 + ny * 36);

      // White document sheet inside
      const inDoc = nx >= 0.25 && nx <= 0.75 && ny >= 0.18 && ny <= 0.82;
      if (inDoc) {
        r = 248;
        g = 250;
        b = 252;

        // Accessible blue text/form lines
        const isLine1 = nx >= 0.33 && nx <= 0.67 && ny >= 0.30 && ny <= 0.35;
        const isLine2 = nx >= 0.33 && nx <= 0.67 && ny >= 0.43 && ny <= 0.48;
        const isBox = nx >= 0.33 && nx <= 0.67 && ny >= 0.56 && ny <= 0.71;
        if (isLine1 || isLine2) {
          r = 37;
          g = 99;
          b = 235;
        } else if (isBox) {
          // Teal highlight box indicating accessible overlay
          r = 13;
          g = 148;
          b = 136;
          if (nx >= 0.36 && nx <= 0.64 && ny >= 0.59 && ny <= 0.68) {
            r = 240;
            g = 253;
            b = 250;
          }
        }
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

function encodePng(size) {
  const rgba = renderIconRgba(size);
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIco(pngBuffers, sizes) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICO
  header.writeUInt16LE(pngBuffers.length, 4);

  const entries = [];
  let offset = 6 + pngBuffers.length * 16;
  for (let i = 0; i < pngBuffers.length; i++) {
    const entry = Buffer.alloc(16);
    const sz = sizes[i];
    entry[0] = sz >= 256 ? 0 : sz;
    entry[1] = sz >= 256 ? 0 : sz;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(pngBuffers[i].length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += pngBuffers[i].length;
  }
  return Buffer.concat([header, ...entries, ...pngBuffers]);
}

const png32 = encodePng(32);
const png128 = encodePng(128);
const png256 = encodePng(256);

fs.writeFileSync(path.join(ICON_DIR, '32x32.png'), png32);
fs.writeFileSync(path.join(ICON_DIR, '128x128.png'), png128);
fs.writeFileSync(path.join(ICON_DIR, '128x128@2x.png'), png256);
fs.writeFileSync(path.join(ICON_DIR, 'icon.png'), png256);
fs.writeFileSync(path.join(ICON_DIR, 'icon.ico'), encodeIco([png32, png128, png256], [32, 128, 256]));
fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.png'), png128);

console.log('Generated ClearForm PNG & ICO icons in src-tauri/icons and public/');
