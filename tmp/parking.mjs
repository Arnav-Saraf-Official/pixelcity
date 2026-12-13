// Temporary: the parking rule — a lot serves a building only within 5 blocks and
// only when a footpath, plaza or sidewalk joins the two.
import { run } from './harness.mjs';

console.log(run(`(() => {
  worldSettings = {difficulty:'normal', placement:'requireEverything', taxSales:0, taxIncome:0, powerRequired:true, mode:'sandbox', evolution:false};
  generateNewWorld('empty', 4242);
  // Find a dry patch for a street and three lots.
  let ox = -1, oy = -1;
  for (let y = 20; y < MH - 40 && ox < 0; y += 4) for (let x = 20; x < MW - 60; x += 4) {
    let dry = true;
    for (let yy = y; yy < y + 10 && dry; yy++) for (let xx = x; xx < x + 40; xx++) if (water[yy * MW + xx]) { dry = false; break; }
    if (dry) { ox = x; oy = y; break; }
  }
  if (ox < 0) return JSON.stringify({error: 'no dry patch'});
  const sy = oy + 6;
  for (let x = ox; x < ox + 40; x++) { const i = sy * MW + x; tile[i] = 1; walkway[i] = 1; }
  mapChanged();
  const park = placeBuilding('park', ox + 2, oy + 4);      // 2x2, cap 0: needs a lot
  const near = placeBuilding('parking', ox + 8, oy + 4);   // gap 4
  const far = placeBuilding('parking', ox + 12, oy + 4);   // gap 8
  mapChanged();
  const out = {near: parkingLinks(near, park), far: parkingLinks(far, park), nearServed: parkingNear(park)};
  // Cut the sidewalk between the two: same street, but no walk connection.
  for (let x = ox + 4; x <= ox + 7; x++) walkway[sy * MW + x] = 0;
  mapChanged();
  out.cutSidewalk = parkingLinks(near, park);
  // A footpath one block south bridges the two sidewalk pieces.
  for (let x = ox + 3; x <= ox + 10; x++) tile[(sy + 1) * MW + x] = 3;
  mapChanged();
  out.footpathBridge = parkingLinks(near, park);
  out.parkWalk = park.walk >= 0; out.lotWalk = near.walk >= 0;
  return JSON.stringify(out);
})()`));
