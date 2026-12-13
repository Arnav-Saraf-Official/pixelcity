// One-off: draw the surface power art through a recording canvas, then save a PNG.
import { writeFileSync } from 'node:fs';
import { encodePng } from '../scripts/png.mjs';
import { run } from './harness.mjs';

const W = 126, H = 108, S = 12;
const img = {width: W * S, height: H * S, data: Buffer.alloc(W * S * H * S * 4)};
for (let i = 0; i < W * S * H * S; i++) {
  img.data[i * 4] = 111; img.data[i * 4 + 1] = 168; img.data[i * 4 + 2] = 90; img.data[i * 4 + 3] = 255;
}
const set = (x, y, hex) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const n = parseInt(hex.slice(1, 7), 16);
  for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) {
    const o = ((y * S + dy) * W * S + x * S + dx) * 4;
    img.data[o] = n >> 16 & 255; img.data[o + 1] = n >> 8 & 255; img.data[o + 2] = n & 255;
  }
};
const ops = run(`(() => {
  const out = [];
  const f = { fillStyle: '#000', fillRect(x, y, w, h) { out.push([this.fillStyle, x, y, w, h]); } };
  poleOn[2 * MW + 2] = 1;
  poleOn[2 * MW + 10] = 1;
  addTower(8 * MW + 6);
  drawPowerSurface(f, 0, 0, 13, 11);
  return JSON.stringify(out);
})()`);
for (const [color, x, y, w, h] of JSON.parse(ops)) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) set(xx, yy, color);
}
writeFileSync('/tmp/powerart.png', encodePng(img));
console.log('wrote /tmp/powerart.png', ops.length, 'rects');
