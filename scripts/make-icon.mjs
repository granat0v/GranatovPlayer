// Иконка grtvSprain: рисуем SDF-графикой и пишем PNG вручную (без внешних зависимостей).
// Запуск: npm run icon → assets/icon.png (512×512).
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = 512;
const SS = 4; // суперсэмплинг для гладких краёв
const N = OUT * SS;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ——— SDF-примитивы ———
const sdRoundRect = (x, y, cx, cy, hw, hh, r) => {
  const dx = Math.abs(x - cx) - (hw - r);
  const dy = Math.abs(y - cy) - (hh - r);
  const ax = Math.max(dx, 0);
  const ay = Math.max(dy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(dx, dy), 0) - r;
};

const sdSegment = (x, y, ax, ay, bx, by, r) => {
  const pax = x - ax;
  const pay = y - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h) - r;
};

const chevron = (x, y, cx, cy, half, dir, thick) =>
  Math.min(
    sdSegment(x, y, cx + dir * half, cy - half, cx - dir * half, cy, thick),
    sdSegment(x, y, cx - dir * half, cy, cx + dir * half, cy + half, thick)
  );

const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16)
];

const C1 = hex('#7B5CFF');
const C2 = hex('#18C8EA');
const BG = hex('#0A0C12');

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Полотно RGBA
const buf = new Float32Array(N * N * 4);

const s = N / 512; // масштаб относительно базовой сетки 512

for (let py = 0; py < N; py++) {
  for (let px = 0; px < N; px++) {
    const x = (px + 0.5) / s;
    const y = (py + 0.5) / s;

    // Фон: скруглённый квадрат
    const dPlate = sdRoundRect(x, y, 256, 256, 250, 250, 116);
    const plate = clamp(0.5 - dPlate, 0, 1);

    // Диагональный градиент
    const t = clamp((x + y) / 1024, 0, 1);
    let col = mix(C1, C2, t * t * (3 - 2 * t));

    // Тёмное «стекло» по краю для объёма
    const rim = clamp(1 - Math.abs(dPlate + 26) / 46, 0, 1);
    col = mix(col, BG, rim * 0.55);

    // Внутренняя подложка
    const dInner = sdRoundRect(x, y, 256, 256, 196, 196, 92);
    const inner = clamp(0.5 - dInner, 0, 1);
    col = mix(col, mix(BG, C1, 0.18), inner * 0.92);

    // Стрелка растяжения: перекладина + два наконечника (невыпуклую фигуру
    // собираем как объединение выпуклых частей).
    const sdTriangle = (a, b, c) => {
      const edges = [a, b, c].map((pt, i) => {
        const q = [b, c, a][i];
        const ex = q[0] - pt[0];
        const ey = q[1] - pt[1];
        const len = Math.hypot(ex, ey) || 1;
        return { x: pt[0], y: pt[1], nx: ey / len, ny: -ex / len };
      });
      let d = -1e9;
      for (const e of edges) {
        const v = (x - e.x) * e.nx + (y - e.y) * e.ny;
        if (v > d) d = v;
      }
      return d;
    };
    const bar = sdRoundRect(x, y, 256, 256, 92, 30, 12);
    const headL = sdTriangle([92, 256], [172, 172], [172, 340]);
    const headR = sdTriangle([420, 256], [340, 340], [340, 172]);
    const arrow = Math.min(bar, headL, headR);
    const arrowFill = clamp(0.5 - arrow, 0, 1);
    const arrowGlow = clamp(1 - arrow / 44, 0, 1) ** 2;
    col = mix(col, mix(C2, [255, 255, 255], 0.7), arrowGlow * 0.5);
    col = mix(col, [247, 250, 255], arrowFill);

    // Лёгкий верхний блик
    const sheen = clamp(1 - (y - 40) / 260, 0, 1) ** 3 * clamp((x - 30) / 452, 0, 1) * 0.16;
    col = mix(col, [255, 255, 255], sheen * plate);

    const i = (py * N + px) * 4;
    buf[i] = col[0];
    buf[i + 1] = col[1];
    buf[i + 2] = col[2];
    buf[i + 3] = plate * 255;
  }
}

// ——— Даунсемплинг ———
const out = Buffer.alloc(OUT * OUT * 4);
for (let y = 0; y < OUT; y++) {
  for (let x = 0; x < OUT; x++) {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const i = ((y * SS + sy) * N + (x * SS + sx)) * 4;
        r += buf[i];
        g += buf[i + 1];
        b += buf[i + 2];
        a += buf[i + 3];
      }
    }
    const n = SS * SS;
    const o = (y * OUT + x) * 4;
    out[o] = Math.round(r / n);
    out[o + 1] = Math.round(g / n);
    out[o + 2] = Math.round(b / n);
    out[o + 3] = Math.round(a / n);
  }
}

// ——— PNG-кодирование ———
const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

const crc32 = (b) => {
  let c = -1;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};

const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(OUT, 0);
ihdr.writeUInt32BE(OUT, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const raw = Buffer.alloc((OUT * 4 + 1) * OUT);
for (let y = 0; y < OUT; y++) {
  raw[y * (OUT * 4 + 1)] = 0;
  out.copy(raw, y * (OUT * 4 + 1) + 1, y * OUT * 4, (y + 1) * OUT * 4);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);

/* ─────────── ICO для NSIS: 32-битные BMP-кадры нескольких размеров ─────────── */
const resizeRGBA = (src, srcSize, size) => {
  const dst = Buffer.alloc(size * size * 4);
  const scale = srcSize / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const x0 = Math.floor(x * scale);
      const y0 = Math.floor(y * scale);
      const x1 = Math.min(srcSize, Math.floor((x + 1) * scale));
      const y1 = Math.min(srcSize, Math.floor((y + 1) * scale));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let count = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * srcSize + sx) * 4;
          const alpha = src[i + 3] / 255;
          r += src[i] * alpha;
          g += src[i + 1] * alpha;
          b += src[i + 2] * alpha;
          a += src[i + 3];
          count++;
        }
      }
      const o = (y * size + x) * 4;
      const weight = a / 255 || 0;
      dst[o] = weight ? Math.round(r / weight) : 0;
      dst[o + 1] = weight ? Math.round(g / weight) : 0;
      dst[o + 2] = weight ? Math.round(b / weight) : 0;
      dst[o + 3] = Math.round(a / (count || 1));
    }
  }
  return dst;
};

const bmpFrame = (rgba, size) => {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8); // высота = XOR + AND маски
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(0, 16);
  header.writeUInt32LE(size * size * 4, 20);

  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const src = ((size - 1 - y) * size + x) * 4; // BMP снизу вверх
      const dst = (y * size + x) * 4;
      pixels[dst] = rgba[src + 2]; // B
      pixels[dst + 1] = rgba[src + 1]; // G
      pixels[dst + 2] = rgba[src]; // R
      pixels[dst + 3] = rgba[src + 3]; // A
    }
  }

  const maskRow = Math.ceil(size / 32) * 4;
  const mask = Buffer.alloc(maskRow * size); // все пиксели непрозрачны для маски
  return Buffer.concat([header, pixels, mask]);
};

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const frames = icoSizes.map((size) => bmpFrame(resizeRGBA(out, OUT, size), size));

const dirHeader = Buffer.alloc(6);
dirHeader.writeUInt16LE(0, 0);
dirHeader.writeUInt16LE(1, 2);
dirHeader.writeUInt16LE(frames.length, 4);

let offset = 6 + frames.length * 16;
const entries = frames.map((frame, index) => {
  const size = icoSizes[index];
  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size;
  entry[1] = size >= 256 ? 0 : size;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(frame.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += frame.length;
  return entry;
});

const ico = Buffer.concat([dirHeader, ...entries, ...frames]);

const dir = path.join(root, 'assets');
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, 'icon.png'), png);
writeFileSync(path.join(dir, 'icon.ico'), ico);
console.log('assets/icon.png —', png.length, 'байт,', OUT + '×' + OUT);
console.log('assets/icon.ico —', ico.length, 'байт, размеры:', icoSizes.join('/'));
