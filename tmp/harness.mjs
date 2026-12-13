// Temporary: load the game's scripts into Node with a stub DOM/canvas, so world
// generation and simulation can be inspected without a browser.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const FILES = [
  'js/texture.js', 'js/textures.generated.js', 'js/core.js', 'js/billboard.js', 'js/mood.js',
  'js/art.js', 'js/map.js', 'js/simulation.js', 'js/sickness.js', 'js/emergency.js',
  'js/metro.js', 'js/logistics.js', 'js/render.js', 'js/controls.js', 'js/ui.js', 'js/audio.js',
  'js/world.js', 'js/evolution.js', 'js/live.js', 'js/save.js', 'js/stats.js',
];

function makeCtx(w = 16, h = 16) {
  const noop = () => {};
  const target = {
    canvas: {width: w, height: h},
    getImageData: (x, y, iw = 1, ih = 1) => ({data: new Uint8ClampedArray(iw * ih * 4), width: iw, height: ih}),
    createImageData: (iw, ih) => ({data: new Uint8ClampedArray(iw * ih * 4), width: iw, height: ih}),
    createLinearGradient: () => ({addColorStop: noop}),
    createRadialGradient: () => ({addColorStop: noop}),
    createPattern: () => ({}),
    measureText: () => ({width: 4}),
    getLineDash: () => [],
    setLineDash: noop,
    putImageData: noop,
  };
  return new Proxy(target, {
    get(t, k) { if (k in t) return t[k]; if (typeof k === 'symbol') return undefined; return noop; },
    set(t, k, v) { t[k] = v; return true; },
  });
}

function makeCanvas(w = 16, h = 16) {
  const c = {width: w, height: h, style: {}, dataset: {}, classList: {add() {}, remove() {}, toggle() {}, contains() { return false; }}};
  c.getContext = () => makeCtx(c.width, c.height);
  c.addEventListener = () => {};
  c.getBoundingClientRect = () => ({left: 0, top: 0, width: c.width, height: c.height});
  return c;
}

function makeEl() {
  const el = {
    width: 100, height: 100, style: {}, dataset: {}, className: '', textContent: '', innerHTML: '', value: '', title: '',
    checked: false, disabled: false, children: [], childElementCount: 0, files: null,
    classList: {add() {}, remove() {}, toggle() {}, contains() { return false; }},
    append() {}, appendChild() {}, prepend() {}, remove() {}, replaceChildren() {}, insertBefore() {},
    setAttribute() {}, removeAttribute() {}, getAttribute() { return null; }, hasAttribute() { return false; },
    addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, click() {}, select() {}, scrollIntoView() {},
    querySelector() { return makeEl(); }, querySelectorAll() { return []; },
    getBoundingClientRect() { return {left: 0, top: 0, width: 100, height: 100}; },
    getContext() { return makeCtx(); },
  };
  el.firstChild = null;
  el.lastChild = null;
  return el;
}

const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: k => { store.delete(k); },
  key: i => [...store.keys()][i] ?? null,
  get length() { return store.size; },
  clear() { store.clear(); },
};
globalThis.document = {
  getElementById: () => makeEl(),
  createElement: tag => (tag === 'canvas' ? makeCanvas() : makeEl()),
  createElementNS: () => makeEl(),
  createTextNode: text => ({textContent: text}),
  querySelector: () => makeEl(),
  querySelectorAll: () => [],
  addEventListener() {}, removeEventListener() {},
  body: makeEl(), documentElement: makeEl(), head: makeEl(),
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.innerWidth = 1280;
globalThis.innerHeight = 800;
globalThis.devicePixelRatio = 1;
globalThis.Image = class { set src(v) { this.onload && this.onload(); } };
globalThis.Audio = class { constructor() { this.volume = 1; this.currentTime = 0; this.paused = true; } play() { return {catch() {}}; } pause() {} load() {} addEventListener() {} cloneNode() { return new globalThis.Audio(); } };
globalThis.AudioContext = class { constructor() { this.destination = {}; this.currentTime = 0; this.state = 'running'; } createGain() { return {gain: {value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}}, connect() {}, disconnect() {}}; } createOscillator() { return {frequency: {value: 440, setValueAtTime() {}, exponentialRampToValueAtTime() {}}, type: 'sine', connect() {}, start() {}, stop() {}}; } createBuffer() { return {getChannelData: () => new Float32Array(64)}; } createBufferSource() { return {buffer: null, connect() {}, start() {}, stop() {}}; } createBiquadFilter() { return {frequency: {value: 1}, connect() {}}; } resume() {} suspend() {} };
globalThis.fetch = async () => { throw new Error('no network'); };

for (const file of FILES) {
  const src = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  try {
    vm.runInThisContext(src, {filename: file});
  } catch (e) {
    console.error('FAILED loading', file, '-', e.message);
    throw e;
  }
}

// Scripts declare top-level `const`/`let`, which live in the realm's global
// lexical scope rather than on globalThis. Test code therefore runs through the
// same scope with runInThisContext, exactly like a browser script tag.
export function run(code) {
  return vm.runInThisContext(code, {filename: 'probe.js'});
}
