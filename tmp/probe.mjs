// Temporary: probe employment and generated-city quality.
import { run } from './harness.mjs';

const PROBE = `
(function probe(seed) {
  generateNewWorld('pregenerated', seed);
  const out = {seed};
  out.buildings = buildings.size;
  out.roadTiles = Array.from(tile).filter(t => t === 1 || t === 2).length;
  out.poles = Array.from(poleOn).filter(Boolean).length;
  out.towers = towers.size;
  out.plants = [...buildings.values()].filter(b => BT[b.type].power).length;
  out.powered = [...buildings.values()].filter(b => b.powered).length;
  out.destWork = destWork.length;
  out.jobs = [...buildings.values()].reduce((s, b) => s + (operates(b) ? BT[b.type].jobs : 0), 0);
  for (let k = 0; k < 1440 * 60 * 2; k++) simulateTick();
  out.agents = agents.length;
  out.employed = agents.filter(a => a.job).length;
  out.jobsOpen = [...buildings.values()].reduce((s, b) => s + (operates(b) ? Math.max(0, BT[b.type].jobs - b.workers) : 0), 0);
  const homes = [...buildings.values()].filter(b => BT[b.type].homes);
  out.homes = homes.length;
  out.hospital = [...buildings.values()].filter(b => b.type === 'hospital').length;
  out.fire = [...buildings.values()].filter(b => b.type === 'fireStation').length;
  const near = (list, b) => list.reduce((m, o) => Math.min(m, Math.abs(o.cx - b.cx) + Math.abs(o.cy - b.cy)), Infinity);
  const hospitals = [...buildings.values()].filter(b => b.type === 'hospital');
  const fires = [...buildings.values()].filter(b => b.type === 'fireStation');
  // Only town homes count for service coverage: a farmhouse out in the fields is
  // meant to be a drive from the fire station.
  const urban = homes.filter(b => citySites.some(t => b.cx >= t.x && b.cx <= t.x + t.w && b.cy >= t.y && b.cy <= t.y + t.h));
  const hd = urban.map(b => near(hospitals, b)), fd = urban.map(b => near(fires, b));
  out.urbanHomes = urban.length;
  out.islandTown = !!islandTown;
  out.sites = citySites.length;
  out.wood = [...buildings.values()].filter(b => b.type === 'woodPlant').length;
  out.unpowered = [...buildings.values()].filter(b => !b.powered).length;
  const pct = (arr, t) => arr.length ? Math.round(arr.filter(d => d <= t).length / arr.length * 100) : 100;
  out.hospitalWithin40 = pct(hd, 40);
  out.fireWithin25 = pct(fd, 25);
  out.worstHospital = Math.max(...hd.filter(Number.isFinite));
  out.worstFire = Math.max(...fd.filter(Number.isFinite));
  return JSON.stringify(out);
})($SEED$)
`;
for (const seed of process.argv.slice(2).length ? process.argv.slice(2).map(Number) : [777, 12345, 6767, 2024]) {
  const json = run(PROBE.replaceAll('$SEED$', String(seed)));
  console.log(json);
}
