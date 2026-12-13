'use strict';
// =====================================================================
// Evolution mode: a city that grows itself
//
// The player still builds. Once the city owns enough industry - factories and
// the job sites that produce materials - and its warehouses hold enough stock,
// it starts extending its own street grid outward, one band of blocks at a time,
// following the same rules a generated city follows: services in easy reach,
// jobs close to homes, and power wired in as the new blocks appear.
// =====================================================================
const EVOLUTION = {
  factories: 4,          // factories, terminals, yards, ports and depots
  producers: 8,          // farms, quarries, mines, logging camps, rigs, fisheries
  warehouseGoods: 900,   // units of material sitting in warehouses
  stepMin: 180,          // at most one new band of blocks every three city hours
  maxBands: 26,          // how far a city may spread from its first outline
  maxSites: 9,           // towns plus the neighbourhoods that grow beside them
  maxBuildings: 6000,    // stop before a save gets unreasonably large
};
const EVOLUTION_FACTORY = new Set(['factory', 'warehouse', 'distribution', 'railyard', 'port', 'seafoodPlant', 'researchLab']);
const EVOLUTION_PRODUCER = new Set(['farm', 'orchard', 'greenhouse', 'quarry', 'mine', 'loggingCamp', 'fishery', 'oilRig', 'gasWell', 'seafoodPlant']);
// Block recipes, cycled as the city grows: homes next to shops and workplaces,
// a park or a school every few blocks, so a new band is a neighbourhood rather
// than a warehouse park.
const EVOLUTION_BLOCKS = [
  ['house', 'house', 'apartment', 'shop', 'house', 'parking', 'apartment', 'house'],
  ['apartment', 'tower', 'shop', 'office', 'apartment', 'park', 'house', 'market'],
  ['office', 'hq', 'shop', 'apartment', 'mall', 'parking', 'office', 'apartment'],
  ['house', 'park', 'house', 'shop', 'apartment', 'school', 'house', 'parking'],
];
let evolutionClock = 0;       // game minute of the last expansion
let evolutionBands = 0;       // bands grown so far
let evolutionTurn = 0;        // which direction the next band tries first
let evolutionAnnounced = false;

function resetEvolution() {
  evolutionClock = 0; evolutionBands = 0; evolutionTurn = 0; evolutionAnnounced = false;
}
function evolutionActive() { return !!worldSettings.evolution; }
function evolutionCounts() {
  let factories = 0, producers = 0, stocked = 0, warehouses = 0;
  for (const b of buildings.values()) {
    if (!operates(b)) continue;
    if (EVOLUTION_FACTORY.has(b.type)) factories++;
    if (EVOLUTION_PRODUCER.has(b.type)) producers++;
    if (b.type === 'warehouse') { warehouses++; stocked += warehouseTotal(b); }
  }
  return {factories, producers, stocked: Math.floor(stocked), warehouses};
}
// What the city still needs before it can start growing, in plain words.
function evolutionNeeds(c = evolutionCounts()) {
  const need = [];
  if (c.factories < EVOLUTION.factories) need.push(`${EVOLUTION.factories - c.factories} more industrial site${EVOLUTION.factories - c.factories === 1 ? '' : 's'}`);
  if (c.producers < EVOLUTION.producers) need.push(`${EVOLUTION.producers - c.producers} more material producer${EVOLUTION.producers - c.producers === 1 ? '' : 's'}`);
  if (c.stocked < EVOLUTION.warehouseGoods) need.push(`${EVOLUTION.warehouseGoods - c.stocked} more units in warehouses`);
  return need;
}
function evolutionReady(c = evolutionCounts()) { return evolutionNeeds(c).length === 0; }
function evolutionProgress() {
  const c = evolutionCounts();
  return Math.min(1, Math.min(c.factories / EVOLUTION.factories, c.producers / EVOLUTION.producers, c.stocked / EVOLUTION.warehouseGoods));
}
// Called once a city minute. The check is cheap and only does work when the
// city is ready and the last band is old enough.
function evolutionTick() {
  if (!evolutionActive()) return;
  if (gameMin - evolutionClock < EVOLUTION.stepMin) return;
  if (buildings.size >= EVOLUTION.maxBuildings) return;
  if (evolutionBands >= EVOLUTION.maxBands) return;
  if (!evolutionReady()) return;
  if (!evolutionAnnounced) { evolutionAnnounced = true; if (typeof toast === 'function') toast('Industry and stock are in place. Your city is starting to grow.'); }
  if (!growCity()) return;
  evolutionClock = gameMin;
  evolutionBands++;
}

// ---- growing one band -------------------------------------------------
function roadLineClear(x0, y0, x1, y1) {
  const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
  let x = x0, y = y0;
  for (let guard = 0; guard < MW + MH; guard++) {
    if (!inb(x, y)) return false;
    const i = y * MW + x;
    if (water[i] || bldAt[i] || trackOn[i] || platform[i]) return false;
    if (x === x1 && y === y1) return true;
    x += dx; y += dy;
  }
  return false;
}
// A street line is only laid across open ground that has no water and no
// building on it: nothing is ever paved over.
// Streets may cross existing streets; they may never cross water, a building, a
// freight track or a made island.
function columnFree(x, y0, y1) {
  for (let y = Math.max(0, y0); y <= Math.min(MH - 1, y1); y++) {
    const i = y * MW + x;
    if (water[i] || bldAt[i] || trackOn[i] || platform[i]) return false;
  }
  return true;
}
function rowFree(y, x0, x1) {
  for (let x = Math.max(0, x0); x <= Math.min(MW - 1, x1); x++) {
    const i = y * MW + x;
    if (water[i] || bldAt[i] || trackOn[i] || platform[i]) return false;
  }
  return true;
}
function fillBlocks(x0, y0, x1, y1, seed) {
  if (x1 <= x0 || y1 <= y0) return 0;
  const rng = mulberry((seed ^ worldSeed) >>> 0);
  const before = buildings.size;
  fillArea(x0, y0, x1, y1, EVOLUTION_BLOCKS[seed % EVOLUTION_BLOCKS.length], rng);
  return buildings.size - before;
}
// The street grid of a town rectangle, with one new column (east/west) or row
// (north/south) added, and the blocks between them filled in.
function tryBand(site, dir, seed) {
  const xs = site.xs, ys = site.ys;
  if (!xs || !ys || xs.length < 2 || ys.length < 2) return null;
  const stepX = Math.max(8, xs[xs.length - 1] - xs[xs.length - 2]);
  const stepY = Math.max(8, ys[ys.length - 1] - ys[ys.length - 2]);
  const x0 = xs[0], x1 = xs[xs.length - 1], y0 = ys[0], y1 = ys[ys.length - 1];
  const east = dir === 'east', west = dir === 'west';

  if (east || west) {
    // The next column starts one grid step out. If that plot is already in use
    // (an airport apron, a freight yard, a depot), step out again until there is
    // a clear line to build the new street on.
    let nx = -1;
    for (let k = 1; k <= 3 && nx < 0; k++) {
      const cand = east ? x1 + stepX * k : x0 - stepX * k;
      if (cand < 4 || cand > MW - 5) break;
      if (columnFree(cand, y0, y1)) nx = cand;
    }
    if (nx < 0) return null;
    const base = east ? x1 : x0;
    const usable = ys.filter(y => roadLineClear(base, y, nx, y));
    if (usable.length < 2) return null;
    for (const y of usable) lineRoadLand(base, y, nx, y, 1);
    lineRoadLand(nx, y0, nx, y1, 1);
    const bx0 = east ? x1 + 1 : nx + 1, bx1 = east ? nx - 1 : x0 - 1;
    let added = 0;
    for (let k = 0; k < ys.length - 1; k++) added += fillBlocks(bx0, ys[k] + 1, bx1, ys[k + 1] - 1, seed + k);
    const markX = Math.min(bx0, nx) - 1, markW = Math.max(bx1, nx) + 1 - markX + 1;
    const mark = {x: markX, y: y0 - 1, w: markW, h: y1 - y0 + 2, added};
    if (east) { xs.push(nx); site.w = nx + 2 - site.x; }
    else { xs.unshift(nx); site.x = nx - 2; site.w = x1 + 2 - site.x; }
    return mark;
  }

  let ny = -1;
  for (let k = 1; k <= 3 && ny < 0; k++) {
    const cand = dir === 'south' ? y1 + stepY * k : y0 - stepY * k;
    if (cand < 4 || cand > MH - 5) break;
    if (rowFree(cand, x0, x1)) ny = cand;
  }
  if (ny < 0) return null;
  const baseY = dir === 'south' ? y1 : y0;
  const usable = xs.filter(x => roadLineClear(x, baseY, x, ny));
  if (usable.length < 2) return null;
  for (const x of usable) lineRoadLand(x, baseY, x, ny, 1);
  lineRoadLand(x0, ny, x1, ny, 1);
  const by0 = dir === 'south' ? y1 + 1 : ny + 1, by1 = dir === 'south' ? ny - 1 : y0 - 1;
  let added = 0;
  for (let k = 0; k < xs.length - 1; k++) added += fillBlocks(xs[k] + 1, by0, xs[k + 1] - 1, by1, seed + k);
  const markY = Math.min(by0, ny) - 1, markH = Math.max(by1, ny) + 1 - markY + 1;
  const mark = {x: x0 - 1, y: markY, w: x1 - x0 + 2, h: markH, added};
  if (dir === 'south') { ys.push(ny); site.h = ny + 2 - site.y; }
  else { ys.unshift(ny); site.y = ny - 2; site.h = y1 + 2 - site.y; }
  return mark;
}

// On open land there is no town yet, so the first growth is planned around the
// industry the player has actually built.
function industryBounds() {
  let minX = MW, minY = MH, maxX = 0, maxY = 0, n = 0;
  for (const b of buildings.values()) {
    if (!EVOLUTION_FACTORY.has(b.type) && !EVOLUTION_PRODUCER.has(b.type)) continue;
    n++;
    minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x + b.w);
    minY = Math.min(minY, b.y); maxY = Math.max(maxY, b.y + b.h);
  }
  if (n < 2) return null;
  return {x: minX, y: minY, w: maxX - minX, h: maxY - minY};
}
function seedGrowthSite() {
  const bounds = industryBounds();
  if (!bounds) return false;
  const x = clamp(Math.round(bounds.x) - 6, 4, MW - 40);
  const y = clamp(Math.round(bounds.y) - 6, 4, MH - 34);
  const w = clamp(bounds.w + 14, 34, 70), h = clamp(bounds.h + 14, 26, 50);
  const site = {x, y, w, h, main: false};
  const xs = [], ys = [];
  for (let xx = x + 2; xx <= x + w - 4; xx += 13) if (roadLineClear(xx, y + 1, xx, y + h - 2)) xs.push(xx);
  for (let yy = y + 2; yy <= y + h - 4; yy += 12) if (roadLineClear(x + 1, yy, x + w - 2, yy)) ys.push(yy);
  if (xs.length < 2 || ys.length < 2) return false;
  for (const yy of ys) lineRoadLand(xs[0], yy, xs[xs.length - 1], yy, 1);
  for (const xx of xs) lineRoadLand(xx, ys[0], xx, ys[ys.length - 1], 1);
  site.xs = xs; site.ys = ys;
  citySites.push(site);
  return true;
}

// A town that is boxed in by its airport, its freight yards or the sea founds a
// new neighbourhood on the nearest free land and links it to the nearest street.
function dryPlot(x, y, w, h) {
  if (x < 4 || y < 4 || x + w > MW - 4 || y + h > MH - 4) return false;
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    const i = yy * MW + xx;
    // existing streets are welcome: the new grid simply joins them
    if (water[i] || bldAt[i] || trackOn[i] || platform[i]) return false;
  }
  return true;
}
function growSuburb(site, seed) {
  const cx = site.x + site.w / 2, cy = site.y + site.h / 2;
  for (let r = 24; r <= 130; r += 5) {
    for (let a = 0; a < 40; a++) {
      const ang = a / 40 * Math.PI * 2 + r * 0.09;
      const w = r < 55 ? 30 : 36, h = 22;
      const x = Math.round(cx + Math.cos(ang) * r) - (w >> 1);
      const y = Math.round(cy + Math.sin(ang) * r) - (h >> 1);
      if (!dryPlot(x, y, w, h)) continue;
      const near = nearestRoadRect(x - 16, y - 16, x + w + 16, y + h + 16);
      if (near < 0) continue;
      const rx = near % MW, ry = (near / MW) | 0;
      // The lane may run along the edge of the plot (that is where it joins the
      // grid) but never through the blocks it is about to fill.
      const inFoot = (xx, yy) => xx > x && xx < x + w - 1 && yy > y && yy < y + h - 1;
      // Approach from the corner nearest the road, so the lane never crosses the
      // new neighbourhood it is serving.
      const tx = Math.abs(rx - x) <= Math.abs(rx - (x + w - 1)) ? x : x + w - 1;
      const ty = Math.abs(ry - y) <= Math.abs(ry - (y + h - 1)) ? y : y + h - 1;
      const route = spurTiles(rx, ry, tx, ty, inFoot);
      if (!route) continue;
      const xs = [], ys = [];
      for (let xx = x + 3; xx <= x + w - 4; xx += 12) if (columnFree(xx, y + 1, y + h - 2)) xs.push(xx);
      for (let yy = y + 3; yy <= y + h - 4; yy += 11) if (rowFree(yy, x + 1, x + w - 2)) ys.push(yy);
      if (xs.length < 2 || ys.length < 2) continue;
      for (const [sx, sy] of route) {
        const i = sy * MW + sx;
        if (tile[i] || water[i] || bldAt[i]) continue;
        tile[i] = 1; walkway[i] = 1; tree[i] = 0; oneway[i] = 0;
      }
      for (const yy of ys) lineRoadLand(xs[0], yy, xs[xs.length - 1], yy, 1);
      for (const xx of xs) lineRoadLand(xx, ys[0], xx, ys[ys.length - 1], 1);
      const fresh = {x, y, w, h, main: false};
      fresh.xs = xs; fresh.ys = ys;
      let added = 0;
      for (let k = 0; k < ys.length - 1; k++) {
        for (let c = 0; c < xs.length - 1; c++) {
          added += fillBlocks(xs[c] + 1, ys[k] + 1, xs[c + 1] - 1, ys[k + 1] - 1, seed + k * 5 + c);
        }
      }
      // Every neighbourhood gets its own services and its own grid feed.
      const x0 = x + 1, y0 = y + 1, x1 = x + w - 2, y1 = y + h - 2;
      placeNear('hospital', x0, y0, x1, y1, cx, cy, seed + 3);
      placeNear('fireStation', x0, y0, x1, y1, cx, cy, seed + 4);
      placeNear('school', x0, y0, x1, y1, cx, cy, seed + 5);
      placeNear('park', x0, y0, x1, y1, cx, cy, seed + 6);
      placeNear('metro', x0, y0, x1, y1, cx, cy, seed + 7);
      wireTown(fresh, false);
      if (citySites.length < EVOLUTION.maxSites) citySites.push(fresh);
      return {x: x - 1, y: y - 1, w: w + 2, h: h + 2, added, site: fresh};
    }
  }
  return null;
}
function completeBand(band, site) {
  ensureEmergencyCoverage(site);
  wireTown(band, false);
  markDirty(band.x, band.y, band.x + band.w, band.y + band.h);
  mapChanged();
  computeDistStats();
}
function growCity() {
  const seed = (evolutionBands * 7 + 3) | 0;
  if (!citySites.length) {
    // No street grid to extend yet: found the first neighbourhood beside the
    // industry the city grew up around.
    const bounds = industryBounds();
    if (!bounds) return false;
    const band = growSuburb(bounds, seed);
    if (band) {
      completeBand(band, band.site);
      if (band.added > 0 && typeof toast === 'function') toast(`A new neighbourhood appeared beside your industry: ${band.added} buildings.`);
      return true;
    }
    if (!seedGrowthSite()) return false;
  }
  const dirs = ['east', 'south', 'west', 'north'];
  for (let s = 0; s < citySites.length; s++) {
    const site = citySites[(evolutionBands + s) % citySites.length];
    for (let k = 0; k < 4; k++) {
      const dir = dirs[(evolutionTurn + k) % 4];
      const band = tryBand(site, dir, seed + k);
      if (!band) continue;
      evolutionTurn = (evolutionTurn + k + 1) % 4;
      completeBand(band, site);
      if (band.added > 0 && typeof toast === 'function') {
        toast(`The city grew ${dir === 'east' || dir === 'west' ? 'sideways' : 'along the grid'}: ${band.added} new buildings.`);
      }
      return true;
    }
  }
  // Boxed in on every side: found a new neighbourhood nearby instead.
  for (let s = 0; s < citySites.length; s++) {
    const site = citySites[(evolutionBands + s) % citySites.length];
    const band = growSuburb(site, seed + s * 11);
    if (!band) continue;
    completeBand(band, band.site);
    if (band.added > 0 && typeof toast === 'function') toast(`A new neighbourhood appeared: ${band.added} new buildings.`);
    return true;
  }
  evolutionTurn = (evolutionTurn + 1) % 4;
  return false;
}
