// One-off: contact sheet of the six power-plant sprites, scaled up 8x.
import { readFileSync, writeFileSync } from 'node:fs';
import { encodePng } from '../scripts/png.mjs';

const src = readFileSync('textures/buildings.texture', 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/,(\s*[}\]])/g, '$1');
const tex = JSON.parse(src);
const names = (process.env.ONLY ? process.env.ONLY.split(',') : ['nuclearPlant', 'hydroPlant', 'coalPlant', 'gasPlant', 'solarPlant', 'woodPlant']);
const S = +(process.env.SCALE || 8), PAD = 6;

function pixels(name) {
  const spr = tex.textures[name];
  const [w, h] = spr.size;
  const design = spr.designs[spr.default || Object.keys(spr.designs)[0]];
  const px = Array.from({length: h}, () => Array(w).fill(null));
  design.rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      const i = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!#$%&\'()*+,-/:;<=>?@[]^_`{|}~'.indexOf(ch);
      const colour = design.palette[i];
      if (colour === 'transparent' || colour === undefined) return;
      if (typeof colour !== 'string' || !colour.startsWith('#')) return;
      const n = parseInt(colour.slice(1, 7), 16);
      px[y][x] = [n >> 16 & 255, n >> 8 & 255, n & 255];
    });
  });
  return {w, h, px};
}

const sprites = names.map(pixels);
const cellW = Math.max(...sprites.map(s => s.w)) * S + PAD;
const cellH = Math.max(...sprites.map(s => s.h)) * S + PAD;
const cols = +(process.env.COLS || 3), rows = Math.ceil(sprites.length / cols);
const W = cols * cellW, H = rows * cellH;
const buf = Buffer.alloc(W * H * 4);
for (let i = 0; i < W * H; i++) {
  buf[i * 4] = 24; buf[i * 4 + 1] = 28; buf[i * 4 + 2] = 36; buf[i * 4 + 3] = 255;
}
sprites.forEach((s, k) => {
  const ox = (k % cols) * cellW + PAD / 2, oy = Math.floor(k / cols) * cellH + PAD / 2;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const c = s.px[y][x];
    if (!c) continue;
    for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) {
      const o = ((oy + y * S + dy) * W + ox + x * S + dx) * 4;
      buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; buf[o + 3] = 255;
    }
  }
});
writeFileSync(process.env.OUT || '/tmp/plants.png', encodePng({width: W, height: H, data: buf}));
console.log('wrote', process.env.OUT || '/tmp/plants.png', W, H);
