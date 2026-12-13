// Temporary: service coverage across many seeds.
import { run } from './harness.mjs';
const CODE = `
(function(from, to){
  const rows = [];
  for (let seed = from; seed <= to; seed++) {
    const s = seed * 137 + 11;
    generateNewWorld('pregenerated', s);
    let homes = 0, coveredH = 0, coveredF = 0, hospitals = 0, fires = 0, sites = 0, islands = 0;
    for (const t of citySites) {
      sites++;
      if (t.island) islands++;
      const c = emergencyCoverage(t);
      homes += c.homes; coveredH += c.coveredHospital; coveredF += c.coveredFire;
      hospitals += c.hospitals; fires += c.fires;
    }
    rows.push([s, homes, homes ? Math.round(coveredH / homes * 100) : 100, homes ? Math.round(coveredF / homes * 100) : 100, hospitals, fires, sites, islands, buildings.size]);
  }
  const worst = (i) => Math.min(...rows.map(r => r[i]));
  const noIsland = rows.filter(r => r[7] < 1).length;
  return JSON.stringify({seeds: rows.length, noIsland, minHospPct: worst(2), minFirePct: worst(3),
    avgHospitals: +(rows.reduce((a, r) => a + r[4], 0) / rows.length).toFixed(1),
    avgFires: +(rows.reduce((a, r) => a + r[5], 0) / rows.length).toFixed(1),
    avgBuildings: +(rows.reduce((a, r) => a + r[8], 0) / rows.length).toFixed(0),
    low: rows.filter(r => r[2] < 99 || r[3] < 97)}, null, 1);
})($FROM$, $TO$)`;
console.log(run(CODE.replace('$FROM$', '1').replace('$TO$', '24')));
