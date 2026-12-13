// Temporary: evolution mode growth, plus a save/load round trip.
import { run } from './harness.mjs';

const gen = (evolution) => `
  worldSettings = {difficulty:'normal', placement:'requireEverything', taxSales:0, taxIncome:0, powerRequired:true, mode:'sandbox', evolution:${evolution}};
  generateNewWorld('pregenerated', 777);
`;

console.log('generated industry', run(`(() => { ${gen(false)}
  const c = evolutionCounts();
  return JSON.stringify({counts: c, ready: evolutionReady(c), factories: [...buildings.values()].filter(b => b.type === 'factory').length,
    warehouses: [...buildings.values()].filter(b => b.type === 'warehouse').length});
})()`));

console.log('evolution off stays put', run(`(() => { ${gen(false)}
  const before = buildings.size;
  for (let k = 0; k < 1440 * 60; k++) simulateTick();
  return JSON.stringify({before, after: buildings.size, bands: evolutionBands, active: evolutionActive()});
})()`));

console.log('evolution on grows', run(`(() => { ${gen(true)}
  const before = buildings.size;
  const roads0 = tile.reduce((n, t) => n + (t ? 1 : 0), 0);
  const counts0 = evolutionCounts();
  // Stock the warehouses so the city has the materials it needs.
  for (const b of buildings.values()) if (b.type === 'warehouse') b.inventory = {produce: 400, goods: 400};
  const counts1 = evolutionCounts();
  for (let k = 0; k < 1440 * 60 * 3; k++) simulateTick();
  const grown = [...buildings.values()].filter(b => b.powered).length;
  return JSON.stringify({before, after: buildings.size, roads0, roads1: tile.reduce((n, t) => n + (t ? 1 : 0), 0),
    bands: evolutionBands, counts0, counts1, jobs: destWork.length, powered: grown, sites: citySites.length,
    homes: [...buildings.values()].reduce((n, b) => n + BT[b.type].homes, 0), employed: agents.filter(a => a.job).length});
})()`));

console.log('save round trip', run(`(() => { ${gen(true)}
  for (const b of buildings.values()) if (b.type === 'warehouse') b.inventory = {produce: 400, goods: 400};
  for (let k = 0; k < 1440 * 60 * 2; k++) simulateTick();
  const sites = citySites.length, bands = evolutionBands;
  const data = JSON.parse(JSON.stringify(serialize()));
  const planLen = data.plan ? data.plan.length : -1;
  const evo = data.settings.evolution;
  loadData(data);
  return JSON.stringify({planLen, evo, sitesAfter: citySites.length, bandsBefore: bands, buildings: buildings.size,
    evolution: worldSettings.evolution, xs: citySites[0] && citySites[0].xs.length, ys: citySites[0] && citySites[0].ys.length});
})()`));
