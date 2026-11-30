/**
 * Reproducible 8x8-supersampled Remnant APEX favicon generator.
 * Produces crisp RGBA PNGs (`favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png`)
 * and a multi-resolution `favicon.ico` (`16x16`, `32x32`, `48x48`) using `fflate`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { zlibSync } from 'fflate';
import { crc32 } from '../src/patcher/zipCodec.ts';

const PUBLIC_DIR = path.resolve(import.meta.dirname, '..', 'public');

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function lerpRgb(c1: [number, number, number], c2: [number, number, number], t: number): [number, number, number] {
  const k = clamp01(t);
  return [lerp(c1[0], c2[0], k), lerp(c1[1], c2[1], k), lerp(c1[2], c2[2], k)];
}

function blendOver(dst: Rgba, src: Rgba): Rgba {
  const sa = clamp01(src.a);
  if (sa <= 0) return dst;
  if (sa >= 1) return { r: src.r, g: src.g, b: src.b, a: 1 };
  const da = clamp01(dst.a);
  const outA = sa + da * (1 - sa);
  if (outA <= 1e-6) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: (src.r * sa + dst.r * da * (1 - sa)) / outA,
    g: (src.g * sa + dst.g * da * (1 - sa)) / outA,
    b: (src.b * sa + dst.b * da * (1 - sa)) / outA,
    a: outA,
  };
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 0 ? clamp01((wx * vx + wy * vy) / lenSq) : 0;
  const dx = px - (ax + t * vx);
  const dy = py - (ay + t * vy);
  return Math.hypot(dx, dy);
}

function pointInPolygon(px: number, py: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function sdRoundedBox(px: number, py: number, cx: number, cy: number, halfW: number, halfH: number, r: number): number {
  const qx = Math.abs(px - cx) - (halfW - r);
  const qy = Math.abs(py - cy) - (halfH - r);
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

const HEX_POINTS: Array<[number, number]> = [
  [32, 9.5],
  [51.5, 20.75],
  [51.5, 43.25],
  [32, 54.5],
  [12.5, 43.25],
  [12.5, 20.75],
];

const CHEVRON_POLY: Array<[number, number]> = [
  [32, 16.5],
  [19.4, 42.8],
  [25.7, 42.8],
  [32, 29.1],
  [38.3, 42.8],
  [44.6, 42.8],
];

function sampleIcon64(x: number, y: number, fullBleed: boolean): Rgba {
  let out: Rgba = { r: 0, g: 0, b: 0, a: 0 };

  const plateSd = fullBleed ? -10 : sdRoundedBox(x, y, 32, 32, 29.5, 29.5, 14);
  if (plateSd > 0) {
    return out;
  }

  // 1. Brushed obsidian-gunmetal plate fill
  const diagT = clamp01(((x - 8) * 0.6 + (y - 6) * 0.8) / 68);
  const bgRgb =
    diagT < 0.55
      ? lerpRgb([0x17, 0x21, 0x31], [0x0b, 0x10, 0x18], diagT / 0.55)
      : lerpRgb([0x0b, 0x10, 0x18], [0x05, 0x07, 0x0b], (diagT - 0.55) / 0.45);
  out = { r: bgRgb[0], g: bgRgb[1], b: bgRgb[2], a: 1 };

  // Subtle ambient cyan vault glow inside the hexagon
  const centerDist = Math.hypot(x - 32, y - 33);
  if (centerDist < 24) {
    const glowA = Math.pow(1 - centerDist / 24, 2) * 0.14;
    out = blendOver(out, { r: 0x38, g: 0xbd, b: 0xf8, a: glowA });
  }

  // Outer squircle rim bevel (when rounded)
  if (!fullBleed && plateSd > -1.6) {
    const rimT = clamp01((y - 4) / 56);
    const rimRgb =
      rimT < 0.5
        ? lerpRgb([0x38, 0xbd, 0xf8], [0x94, 0xa3, 0xb8], rimT * 2)
        : lerpRgb([0x94, 0xa3, 0xb8], [0x22, 0xd3, 0xee], (rimT - 0.5) * 2);
    const rimAlpha = rimT < 0.5 ? lerp(0.55, 0.24, rimT * 2) : lerp(0.24, 0.45, (rimT - 0.5) * 2);
    out = blendOver(out, { r: rimRgb[0], g: rimRgb[1], b: rimRgb[2], a: rimAlpha });
  }

  // 2. Hexagonal Remnant conduit frame + outer halo
  let minHexDist = Infinity;
  for (let i = 0; i < HEX_POINTS.length; i++) {
    const [ax, ay] = HEX_POINTS[i];
    const [bx, by] = HEX_POINTS[(i + 1) % HEX_POINTS.length];
    const d = distToSegment(x, y, ax, ay, bx, by);
    if (d < minHexDist) minHexDist = d;
  }

  if (minHexDist <= 3.8) {
    const haloT = clamp01(1 - minHexDist / 3.8);
    out = blendOver(out, { r: 0x22, g: 0xd3, b: 0xee, a: haloT * 0.25 });
  }
  if (minHexDist <= 1.85) {
    const hexY = clamp01((y - 9.5) / 45);
    const hexRgb =
      hexY < 0.52
        ? lerpRgb([0x7d, 0xd3, 0xfc], [0x38, 0xbd, 0xf8], hexY / 0.52)
        : lerpRgb([0x38, 0xbd, 0xf8], [0x08, 0x91, 0xb2], (hexY - 0.52) / 0.48);
    out = blendOver(out, { r: hexRgb[0], g: hexRgb[1], b: hexRgb[2], a: 1 });
  }

  // 3. Central APEX delta chevron
  if (pointInPolygon(x, y, CHEVRON_POLY)) {
    const chevT = clamp01((y - 16.5) / 26.3);
    const chevRgb =
      chevT < 0.55
        ? lerpRgb([0xf8, 0xfa, 0xfc], [0xba, 0xe6, 0xfd], chevT / 0.55)
        : lerpRgb([0xba, 0xe6, 0xfd], [0x38, 0xbd, 0xf8], (chevT - 0.55) / 0.45);
    out = blendOver(out, { r: chevRgb[0], g: chevRgb[1], b: chevRgb[2], a: 1 });
  }

  // 4. Remnant conduit core node at (32, 46.6)
  const coreDist = Math.hypot(x - 32, y - 46.6);
  if (coreDist < 7.0) {
    const glowT = 1 - coreDist / 7.0;
    out = blendOver(out, { r: 0x22, g: 0xd3, b: 0xee, a: glowT * glowT * 0.55 });
  }
  if (coreDist <= 2.95) {
    out = blendOver(out, { r: 0x22, g: 0xd3, b: 0xee, a: 1 });
  }
  if (coreDist <= 1.35) {
    out = blendOver(out, { r: 0xec, g: 0xfe, b: 0xff, a: 1 });
  }

  return out;
}

function renderPngRgba(size: number, fullBleed = false, ssaa = 8): Uint8Array {
  const rawScanlines = new Uint8Array(size * (1 + size * 4));
  const invSamples = 1 / (ssaa * ssaa);

  for (let py = 0; py < size; py++) {
    const rowOff = py * (1 + size * 4);
    rawScanlines[rowOff] = 0; // PNG filter: None

    for (let px = 0; px < size; px++) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;

      for (let sy = 0; sy < ssaa; sy++) {
        const y64 = ((py + (sy + 0.5) / ssaa) / size) * 64;
        for (let sx = 0; sx < ssaa; sx++) {
          const x64 = ((px + (sx + 0.5) / ssaa) / size) * 64;
          const s = sampleIcon64(x64, y64, fullBleed);
          // Accumulate premultiplied RGB for clean edge anti-aliasing
          sumR += s.r * s.a;
          sumG += s.g * s.a;
          sumB += s.b * s.a;
          sumA += s.a;
        }
      }

      const avgA = sumA * invSamples;
      let outR = 0;
      let outG = 0;
      let outB = 0;
      if (avgA > 1e-5) {
        outR = Math.round((sumR * invSamples) / avgA);
        outG = Math.round((sumG * invSamples) / avgA);
        outB = Math.round((sumB * invSamples) / avgA);
      }

      const pOff = rowOff + 1 + px * 4;
      rawScanlines[pOff] = Math.max(0, Math.min(255, outR));
      rawScanlines[pOff + 1] = Math.max(0, Math.min(255, outG));
      rawScanlines[pOff + 2] = Math.max(0, Math.min(255, outB));
      rawScanlines[pOff + 3] = Math.max(0, Math.min(255, Math.round(avgA * 255)));
    }
  }

  const compressed = zlibSync(rawScanlines, { level: 9 });

  const makeChunk = (type: string, data: Uint8Array): Uint8Array => {
    const chunk = new Uint8Array(12 + data.length);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(0, data.length, false);
    for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
    chunk.set(data, 8);
    const crc = crc32(chunk.subarray(4, 8 + data.length));
    dv.setUint32(8 + data.length, crc >>> 0, false);
    return chunk;
  };

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, size, false);
  ihdrView.setUint32(4, size, false);
  ihdr[8] = 8; // bit depth 8
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let pos = 0;
  for (const part of [signature, ihdrChunk, idatChunk, iendChunk]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function buildIcoFromPngs(entries: Array<{ size: number; png: Uint8Array }>): Uint8Array {
  const headerSize = 6 + entries.length * 16;
  const totalSize = headerSize + entries.reduce((acc, e) => acc + e.png.length, 0);
  const out = new Uint8Array(totalSize);
  const dv = new DataView(out.buffer);

  dv.setUint16(0, 0, true); // reserved
  dv.setUint16(2, 1, true); // type = 1 (ICO)
  dv.setUint16(4, entries.length, true);

  let dataOffset = headerSize;
  entries.forEach((entry, idx) => {
    const dirOff = 6 + idx * 16;
    out[dirOff] = entry.size >= 256 ? 0 : entry.size;
    out[dirOff + 1] = entry.size >= 256 ? 0 : entry.size;
    out[dirOff + 2] = 0; // palette count
    out[dirOff + 3] = 0; // reserved
    dv.setUint16(dirOff + 4, 1, true); // color planes
    dv.setUint16(dirOff + 6, 32, true); // 32 bpp
    dv.setUint32(dirOff + 8, entry.png.length, true);
    dv.setUint32(dirOff + 12, dataOffset, true);

    out.set(entry.png, dataOffset);
    dataOffset += entry.png.length;
  });

  return out;
}

const png16 = renderPngRgba(16, false, 8);
const png32 = renderPngRgba(32, false, 8);
const png48 = renderPngRgba(48, false, 8);
const apple180 = renderPngRgba(180, true, 6);
const ico = buildIcoFromPngs([
  { size: 16, png: png16 },
  { size: 32, png: png32 },
  { size: 48, png: png48 },
]);

fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon-16x16.png'), png16);
fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon-32x32.png'), png32);
fs.writeFileSync(path.join(PUBLIC_DIR, 'apple-touch-icon.png'), apple180);
fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.ico'), ico);

console.log('Generated favicons:', {
  'favicon-16x16.png': png16.length,
  'favicon-32x32.png': png32.length,
  'apple-touch-icon.png': apple180.length,
  'favicon.ico': ico.length,
});
