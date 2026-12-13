// Temporary: final behaviour checks for the new features.
import { run } from './harness.mjs';

console.log('empty map evolves', run(`(() => {
  worldSettings = {difficulty:'normal', placement:'requireEverything', taxSales:0, taxIncome:0, powerRequired:true, mode:'sandbox', evolution:true};
  generateNewWorld('empty', 31337);
  const roads0 = tile.reduce((n, t) => n + (t ? 1 : 0), 0);
  const start = {buildings: buildings.size, sites: citySites.length};
  // pick a dry plot, then lay a street the way a player would
  let ox = -1, oy = -1;
  for (let y = 20; y < MH - 40 && ox < 0; y += 6) for (let x = 20; x < MW - 70; x += 6) {
    let dry = true;
    for (let yy = y; yy < y + 30 && dry; yy += 2) for (let xx = x; xx < x + 60; xx += 2) if (water[yy * MW + xx] || bldAt[yy * MW + xx]) { dry = false; break; }
    if (dry) { ox = x; oy = y; break; }
  }
  if (ox < 0) return JSON.stringify({error: 'no dry plot'});
  for (let x = ox; x <= ox + 60; x++) { const i = (oy + 24) * MW + x; tile[i] = 1; walkway[i] = 1; }
  for (let y = oy; y <= oy + 30; y++) { const i = y * MW + ox + 30; tile[i] = 1; walkway[i] = 1; }
  mapChanged();
  const placed = [];
  for (const type of ['factory','factory','factory','factory','warehouse',
                      'farm','farm','orchard','orchard','greenhouse','greenhouse','farm','orchard','greenhouse']) {
    const b = findSpot(type, ox + 1, oy + 14, ox + 59, oy + 23, 100 + placed.length);
    if (b) { placed.push(b.type); if (b.type === 'warehouse') b.inventory = {produce: 500, goods: 500}; }
  }
  // wire it up, the way a player must before anything switches on
  for (let x = ox; x <= ox + 60; x += 5) poleOn[(oy + 24) * MW + x] = 1;
  for (let y = oy; y <= oy + 30; y += 5) poleOn[y * MW + ox + 30] = 1;
  addTower((oy + 20) * MW + ox + 4);
  mapChanged();
  for (const b of buildings.values()) if (b.type === 'warehouse') b.inventory = {produce: 500, goods: 500};
  const counts = evolutionCounts();
  const grew = growCity();
  const after = {buildings: buildings.size, sites: citySites.length,
    roads: tile.reduce((n, t) => n + (t ? 1 : 0), 0)};
  return JSON.stringify({start, placed: placed.length, counts, ready: evolutionReady(counts), grew, after, roads0});
})()`));

console.log('old save loads', run(`(() => {
  worldSettings = {difficulty:'normal', placement:'requireEverything', taxSales:0, taxIncome:0, powerRequired:true, mode:'sandbox', evolution:true};
  generateNewWorld('pregenerated', 777);
  for (let k = 0; k < 1440 * 60; k++) simulateTick();
  const data = JSON.parse(JSON.stringify(serialize()));
  // strip everything the new feature added
  delete data.plan;
  delete data.settings.evolution;
  loadData(data);
  return JSON.stringify({ok: true, buildings: buildings.size, sites: citySites.length, evolution: worldSettings.evolution, jobs: destWork.length});
})()`));

console.log('long run', run(`(() => {
  worldSettings = {difficulty:'normal', placement:'requireEverything', taxSales:0, taxIncome:0, powerRequired:true, mode:'sandbox', evolution:true};
  generateNewWorld('pregenerated', 1234);
  for (const b of buildings.values()) if (b.type === 'warehouse') b.inventory = {produce: 300, goods: 300};
  const errs = [];
  try {
    for (let k = 0; k < 1440 * 60 * 2; k++) simulateTick();
  } catch (e) { errs.push(String(e && e.stack || e)); }
  const unpowered = [...buildings.values()].filter(b => !b.powered).length;
  const homeless = agents.filter(a => !B(a.home)).length;
  const bad = cars.filter(c => !Number.isFinite(c.x) || !Number.isFinite(c.y)).length;
  return JSON.stringify({errs, buildings: buildings.size, bands: evolutionBands, unpowered, homeless, badCars: bad,
    agents: agents.length, employed: agents.filter(a => a.job).length, jobs: destWork.length,
    poweredWork: destWork.filter(b => b.powered).length});
})()`));
