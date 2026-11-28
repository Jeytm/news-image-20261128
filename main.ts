// The World in One Day — Saturday, 28 November 2026.
// A newspaper front page drawn from scratch in pure TypeScript (Node 22 stdlib
// only: node:fs, node:zlib). No image assets, no network, no fonts on disk:
// every letter is drawn from the 5x7 bitmap font below, every picture from
// shapes, gradients and seeded grain. Deterministic: same bytes every run.
//
// Run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// (In the grader MAKEFUN_OUTPUT_DIR is unset and the image goes to /output.)

import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------------------
// Pixel buffer + drawing primitives
// ---------------------------------------------------------------------------

const px = new Uint8Array(W * H * 3);

type RGB = [number, number, number];

function rgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function set(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}

function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, x), y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; i += 3;
    }
  }
}

/** Vertical gradient from c1 (top) to c2 (bottom). */
function vgrad(x: number, y: number, w: number, h: number, c1: RGB, c2: RGB): void {
  for (let yy = 0; yy < h; yy++) {
    const t = h <= 1 ? 0 : yy / (h - 1);
    const c: RGB = [
      Math.round(c1[0] + (c2[0] - c1[0]) * t),
      Math.round(c1[1] + (c2[1] - c1[1]) * t),
      Math.round(c1[2] + (c2[2] - c1[2]) * t),
    ];
    fillRect(x, y + yy, w, 1, c);
  }
}

/** Horizontal gradient from c1 (left) to c2 (right). */
function hgrad(x: number, y: number, w: number, h: number, c1: RGB, c2: RGB): void {
  for (let xx = 0; xx < w; xx++) {
    const t = w <= 1 ? 0 : xx / (w - 1);
    const c: RGB = [
      Math.round(c1[0] + (c2[0] - c1[0]) * t),
      Math.round(c1[1] + (c2[1] - c1[1]) * t),
      Math.round(c1[2] + (c2[2] - c1[2]) * t),
    ];
    fillRect(x + xx, y, 1, h, c);
  }
}

function circle(cx: number, cy: number, r: number, c: RGB): void {
  for (let yy = -r; yy <= r; yy++) {
    const dx = Math.floor(Math.sqrt(Math.max(0, r * r - yy * yy)));
    fillRect(cx - dx, cy + yy, dx * 2 + 1, 1, c);
  }
}

function ring(cx: number, cy: number, r: number, t: number, c: RGB): void {
  for (let k = 0; k < t; k++) {
    const rr = r - k;
    for (let a = 0; a < 360; a += 1) {
      const rad = (a * Math.PI) / 180;
      set(Math.round(cx + rr * Math.cos(rad)), Math.round(cy + rr * Math.sin(rad)), c);
    }
  }
}

function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = x1 - x0, dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let i = 0; i <= steps; i++) {
    set(Math.round(x0 + (dx * i) / steps), Math.round(y0 + (dy * i) / steps), c);
  }
}

function thickLine(x0: number, y0: number, x1: number, y1: number, t: number, c: RGB): void {
  const r = Math.floor(t / 2);
  const dx = x1 - x0, dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let i = 0; i <= steps; i++) {
    circle(Math.round(x0 + (dx * i) / steps), Math.round(y0 + (dy * i) / steps), r, c);
  }
}

function triangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  const minX = Math.max(0, Math.min(x0, x1, x2)), maxX = Math.min(W - 1, Math.max(x0, x1, x2));
  const minY = Math.max(0, Math.min(y0, y1, y2)), maxY = Math.min(H - 1, Math.max(y0, y1, y2));
  const d = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number =>
    (cx - bx) * (ay - by) - (ax - bx) * (cy - by);
  const d0 = d(x0, y0, x1, y1, x2, y2);
  if (d0 === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const a = d(x0, y0, x1, y1, x, y) / d0;
      const b = d(x1, y1, x2, y2, x, y) / d0;
      const g = d(x2, y2, x0, y0, x, y) / d0;
      if (a >= 0 && b >= 0 && g >= 0) set(x, y, c);
    }
  }
}

/** Starburst: n spikes radiating from (cx,cy), alternating outer/inner radius. */
function starburst(cx: number, cy: number, rOuter: number, rInner: number, n: number, c: RGB): void {
  for (let i = 0; i < n; i++) {
    const a1 = (i * 2 * Math.PI) / n;
    const a2 = ((i + 0.5) * 2 * Math.PI) / n;
    const a3 = ((i + 1) * 2 * Math.PI) / n;
    triangle(
      Math.round(cx + rOuter * Math.cos(a1)), Math.round(cy + rOuter * Math.sin(a1)),
      Math.round(cx + rInner * Math.cos(a2)), Math.round(cy + rInner * Math.sin(a2)),
      Math.round(cx + rOuter * Math.cos(a3)), Math.round(cy + rOuter * Math.sin(a3)),
      c,
    );
  }
  circle(cx, cy, Math.max(2, Math.round(rInner * 0.7)), c);
}

/** Deterministic PRNG (mulberry32) — the poster must be byte-identical each run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// 5x7 bitmap font ('#' = ink, '.' = blank). All poster copy is upper-case.
// ---------------------------------------------------------------------------

const FONT: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#..##', '#.#.#', '##..#', '#...#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '...#.', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.##..', '.##..', '.#...'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.#...'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '%': ['#...#', '#..#.', '...#.', '..#..', '.#...', '#..#.', '#..#.'],
  '+': ['.....', '..#..', '..#..', '.###.', '..#..', '..#..', '.....'],
  '=': ['.....', '.....', '.###.', '.....', '.###.', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '.....', '.....', '.....', '.....', '.....'],
  "'": ['..#..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  '\u2022': ['.....', '.....', '.###.', '.###.', '.###.', '.....', '.....'],
};

const CHAR_W = 6; // 5 px glyph + 1 px tracking, times the scale

function drawChar(ch: string, x: number, y: number, s: number, c: RGB): void {
  const g = FONT[ch] ?? FONT['?']!;
  for (let r = 0; r < 7; r++) {
    const row = g[r]!;
    for (let col = 0; col < 5; col++) {
      if (row[col] === '#') fillRect(x + col * s, y + r * s, s, s, c);
    }
  }
}

function textWidth(text: string, s: number): number {
  return text.length * CHAR_W * s - s;
}

function drawText(text: string, x: number, y: number, s: number, c: RGB): void {
  const up = text.toUpperCase();
  for (let i = 0; i < up.length; i++) drawChar(up[i]!, x + i * CHAR_W * s, y, s, c);
}

function drawTextCentred(text: string, cx: number, y: number, s: number, c: RGB): void {
  drawText(text, cx - Math.floor(textWidth(text, s) / 2), y, s, c);
}

/** Greedy word wrap; returns lines that fit maxW px at scale s. */
function wrapText(text: string, maxW: number, s: number): string[] {
  const words = text.toUpperCase().split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const trial = cur ? `${cur} ${w}` : w;
    if (textWidth(trial, s) <= maxW || !cur) cur = trial;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Draw wrapped text; returns the y just below the last line. */
function drawPara(text: string, x: number, y: number, maxW: number, s: number, c: RGB, leading?: number): number {
  const lines = wrapText(text, maxW, s);
  const lh = 7 * s + (leading ?? Math.max(2, Math.floor(s * 1.2)));
  for (let i = 0; i < lines.length; i++) drawText(lines[i]!, x, y + i * lh, s, c);
  return y + lines.length * lh;
}

// ---------------------------------------------------------------------------
// Panel furniture — every story is a newspaper card: shadow, paper face,
// coloured kicker band, illustration, headline, caption.
// ---------------------------------------------------------------------------

const INK = rgb('#1B1B22');
const PAPER = rgb('#F7F1E1');
const CARD = rgb('#FDF9EE');
const GOLD = rgb('#C9A227');
const MUTED = rgb('#5A5348');

function shadow(x: number, y: number, w: number, h: number): void {
  fillRect(x + 4, y + 5, w, h, rgb('#D8CDB2'));
}

function panel(x: number, y: number, w: number, h: number, accent: RGB, kicker: string): number {
  shadow(x, y, w, h);
  fillRect(x, y, w, h, CARD);
  fillRect(x, y, w, 3, accent);
  // Kicker band: accent chip + kicker text.
  fillRect(x, y + 3, w, 26, accent);
  drawText(kicker, x + 10, y + 9, 2, rgb('#FFFFFF'));
  return y + 29; // content top (below kicker band)
}

function headlineBlock(x: number, y: number, maxW: number, text: string, s: number): number {
  return drawPara(text, x, y, maxW, s, INK, 3);
}

function rule(x: number, y: number, w: number, c: RGB): void {
  fillRect(x, y, w, 2, c);
}

// ---------------------------------------------------------------------------
// Illustrations — small drawn scenes, one per story.
// ---------------------------------------------------------------------------

function drawMountains(x: number, y: number, w: number, h: number, far: RGB, near: RGB): void {
  const rnd = mulberry32(11);
  for (let i = 0; i < 5; i++) {
    const bx = x + Math.floor((w * i) / 4) - 30;
    const bw = Math.floor(w * (0.42 + rnd() * 0.2));
    const bh = Math.floor(h * (0.55 + rnd() * 0.4));
    triangle(bx, y + h, bx + Math.floor(bw / 2), y + h - bh, bx + bw, y + h, i % 2 === 0 ? far : near);
  }
}

function drawSchool(x: number, y: number, w: number, h: number, wall: RGB, roof: RGB): void {
  fillRect(x, y + Math.floor(h * 0.35), w, Math.floor(h * 0.65), wall);
  triangle(x - 6, y + Math.floor(h * 0.38), x + Math.floor(w / 2), y, x + w + 6, y + Math.floor(h * 0.38), roof);
  fillRect(x + Math.floor(w * 0.12), y + Math.floor(h * 0.5), Math.floor(w * 0.16), Math.floor(h * 0.5), rgb('#2E3A4A'));
  for (let i = 0; i < 3; i++) {
    fillRect(x + Math.floor(w * (0.38 + i * 0.2)), y + Math.floor(h * 0.48), Math.floor(w * 0.11), Math.floor(h * 0.22), rgb('#F2C94C'));
  }
  // Cracked wall line.
  line(x + Math.floor(w * 0.7), y + Math.floor(h * 0.4), x + Math.floor(w * 0.62), y + h, rgb('#8A7A5A'));
  line(x + Math.floor(w * 0.62), y + Math.floor(h * 0.7), x + Math.floor(w * 0.72), y + Math.floor(h * 0.82), rgb('#8A7A5A'));
}

function drawExplosion(cx: number, cy: number, r: number): void {
  starburst(cx, cy, r, Math.floor(r * 0.55), 12, rgb('#E8641B'));
  starburst(cx, cy, Math.floor(r * 0.72), Math.floor(r * 0.4), 10, rgb('#F2C94C'));
  circle(cx, cy, Math.floor(r * 0.34), rgb('#FFF3C4'));
  for (let i = 0; i < 7; i++) {
    const a = (i * 2.4);
    circle(Math.round(cx + Math.cos(a) * r * 1.25), Math.round(cy + Math.sin(a) * r * 0.9), Math.max(3, Math.floor(r * 0.16)), rgb('#6B6F76'));
  }
}

function drawSmoke(cx: number, cy: number, r: number, c: RGB): void {
  const rnd = mulberry32(7);
  for (let i = 0; i < 9; i++) {
    circle(cx + Math.floor((rnd() - 0.5) * r * 2.4), cy - Math.floor(rnd() * r * 1.6), Math.floor(r * (0.3 + rnd() * 0.35)), c);
  }
}

function drawBallotBox(x: number, y: number, w: number, h: number, box: RGB): void {
  // Box body + lid + slot, with a big white check on the front.
  fillRect(x, y + Math.floor(h * 0.35), w, Math.floor(h * 0.65), box);
  fillRect(x - 4, y + Math.floor(h * 0.28), w + 8, Math.floor(h * 0.1), rgb('#FFFFFF'));
  fillRect(x + Math.floor(w * 0.3), y + Math.floor(h * 0.3), Math.floor(w * 0.4), 3, INK);
  const chk = rgb('#FFFFFF');
  thickLine(x + Math.floor(w * 0.18), y + Math.floor(h * 0.62), x + Math.floor(w * 0.36), y + Math.floor(h * 0.82), 4, chk);
  thickLine(x + Math.floor(w * 0.36), y + Math.floor(h * 0.82), x + Math.floor(w * 0.8), y + Math.floor(h * 0.42), 4, chk);
}

function drawParliament(x: number, y: number, w: number, h: number, stone: RGB, dome: RGB): void {
  const baseY = y + Math.floor(h * 0.55);
  const cx = x + Math.floor(w / 2);
  const r = Math.min(Math.floor(w * 0.26), Math.floor(h * 0.45));
  // Dome: a filled circle whose lower half the building then covers.
  circle(cx, baseY, r, dome);
  circle(cx, baseY - r - 4, 3, GOLD);
  fillRect(x, baseY, w, h - Math.floor(h * 0.55), stone);
  for (let i = 0; i < 5; i++) {
    const colX = x + Math.floor(w * (0.12 + i * 0.19));
    fillRect(colX, y + Math.floor(h * 0.62), Math.floor(w * 0.07), Math.floor(h * 0.38), rgb('#FFFFFF'));
  }
  fillRect(x, baseY, w, 4, rgb('#FFFFFF'));
}

function drawDrones(x: number, y: number, w: number, h: number): void {
  const rnd = mulberry32(23);
  // Night sky with radar arcs.
  for (let i = 0; i < 4; i++) {
    ring(x + Math.floor(w * 0.5), y + h, 30 + i * 26, 2, rgb('#5E7FA3'));
  }
  for (let i = 0; i < 7; i++) {
    const dx = x + Math.floor(rnd() * w);
    const dy = y + Math.floor(rnd() * h * 0.7);
    const s = 5 + Math.floor(rnd() * 6);
    fillRect(dx - s, dy - 2, s * 2, 4, rgb('#E8ECF2'));
    fillRect(dx - 2, dy - s, 4, s * 2, rgb('#E8ECF2'));
    circle(dx - s, dy, 3, rgb('#F2C94C'));
    circle(dx + s, dy, 3, rgb('#F2C94C'));
    circle(dx, dy, 3, rgb('#C9A227'));
  }
  // One drone shot down: falling, trailing smoke.
  line(x + Math.floor(w * 0.78), y + Math.floor(h * 0.2), x + Math.floor(w * 0.86), y + Math.floor(h * 0.55), rgb('#8A94A6'));
  circle(x + Math.floor(w * 0.86), y + Math.floor(h * 0.55), 5, rgb('#E8641B'));
}

function drawSkyline(x: number, y: number, w: number, h: number): void {
  const rnd = mulberry32(41);
  const heights = [0.5, 0.75, 0.6, 0.9, 0.65, 0.8, 0.55];
  let bx = x;
  for (let i = 0; i < heights.length; i++) {
    const bw = Math.floor(w / heights.length) - 4;
    const bh = Math.floor(h * heights[i]!);
    fillRect(bx, y + h - bh, bw, bh, i % 2 === 0 ? rgb('#2E3A4A') : rgb('#3D4E63'));
    for (let wy = y + h - bh + 8; wy < y + h - 6; wy += 12) {
      for (let wx = bx + 5; wx < bx + bw - 5; wx += 10) {
        if (rnd() > 0.45) fillRect(wx, wy, 4, 6, rgb('#F2C94C'));
      }
    }
    bx += Math.floor(w / heights.length);
  }
  // Interceptor burst high in the sky.
  starburst(x + Math.floor(w * 0.68), y + Math.floor(h * 0.22), 26, 14, 10, rgb('#F2C94C'));
  circle(x + Math.floor(w * 0.68), y + Math.floor(h * 0.22), 8, rgb('#FFF3C4'));
}

function drawClinic(x: number, y: number, w: number, h: number): void {
  fillRect(x, y + Math.floor(h * 0.3), w, Math.floor(h * 0.7), rgb('#EDE6D6'));
  triangle(x - 4, y + Math.floor(h * 0.32), x + Math.floor(w / 2), y + Math.floor(h * 0.05), x + w + 4, y + Math.floor(h * 0.32), rgb('#8E1F2F'));
  // Red cross on the wall.
  fillRect(x + Math.floor(w * 0.44), y + Math.floor(h * 0.45), Math.floor(w * 0.12), Math.floor(h * 0.34), rgb('#C0392B'));
  fillRect(x + Math.floor(w * 0.33), y + Math.floor(h * 0.55), Math.floor(w * 0.34), Math.floor(h * 0.12), rgb('#C0392B'));
  fillRect(x + Math.floor(w * 0.12), y + Math.floor(h * 0.68), Math.floor(w * 0.2), Math.floor(h * 0.32), rgb('#2E3A4A'));
  // Two candles of remembrance.
  for (let i = 0; i < 2; i++) {
    const cx = x + Math.floor(w * (0.68 + i * 0.14));
    fillRect(cx, y + Math.floor(h * 0.72), 6, Math.floor(h * 0.28), rgb('#FDF9EE'));
    circle(cx + 3, y + Math.floor(h * 0.68), 4, rgb('#F2A007'));
  }
}

function drawCourthouse(x: number, y: number, w: number, h: number): void {
  fillRect(x, y + Math.floor(h * 0.3), w, Math.floor(h * 0.7), rgb('#D9CDB4'));
  triangle(x - 4, y + Math.floor(h * 0.32), x + Math.floor(w / 2), y + Math.floor(h * 0.02), x + w + 4, y + Math.floor(h * 0.32), rgb('#5B3A7A'));
  for (let i = 0; i < 4; i++) {
    const cx = x + Math.floor(w * (0.14 + i * 0.24));
    fillRect(cx, y + Math.floor(h * 0.42), Math.floor(w * 0.09), Math.floor(h * 0.58), rgb('#FDF9EE'));
  }
  // Gavel resting on the steps.
  fillRect(x + Math.floor(w * 0.55), y + Math.floor(h * 0.82), Math.floor(w * 0.34), 6, rgb('#5B3A7A'));
  fillRect(x + Math.floor(w * 0.6), y + Math.floor(h * 0.66), Math.floor(w * 0.08), Math.floor(h * 0.18), rgb('#3A2A55'));
  thickLine(x + Math.floor(w * 0.6), y + Math.floor(h * 0.74), x + Math.floor(w * 0.88), y + Math.floor(h * 0.86), 4, rgb('#3A2A55'));
}

function drawShip(x: number, y: number, w: number, h: number): void {
  // Sea + hull + containers + a naval cutter alongside.
  vgrad(x, y + Math.floor(h * 0.55), w, Math.floor(h * 0.45), rgb('#2E6B7A'), rgb('#17424E'));
  for (let i = 0; i < 3; i++) {
    line(x + 6, y + Math.floor(h * (0.62 + i * 0.12)), x + w - 6, y + Math.floor(h * (0.62 + i * 0.12)), rgb('#7FB3C0'));
  }
  fillRect(x + Math.floor(w * 0.1), y + Math.floor(h * 0.42), Math.floor(w * 0.7), Math.floor(h * 0.22), rgb('#5A5348'));
  fillRect(x + Math.floor(w * 0.12), y + Math.floor(h * 0.22), Math.floor(w * 0.18), Math.floor(h * 0.2), rgb('#B3271E'));
  fillRect(x + Math.floor(w * 0.32), y + Math.floor(h * 0.22), Math.floor(w * 0.18), Math.floor(h * 0.2), rgb('#1D4E9E'));
  fillRect(x + Math.floor(w * 0.52), y + Math.floor(h * 0.22), Math.floor(w * 0.18), Math.floor(h * 0.2), rgb('#C9A227'));
  fillRect(x + Math.floor(w * 0.72), y + Math.floor(h * 0.3), Math.floor(w * 0.08), Math.floor(h * 0.12), rgb('#FDF9EE'));
  // Small patrol boat.
  triangle(x + Math.floor(w * 0.82), y + Math.floor(h * 0.6), x + Math.floor(w * 0.94), y + Math.floor(h * 0.6), x + Math.floor(w * 0.88), y + Math.floor(h * 0.72), rgb('#E8ECF2'));
  fillRect(x + Math.floor(w * 0.86), y + Math.floor(h * 0.5), 4, Math.floor(h * 0.12), rgb('#E8ECF2'));
}

function drawGlobe(cx: number, cy: number, r: number): void {
  circle(cx, cy, r, rgb('#1D4E9E'));
  ring(cx, cy, r, 2, rgb('#C9A227'));
  // Meridians and parallels.
  for (let i = -2; i <= 2; i++) {
    const off = (i * r) / 2.4;
    line(cx + Math.round(off), cy - r + 2, cx + Math.round(off), cy + r - 2, rgb('#7FB3C0'));
  }
  line(cx - r + 2, cy, cx + r - 2, cy, rgb('#7FB3C0'));
  // Land blobs.
  circle(cx - Math.floor(r * 0.35), cy - Math.floor(r * 0.3), Math.floor(r * 0.32), rgb('#3E7A4E'));
  circle(cx + Math.floor(r * 0.4), cy + Math.floor(r * 0.25), Math.floor(r * 0.28), rgb('#3E7A4E'));
  circle(cx + Math.floor(r * 0.15), cy - Math.floor(r * 0.45), Math.floor(r * 0.2), rgb('#3E7A4E'));
}

// ---------------------------------------------------------------------------
// Composition — the front page.
// ---------------------------------------------------------------------------

function masthead(): void {
  vgrad(0, 0, W, 118, rgb('#12233F'), rgb('#1E3A6E'));
  // Faint dotted world band across the masthead.
  const rnd = mulberry32(99);
  for (let i = 0; i < 260; i++) {
    const x = Math.floor(rnd() * W);
    const y = Math.floor(rnd() * 118);
    set(x, y, rgb('#2A4A7A'));
  }
  drawGlobe(64, 59, 38);
  drawGlobe(960, 59, 38);
  drawTextCentred('THE WORLD IN ONE DAY', 512, 16, 6, rgb('#FDF9EE'));
  drawTextCentred('SATURDAY, 28 NOVEMBER 2026', 512, 66, 3, GOLD);
  drawTextCentred("THE DAY'S WORLD NEWS - IN ONE PICTURE", 512, 94, 2, rgb('#B9C4D6'));
  fillRect(0, 118, W, 4, GOLD);
  fillRect(0, 124, W, 2, rgb('#8A7A3A'));
}

function leadStory(): void {
  const x = 16, y = 134, w = 604, h = 336;
  const top = panel(x, y, w, h, rgb('#B3271E'), 'AFGHANISTAN  \u2022  DISASTER');
  let cy = headlineBlock(x + 12, top + 6, w - 24, 'BLAST BESIDE SCHOOL KILLS 7 PUPILS', 5);
  cy = drawPara('EXPLOSIVES DEPOT EXPLODES IN KUNAR - ABOUT 100 HURT', x + 12, cy + 4, w - 24, 3, rgb('#7A2A20'), 3);
  // Illustration: mountains, school, explosion, smoke.
  const iy = cy + 8;
  const ih = 96;
  vgrad(x + 12, iy, w - 24, ih, rgb('#F6D9A8'), rgb('#E8B96A'));
  drawMountains(x + 12, iy + 20, w - 24, ih - 20, rgb('#8A7A5A'), rgb('#6B5B40'));
  drawSchool(x + 40, iy + 30, 150, 62, rgb('#EDE6D6'), rgb('#B3271E'));
  drawSmoke(x + 260, iy + 30, 16, rgb('#9A9A92'));
  drawExplosion(x + 430, iy + 52, 46);
  fillRect(x + 12, iy + ih - 20, 196, 18, rgb('#2E3A4A'));
  drawText('ASADABAD, KUNAR', x + 18, iy + ih - 18, 2, rgb('#FFFFFF'));
  rule(x + 12, iy + ih + 8, w - 24, rgb('#D8CDB2'));
  drawPara(
    'THE BLAST HIT A MIDDLE SCHOOL ON SATURDAY MORNING. OFFICIALS BLAME NEGLIGENCE.',
    x + 12, iy + ih + 16, w - 24, 2, MUTED, 3,
  );
}

function smallStory(
  x: number, y: number, w: number, h: number, accent: RGB, kicker: string,
  headline: string, caption: string, artH: number,
  art: (ax: number, ay: number, aw: number, ah: number) => void,
): void {
  const top = panel(x, y, w, h, accent, kicker);
  let cy = headlineBlock(x + 10, top + 5, w - 20, headline, 3);
  const ay = cy + 6;
  const ah = artH;
  art(x + 10, ay, w - 20, ah);
  drawPara(caption, x + 10, ay + ah + 7, w - 20, 2, MUTED, 3);
}

function bottomStrip(): void {
  const x = 16, y = 916, w = 992, h = 92;
  fillRect(x, y, w, h, rgb('#12233F'));
  fillRect(x, y, w, 3, GOLD);
  drawText('ALSO TODAY', x + 12, y + 12, 2, GOLD);
  drawPara(
    'SPAIN VOTES SUNDAY, RIGHT AHEAD \u2022 GERMANY PASSES EUR 556BN BUDGET \u2022 MARKETS REBOUND, S&P 500 +1.6% \u2022 RUSSELL ON QATAR POLE \u2022 BRENTFORD 4-0 MAN UTD',
    x + 12, y + 32, w - 24, 2, rgb('#FDF9EE'), 3,
  );
  drawText('SOURCES: AP \u2022 REUTERS \u2022 28 NOV 2026', x + 12, y + 70, 2, rgb('#8FA3C0'));
  drawText('THE WORLD IN ONE DAY', x + w - 12 - textWidth('THE WORLD IN ONE DAY', 2), y + 70, 2, rgb('#8FA3C0'));
}

function buildPoster(): void {
  // Paper.
  vgrad(0, 0, W, H, rgb('#F7F1E1'), rgb('#EFE6CF'));
  masthead();
  leadStory();

  // Right column: Taiwan, Victoria.
  smallStory(636, 134, 372, 164, rgb('#1D4E9E'), 'TAIWAN  \u2022  ELECTION',
    'TAIWAN VOTES AS CHINA SENDS JETS',
    '22 CITIES VOTE, AND A NUCLEAR VOTE. 33 JETS.',
    34,
    (ax, ay, aw, ah) => {
      vgrad(ax, ay, aw, ah, rgb('#DCE8F7'), rgb('#A9C2E8'));
      drawBallotBox(ax + 14, ay + 4, 74, ah - 8, rgb('#1D4E9E'));
      drawText('22 CITIES', ax + 108, ay + 2, 2, INK);
      drawText('33 JETS', ax + 108, ay + 18, 2, INK);
    });
  smallStory(636, 306, 372, 164, rgb('#1F6B3A'), 'AUSTRALIA  \u2022  ELECTION',
    'LABOR LOSES VICTORIA',
    'WILSON SET TO BE FIRST ELECTED WOMAN PREMIER.',
    34,
    (ax, ay, aw, ah) => {
      vgrad(ax, ay, aw, ah, rgb('#DDEEDD'), rgb('#A8CFA8'));
      drawParliament(ax + 14, ay + 2, 150, ah - 4, rgb('#EDE6D6'), rgb('#1F6B3A'));
      drawText('12 YEARS', ax + 184, ay + 2, 3, rgb('#1F6B3A'));
      drawText('OF LABOR ENDS', ax + 184, ay + 24, 2, INK);
    });

  // Middle row.
  smallStory(16, 486, 328, 214, rgb('#B4551D'), 'MYANMAR  \u2022  CONFLICT',
    'AIR STRIKE ON SCHOOL KILLS 30',
    'SCHOOL HIT IN MAGWAY. CHILDREN AMONG DEAD.',
    76,
    (ax, ay, aw, ah) => {
      vgrad(ax, ay, aw, ah, rgb('#F2D8C0'), rgb('#D9A06A'));
      drawSchool(ax + 16, ay + 10, 110, ah - 16, rgb('#EDE6D6'), rgb('#B4551D'));
      drawSmoke(ax + 180, ay + 12, 12, rgb('#8A7A5A'));
      drawExplosion(ax + 250, ay + 26, 22);
    });
  smallStory(360, 486, 304, 214, rgb('#3A5A78'), 'UKRAINE  \u2022  WAR',
    'RUSSIA CLAIMS 1,246 DOWNED',
    'KYIV OFFERS A BLACK SEA CEASEFIRE.',
    76,
    (ax, ay, aw, ah) => {
      vgrad(ax, ay, aw, ah, rgb('#1B2A3D'), rgb('#3A5A78'));
      drawDrones(ax, ay, aw, ah);
    });
  smallStory(680, 486, 328, 214, rgb('#8A6D1B'), 'SAUDI ARABIA  \u2022  MISSILE',
    'HOUTHI MISSILE AT RIYADH SHOT DOWN',
    'SAUDI DEFENCES DOWN THE CRUISE MISSILE.',
    76,
    (ax, ay, aw, ah) => {
      vgrad(ax, ay, aw, ah, rgb('#F6E3B8'), rgb('#E0B96A'));
      drawSkyline(ax, ay, aw, ah);
    });

  // Bottom row.
  smallStory(16, 716, 304, 184, rgb('#8E1F2F'), 'GAZA  \u2022  AID',
    'ISRAEL ADMITS MSF STRIKE',
    'TWO MSF GUARDS KILLED OUTSIDE A GAZA CLINIC.',
    48,
    (ax, ay, aw, ah) => {
      vgrad(ax, ay, aw, ah, rgb('#F2D8D8'), rgb('#D9A0A0'));
      drawClinic(ax + 20, ay + 4, 130, ah - 8);
    });
  smallStory(336, 716, 328, 184, rgb('#5B3A7A'), 'KENYA  \u2022  JUSTICE',
    'MACKENZIE GUILTY: 123 DEAD',
    'HE TOLD FOLLOWERS TO FAST TO DEATH IN SHAKAHOLA.',
    48,
    (ax, ay, aw, ah) => {
      vgrad(ax, ay, aw, ah, rgb('#E4D8F0'), rgb('#B89AD0'));
      drawCourthouse(ax + 16, ay + 4, 130, ah - 8);
      drawText('123', ax + 176, ay + 4, 4, rgb('#5B3A7A'));
      drawText('DEATHS', ax + 176, ay + 34, 2, INK);
    });
  smallStory(680, 716, 328, 184, rgb('#14555A'), 'GULF OF OMAN  \u2022  BLOCKADE',
    'US DISABLES SHIP IN IRAN BLOCKADE',
    'US FORCES STOP THE PACIFIC ARCHER.',
    48,
    (ax, ay, aw, ah) => {
      drawShip(ax, ay, aw, ah);
    });

  bottomStrip();
}

// ---------------------------------------------------------------------------
// Mottling — smooth value noise over the whole page, for print texture.
// Low-frequency (bilinear from a coarse grid), so it stays compressible,
// unlike per-pixel grain. Deterministic per pixel.
// ---------------------------------------------------------------------------

function mottle(cell: number, amp: number, seed: number): void {
  const gw = Math.ceil(W / cell) + 2;
  const gh = Math.ceil(H / cell) + 2;
  const rnd = mulberry32(seed);
  const grid = new Float64Array(gw * gh);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  for (let y = 0; y < H; y++) {
    const gy = y / cell;
    const y0 = Math.floor(gy), y1 = y0 + 1;
    const fy = smooth(gy - y0);
    for (let x = 0; x < W; x++) {
      const gx = x / cell;
      const x0 = Math.floor(gx), x1 = x0 + 1;
      const fx = smooth(gx - x0);
      const v00 = grid[y0 * gw + x0]!, v10 = grid[y0 * gw + x1]!;
      const v01 = grid[y1 * gw + x0]!, v11 = grid[y1 * gw + x1]!;
      const v = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
      const d = Math.round((v - 0.5) * 2 * amp);
      const i = (y * W + x) * 3;
      for (let c = 0; c < 3; c++) {
        const nv = px[i + c]! + d;
        px[i + c] = nv < 0 ? 0 : nv > 255 ? 255 : nv;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// PNG encoding (stdlib zlib; filter 0 scanlines).
// ---------------------------------------------------------------------------

const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  out.set(data, 8);
  const crc = crc32(Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** Filter one scanline with the given PNG filter type. */
function filterRow(row: Uint8Array, prev: Uint8Array | null, type: number): Uint8Array {
  const out = new Uint8Array(row.length);
  for (let i = 0; i < row.length; i++) {
    const left = i >= 3 ? row[i - 3]! : 0;
    const up = prev ? prev[i]! : 0;
    const upLeft = prev && i >= 3 ? prev[i - 3]! : 0;
    let pred = 0;
    if (type === 1) pred = left;
    else if (type === 2) pred = up;
    else if (type === 3) pred = Math.floor((left + up) / 2);
    else if (type === 4) pred = paeth(left, up, upLeft);
    out[i] = (row[i]! - pred) & 255;
  }
  return out;
}

function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  let prev: Uint8Array | null = null;
  for (let y = 0; y < H; y++) {
    const row = px.subarray(y * W * 3, (y + 1) * W * 3);
    // Pick the filter with the smallest sum of absolute signed bytes.
    let bestType = 0;
    let bestScore = Infinity;
    let best: Uint8Array = row;
    for (let t = 0; t <= 4; t++) {
      const f = t === 0 ? row : filterRow(row, prev, t);
      let score = 0;
      for (let i = 0; i < f.length; i++) {
        const v = f[i]!;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) { bestScore = score; bestType = t; best = f; }
    }
    const off = y * (1 + W * 3);
    raw[off] = bestType;
    raw.set(best, off + 1);
    prev = row;
  }
  const idat = deflateSync(raw, { level: 9 });
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))]);
}

// ---------------------------------------------------------------------------
// Main.
// ---------------------------------------------------------------------------

buildPoster();
mottle(28, 12, 1234);
mottle(9, 5, 777);

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
const png = encodePNG();
writeFileSync(join(outDir, 'entry.png'), png);
console.log(`entry.png: ${png.length} bytes, ${W}x${H} pixels`);
if (png.length > 1048576) console.error('OVER 1 MiB cap!');
if (png.length < 300000) console.error('NOTE: under the 300 KB richness target');
