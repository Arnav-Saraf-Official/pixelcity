'use strict';
// =====================================================================
// World: one connected region of 3×3 districts, simulated all at once
// =====================================================================
const T = 9;                               // art pixels per tile
const DW = 200, DH = 150, RW = 3, RH = 3;  // district size and region grid
const MW = DW * RW, MH = DH * RH, N = MW * MH;
const FW = MW * T, FH = MH * T;
// The city runs on one clock: a fixed tick. A tick is TICK_SEC of world motion
// and TICK_MIN of city time, and every rate in the game - travel, walking, fire
// spread, spawns, the clock itself, the animation - is expressed in it. The only
// thing a speed change touches is `tps`, the number of ticks per real second.
const TICK_SEC = 1 / 20;                    // simulated seconds one tick advances
const TICK_MIN = 1 / 60;                    // game minutes one tick advances
const TPS_BASE = 20;                        // ticks per real second: the normal speed
// Terrain generation version. A save records the version it was built with, so
// a world made before a change to the generators keeps the exact coastline,
// biome map and tree cover it was created with.
const GEN_VERSION = 3;
const TPS_STEPS = [0, TPS_BASE, 480, 720];  // pause, 1×, 2×, 3×
const MAX_TICKS_PER_FRAME = 32;             // catch-up cap, so a stalled frame cannot spiral
const TRAIN_RIDE_GAP_MIN = 30;              // world minutes between one train ride and the next
const TRAIN_RIDE_GAP = TRAIN_RIDE_GAP_MIN * 60 * TICK_SEC;   // the same gap in world seconds
const YEL = 2;                             // yellow light seconds
const SAVE_KEY = 'pixelCity.v5';
const LEGACY_SAVE_KEY = 'pixelTrafficCity.v5';
const DISTRICTS = ['Northwestern lands', 'Northern lands', 'Northeastern lands', 'Western lands', 'Mainland', 'Eastern lands', 'Southwestern lands', 'Southern lands', 'Southeastern lands'];

const tile = new Uint8Array(N);     // 0 grass, 1 street, 2 highway, 3 footpath, 4 plaza
const water = new Uint8Array(N);
// 0 none, 1 pine, 2 oak, 3 cedar, 4 birch, 5 palm, 6 jungle, 7 autumn,
// 8-11 desert cacti, 12-14 boulders on rocky ground.
const tree = new Uint8Array(N);
const TREE_MAXV = 14;
const platform = new Uint8Array(N); // player-built island surface: 1 concrete, 2 steel, 3 dirt
const biome = new Uint8Array(N);    // 0 water, 1 plains, 2 jungle, 3 desert, 4 snow, 5 rock
const oilField = new Float32Array(N);   // 0..1, x5-10 under rock
const gasField = new Float32Array(N);   // 0..1, x5-10 under rock
const resources = {oil: 0, gas: 0, timber: 0, stone: 0, ore: 0, coal: 0, concrete: 0, steel: 0, produce: 0, fish: 0, goods: 0};
const DIFFICULTIES = ['ideal', 'easy', 'normal', 'hard', 'insane'];
const PLACEMENT_POLICIES = ['requireEverything', 'lenientRoads'];
let worldSettings = {difficulty: 'normal', placement: 'requireEverything', taxSales: 0, taxIncome: 0, powerRequired: true, mode: 'sandbox'};
// Survival: taxes are the only income, and every build and every bulldoze is
// paid for out of the treasury. Sandbox keeps the old free-build rules.
const SURVIVAL_START_COINS = 6000;
const SURVIVAL_TAX = {sales: 8, income: 10};
const finance = {coins: 0, earned: 0, spent: 0, taxCollected: 0, taxToday: 0, day: 0};
const survivalMode = () => worldSettings.mode === 'survival';
const coinText = n => Math.max(0, Math.floor(n)).toLocaleString();
function resetFinance(start) {
  finance.coins = start || 0; finance.earned = 0; finance.spent = 0;
  finance.taxCollected = 0; finance.taxToday = 0; finance.day = 0;
}
function canAfford(n) { return !survivalMode() || finance.coins >= n; }
function spendCoins(n) {
  if (!survivalMode() || n <= 0) return true;
  if (finance.coins < n) return false;
  finance.coins -= n; finance.spent += n; return true;
}
function earnCoins(n) {
  if (!survivalMode() || n <= 0) return 0;
  finance.coins += n; finance.earned += n; return n;
}
const RESOURCE_NAMES = {produce:'Food', fish:'Fish', stone:'Stone', ore:'Ore', timber:'Wood', oil:'Oil', gas:'Gas', coal:'Coal', concrete:'Concrete', steel:'Steel'};
// Electricity: plants, the lines the player draws and the buildings they reach.
// A building always stands; whether it offers jobs and moves goods depends on
// grid coverage (and on the world setting that turns the requirement off).
const power = {plants: [], capacity: 0, demand: 0, served: 0, poles: 0, towers: 0, cables: 0, unpowered: 0};
const POWER_REQ = {
  woodPlant:   {quarry: 0, mine: 0, labs: 0, gas: 0, out: 60},
  coalPlant:   {quarry: 0, mine: 1, labs: 1, gas: 0, out: 180},
  gasPlant:    {quarry: 0, mine: 0, labs: 1, gas: 1, out: 220},
  hydroPlant:  {quarry: 1, mine: 0, labs: 2, gas: 0, out: 300},
  solarPlant:  {quarry: 2, mine: 0, labs: 3, gas: 0, out: 240},
  nuclearPlant:{quarry: 2, mine: 2, labs: 5, gas: 0, out: 1200},
};
// Reach of each kind of grid hardware, in blocks, and the coverage field it
// paints (bit 1 standard pole, bit 2 heavy-duty pole, bit 4 cable).
const POWER_GRID = {pole: 5, tower: 10, cable: 3};
const powerCover = new Uint8Array(N);
// Hand-drawn districts. The layer stores a district id per tile; the map holds
// the name and colour, and (later) whatever policies a district carries.
const districtLayer = new Int32Array(N);
const districts = new Map();
let nextDid = 1;
const DISTRICT_COLORS = ['#e05c5c', '#5c9ae0', '#5ce08a', '#e0c95c', '#a95ce0', '#5ce0d8', '#e08a5c', '#8ae05c', '#e05cb0', '#7f8ce0'];
const districtAt = i => (districtLayer[i] ? districts.get(districtLayer[i]) || null : null);
function newDistrict(name) {
  const id = nextDid++;
  const d = {id, name: name || 'District ' + (districts.size + 1), color: DISTRICT_COLORS[(id - 1) % DISTRICT_COLORS.length], policy: {}};
  districts.set(id, d);
  return d;
}
const oneway = new Uint8Array(N);   // 0 two-way, 1 N, 2 E, 3 S, 4 W
const walkway = new Uint8Array(N);  // street has sidewalks
const deg = new Uint8Array(N);
const cmask = new Uint8Array(N);    // which neighbors a road tile connects to
const autoOw = new Uint8Array(N);   // direction of a carriageway in a two-lane highway
const railOn = new Uint8Array(N);   // underground metro rails the player has drawn
const poleOn = new Uint8Array(N);   // standard electrical poles, one tile each
const cableOn = new Uint8Array(N);  // buried power cables, seen in the underground layer
const towerAt = new Int32Array(N).fill(-1); // heavy-duty 3x3 footprint -> centre tile
const towers = new Map();           // heavy-duty centre tile -> {x, y}
const underView = {metro: true, power: true};   // what the underground layer shows
const rail = new Uint8Array(N);     // their connection mask, derived from railOn on every edit
const trackOn = new Uint8Array(N);  // surface freight tracks the player has drawn
const track = new Uint8Array(N);    // their connection mask, derived from trackOn on every edit
// 0 = single track, 1 = one lane of a two-way line running east-west,
// 2 = one lane of a two-way line running north-south. Lanes only link along
// their own axis, so two tracks laid side by side stay two lines instead of
// fusing into a ladder of loops.
const trackWide = new Uint8Array(N);
const sigNode = new Uint8Array(N);  // player-placed signal block boundaries on freight track
const blockOf = new Int32Array(N);  // signal block id per track tile, rebuilt with the track
const overpass = new Uint8Array(N); // grade-separated 4-way crossing
const freeflow = new Uint8Array(N); // junction joining only highways (merges, splits, ramps): cars zipper through
const bldAt = new Int32Array(N);
const heat = new Float32Array(N), heatAcc = new Float32Array(N);
const resv = new Int32Array(N);
const areaHeat = new Float32Array(N), areaPres = new Float32Array(N);
const lights = new Map();           // tile -> {ns, ew, off}
const gates = new Set();            // grade-crossing tiles with a crossing gate
const gateOff = new Uint8Array(N);  // crossings the player deliberately removed a gate from
let connections = [], overpassList = [];
let worldSeed = 12345;
let worldGenVersion = GEN_VERSION;
let regionView = false, regionHover = -1, regionLayout = null;

const DX = [0, 0, 1, 0, -1], DY = [0, -1, 0, 1, 0], OPP = [0, 3, 4, 1, 2];
const OX = [0, 1.5, 0, -1.5, 0], OY = [0, 0, 1.5, 0, -1.5]; // right-hand lane offsets
const DIRNAME = ['', 'North', 'East', 'South', 'West'];
const bit = d => 1 << (d - 1);

const BT = {
  house:    {name:'House',          cat:'res',  w:1,h:1,  homes:2,  cap:2,  jobs:0,  desc:'A cozy home with a driveway.'},
  apartment:{name:'Apartments',     cat:'res',  w:2,h:2,  homes:10, cap:10, jobs:0,  desc:'Mid-rise block with its own lot.'},
  tower:    {name:'High-Rise',      cat:'res',  w:3,h:3,  homes:28, cap:28, jobs:0,  desc:'Dense housing. Lots of cars at rush hour.'},
  farmhouse:{name:'Farmhouse',      cat:'res',  w:1,h:1,  homes:3,  cap:3,  jobs:0,  label:'Rural home', desc:'A country home with a vegetable patch.'},
  shop:     {name:'Corner Shop',    cat:'com',  w:1,h:1,  homes:0,  cap:3,  jobs:2,  desc:'Small shop. Great walking destination.'},
  market:   {name:'Supermarket',    cat:'com',  w:2,h:2,  homes:0,  cap:10, jobs:8,  desc:'Draws shoppers from the neighborhood.'},
  mall:     {name:'Mall',           cat:'com',  w:3,h:3,  homes:0,  cap:22, jobs:24, desc:'Huge traffic magnet. Plan roads around it.'},
  office:   {name:'Office',         cat:'work', w:2,h:2,  homes:0,  cap:12, jobs:16, desc:'More workers than parking spaces.'},
  hq:       {name:'Skyscraper',     cat:'work', w:3,h:3,  homes:0,  cap:24, jobs:48, desc:'Tons of jobs, very little parking. Needs transit.'},
  factory:  {name:'Factory',        cat:'work', w:3,h:2,  homes:0,  cap:14, jobs:20, desc:'Industrial jobs with a loading yard.'},
  warehouse:{name:'Warehouse',      cat:'work', w:3,h:2,  homes:0,  cap:8,  jobs:10, storage:3000, desc:'Stores up to 3,000 units of mixed cargo. Trucks, freight trains and ships move goods between warehouses.'},
  dock:     {name:'Dock',           cat:'work', w:3,h:2,  homes:0,  cap:6,  jobs:12, water:true, label:'Waterfront', desc:'Place it on a shore so part of it sits on water. Boats come and go.'},
  farm:     {name:'Crop Farm',      cat:'work', w:4,h:3,  homes:0,  cap:4,  jobs:6,  efficiencyBase:1, label:'Farm', desc:'Fields, a barn and a silo. Few jobs and very little traffic.'},
  orchard:  {name:'Orchard',        cat:'work', w:3,h:3,  homes:0,  cap:3,  jobs:4,  efficiencyBase:0.8, label:'Farm', desc:'Rows of fruit trees.'},
  school:   {name:'School',         cat:'civic',w:3,h:2,  homes:0,  cap:8,  jobs:14, desc:'Teachers drive in every morning.'},
  hospital: {name:'Hospital',       cat:'civic',w:3,h:3,  homes:0,  cap:16, jobs:30, desc:'Lots of staff and a helipad on the roof.'},
  airport:  {name:'Airport',        cat:'civic',w:10,h:5, homes:0,  cap:40, jobs:60, label:'Transport', desc:'Planes take off and land here and fly across the whole region.'},
  park:     {name:'Park',           cat:'ped',  w:2,h:2,  homes:0,  cap:0,  jobs:0,  desc:'Walkable leisure spot. No parking: people walk here.'},
  metro:    {name:'Metro Station',  cat:'ped',  w:1,h:1,  homes:0,  cap:0,  jobs:0,  desc:'Two trains belong to every station and shuttle riders through the tunnels. Each carries 30. People within about 10 tiles of two stations usually ride instead of driving.'},
  busstop:  {name:'Bus Stop',       cat:'ped',  w:1,h:1,  homes:0,  cap:0,  jobs:0,  desc:'Yellow buses pick up riders and carry them to other stops on the streets. One bus replaces up to 12 cars.'},
  parking:  {name:'Parking Lot',    cat:'lot',  w:2,h:2,  homes:0,  cap:12, jobs:0,  desc:'Overflow parking for buildings within 5 blocks that a footpath, plaza or sidewalk links.'},
  garage:   {name:'Parking Garage', cat:'lot',  w:2,h:2,  homes:0,  cap:30, jobs:0,  desc:'Multi-level overflow parking for buildings within 5 blocks on the same walking path.'},
  fishery:  {name:'Fishery',        cat:'work', w:2,h:2,  homes:0,  cap:3,  jobs:8,  shore:true, efficiencyBase:1, label:'Coastal', desc:'Boats land their catch here. Must sit on a shoreline.'},
  seafoodMarket:{name:'Seafood Market', cat:'com', w:2,h:2, homes:0, cap:9, jobs:5, shore:true, label:'Coastal', desc:'Sells the local catch. Must sit on a shoreline.'},
  seafoodPlant:{name:'Seafood Plant', cat:'work', w:3,h:2, homes:0, cap:4, jobs:14, shore:true, efficiencyBase:0.8, label:'Coastal', desc:'Processes and packs fish. Must sit on a shoreline.'},
  oilRig:   {name:'Oil Rig',        cat:'work', w:2,h:2,  homes:0,  cap:3,  jobs:10, res:'oil', rig:true, efficiencyBase:1, label:'Resource', desc:'Drills an oil field. Must be within 5 blocks of a train yard or a warehouse; rocky ground yields more.'},
  gasWell:  {name:'Gas Well',       cat:'work', w:2,h:2,  homes:0,  cap:3,  jobs:8,  res:'gas', rig:true, efficiencyBase:1, label:'Resource', desc:'Taps a gas field. Must be within 5 blocks of a train yard or a warehouse; rocky ground yields more.'},
  loggingCamp:{name:'Logging Camp', cat:'work', w:3,h:2,  homes:0,  cap:3,  jobs:9, logging:true, res:'timber', efficiencyBase:1, label:'Resource', desc:'Place in jungle, or near an orchard or greenhouse. Nearby jungle trees are exhaustible; jungle with both orchard and greenhouse sustains an infinite timber supply.'},
  greenhouse:{name:'Greenhouse',     cat:'rural',w:2,h:2,  homes:0,  cap:2,  jobs:5,  efficiencyBase:0.65, label:'Farm', desc:'Grows food and saplings. Slows forest loss caused by nearby logging camps.'},
  quarry:   {name:'Quarry',         cat:'work', w:3,h:2,  homes:0,  cap:3,  jobs:12, rock:true, efficiencyBase:1, label:'Industry', desc:'Cuts stone and ore out of rocky ground. Feeds the higher power plants.'},
  mine:     {name:'Mine',           cat:'work', w:3,h:2,  homes:0,  cap:3,  jobs:14, rock:true, efficiencyBase:1, label:'Industry', desc:'Deep mine for coal and uranium. Feeds the higher power plants.'},
  fireStation:{name:'Fire Station', cat:'civic',w:3,h:2,  homes:0,  cap:6,  jobs:10, station:'fire', label:'Emergency', desc:'Sends fire trucks to fires. Faster response when it is close to what burns.'},
  policeStation:{name:'Police Station',cat:'civic',w:2,h:2, homes:0, cap:6, jobs:12, station:'police', label:'Emergency', desc:'Patrols the streets and cuts down on crashes and arson nearby.'},
  researchLab:{name:'Research Lab', cat:'civic',w:2,h:2,  homes:0,  cap:6,  jobs:20, label:'Industry', desc:'Does the research that higher-tier power plants and industry need.'},
  woodPlant:{name:'Wood Plant',     cat:'work', w:3,h:2,  homes:0,  cap:4,  jobs:12, power:'wood', label:'Power', desc:'Burns wood for electricity. The cheapest plant, and the weakest.'},
  coalPlant:{name:'Coal Plant',     cat:'work', w:3,h:2,  homes:0,  cap:4,  jobs:16, power:'coal', label:'Power', desc:'Steam plant fed by coal. Needs a mine.'},
  gasPlant: {name:'Gas Plant',      cat:'work', w:3,h:2,  homes:0,  cap:4,  jobs:16, power:'gas', label:'Power', desc:'Steam plant fed by gas wells.'},
  hydroPlant:{name:'Hydro Dam',     cat:'work', w:3,h:3,  homes:0,  cap:4,  jobs:12, power:'hydro', shore:true, label:'Power', desc:'Turbines on a shoreline. Needs no fuel.'},
  solarPlant:{name:'Solar Farm',    cat:'work', w:3,h:2,  homes:0,  cap:4,  jobs:8,  power:'solar', label:'Power', desc:'Panels on open plains. Weak but clean.'},
  nuclearPlant:{name:'Nuclear Plant',cat:'civic',w:3,h:3, homes:0,  cap:6,  jobs:40, power:'nuclear', label:'Power', desc:'Enormous output. Needs a mine and several research labs.'},
  port:     {name:'Cargo Port',     cat:'work', w:4,h:3,  homes:0,  cap:6,  jobs:26, shore:true, label:'Logistics', desc:'A deep-water quay. Cargo ships carry goods to other ports and islands, while trucks bring cargo in from your industries.'},
  riverWharf:{name:'River Wharf',   cat:'work', w:2,h:2,  homes:0,  cap:4,  jobs:10, shore:true, label:'Logistics', desc:'A trading post on a river bank. Barges carry cargo down the waterway to the sea or on to another wharf, so a river is a trade route of its own.'},
  boardwalk:{name:'Boardwalk',      cat:'ped',  w:4,h:1,  homes:0,  cap:0,  jobs:0,  shore:true, label:'Waterfront', desc:'A plank promenade along the water. People stroll here instead of driving to a park inland. No parking: they walk in.'},
  aquarium: {name:'Aquarium',       cat:'civic',w:3,h:2,  homes:0,  cap:12, jobs:16, shore:true, label:'Waterfront', desc:'A waterfront attraction. Visitors spend an afternoon here, so put it where the shore is easy to reach.'},
  ferrisWheel:{name:'Ferris Wheel', cat:'ped',  w:2,h:2,  homes:0,  cap:0,  jobs:0,  shore:true, label:'Waterfront', desc:'A waterfront landmark and a leisure destination. People walk along the shore to ride it.'},
  distribution:{name:'Distribution Terminal', cat:'work', w:3,h:3, homes:0, cap:8, jobs:18, hub:true, label:'Logistics', desc:'Sorts cargo from trucks onto trains and ships. Must be next to a port or freight track, with a street for the trucks.'},
  railyard: {name:'Train Yard',     cat:'work', w:4,h:3,  homes:0,  cap:8,  jobs:22, rail:true, label:'Logistics', desc:'Freight trains load and unload here. It needs a freight track alongside and a street for the trucks. Oil rigs and gas wells can also reach a yard through a nearby warehouse.'},
  platformConcrete:{name:'Concrete Platform', cat:'world', w:1,h:1, homes:0, cap:0, jobs:0, platform:1, desc:'Raises one water tile into a permanent concrete island tile. Costs 1 stone and 1 concrete.'},
  platformSteel:{name:'Steel Platform', cat:'world', w:1,h:1, homes:0, cap:0, jobs:0, platform:2, desc:'Raises one water tile into a strong steel island tile. Costs 2 stone and 2 steel.'},
  platformDirt:{name:'Dirt Platform', cat:'world', w:1,h:1, homes:0, cap:0, jobs:0, platform:3, desc:'Fills one water tile with earth. Costs 3 stone.'},
  platformConcrete2:{name:'Concrete Platform (2×2)', cat:'world', w:2,h:2, homes:0, cap:0, jobs:0, platform:1, platformCost:4, desc:'Build a compact concrete island patch on 4 water tiles. Costs 4 stone and 4 concrete.'},
  platformSteel2:{name:'Steel Platform (2×2)', cat:'world', w:2,h:2, homes:0, cap:0, jobs:0, platform:2, platformCost:8, desc:'Build a compact steel island patch on 4 water tiles. Costs 8 stone and 8 steel.'},
  platformDirt2:{name:'Dirt Platform (2×2)', cat:'world', w:2,h:2, homes:0, cap:0, jobs:0, platform:3, platformCost:12, desc:'Fill a compact 2×2 water patch with earth. Costs 12 stone.'},
  billboard:{name:'Billboard', cat:'civic', w:2,h:1, homes:0, cap:0, jobs:1, desc:'Advertise a policy. Nearby residents may agree or push back; set the message in its inspector.'},
};
const CATLABEL = {res: 'Residential', com: 'Commercial', work: 'Workplace', civic: 'Civic', lot: 'Parking', ped: 'Walk & transit', world: 'World'};
const hasType = t => typeof t === 'string' && Object.prototype.hasOwnProperty.call(BT, t);
// Prices, in coins. Every building has one; infrastructure is priced per tile
// or, for point tools such as lights and overpasses, per action.
const BUILD_PRICE = {
  house: 450, apartment: 2200, tower: 6500, farmhouse: 350,
  shop: 700, market: 1800, mall: 5200,
  office: 2400, hq: 7500, factory: 3200, warehouse: 2800, dock: 3000,
  farm: 1400, orchard: 1100, greenhouse: 900, loggingCamp: 1200,
  school: 3500, hospital: 9000, airport: 22000,
  park: 600, metro: 2600, busstop: 350, parking: 500, garage: 1200,
  fishery: 1500, seafoodMarket: 1200, seafoodPlant: 2600,
  oilRig: 3800, gasWell: 3200, quarry: 3000, mine: 3400,
  fireStation: 4000, policeStation: 3200, researchLab: 5000,
  woodPlant: 3000, coalPlant: 5200, gasPlant: 6000, hydroPlant: 8000, solarPlant: 7000, nuclearPlant: 25000,
  port: 9000, riverWharf: 3200, boardwalk: 900, aquarium: 6000, ferrisWheel: 2400,
  distribution: 6500, railyard: 7000, billboard: 800,
  platformConcrete: 300, platformSteel: 650, platformDirt: 180,
  platformConcrete2: 1100, platformSteel2: 2400, platformDirt2: 650,
};
const TOOL_PRICE = {
  road: {unit: 18}, country: {unit: 12}, highway: {unit: 30}, oneway: {unit: 18}, sidewalk: {unit: 4},
  path: {unit: 8}, plaza: {unit: 10}, rail: {unit: 55}, cable: {unit: 30},
  track: {unit: 40}, track2: {unit: 80}, water: {unit: 12}, land: {unit: 12},
  light: {flat: 160}, overpass: {flat: 700}, signal: {flat: 70}, gate: {flat: 130},
  pole: {flat: 140}, tower: {flat: 900}, bulldoze: {unit: 8},
};
const DEMOLISH_TILE = 8;
const buildPrice = type => BUILD_PRICE[type] ?? (BT[type] ? BT[type].w * BT[type].h * 350 : 0);
const demolishBuildingPrice = b => b ? Math.max(60, Math.round(buildPrice(b.type) * 0.1)) : 0;
function toolPrice(id) {
  if (id.startsWith('b:')) return buildPrice(id.slice(2));
  const t = TOOL_PRICE[id];
  return t ? (t.flat ?? t.unit ?? 0) : 0;
}
function priceLabel(id) {
  if (!survivalMode()) return '';
  if (id.startsWith('b:')) return `${buildPrice(id.slice(2))} coins`;
  const t = TOOL_PRICE[id];
  if (!t) return '';
  if (t.unit) return `${t.unit} coins/tile`;
  return t.flat ? `${t.flat} coins` : '';
}

const buildings = new Map();
const charredBuildings = new Map();
let nextBid = 1, nextAid = 1, nextCid = 1;
let agents = [], cars = [], peds = [], planes = [], boats = [], metros = [], ships = [], freight = [], agentsDirty = false;
let ports = [], yards = [], hubs = [];
const metroWait = new Map();        // station id -> pedestrians waiting on the platform
const carById = new Map();
// A street can be shut by a crash. The array answers "is this tile closed" in
// the router's inner loop; the map lists the closures so they can be drawn and
// pruned without scanning every tile.
const roadClosed = new Float32Array(N);   // simTime at which each tile reopens
const streetClosures = new Map();         // tile -> simTime it reopens
let simTime = 0, gameMin = 6.5 * 60, speed = 1, tps = TPS_STEPS[1];
let destCom = [], destPark = [], destWork = [], stations = [], docks = [], airports = [], busStops = [];
let stats = {trips: [], modes: [], totalTrips: 0, frustrated: 0, stranded: 0, ti: 0, tiAcc: 0, tiN: 0, waitN: 0, hist: [], lastFrustToast: -1e9,
  planeCrashes: 0, planeDeaths: 0, crashes: 0, crashesCleared: 0, firesOut: 0, burned: 0, evacuated: 0};
const overlays = {heat: false, mood: true, occ: false, grid: false, sky: true, underground: false,
  districts: true, weather: true, power: false};

const B = id => buildings.get(id) || charredBuildings.get(id);
// A building with no grid connection keeps standing but stops offering jobs and
// producing or accepting cargo. With the requirement switched off it all works.
function operates(b) { return !worldSettings.powerRequired || !!b.powered; }
const inb = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH;
const isRoad = i => tile[i] === 1 || tile[i] === 2;
const bits = m => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3 & 1);
function nb(i, d) { const x = i % MW + DX[d], y = (i / MW | 0) + DY[d]; return inb(x, y) ? y * MW + x : -1; }
function dirOf(a, b) { const d = b - a; return d === -MW ? 1 : d === 1 ? 2 : d === MW ? 3 : d === -1 ? 4 : 0; }
const roadMask = i => cmask[i];
const eow = i => oneway[i] || autoOw[i];
// Waterfront leisure: the same job parks and plazas do inland, but the plot has
// to sit on a shoreline. Boardwalks and the wheel are open ground people walk
// onto; the aquarium is a building with a forecourt.
const LEISURE = new Set(['park', 'boardwalk', 'aquarium', 'ferrisWheel']);
const LEISURE_WALK = new Set(['park', 'boardwalk', 'ferrisWheel']);
const isLeisure = type => LEISURE.has(type);
const isLeisureWalk = type => LEISURE_WALK.has(type);
function isWalk(i) {
  const t = tile[i]; if (t === 3 || t === 4 || (t === 1 && walkway[i])) return true;
  const b = bldAt[i]; if (b) { const building = B(b); return !!building && !building.charred && (isLeisureWalk(building.type) || building.type === 'metro'); }
  return false;
}
function walkMask(i) { let m = 0; for (let d = 1; d <= 4; d++) { const j = nb(i, d); if (j >= 0 && isWalk(j)) m |= bit(d); } return m; }
const tileAt = (x, y) => ((y / T) | 0) * MW + ((x / T) | 0);
const districtOf = (tx, ty) => clamp(Math.floor(ty / DH), 0, RH - 1) * RW + clamp(Math.floor(tx / DW), 0, RW - 1);

// =====================================================================
// Random helpers
// =====================================================================
function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function vnoise(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi; const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function pick(arr, r) { return arr[Math.floor(r * arr.length) % arr.length]; }
function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function shade(hex, a) { const n = parseInt(hex.slice(1), 16); const cl = v => Math.max(0, Math.min(255, v)); const r = cl((n >> 16) + a), g = cl((n >> 8 & 255) + a), b = cl((n & 255) + a); return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1); }
function gauss() { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
const CARC = ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#2ecc71', '#9b59b6', '#e67e22', '#1abc9c', '#34495e', '#ff7eb6', '#c0392b', '#95a5a6', '#2d2d2d'];
const SHIRT = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#f3f3f3', '#c77dff', '#ff9f45'];

// =====================================================================
// Canvases
// =====================================================================
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const cv = document.getElementById('view'), ctx = cv.getContext('2d');
const frameCv = mk(16, 16), fctx = frameCv.getContext('2d');
const NULLC = {fillStyle: '', fillRect() {}};  // lets building art be measured without drawing it

// =====================================================================
// Terrain generation (deterministic from the seed, in region coordinates)
// =====================================================================
// Walking distance from every tile to the nearest water, in tiles. Terrain
// generation follows this field downhill, so a channel always finds the sea.
const wdField = new Int32Array(N), wdQueue = new Int32Array(N);
function waterDistance(wArr, seedMask) {
  wdField.fill(-1);
  let qh = 0, qt = 0;
  for (let i = 0; i < N; i++) if (seedMask ? seedMask[i] : wArr[i]) { wdField[i] = 0; wdQueue[qt++] = i; }
  while (qh < qt) {
    const u = wdQueue[qh++], next = wdField[u] + 1;
    for (let d = 1; d <= 4; d++) {
      const v = nb(u, d);
      if (v >= 0 && wdField[v] < 0) { wdField[v] = next; wdQueue[qt++] = v; }
    }
  }
  return wdField;
}

// Land is a mainland plus 2-4 islands, with a noisy coastline, or - nearly as
// often - an island world whose biggest landmass is itself an island, so the
// starter city grows up offshore. Biomes come from latitude (snow grows toward
// the north), moisture and a rock field.
function genTerrainInto(seed, wArr, tArr, ver = GEN_VERSION) {
  wArr.fill(0); tArr.fill(0); biome.fill(0); oilField.fill(0); gasField.fill(0);
  const islandWorld = hash(seed, 21, 907) < 0.42;
  const islandCount = islandWorld ? 7 + (seed % 4) : 3 + (seed % 2);
  const cxM = MW * 0.5, cyM = MH * 0.5;
  const rxM = MW * (islandWorld ? 0.19 : 0.33), ryM = MH * (islandWorld ? 0.21 : 0.36);
  // the mainland alone first, so islands can be placed in open water
  const mainOnly = new Uint8Array(N);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const coast = (vnoise(x / 18, y / 18, seed + 8) - 0.5) * 0.7;
    mainOnly[y * MW + x] = Math.hypot((x - cxM) / rxM, (y - cyM) / ryM) + coast < 1 ? 0 : 1;
  }
  const isles = [];
  const allWater = (cx, cy, r) => {
    if (cx - r < 0 || cy - r < 0 || cx + r > MW - 1 || cy + r > MH - 1) return false;
    for (const s of isles) if (Math.hypot(cx - s.x, cy - s.y) < r + s.r + 4) return false;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
        if (!mainOnly[y * MW + x]) return false;
    return true;
  };
  // Search a band of water for a free disc. Deterministic from the seed.
  const placeIsland = (yLo, yHi, k) => {
    for (let r = 32; r >= 20; r -= 2) {
      for (let cy = yLo + r + 4; cy <= yHi - r - 4; cy += 4) {
        for (let cx = r + 4 + ((k * 29) % 11); cx <= MW - r - 4; cx += 6) {
          if (allWater(cx, cy, r + 3)) { isles.push({x: cx, y: cy, r}); return true; }
        }
      }
    }
    return false;
  };
  // Every region gets one island in the north half and one in the south half.
  placeIsland(0, Math.floor(MH * 0.5), 0);
  placeIsland(Math.ceil(MH * 0.5), MH, 1);
  // The rest go wherever open water allows. Island worlds get more of them and
  // larger ones, so their biggest landmass is a proper place to build.
  for (let k = 2; k < islandCount; k++) {
    const r = islandWorld ? 22 + Math.round(18 * hash(k, 7, seed)) : 20 + Math.round(14 * hash(k, 7, seed));
    let spot = null;
    for (let tries = 0; tries < 600 && !spot; tries++) {
      const cx = r + 4 + Math.round(hash(tries, k, seed + 11) * (MW - 2 * r - 8));
      const cy = r + 4 + Math.round(hash(tries, k + 5, seed + 12) * (MH - 2 * r - 8));
      if (allWater(cx, cy, r + 3)) spot = {x: cx, y: cy, r};
    }
    if (spot) isles.push(spot);
  }
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const i = y * MW + x;
    const coast = (vnoise(x / 18, y / 18, seed + 8) - 0.5) * 0.7;
    const dm = Math.hypot((x - cxM) / rxM, (y - cyM) / ryM) + coast;
    let land = dm < 1;
    for (const s of isles) {
      if (land) break;
      const d = Math.hypot(x - s.x, y - s.y) / s.r;
      if (d < 0.62 || d + coast * 0.45 < 1) land = true;   // solid core: an island never splits
    }
    if (!land) { wArr[i] = 1; continue; }
    // Wide, slow fields: biomes come in large regions and switch far less often.
    const t = y / MH, moist = vnoise(x / 64, y / 64, seed + 5), rock = vnoise(x / 38, y / 38, seed + 6);
    const cold = (1 - t) * 0.95 + (vnoise(x / 74, y / 74, seed + 9) - 0.5) * 0.18;
    let b = 1;
    if (ver >= 2) {
      // Desert mirrors the snow line: the same broad field, read from the warm
      // end of the map. Mountains still win where rock is strongest, so a range
      // running through the south stays rock instead of being forced to sand.
      // From version 3 the heat field leans harder on latitude and the dry
      // threshold is lower, so desert gathers in the south instead of being
      // scattered evenly through the map.
      const heat = ver >= 3
        ? t * 1.02 + (vnoise(x / 74, y / 74, seed + 10) - 0.5) * 0.15
        : t * 0.95 + (vnoise(x / 74, y / 74, seed + 10) - 0.5) * 0.18;
      if (cold > 0.68) b = 4;
      else if (rock > 0.6) b = 5;
      else if (heat > (ver >= 3 ? 0.64 : 0.66)) b = 3;
      else if (moist > 0.6) b = 2;
      else if (moist < (ver >= 3 ? 0.33 : 0.36)) b = 3;
    } else {
      if (cold > 0.68) b = 4;
      else if (rock > 0.63) b = 5;
      else if (moist > 0.6) b = 2;
      else if (moist < 0.33) b = 3;
    }
    biome[i] = b;
  }
  // Deterministic inland ponds. They only cut a small hole into land, leaving
  // each landmass connected around the water; the rivers below carry the water
  // from these ponds down to the sea.
  const lakeCount = 6 + (seed % 4);
  for (let lake = 0; lake < lakeCount; lake++) {
    let cx = -1, cy = -1;
    for (let attempt = 0; attempt < 300; attempt++) {
      const x = 50 + Math.floor(hash(attempt, lake, seed + 71) * (MW - 100));
      const y = 50 + Math.floor(hash(attempt, lake + 13, seed + 72) * (MH - 100));
      if (!wArr[y * MW + x]) { cx = x; cy = y; break; }
    }
    if (cx < 0) continue;
    const radius = 4 + Math.floor(hash(cx, cy, seed + 73) * 3);
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx, y = cy + dy;
      if (inb(x, y) && dx * dx + dy * dy <= radius * radius) { const i = y * MW + x; wArr[i] = 1; biome[i] = 0; tArr[i] = 0; }
    }
  }
  // Rivers: long, meandering channels that run from well inland all the way to
  // the open sea. They follow a distance field measured from the ocean only,
  // not from any water, so a channel can never give up at a lake: it keeps
  // going through the lake and downhill until it opens into the sea. Every
  // channel is at least two tiles wide, and the last stretch widens to three.
  const ocean = new Uint8Array(N);
  {
    let qh = 0, qt = 0;
    for (let i = 0; i < N; i++) {
      if (!wArr[i]) continue;
      const x = i % MW, y = i / MW | 0;
      if (x === 0 || y === 0 || x === MW - 1 || y === MH - 1) { ocean[i] = 1; wdQueue[qt++] = i; }
    }
    while (qh < qt) {
      const u = wdQueue[qh++];
      for (let d = 1; d <= 4; d++) {
        const v = nb(u, d);
        if (v >= 0 && wArr[v] && !ocean[v]) { ocean[v] = 1; wdQueue[qt++] = v; }
      }
    }
  }
  const wd = waterDistance(wArr, ocean);
  const riverTiles = new Uint8Array(N);
  // Few, long rivers. Too many channels chopped the land into islands and read
  // as a broken generation, so each world gets two to four waterways that
  // meander widely across the map instead.
  const riverCount = 2 + (seed % 3);
  // How many neighbouring land tiles carry a different biome. Rivers are more
  // likely to rise near a contact point between two biomes, where their water
  // becomes the natural border between the two regions.
  const biomeContact = (i) => {
    if (wArr[i]) return 0;
    const b0 = biome[i];
    let n = 0;
    for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) {
      const x = i % MW + dx, y = (i / MW | 0) + dy;
      if (!inb(x, y)) continue;
      const j = y * MW + x;
      if (wArr[j] || biome[j] === 0) continue;
      if (biome[j] !== b0) n++;
    }
    return n;
  };
  for (let r = 0; r < riverCount; r++) {
    // Start at the most inland spot of a handful of tries: a river should have
    // some distance to run before it reaches the sea. From version 2 the choice
    // also favours a biome edge, so the channel often traces the seam between
    // two regions on its way down.
    let start = -1, startD = 0, startScore = -1;
    for (let t = 0; t < 240; t++) {
      const x = 6 + Math.floor(hash(t, r, seed + 81) * (MW - 12));
      const y = 6 + Math.floor(hash(t, r + 7, seed + 82) * (MH - 12));
      const i = y * MW + x;
      if (wArr[i] || riverTiles[i] || wd[i] < 12) continue;
      const score = ver >= 2 ? wd[i] + biomeContact(i) * 1.8 : wd[i];
      if (score > startScore) { startScore = score; startD = wd[i]; start = i; }
    }
    if (start < 0 || startD < 12) continue;
    const riverBiome = biome[start];
    // Walk downhill to the sea once, collecting the base course. This is the
    // shortest way out; the river itself is carved beside it below.
    const base = [];
    let cur = start, prev = -1;
    for (let step = 0; step < 2000; step++) {
      base.push(cur);
      if (ocean[cur] || wd[cur] === 0) break;      // the mouth: it reached the sea
      let next = -1, nextScore = Infinity;
      for (let d = 1; d <= 4; d++) {
        const j = nb(cur, d);
        if (j < 0 || j === prev) continue;
        // A small pull toward a different biome lets the river drift along a
        // boundary without ever climbing away from the sea: the bonus is less
        // than one step of the distance field.
        const edgePull = ver >= 2 && biome[j] !== riverBiome && biome[j] !== 0 ? 0.3 : 0;
        const sc = wd[j] + hash(j, r, seed + 83) * 0.4 - edgePull;
        if (sc < nextScore) { nextScore = sc; next = j; }
      }
      if (next < 0) break;
      prev = cur; cur = next;
    }
    if (base.length < 16) continue;
    const carve = (j) => {
      if (j < 0 || wArr[j]) return;
      wArr[j] = 1; biome[j] = 0; tArr[j] = 0; riverTiles[j] = 1;
    };
    // The meander: push the base course sideways by a slow sine wave. The
    // amplitude and period differ per river, so one snakes in tight bends and
    // another sweeps in broad curves. The offset tapers to nothing at both
    // ends, keeping the source inland and the mouth on the coast.
    const amp = 3 + hash(r, 3, seed + 84) * 4.5;         // 3..7.5 tiles
    const period = 16 + hash(r, 9, seed + 85) * 24;      // 16..40 tiles per bend
    const phase = hash(r, 7, seed + 86) * Math.PI * 2;
    let px = -1, py = -1;
    for (let k = 0; k < base.length; k++) {
      const b = base[k], bx = b % MW, by = (b / MW) | 0;
      const ahead = base[Math.min(base.length - 1, k + 1)], behind = base[Math.max(0, k - 1)];
      const dx = (ahead % MW) - (behind % MW), dy = ((ahead / MW) | 0) - ((behind / MW) | 0);
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;               // across the course
      const taper = Math.min(1, k / 8, (base.length - 1 - k) / 7);
      const off = Math.round(Math.sin(k * 2 * Math.PI / period + phase) * amp * taper);
      const x = clamp(Math.round(bx + nx * off), 1, MW - 2);
      const y = clamp(Math.round(by + ny * off), 1, MH - 2);
      // Join this bend to the last one one tile at a time, so an offset bigger
      // than the step can never break the channel into separate ponds.
      if (px >= 0) {
        let ax = px, ay = py;
        const sx = Math.sign(x - ax), sy = Math.sign(y - ay);
        for (let guard = 0; guard < 64 && (ax !== x || ay !== y); guard++) {
          carve(ay * MW + ax);
          if (ax !== x) ax += sx;
          if (ay !== y) ay += sy;
        }
      }
      px = x; py = y;
      // Two tiles wide, with a third on the outer bank of the bends so the
      // water reads as one channel rather than a dashed line.
      carve(y * MW + x);
      carve(y * MW + Math.min(MW - 1, x + 1));
      carve(Math.min(MH - 1, y + 1) * MW + x);
    }
  }
  // Two majority passes remove single-tile specks, so each biome is one broad
  // patch instead of a checkerboard.
  for (let pass = 0; pass < 2; pass++) {
    const src = biome.slice();
    for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) {
      const i = y * MW + x;
      if (wArr[i]) continue;
      const cnt = [0, 0, 0, 0, 0, 0];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) cnt[src[i + dy * MW + dx]]++;
      let best = 1;
      for (let b = 2; b <= 5; b++) if (cnt[b] > cnt[best]) best = b;
      if (cnt[best] >= 6) biome[i] = best;
    }
  }
  // From version 3 desert and snow never share an edge, even diagonally: where
  // the warm and cold fields meet, the desert side becomes a thawed plains
  // strip. It reads as a transition belt instead of a hard temperature seam.
  if (ver >= 3) {
    const before = biome.slice();
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const i = y * MW + x;
      if (wArr[i] || before[i] !== 3) continue;
      let touchesSnow = false;
      for (let dy = -1; dy <= 1 && !touchesSnow; dy++) for (let dx = -1; dx <= 1 && !touchesSnow; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= MW || ny >= MH) continue;
        const j = ny * MW + nx;
        if (!wArr[j] && before[j] === 4) touchesSnow = true;
      }
      if (touchesSnow) biome[i] = 1;
    }
  }
  // Jungle only reaches desert across a belt of plains (or a river). From
  // version 2 the desert side of every jungle border is cut back to plains, so
  // the two never touch directly; a jungle that borders snow or rock gets the
  // same treatment, so jungle is always next to plains or water.
  if (ver >= 2) {
    const before = biome.slice();
    for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) {
      const i = y * MW + x;
      if (wArr[i] || before[i] !== 3) continue;
      let touchesJungle = false;
      for (let d = 1; d <= 4 && !touchesJungle; d++) { const j = nb(i, d); if (j >= 0 && before[j] === 2) touchesJungle = true; }
      if (touchesJungle) biome[i] = 1;
    }
    // Every jungle border needs plains directly beside it. Where the neighbour
    // is desert, rock or snow instead, that neighbour becomes a plains foot
    // slope, so jungle never meets another biome without a transition.
    const mid = biome.slice();
    for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) {
      const i = y * MW + x;
      if (wArr[i] || mid[i] !== 2) continue;
      let plains = false;
      const convert = [];
      for (let d = 1; d <= 4; d++) {
        const j = nb(i, d);
        if (j < 0 || wArr[j]) continue;
        if (mid[j] === 1) plains = true;
        else if (mid[j] !== 2 && mid[j] !== 0) convert.push(j);
      }
      if (!plains && convert.length) biome[convert[0]] = 1;
    }
  }
  // Trees follow the smoothed map and choose species suited to each biome. Rock
  // grows nothing at all: it gets boulders instead, so a mountain reads as stone
  // rather than a darker forest. The desert mixes several cacti.
  tArr.fill(0);
  for (let i = 0; i < N; i++) {
    if (wArr[i]) continue;
    const x = i % MW, y = i / MW | 0, b = biome[i];
    const dens = b === 2 ? 0.55 : b === 1 ? 0.18 : b === 3 ? 0.07 : b === 4 ? 0.11 : b === 5 ? 0.14 : 0;
    if (hash(x, y, seed + 3) >= dens) continue;
    const kind = hash(x, y, seed + 4), roll = hash(x, y, seed + 5);
    if (b === 1) tArr[i] = kind < 0.42 ? 2 : kind < 0.68 ? 3 : kind < 0.87 ? 4 : 7;
    else if (b === 2) tArr[i] = kind < 0.25 ? 5 : 6;
    else if (b === 3) tArr[i] = kind < 0.34 ? 8 : kind < 0.6 ? 9 : kind < 0.82 ? 10 : 11;
    else if (b === 4) tArr[i] = kind < 0.58 ? 1 : kind < 0.82 ? 3 : 4;
    else if (b === 5) tArr[i] = 12 + (roll < 0.45 ? 0 : roll < 0.8 ? 1 : 2);
  }
  // Resource fields: perlin-ish noise, far richer under rock.
  for (let i = 0; i < N; i++) {
    if (wArr[i]) continue;
    const x = i % MW, y = i / MW | 0;
    const rock = biome[i] === 5 ? 5 + 5 * hash(x, y, seed + 31) : 1;
    oilField[i] = Math.min(10, vnoise(x / 22, y / 22, seed + 21) * rock);
    gasField[i] = Math.min(10, vnoise(x / 26, y / 26, seed + 22) * rock);
  }
  // Coastal noise can leave specks offshore. Keep the mainland, the planned
  // islands and any sizeable piece a river left behind, and sink the rest.
  const label = new Uint8Array(N), st = new Int32Array(N), comps = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (wArr[s0] || label[s0]) continue;
    let qh = 0, qt = 0, sx = 0, sy = 0; st[qt++] = s0; label[s0] = 1;
    while (qh < qt) {
      const u = st[qh++], ux = u % MW, uy = u / MW | 0; sx += ux; sy += uy;
      for (let d = 1; d <= 4; d++) { const v = nb(u, d); if (v >= 0 && !wArr[v] && !label[v]) { label[v] = 1; st[qt++] = v; } }
    }
    comps.push({tile: s0, size: qt, cx: sx / qt, cy: sy / qt, keep: false});
  }
  if (!comps.length) return;            // no land at all: nothing to keep or sink
  let biggest = comps[0];
  for (const c of comps) if (c.size > biggest.size) biggest = c;
  biggest.keep = true;
  // A river mouth can leave a sizeable piece of land across the water. Keep it
  // as its own island rather than sinking it; only specks and slivers go.
  for (const c of comps) if (c.size >= 320) c.keep = true;
  // one component per planned island: the nearest one to its centre
  for (const s of isles) {
    let best = null, bd = Infinity;
    for (const c of comps) {
      if (c.keep) continue;
      const d = Math.hypot(c.cx - s.x, c.cy - s.y);
      if (d < bd) { bd = d; best = c; }
    }
    if (best && bd < s.r * 2.5) best.keep = true;
  }
  for (const c of comps) {
    if (c.keep) continue;
    let qh = 0, qt = 0; st[qt++] = c.tile; wArr[c.tile] = 1; biome[c.tile] = 0; tArr[c.tile] = 0;
    while (qh < qt) {
      const u = st[qh++];
      for (let d = 1; d <= 4; d++) {
        const v = nb(u, d);
        if (v >= 0 && !wArr[v]) { wArr[v] = 1; biome[v] = 0; tArr[v] = 0; st[qt++] = v; }
      }
    }
  }
}
