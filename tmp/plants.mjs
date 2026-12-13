// One-off: rebuild the six power-plant sprites in textures/buildings.texture.
// Rows are painted programmatically so every row is exactly the sprite width.
import { readFileSync, writeFileSync } from 'node:fs';

const ALPHA = '0123456789abcdefghijklmnopqrstuvwxyz';

function painter(w, h) {
  const g = Array.from({length: h}, () => Array(w).fill('.'));
  const api = {
    g,
    set(x, y, c) { if (x >= 0 && y >= 0 && x < w && y < h) g[y][x] = c; },
    rect(x, y, ww, hh, c) { for (let yy = y; yy < y + hh; yy++) for (let xx = x; xx < x + ww; xx++) api.set(xx, yy, c); },
    hline(x, y, ww, c) { api.rect(x, y, ww, 1, c); },
    vline(x, y, hh, c) { api.rect(x, y, 1, hh, c); },
    ellipse(cx, cy, rx, ry, c) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x - cx) / (rx + 0.35), dy = (y - cy) / (ry + 0.35);
          if (dx * dx + dy * dy <= 1) api.set(x, y, c);
        }
      }
    },
  };
  return api;
}

function emit(w, h, colors, paint) {
  const p = painter(w, h);
  paint(p);
  const palette = ['transparent'];
  const index = new Map();
  const rows = p.g.map(row => row.map(c => {
    if (c === '.') return '.';
    if (!index.has(c)) {
      if (!colors[c]) throw new Error('no colour for ' + c);
      index.set(c, palette.length);
      palette.push(colors[c]);
    }
    const i = index.get(c);
    if (i >= ALPHA.length) throw new Error('palette overflow');
    return ALPHA[i];
  }).join(''));
  for (const row of rows) if (row.length !== w) throw new Error('bad width ' + row.length);
  return {palette, rows};
}

// ---- the plants -------------------------------------------------------
const GRASS = '#6fa85a', GRASS_D = '#588a48';

// Wood plant: a log yard with a timber shed, stacks of logs and a thin plume.
const wood = emit(27, 18, {
  g: GRASS, gd: GRASS_D, d: '#3a3a3a', w: '#a4794a', wd: '#7a5a3a', wl: '#c8a878',
  r: '#b4553f', rd: '#8a3c2c', l: '#a87a4a', le: '#d8b07a', led: '#8a6236', s: '#cfd3d8', cg: '#6b6b62',
}, p => {
  p.rect(0, 0, 27, 18, 'g');
  for (let y = 0; y < 18; y++) for (let x = 0; x < 27; x++) if ((x * 7 + y * 5) % 11 === 0) p.set(x, y, 'gd');
  // yard
  p.rect(1, 11, 25, 6, 'd');
  p.rect(2, 12, 23, 4, 'cg');
  // shed
  p.rect(1, 3, 14, 8, 'wd');
  p.rect(1, 2, 14, 2, 'r');
  p.rect(1, 4, 14, 1, 'rd');
  p.rect(3, 5, 10, 5, 'wl');
  p.rect(7, 7, 3, 3, 'w');       // door
  p.set(5, 6, 'd'); p.set(6, 6, 'd'); p.set(11, 6, 'd');
  // chimney
  p.rect(12, 0, 2, 3, 'wd');
  p.set(12, 0, 's'); p.set(13, 0, 's');
  // bunker on the right
  p.rect(17, 5, 9, 6, 'w');
  p.rect(17, 4, 9, 1, 'r');
  p.rect(19, 7, 5, 3, 'wd');
  p.rect(20, 8, 3, 1, 'd');
  // log stacks
  for (let k = 0; k < 3; k++) {
    p.ellipse(4 + k * 5, 14, 2, 1, 'l');
    p.set(3 + k * 5, 14, 'le'); p.set(6 + k * 5, 14, 'le');
    p.set(4 + k * 5, 14, 'led');
    p.ellipse(4 + k * 5, 16, 2, 1, 'l');
    p.set(4 + k * 5, 16, 'led');
  }
});

// Coal plant: boiler house, coal heap, two stacks with smoke and an amber glow.
const coal = emit(27, 18, {
  g: GRASS, gd: GRASS_D, d: '#2e2e2e', st: '#8a8a86', sd: '#5a5d64', sl: '#b8b5aa',
  w: '#ffd27a', win: '#e8a33a', k: '#2b2b2b', kl: '#3d3d3d', s: '#cfd4da', sd2: '#6c7078', yk: '#4a4a44',
}, p => {
  p.rect(0, 0, 27, 18, 'g');
  for (let y = 0; y < 18; y++) for (let x = 0; x < 27; x++) if ((x * 5 + y * 9) % 13 === 0) p.set(x, y, 'gd');
  // boiler house
  p.rect(1, 3, 15, 9, 'st');
  p.rect(1, 2, 15, 1, 'sd');
  p.rect(2, 4, 13, 1, 'sl');
  p.rect(3, 6, 2, 2, 'win'); p.rect(8, 6, 2, 2, 'win'); p.rect(13, 6, 2, 2, 'win');
  p.rect(3, 9, 11, 2, 'sd');
  p.rect(4, 9, 2, 1, 'w'); p.rect(9, 9, 2, 1, 'w');
  // roof vents
  p.rect(4, 1, 2, 2, 'sd'); p.rect(10, 1, 2, 2, 'sd');
  // stacks: banded concrete with a dark cap, venting smoke
  for (const sx of [18, 22]) {
    const top = sx === 18 ? 3 : 5;
    p.rect(sx, top, 3, 19 - top, 'st');
    p.rect(sx, top, 1, 19 - top, 'sl');
    p.rect(sx + 2, top, 1, 19 - top, 'sd2');
    p.rect(sx - 1, top, 5, 1, 'sd2');
    p.set(sx + 1, top, 'sd');
  }
  p.ellipse(19, 1.6, 2.4, 1.2, 's');
  p.ellipse(23, 3.6, 1.9, 1, 's');
  // coal heap
  p.ellipse(10, 15, 7, 2.2, 'k');
  p.ellipse(7, 14, 3, 1.4, 'kl');
  p.rect(0, 16, 27, 2, 'yk');
});

// Gas plant: two pale storage spheres, pipes, a control room and a flare.
const gas = emit(27, 18, {
  g: GRASS, gd: GRASS_D, p: '#d8dde2', pd: '#aab4bc', pdd: '#8a9aa8', d: '#2b3a4e',
  win: '#a9d2ee', c: '#eef2f5', f: '#ffb03a', fd: '#ff6a1e', pipe: '#9aa4ae', yg: '#8a8a80', ygl: '#a4a49a', e: '#5a6470',
}, p => {
  p.rect(0, 0, 27, 18, 'g');
  for (let y = 0; y < 18; y++) for (let x = 0; x < 27; x++) if ((x * 11 + y * 3) % 12 === 0) p.set(x, y, 'gd');
  p.rect(0, 14, 27, 4, 'yg');
  p.rect(0, 14, 27, 1, 'ygl');
  // spheres, outlined so they read as steel tanks
  p.ellipse(6, 10, 4.9, 4.9, 'e');
  p.ellipse(6, 10, 4.2, 4.2, 'p');
  p.hline(2, 10, 9, 'pd');
  p.ellipse(6, 10, 4.2, 4.2, 'p');
  for (let x = 3; x <= 9; x++) p.set(x, 13, 'pd');
  p.ellipse(8, 8, 1.4, 1.4, 'c');
  p.ellipse(15, 11, 3.9, 3.9, 'e');
  p.ellipse(15, 11, 3.2, 3.2, 'p');
  p.hline(12, 11, 7, 'pd');
  p.ellipse(17, 9, 1, 1, 'c');
  for (let x = 13; x <= 17; x++) p.set(x, 13, 'pd');
  // support legs
  p.rect(4, 13, 1, 2, 'pdd'); p.rect(8, 13, 1, 2, 'pdd');
  p.rect(14, 13, 1, 2, 'pdd'); p.rect(16, 13, 1, 2, 'pdd');
  // pipes
  p.hline(10, 12, 5, 'pipe'); p.hline(9, 14, 8, 'pipe');
  // control room
  p.rect(19, 8, 7, 6, 'p');
  p.rect(19, 8, 7, 1, 'pd');
  p.rect(20, 10, 2, 1, 'win'); p.rect(23, 10, 2, 1, 'win');
  p.rect(21, 12, 3, 2, 'd');
  // flare stack
  p.rect(24, 2, 1, 6, 'pipe');
  p.rect(25, 1, 1, 7, 'pdd');
  p.set(24, 1, 'f'); p.set(25, 0, 'fd'); p.set(23, 1, 'f');
});

// Hydro dam: a concrete wall with gates, a spillway and water below.
const hydro = emit(27, 27, {
  g: GRASS, gd: GRASS_D, c: '#c8c8c4', cd: '#9a9a96', cl: '#e0e0dc', d: '#2b3a4e',
  w: '#3f82c8', wl: '#8fc0e8', wd: '#2a5c94', y: '#e0b030', wa: '#5aa0d8',
}, p => {
  p.rect(0, 0, 27, 27, 'g');
  for (let y = 0; y < 27; y++) for (let x = 0; x < 27; x++) if ((x * 3 + y * 7) % 12 === 0) p.set(x, y, 'gd');
  // reservoir behind the wall
  p.rect(1, 1, 25, 4, 'w');
  for (let x = 2; x < 26; x += 3) p.set(x, 2, 'wl');
  // wall
  p.rect(1, 5, 25, 2, 'cl');
  p.rect(1, 7, 25, 8, 'c');
  p.rect(1, 7, 25, 1, 'cl');
  // buttresses
  for (let x = 3; x < 26; x += 5) { p.rect(x, 8, 1, 6, 'cd'); p.rect(x + 2, 8, 1, 6, 'cd'); }
  // gates
  p.rect(5, 9, 4, 5, 'cd'); p.rect(6, 10, 2, 3, 'y');
  p.rect(13, 9, 4, 5, 'cd'); p.rect(14, 10, 2, 3, 'y');
  p.rect(20, 9, 4, 5, 'cd'); p.rect(21, 10, 2, 3, 'y');
  // spillway foam and the river below
  p.rect(2, 15, 23, 2, 'wl');
  p.rect(0, 17, 27, 10, 'w');
  for (let y = 18; y < 27; y++) for (let x = 0; x < 27; x++) if ((x + y * 3) % 7 === 0) p.set(x, y, 'wa');
  p.hline(3, 16, 21, 'cl');
  // rail along the crest
  for (let x = 2; x < 26; x += 3) p.set(x, 4, 'cl');
});

// Solar farm: rows of blue panels with frames, an inverter box and a service road.
const solar = emit(27, 18, {
  g: GRASS, gd: GRASS_D, f: '#b8c0c8', p: '#26456f', pl: '#4d7ea8',
  d: '#2b3a4e', c: '#c8ccd2', y: '#e0b030', rd: '#8a8a80', rdd: '#6f6f66',
}, p => {
  p.rect(0, 0, 27, 18, 'g');
  for (let y = 0; y < 18; y++) for (let x = 0; x < 27; x++) if ((x * 7 + y * 5) % 10 === 0) p.set(x, y, 'gd');
  const panel = (x, y) => {
    p.rect(x, y, 5, 3, 'f');
    p.rect(x + 1, y + 1, 3, 1, 'p');
    p.rect(x + 1, y + 2, 3, 1, 'pl');
    p.set(x + 3, y + 1, 'p');
    p.set(x + 2, y + 3, 'd');
  };
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) panel(1 + col * 5, 2 + row * 4);
  }
  // inverter / transformer box
  p.rect(23, 1, 3, 3, 'c');
  p.rect(23, 1, 3, 1, 'f');
  p.set(24, 2, 'y');
  // access track
  p.hline(0, 16, 27, 'rd');
  p.hline(0, 17, 27, 'rdd');
});

// Nuclear plant: one great cooling tower venting steam, a containment dome and a
// turbine hall, with a chimney and a hazard-striped fence. This is the
// high-output plant, so it gets the most detail of the six.
const nuclear = emit(27, 27, {
  g: GRASS, gd: GRASS_D, d: '#23262c', w: '#e2e6ea', ws: '#b6bec7', wd: '#7d858f',
  st: '#eef3f9', stl: '#ffffff', dome: '#cfd5dc', domed: '#9aa2ad', domel: '#eef1f4',
  c: '#b4b8be', cd: '#7e848d', cl: '#d3d7dc', win: '#4d7ea8', winl: '#8fc0e8',
  y: '#e0b030', r: '#c0392b', k: '#3a3d44',
}, p => {
  for (let y = 0; y < 27; y++) for (let x = 0; x < 27; x++) p.set(x, y, (x * 5 + y * 7) % 13 === 0 ? 'gd' : 'g');

  // One big hyperbolic cooling tower: a tight throat and a wide skirt.
  const cx = 7, top = 9;
  const radii = [2.6, 2.6, 2.4, 2.2, 2.1, 2.1, 2.2, 2.4, 2.7, 3.0, 3.4, 3.8, 4.2, 4.6];
  radii.forEach((r, i) => {
    const y = top + i, ri = Math.round(r);
    for (let x = cx - ri; x <= cx + ri; x++) {
      const edge = x === cx - ri || x === cx + ri;
      p.set(x, y, edge ? 'wd' : x > cx ? 'ws' : 'w');
    }
  });
  for (let x = cx - 3; x <= cx + 3; x++) p.set(x, top, 'd');
  for (let x = cx - 5; x <= cx + 5; x++) p.set(x, top + radii.length - 1, 'd');
  for (let i = 2; i < radii.length - 2; i += 2) p.set(cx - 1, top + i, 'wd');

  // Steam above the throat, drifting up and left.
  p.ellipse(7, 7, 4, 1.8, 'st');
  p.ellipse(5, 4.6, 2.8, 1.5, 'stl');
  p.ellipse(8.5, 2.6, 2, 1.1, 'stl');

  // Containment dome on a squat cylinder.
  p.rect(16, 13, 9, 3, 'c');
  for (let x = 17; x < 25; x += 2) p.set(x, 14, 'cd');
  p.ellipse(20.5, 12, 4.4, 3.4, 'dome');
  p.ellipse(20.5, 13, 3.4, 2.2, 'domed');
  p.ellipse(19, 11, 2.2, 1.4, 'domel');
  for (let x = 15; x <= 26; x++) p.set(x, 15, 'd');
  p.set(20, 8, 'd'); p.set(21, 9, 'd'); p.set(22, 8, 'd');

  // Chimney with a dark cap and a thin wisp.
  p.rect(24, 5, 2, 7, 'c');
  p.rect(24, 5, 1, 7, 'cl');
  p.rect(23, 5, 4, 1, 'd');
  p.ellipse(24.5, 3.6, 1.8, 0.9, 'st');

  // Turbine hall along the front, lit windows facing the street.
  p.rect(14, 17, 12, 5, 'c');
  p.rect(14, 16, 12, 1, 'cl');
  p.rect(14, 21, 12, 1, 'cd');
  for (let x = 15; x < 25; x += 2) { p.set(x, 18, 'win'); p.set(x, 19, 'winl'); }
  p.rect(17, 20, 3, 2, 'cd');
  p.set(26, 17, 'r');

  // Switchyard, transformer drums, a small outbuilding and the fence.
  p.rect(0, 22, 27, 4, 'cd');
  p.rect(1, 22, 25, 2, 'c');
  for (const x of [2, 7, 21]) { p.rect(x, 23, 2, 2, 'cl'); p.set(x, 22, 'y'); p.set(x + 1, 22, 'y'); }
  p.rect(2, 19, 3, 3, 'c'); p.rect(2, 19, 3, 1, 'cd');
  for (let x = 0; x < 27; x++) p.set(x, 26, x % 2 ? 'y' : 'd');
});

// ---- splice them into the texture file --------------------------------
const PATH = 'textures/buildings.texture';
let src = readFileSync(PATH, 'utf8');

function replaceSprite(text, name, sprite) {
  const start = text.indexOf(`    "${name}": {`);
  if (start < 0) throw new Error('no sprite ' + name);
  const end = text.indexOf('\n    "', start + 5);
  const block = text.slice(start, end < 0 ? text.length : end);
  const size = /"size":\s*\[(\d+),\s*(\d+)\]/.exec(block);
  if (!size) throw new Error('no size for ' + name);
  const w = +size[1], h = +size[2];
  if (sprite.rows.length !== h) throw new Error(`${name}: expected ${h} rows, got ${sprite.rows.length}`);
  const marks = /"marks":\s*(\{[\s\S]*?\})/.exec(block);
  const palette = sprite.palette.map(c => JSON.stringify(c)).join(',');
  const rows = sprite.rows.map(r => JSON.stringify(r)).join(',');
  const fresh = `    "${name}": {
      "size": [${w},${h}],
      "params": {"seed":0,"wet":null},
      "default": "base",
      "designs": {
        "base": {
          "palette": [${palette}],
          "rows": [${rows}]
        }
      },
      "marks": ${marks ? marks[1] : '{}'}
    },
`;
  return text.slice(0, start) + fresh + (end < 0 ? '' : text.slice(end + 1));
}

for (const [name, sprite] of Object.entries({woodPlant: wood, coalPlant: coal, gasPlant: gas, hydroPlant: hydro, solarPlant: solar, nuclearPlant: nuclear})) {
  src = replaceSprite(src, name, sprite);
}
writeFileSync(PATH, src);
console.log('rewrote', Object.keys({woodPlant: 1, coalPlant: 1, gasPlant: 1, hydroPlant: 1, solarPlant: 1, nuclearPlant: 1}).join(', '));
