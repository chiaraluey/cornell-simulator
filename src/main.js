import * as THREE from 'three';
import { loadWorld, buildWorld, snowUniform } from './world.js';
import { makeSky, ithacaParts, ithacaDate, goldenHourMinute } from './sky.js';
import { makeHistory } from './history.js';
import { makePerson, setLook, animatePerson, LOOK_OPTS, randomLook, finishPeople, dropPerson } from './character.js';
import { makeTower } from './tower.js';
import { makeLandmarks } from './landmarks.js';
import { Audio } from './audio.js';
import { makeCornell } from './cornell.js';
import { makeLamps } from './lamps.js';
import { makePeople } from './people.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

const $ = id => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;
if (touch) document.body.classList.add('touch');

// ---------- renderer ----------
const canvas = $('c');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'high-performance', logarithmicDepthBuffer: false }); }
catch (e) { $('note').textContent = 'Your browser or graphics card does not support WebGL 2, which Cornell Simulator needs.'; throw e; }
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
const gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
const softGPU = /swiftshader|llvmpipe|software/i.test(gpu);
let store = {};
try { store = JSON.parse(localStorage.getItem('cornellsim') || '{}') || {}; } catch { }
const save = () => { try { localStorage.setItem('cornellsim', JSON.stringify(store)); } catch { } };
const settings = Object.assign({ q: softGPU || touch ? 'low' : 'ultra', labels: true, npc: true, sound: true, fov: 60, north: false, fps: false, moon: false, fast: false, giant: false }, store.settings || {});
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 60000);
const canBloom = !!(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: !touch && renderer.extensions.has('EXT_color_buffer_float') ? 4 : 0 }));
composer.addPass(new RenderPass(scene, camera));
const ao = new GTAOPass(scene, camera, 1, 1);
ao.updateGtaoMaterial({ radius: 2.2, distanceExponent: 1.6, thickness: 1.6, scale: 1.15, samples: 12, screenSpaceRadius: false });
ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
ao.normalMaterial.side = THREE.DoubleSide;
composer.addPass(ao);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.55, 0.85);
composer.addPass(bloom); composer.addPass(new OutputPass());
// Film look: gentle S-curve, teal shadows and warm highlights, lens fringing, vignette and grain.
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, night: { value: 0 }, wet: { value: 0 }, lowSun: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float t, night, wet, lowSun; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5; float r2 = dot(d, d);
      vec2 o = d * r2 * 0.012;
      vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.18 - 0.12 * night - 0.1 * wet);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.34);
      c += mix(vec3(-0.012, 0.004, 0.022), vec3(0.03, 0.012, -0.018), smoothstep(0.15, 0.85, l)) * (1.0 - 0.5 * night);
      c += lowSun * smoothstep(0.38, 0.88, l) * vec3(0.09, 0.045, 0.015);
      c *= 1.0 - 0.42 * pow(r2 * 2.2, 1.35);
      c += (h(vUv * 1024.0 + fract(t) * 91.7) - 0.5) * (0.022 + 0.02 * night);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
});
composer.addPass(grade);
const sizeAO = () => { const r = renderer.getPixelRatio(); if (ao.enabled) ao.setSize(innerWidth * r, innerHeight * r); else ao.setSize(1, 1); }; // free AO buffers when off
function applyQuality() {
  const hi = settings.q !== 'low'; ao.enabled = settings.q === 'ultra';
  renderer.setPixelRatio(Math.min(devicePixelRatio, hi ? 1.75 : 1) * (softGPU ? 0.6 : 1));
  composer.setPixelRatio(renderer.getPixelRatio()); sizeAO();
  renderer.shadowMap.enabled = hi; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight); sizeAO(); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
applyQuality(); resize();
const sky = makeSky(scene, renderer);
const audio = new Audio();

// ---------- state ----------
const look = Object.assign(randomLook(), store.look || {});
const player = makePerson(look, { model: look.who }); scene.add(player);
const P = { pos: player.position, vy: 0, yaw: 0, heading: 0, speed: 0, mode: 'walk', grounded: true, onTower: false, flyV: new THREE.Vector3() };
const cam = { view: 0, side: 1, fp: false, yaw: 0, pitch: 0.28, dist: 6, target: new THREE.Vector3(), dragging: false, lastDrag: -10 };
const keys = new Set();
let W = null, tower = null, started = false, titleT = 0;
const savedTime = store.time;
const timeS = {
  real: savedTime ? !!savedTime.real : false,
  min: Number.isFinite(savedTime?.min) ? savedTime.min : goldenHourMinute(),
  dayOff: Number.isFinite(savedTime?.dayOff) ? savedTime.dayOff : 0,
};
const wx = { real: true, kind: 'clear', live: null, snowGround: false };

// ---------- loading ----------
const bar = $('bar').firstElementChild;
const data = await loadWorld(f => { bar.style.width = (f * 92).toFixed(0) + '%'; });
$('note').textContent = 'Building Ithaca';
await new Promise(r => setTimeout(r, 30));
W = buildWorld(scene, data, settings);
const landmarks = makeLandmarks(scene, W);
const lamps = await makeLamps(scene, W);
const lantern = new THREE.PointLight('#ffd3a0', 0, 45, 1.5); scene.add(lantern);
const KX = W.world.k[0], KZ = W.world.k[1], [OLAT, OLON] = W.world.origin;
const telDir = new THREE.Vector3(), telLast = new THREE.Vector3(); let telT = 0, telV = 0;
function updateTelemetry(now) {
  const lat = OLAT - P.pos.z / KZ, lon = OLON + P.pos.x / KX, dt = (now - telT) / 1000;
  if (telT && dt > 0) telV += (Math.hypot(P.pos.x - telLast.x, P.pos.z - telLast.z) / dt - telV) * 0.5;
  telLast.copy(P.pos); telT = now;
  camera.getWorldDirection(telDir);
  const hdg = (Math.round(Math.atan2(telDir.x, -telDir.z) * 180 / Math.PI) + 360) % 360;
  $('telemetry').innerHTML = `<b>${lat.toFixed(4)}°N ${(-lon).toFixed(4)}°W</b> · ELEV <b>${Math.round(P.pos.y)} M</b> · HDG <b>${String(hdg).padStart(3, '0')}°</b> · <b>${(telV * 2.237).toFixed(1)}</b> MPH`;
}
const ll = (lat, lon) => [(lon - OLON) * KX, -(lat - OLAT) * KZ];
const AREAS = [
  ['Ho Plaza', 42.44700, -76.48485, 'Central Campus'], ['Arts Quad', 42.44890, -76.48385, 'Central Campus'],
  ['Libe Slope', 42.44790, -76.48710, 'West of Central Campus'], ['Beebe Lake', 42.45130, -76.47760, 'Fall Creek'],
  ['Ithaca Falls', 42.45290, -76.49200, 'Fall Creek Gorge'], ['Triphammer Falls', 42.45095, -76.48035, 'Beebe Lake dam'],
  ['Suspension Bridge', 42.45205, -76.48606, 'Fall Creek Gorge'], ['Cascadilla Gorge', 42.44330, -76.49050, 'Collegetown'],
  ['Collegetown', 42.44200, -76.48550, 'College Ave'], ['The Commons', 42.43935, -76.49800, 'Downtown Ithaca'],
  ['Engineering Quad', 42.44470, -76.48250, 'South Campus'], ['Ag Quad', 42.44870, -76.47800, 'East Campus'],
  ['Schoellkopf Field', 42.44450, -76.47760, 'Athletics'], ['North Campus', 42.45550, -76.47860, 'First-year housing'],
  ['West Campus', 42.44720, -76.49010, 'Residential houses'], ['Fall Creek Gorge', 42.45230, -76.48900, 'Gorge'],
  ['Thurston Avenue Bridge', 42.45161, -76.48164, 'Fall Creek Gorge'], ['Fall Creek', 42.45550, -76.49200, 'Neighborhood'],
].map(([n, la, lo, s]) => { const [x, z] = ll(la, lo); return { name: n, x, z, sub: s, area: true }; });
const tRec = W.blds.find(b => b.name === 'McGraw Tower');
tower = makeTower(scene, tRec, W, AREAS[0]);

// places
const byName = new Map();
for (const b of W.blds) if (b.name && !/^\d/.test(b.name)) {
  const a = (b.maxx - b.minx) * (b.maxz - b.minz), o = byName.get(b.name);
  if (!o || a > o.a) byName.set(b.name, { name: b.name, x: b.cx, z: b.cz, b, a, sub: 'Building' });
}
const PLACES = [...AREAS, ...byName.values()];
const BIG = new Set(['McGraw Tower', 'Uris Library', 'Olin Library', 'Sage Chapel', 'Willard Straight Hall', 'Bailey Hall', 'Barton Hall', 'Goldwin Smith Hall', 'Statler Hall', 'Sibley Hall', 'Lincoln Hall', 'Morrill Hall', 'McGraw Hall', 'White Hall', 'Rockefeller Hall', 'Baker Laboratory', 'Duffield Hall', 'Mann Library', 'Anabel Taylor Hall', 'Klarman Hall', 'Day Hall', 'Schoellkopf Memorial Hall']);
const LBL = PLACES.filter(p => !p.area).map(p => ({ ...p, big: BIG.has(p.name), y: p.b.top + 4 }));
for (const a of AREAS) LBL.push({ ...a, big: false, y: W.groundAt(a.x, a.z) + 12, area: true });
const towerTopLbl = LBL.find(l => l.name === 'McGraw Tower'); if (towerTopLbl) towerTopLbl.y = tower.topY + 4;

// Spawn at the foot of McGraw Tower, facing it.
const spawn = () => {
  const [x, z] = tower.groundExit();
  P.pos.set(x, W.groundAt(x, z), z);
  P.yaw = Math.atan2(-(tower.x - x), -(tower.z - z)); cam.yaw = P.yaw; cam.pitch = -0.2;
};
spawn();

// ---------- NPCs ----------
const npcs = [];
const PATHS = W.world.paths.filter(p => p.length >= 4).map(p => { const pts = []; for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]); let L = 0; const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, cum, L }; }).filter(p => p.L > 25);
const pathAt = (p, s) => { let i = 1; while (i < p.cum.length - 1 && p.cum[i] < s) i++; const t = (s - p.cum[i - 1]) / ((p.cum[i] - p.cum[i - 1]) || 1), a = p.pts[i - 1], b = p.pts[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[0] - a[0], b[1] - a[1])]; };
function placeNPC(n) {
  const near = PATHS.filter(p => { const m = p.pts[p.pts.length >> 1]; return Math.hypot(m[0] - P.pos.x, m[1] - P.pos.z) < 220; });
  if (!near.length) { n.root.visible = false; n.path = null; return; }
  n.path = near[Math.floor(Math.random() * near.length)]; n.s = Math.random() * n.path.L; n.dir = Math.random() < 0.5 ? 1 : -1;
  n.v = 1.1 + Math.random() * 0.5; n.root.visible = true; n.side = (Math.random() - 0.5) * 1.6;
}
function syncNPCs() {
  const want = settings.npc ? (settings.q !== 'low' ? 34 : 14) : 0;
  while (npcs.length < want) { const root = makePerson(randomLook(), { logo: false }); root.traverse(o => o.castShadow = false); scene.add(root); const n = { root }; placeNPC(n); npcs.push(n); }
  while (npcs.length > want) {
    const gone = npcs.pop(); S?.release(gone); const r = gone.root; scene.remove(r); dropPerson(r);
    r.traverse(o => { if (!o.isMesh) return; o.geometry.dispose(); for (const m of [].concat(o.material)) { m.map?.dispose(); m.dispose(); } });
  }
}
syncNPCs();
let umbOff = false, S = null;
function tickNPCs(dt) {
  const wet = wx.kind === 'rain' || wx.kind === 'storm';
  for (const n of npcs) {
    n.root.userData.umbrella.visible = wet && n.root.id % 5 !== 0 && !(n.fight > 0);
    if (S && S.drive(n, dt, W.groundAt)) { animatePerson(n.root, dt, n.anim || 0, 'walk'); S.animate(n, dt); continue; }
    if (!n.path) { if (Math.random() < 0.01) placeNPC(n); continue; }
    n.s += n.v * dt * n.dir;
    if (n.s < 0 || n.s > n.path.L) { n.dir *= -1; n.s = Math.max(0, Math.min(n.path.L, n.s)); }
    const [x, z, a] = pathAt(n.path, n.s), ox = Math.cos(a) * n.side, oz = -Math.sin(a) * n.side;
    n.root.position.set(x + ox, 0, z + oz); n.root.position.y = W.groundAt(x + ox, z + oz, W.terrain.at(x, z) + 0.5);
    n.root.rotation.y = a + (n.dir > 0 ? Math.PI : 0);
    if (Math.hypot(x - P.pos.x, z - P.pos.z) > 260) placeNPC(n);
    if (n.root.visible) { animatePerson(n.root, dt, n.v, 'walk'); S?.animate(n, dt); }
  }
}

// ---------- title ----------
const title = $('title');
title.classList.add('live'); $('note').textContent = softGPU ? 'Graphics acceleration is off, so this will be slow. Enable it in your browser for the full experience.' : 'Ready';
bar.style.width = '100%';
const fade = (fn) => { $('fade').classList.add('on'); setTimeout(() => { fn(); $('fade').classList.remove('on'); }, 380); };
function start() {
  if (started) return; started = true; audio.unlock(settings.sound); showHints();
  cam.intro = INTRO; document.body.classList.add('cine');
  fade(() => { title.classList.add('off'); $('hud').hidden = false; $('lookPanel').hidden = true; });
  if (!store.welcomed) { store.welcomed = true; save(); setTimeout(() => { $('welcome').hidden = false; }, INTRO * 1000); return; }
  toast(`${touch ? 'Drag to look, stick to move.' : 'WASD to move, Shift to run.'} Ithaca right now: ${wx.live ? Math.round(wx.live.t) + '°F, ' + wx.live.label.toLowerCase() : WXN[wx.kind].toLowerCase()}. Open the bucket list (B) for Cornell things to do.`);
}
$('menu').addEventListener('click', e => { const a = e.target.closest('button')?.dataset.act; if (a === 'play') start(); if (a === 'look') openLook(); });

// ---------- panels ----------
const panels = ['searchPanel', 'timePanel', 'setPanel', 'lookPanel', 'bucketPanel', 'welcome'];
const closePanels = except => panels.forEach(p => { if (p !== except) $(p).hidden = true; });
const toggle = id => { const h = !$(id).hidden; closePanels(); $(id).hidden = h; if (!h) document.exitPointerLock?.(); return !h; };
$('searchBtn').onclick = () => { if (toggle('searchPanel')) { $('q').value = ''; doSearch(); $('q').focus(); } };
$('timeBtn').onclick = () => toggle('timePanel');
$('setBtn').onclick = () => toggle('setPanel');
$('bucketBtn').onclick = () => toggle('bucketPanel');
$('lookBtn').onclick = () => openLook();
$('locBtn').onclick = () => { cam.yaw = P.yaw; cam.pitch = 0.28; toast('You are near ' + $('placeName').textContent); };
let toastT;
function toast(s) { const t = $('toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }

// search
function doSearch() {
  const q = $('q').value.trim().toLowerCase();
  let list = PLACES.map(p => ({ p, d: Math.hypot(p.x - P.pos.x, p.z - P.pos.z) }));
  if (q) list = list.filter(({ p }) => p.name.toLowerCase().includes(q)).sort((a, b) => (a.p.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.p.name.toLowerCase().startsWith(q) ? 0 : 1) || a.d - b.d);
  else list = list.filter(({ p }) => p.area || BIG.has(p.name)).sort((a, b) => a.d - b.d);
  const ul = $('results'); ul.innerHTML = '';
  list.slice(0, 40).forEach(({ p, d }, i) => {
    const li = document.createElement('li'); li.tabIndex = 0; if (i === 0) li.className = 'sel';
    li.innerHTML = `<b></b><span>${p.sub} · ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'}</span>`;
    li.firstChild.textContent = p.name; li.onclick = () => go(p); ul.appendChild(li);
  });
}
$('q').addEventListener('input', doSearch);
$('q').addEventListener('keydown', e => {
  const items = [...$('results').children], i = items.findIndex(x => x.classList.contains('sel'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[i]?.classList.remove('sel'); const j = Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))); items[j]?.classList.add('sel'); items[j]?.scrollIntoView({ block: 'nearest' }); }
  if (e.key === 'Enter') items[Math.max(0, i)]?.click();
  if (e.key === 'Escape') closePanels();
  e.stopPropagation();
});
function go(p) {
  if (C.sledding) C.stopSled();
  C.stopDash();
  closePanels();
  fade(() => {
    let x = p.x, z = p.z;
    if (p.b) { // stand just outside the building, on the side facing the camera's current yaw
      const r = Math.max(p.b.maxx - p.b.minx, p.b.maxz - p.b.minz) / 2 + 10;
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; const tx = p.x + Math.sin(a) * r, tz = p.z + Math.cos(a) * r; if (!W.buildingAt(tx, tz)) { x = tx; z = tz; break; } }
    }
    tower.leave(P); P.onTower = false;
    if (P.mode === 'fly') P.pos.set(x, W.groundAt(x, z) + 60, z); else P.pos.set(x, W.groundAt(x, z), z);
    P.vy = 0; P.yaw = Math.atan2(-(p.x - x), -(p.z - z)) || P.yaw; cam.yaw = P.yaw; cam.pitch = P.mode === 'fly' ? 0.45 : 0.24;
    if (!started) start();
  });
  toast(p.name);
}

// time + weather
const tod = $('tod');
const saveTime = () => { if (timeS.real) timeS.dayOff = 0; store.time = { ...timeS }; save(); };
tod.value = timeS.min;
$('realTime').checked = timeS.real;
function simDate() {
  if (timeS.real) return new Date();
  const now = ithacaParts(new Date()), base = new Date(Date.UTC(now.y, now.mo - 1, now.d + timeS.dayOff));
  return ithacaDate(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), timeS.min);
}
const fmtT = m => { const h = Math.floor(m / 60) % 24, mm = String(Math.floor(m % 60)).padStart(2, '0'); return `${(h + 11) % 12 + 1}:${mm} ${h < 12 ? 'AM' : 'PM'}`; };
$('realTime').onchange = e => { timeS.real = e.target.checked; timeS.dayOff = 0; if (!timeS.real) timeS.min = ithacaParts(new Date()).min; saveTime(); };
tod.oninput = () => { timeS.real = false; $('realTime').checked = false; timeS.min = +tod.value; saveTime(); };
$('dPrev').onclick = () => { if (timeS.real) { timeS.real = false; $('realTime').checked = false; timeS.min = ithacaParts(new Date()).min; } timeS.dayOff--; saveTime(); };
$('dNext').onclick = () => { if (timeS.real) { timeS.real = false; $('realTime').checked = false; timeS.min = ithacaParts(new Date()).min; } timeS.dayOff++; saveTime(); };
const WXN = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', snow: 'Snow', storm: 'Thunderstorm' };
const wxBtns = [...$('wxSeg').children];
const setWx = k => { wx.kind = k; wx.dirty = true; if (k === 'snow' && !wx.snowGround) { wx.snowGround = true; $('snowGround').checked = true; } wxBtns.forEach(b => b.classList.toggle('on', b.dataset.w === k)); audio.weather(k); };
$('wxSeg').onclick = e => { const k = e.target.dataset.w; if (!k) return; wx.real = false; $('realWx').checked = false; setWx(k); };
$('realWx').onchange = e => { wx.real = e.target.checked; if (wx.real) applyLiveWx(); };
$('snowGround').onchange = e => { wx.snowGround = e.target.checked; };
setWx('clear');
function applyLiveWx() {
  const l = wx.live; if (!l) { $('wxLabel').textContent = ''; return; }
  $('wxLabel').textContent = `${Math.round(l.t)}°F ${l.label}`;
  if (wx.real) { setWx(l.kind); wx.snowGround = l.snow > 0.01; $('snowGround').checked = wx.snowGround; }
}
async function fetchWx() {
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=42.4475&longitude=-76.4851&current=weather_code,temperature_2m,snow_depth&temperature_unit=fahrenheit&timezone=America%2FNew_York');
    const c = (await r.json()).current, code = c.weather_code;
    const kind = code >= 71 && code <= 77 || code === 85 || code === 86 ? 'snow' : code >= 51 && code <= 67 || code >= 80 && code <= 82 ? 'rain' : code >= 95 ? 'storm' : code >= 2 ? 'cloudy' : 'clear';
    const label = { clear: code === 0 ? 'Clear' : 'Mostly clear', cloudy: code >= 45 && code <= 48 ? 'Fog' : code === 2 ? 'Partly cloudy' : 'Cloudy', rain: 'Rain', snow: 'Snow', storm: 'Thunderstorm' }[kind];
    wx.live = { kind, label, t: c.temperature_2m, snow: c.snow_depth || 0 }; applyLiveWx();
  } catch { $('wxLabel').textContent = '(unavailable)'; }
}
fetchWx(); setInterval(fetchWx, 15 * 60000);

// settings
const qBtns = [...$('qSeg').children];
const syncSet = () => { qBtns.forEach(b => b.classList.toggle('on', b.dataset.q === settings.q)); $('labelsOn').checked = settings.labels; $('npcOn').checked = settings.npc; $('soundOn').checked = settings.sound; $('fov').value = settings.fov; $('northOn').checked = settings.north; $('fpsOn').checked = settings.fps; $('fps').hidden = !settings.fps;
  $('funMoon').checked = settings.moon; $('funFast').checked = settings.fast; $('funGiant').checked = settings.giant; player.scale.setScalar(settings.giant ? 3 : 1);
  camera.fov = settings.fov; camera.updateProjectionMatrix(); store.settings = settings; save(); };
$('qSeg').onclick = e => { if (!e.target.dataset.q) return; settings.q = e.target.dataset.q; applyQuality(); syncNPCs(); syncSet(); };
$('labelsOn').onchange = e => { settings.labels = e.target.checked; syncSet(); };
$('npcOn').onchange = e => { settings.npc = e.target.checked; syncNPCs(); syncSet(); };
$('soundOn').onchange = e => { settings.sound = e.target.checked; audio.enable(settings.sound); syncSet(); };
for (const [id, k] of [['northOn', 'north'], ['fpsOn', 'fps'], ['funMoon', 'moon'], ['funFast', 'fast'], ['funGiant', 'giant']]) $(id).onchange = e => { settings[k] = e.target.checked; syncSet(); };
$('fov').oninput = e => { settings.fov = +e.target.value; syncSet(); };
const setTab = t => { for (const b of $('setTabs').children) b.classList.toggle('on', b.dataset.t === t); for (const sec of $('setPanel').querySelectorAll('section')) sec.hidden = sec.dataset.t !== t; };
$('setTabs').onclick = e => { const t = e.target.dataset.t; if (t) setTab(t); };
const KEYS = [['Move', [['Forward', 'W'], ['Back', 'S'], ['Left', 'A'], ['Right', 'D'], ['Run', 'Shift'], ['Jump', 'Space'], ['Walk / bike / fly', '1 2 3']]],
  ['Do things', [['Talk, climb, play, sled', 'E'], ['Throw a snowball', 'G'], ['Umbrella', 'U']]],
  ['Camera', [['Next view', 'F'], ['Swap shoulder', 'Q'], ['First person', 'V'], ['Look around', 'Drag'], ['Zoom', 'Scroll']]],
  ['World', [['Search places', '/'], ['Open map', 'M'], ['Minimap north-up', 'Y'], ['Time and weather', 'T'], ['Bucket list', 'B'], ['Show FPS', '`'], ['This help', 'H']]],
  ['Flying', [['Up', 'Space'], ['Down', 'Q'], ['Fast', 'Shift']]]];
$('keyList').innerHTML = KEYS.map(([h, rows]) => `<h4>${h}</h4>` + rows.map(([a, k]) => `<div><span>${a}</span><kbd>${k}</kbd></div>`).join('')).join('');
const openHelp = () => { closePanels(); $('setPanel').hidden = false; setTab('controls'); };
$('welcomeKeys').onclick = () => { $('welcome').hidden = true; openHelp(); };
$('welcomeGo').onclick = () => { $('welcome').hidden = true; };
syncSet();

// character
function openLook() {
  closePanels(); $('lookPanel').hidden = false;
  const sw = $('swatches'); sw.innerHTML = '';
  for (const [k, cols] of Object.entries(LOOK_OPTS)) {
    if (k === 'who') continue;
    const row = document.createElement('div'); row.className = 'sw-row';
    row.innerHTML = `<span>${{ top: 'Top', bottom: 'Pants', skin: 'Skin', hair: 'Hair' }[k]}</span><div class="sw"></div>`;
    for (const c of cols) { const b = document.createElement('button'); b.style.background = c; b.title = c; b.classList.toggle('on', look[k] === c); b.onclick = () => { look[k] = c; setLook(player, look); store.look = look; save(); openLook(); }; row.lastChild.appendChild(b); }
    sw.appendChild(row);
  }
}
$('lookRandom').onclick = () => { Object.assign(look, randomLook()); setLook(player, look); store.look = look; save(); openLook(); };
$('lookDone').onclick = () => { $('lookPanel').hidden = true; };

// modes
const modeBtns = [...$('modes').children];
function setMode(m) {
  if (P.onTower && m !== 'fly') { toast('Take the stairs down first'); return; }
  if (m === P.mode) return;
  if (C.sledding) C.stopSled();
  if (P.onTower) { tower.leave(P, true); P.onTower = false; }
  P.mode = m; modeBtns.forEach(b => b.classList.toggle('on', b.dataset.m === m));
  if (m === 'fly') { P.vy = 0; P.pos.y += 3; cam.dist = 16; cam.pitch = 0.35; } else { cam.dist = m === 'bike' ? 8 : 6; P.heading = P.yaw; }
  $('keys').innerHTML = m === 'fly' ? '<kbd>Space</kbd> up <kbd>Q</kbd> down <kbd>Shift</kbd> fast <kbd>H</kbd> all controls'
    : m === 'bike' ? '<kbd>W</kbd> pedal <kbd>S</kbd> brake <kbd>A D</kbd> steer <kbd>H</kbd> all controls'
      : '<kbd>E</kbd> interact <kbd>B</kbd> bucket list <kbd>H</kbd> all controls';
  showHints();
}
let hintT = 0;
function showHints() { $('keys').classList.remove('quiet'); clearTimeout(hintT); hintT = setTimeout(() => $('keys').classList.add('quiet'), 25000); }
$('modes').onclick = e => { const m = e.target.closest('button')?.dataset.m; if (m) setMode(m); };

// ---------- input ----------
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
  const k = e.key.toLowerCase();
  if (e.target.tagName === 'INPUT' && (k === ' ' || k.startsWith('arrow'))) return;
  if (!started) { if (k === 'enter' || k === ' ') start(); return; }
  if (k === '/') { e.preventDefault(); $('searchBtn').click(); return; }
  if (S?.open && /^[1-6]$/.test(k)) { S.choose(+k - 1); return; }
  if (k === 'escape' && S?.open) { S.close(); return; }
  if (k === 'escape') { closePanels(); $('bigmap').hidden = true; return; }
  if (k === 'm') { toggleMap(); return; }
  if (k === 't') { toggle('timePanel'); return; }
  if (k === 'b') toggle('bucketPanel');
  if (k === '1') setMode('walk'); if (k === '2') setMode('bike'); if (k === '3') setMode('fly');
  if (k === 'f') { cam.fp = false; cam.view = (cam.view + 1) % 3; cam.dist = [6, 13, 3.2][cam.view] * (P.mode === 'fly' ? 2.6 : 1); toast(['Standard view', 'Wide view', 'Over the shoulder'][cam.view]); }
  if (k === 'q' && P.mode !== 'fly') { cam.side *= -1; }
  if (k === 'v') { cam.fp = !cam.fp; toast(cam.fp ? 'First person' : 'Third person'); }
  if (k === 'y') { settings.north = !settings.north; syncSet(); toast(settings.north ? 'Minimap north-up' : 'Minimap follows you'); }
  if (k === '`') { settings.fps = !settings.fps; syncSet(); }
  if (k === 'h') { if ($('setPanel').hidden) openHelp(); else closePanels(); }
  if (k === 'p') photo();
  if (k === 'e') interact();
  if (k === 'g') C.throwBall();
  if (k === 'u') { umbOff = !umbOff; toast(umbOff ? 'Umbrella away' : 'Umbrella out when it rains'); }
  if (k === ' ') e.preventDefault();
  keys.add(k === 'arrowup' ? 'w' : k === 'arrowdown' ? 's' : k === 'arrowleft' ? 'a' : k === 'arrowright' ? 'd' : k);
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys.delete(k === 'arrowup' ? 'w' : k === 'arrowdown' ? 's' : k === 'arrowleft' ? 'a' : k === 'arrowright' ? 'd' : k); });
addEventListener('blur', () => keys.clear());
const stick = { id: null, x: 0, y: 0 };
const looks = new Map();
canvas.addEventListener('pointerdown', e => {
  closePanels();
  if (document.pointerLockElement === canvas) return;
  // dragging always works; mouse look is a bonus where the page may lock the pointer (not inside some embeds)
  canvas.setPointerCapture(e.pointerId); looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType === 'mouse' && started && settings.mlook !== false) try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { }
});
// GTA-style mouse look: click the world to steer the camera with the mouse, Esc to get the cursor back
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas) return;
  cam.yaw -= e.movementX * 0.0032; cam.pitch = Math.max(-0.35, Math.min(1.45, cam.pitch + e.movementY * 0.0026)); cam.lastDrag = performance.now();
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) looks.clear(); if (document.pointerLockElement === canvas && !store.lockHint) { store.lockHint = true; save(); toast('Mouse look on. Press Esc to get your cursor back.'); } });
canvas.addEventListener('pointermove', e => {
  const l = looks.get(e.pointerId); if (!l || document.pointerLockElement === canvas) return;
  const s = e.pointerType === 'touch' ? 0.008 : 0.005;
  cam.yaw -= (e.clientX - l.x) * s; cam.pitch = Math.max(-0.35, Math.min(1.45, cam.pitch + (e.clientY - l.y) * s * 0.8));
  l.x = e.clientX; l.y = e.clientY; cam.lastDrag = performance.now();
});
const endLook = e => looks.delete(e.pointerId);
canvas.addEventListener('pointerup', endLook); canvas.addEventListener('pointercancel', endLook);
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.max(2.5, Math.min(P.mode === 'fly' ? 120 : 40, cam.dist * (1 + Math.sign(e.deltaY) * 0.12))); }, { passive: false });
const st = $('stick'), knob = st.firstElementChild;
st.addEventListener('pointerdown', e => { st.setPointerCapture(e.pointerId); stick.id = e.pointerId; moveStick(e); });
const moveStick = e => { if (e.pointerId !== stick.id) return; const r = st.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2); const L = Math.hypot(x, y); if (L > 1) { x /= L; y /= L; } stick.x = x; stick.y = y; knob.style.transform = `translate(${x * 36}px, ${y * 36}px)`; };
st.addEventListener('pointermove', moveStick);
const endStick = () => { stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; };
st.addEventListener('pointerup', endStick); st.addEventListener('pointercancel', endStick);
const jb = $('jump');
jb.addEventListener('pointerdown', e => { e.preventDefault(); keys.add(' '); }); jb.addEventListener('pointerup', () => keys.delete(' ')); jb.addEventListener('pointercancel', () => keys.delete(' '));
$('act').onclick = () => interact(); $('snowb').onclick = () => C.throwBall(); $('prompt').onclick = () => interact();

// ---------- McGraw Tower interaction ----------
let promptAct = null;
function interact() { if (promptAct) promptAct(); }
function updatePrompt() {
  let text = null; promptAct = null;
  const d = Math.hypot(P.pos.x - tower.x, P.pos.z - tower.z);
  const cp = C.sledding || !(P.onTower || d < tower.r + 7) ? C.prompt() : null;
  const sp = !P.onTower && !C.sledding && S ? S.prompt() : null;
  if (sp && (!cp || cp[0] === 'Sled down this hill')) [text, promptAct] = sp;
  else if (cp) [text, promptAct] = cp;
  else if (P.onTower) {
    if (!tower.playing() && tower.atKeys(P.pos)) { text = 'Play the chimes'; promptAct = () => { tower.play(audio, settings.sound); toast('Far Above Cayuga\u2019s Waters'); C.check('chimes'); }; }
    else { text = 'Take the 161 steps back down'; promptAct = () => fade(() => { tower.leave(P); P.onTower = false; }); }
  } else if (d < tower.r + 7 && P.mode !== 'fly' && Math.abs(P.pos.y - tower.baseY) < 6) {
    text = 'Climb the 161 steps of McGraw Tower'; promptAct = () => fade(() => { if (P.mode === 'bike') setMode('walk'); tower.enter(P); P.onTower = true; C.check('tower'); P.vy = 0; cam.dist = 8; cam.pitch = 0.3; const q = Math.PI / 2; cam.yaw = tower.faceYaw + Math.round((cam.yaw - tower.faceYaw) / q) * q; });
  }
  $('snowb').hidden = !(wx.snowGround && P.mode === 'walk' && !C.sledding);
  $('prompt').hidden = !text; $('act').hidden = !text; if (text) $('promptText').textContent = text;
}

// ---------- maps ----------
const mapImg = new Image(); mapImg.src = 'data/aerial_sm.jpg';
const [ix0, ix1, iz0, iz1] = W.bounds;
const mm = $('minimap'), mctx = mm.getContext('2d');
function drawMini() {
  if (!mapImg.complete) return;
  const S = mm.width, span = P.mode === 'fly' ? 900 : 320, sx = mapImg.width / (ix1 - ix0), sz = mapImg.height / (iz1 - iz0);
  mctx.save(); mctx.clearRect(0, 0, S, S); mctx.beginPath(); mctx.arc(S / 2, S / 2, S / 2, 0, 7); mctx.clip();
  mctx.fillStyle = '#4a5a4e'; mctx.fillRect(0, 0, S, S);
  const ry = settings.north ? 0 : cam.yaw;
  mctx.translate(S / 2, S / 2); mctx.rotate(ry); const k = S / span;
  mctx.drawImage(mapImg, (P.pos.x - ix0) * sx - span / 2 * sx, (P.pos.z - iz0) * sz - span / 2 * sz, span * sx, span * sz, -S / 2, -S / 2, S, S);
  mctx.fillStyle = '#fff'; mctx.font = '600 20px Rajdhani, sans-serif'; mctx.textAlign = 'center'; mctx.shadowColor = '#000'; mctx.shadowBlur = 6;
  const nx = (tower.x - P.pos.x) * k, nz = (tower.z - P.pos.z) * k;
  if (Math.hypot(nx, nz) < S / 2 - 12) { mctx.fillStyle = '#b31b1b'; mctx.beginPath(); mctx.arc(nx, nz, 7, 0, 7); mctx.fill(); }
  for (const n of npcs) if (n.root.visible) { const x = (n.root.position.x - P.pos.x) * k, z = (n.root.position.z - P.pos.z) * k; mctx.fillStyle = 'rgba(255,255,255,.7)'; mctx.fillRect(x - 2, z - 2, 4, 4); }
  mctx.rotate(-ry);
  mctx.fillStyle = '#fff'; mctx.fillText('N', Math.sin(ry) * -(S / 2 - 18), -Math.cos(ry) * (S / 2 - 18) + 7);
  mctx.rotate(-(P.yaw - ry)); mctx.fillStyle = '#b31b1b'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 3;
  mctx.beginPath(); mctx.moveTo(0, -14); mctx.lineTo(10, 11); mctx.lineTo(0, 5); mctx.lineTo(-10, 11); mctx.closePath(); mctx.stroke(); mctx.fill();
  mctx.restore();
}
mm.onclick = () => toggleMap();
const bm = $('bigmap'), bmc = $('bigmapC'), bctx = bmc.getContext('2d');
// any panel, card or dialogue with buttons gives the mouse cursor back
const cursorPanels = new Set([...panels, 'talk', 'bigmap']);
new MutationObserver(ms => { if (ms.some(m => cursorPanels.has(m.target.id) && !m.target.hidden)) document.exitPointerLock?.(); })
  .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
let bmRect = null;
addEventListener('resize', () => { if (!bm.hidden) drawBig(); });
function toggleMap() { bm.hidden = !bm.hidden; if (!bm.hidden) { closePanels(); drawBig(); document.exitPointerLock?.(); } }
function drawBig() {
  const dpr = Math.min(devicePixelRatio, 2), w = innerWidth, h = innerHeight; bmc.width = w * dpr; bmc.height = h * dpr; bmc.style.width = w + 'px'; bmc.style.height = h + 'px';
  bctx.setTransform(dpr, 0, 0, dpr, 0, 0); bctx.fillStyle = '#101214'; bctx.fillRect(0, 0, w, h);
  const s = Math.min((w - 40) / (ix1 - ix0), (h - 80) / (iz1 - iz0)), mw = (ix1 - ix0) * s, mh = (iz1 - iz0) * s, ox = (w - mw) / 2, oy = (h - mh) / 2 - 10;
  bmRect = { ox, oy, s, w, h };
  bctx.drawImage(mapImg, ox, oy, mw, mh);
  bctx.font = '500 12px Rajdhani, sans-serif'; bctx.textAlign = 'center';
  for (const p of PLACES) if (p.area || BIG.has(p.name)) { const x = ox + (p.x - ix0) * s, y = oy + (p.z - iz0) * s; bctx.fillStyle = 'rgba(0,0,0,.55)'; const tw = bctx.measureText(p.name).width + 10; bctx.fillRect(x - tw / 2, y - 9, tw, 18); bctx.fillStyle = p.area ? '#fff' : '#ffd7d7'; bctx.fillText(p.name, x, y + 4); }
  const px = ox + (P.pos.x - ix0) * s, py = oy + (P.pos.z - iz0) * s;
  bctx.fillStyle = '#b31b1b'; bctx.strokeStyle = '#fff'; bctx.lineWidth = 3; bctx.beginPath(); bctx.arc(px, py, 8, 0, 7); bctx.fill(); bctx.stroke();
}
bmc.onclick = e => {
  const { ox, oy, s, w, h } = bmRect, r = bmc.getBoundingClientRect(), cx = (e.clientX - r.left) * w / r.width, cy = (e.clientY - r.top) * h / r.height, x = (cx - ox) / s + ix0, z = (cy - oy) / s + iz0;
  if (x < ix0 || x > ix1 || z < iz0 || z > iz1) { bm.hidden = true; return; }
  bm.hidden = true; let best = null, bd = 40; for (const p of PLACES) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
  go(best && !best.b ? best : { name: best?.name || 'Here', x, z, b: W.buildingAt(x, z) });
};

// ---------- labels ----------
const labelDiv = $('labels'), pool = [], labelSizes = new Map(), previousLabels = new Set();
const v3 = new THREE.Vector3();
addEventListener('resize', () => labelSizes.clear());
document.fonts?.ready.then(() => labelSizes.clear());
const measureLabel = document.createElement('div');
measureLabel.className = 'lbl';
measureLabel.style.cssText = 'position:absolute;left:-10000px;top:0;display:block;visibility:hidden;transform:none;';
labelDiv.appendChild(measureLabel);
const labelZones = '#place, #telemetry, #minimap, #prompt, #toast, #modes, .hud-tr, #compass, #clock, #fps, #race, #keys, #talk, #hist.on, #arrive.on, #stamp.on, #stick, #jump, #act, #snowb, .panel:not([hidden]), .welcome:not([hidden]), #bigmap:not([hidden]), [role="dialog"]:not([hidden]), dialog[open]';
function visibleRect(el) {
  if (!el || !el.getClientRects().length) return null;
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return null;
  }
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null;
}
const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const padRect = r => ({ left: r.left - 6, top: r.top - 6, right: r.right + 6, bottom: r.bottom + 6, width: r.width + 12, height: r.height + 12 });
function measuredLabel(cls, name) {
  const key = `${cls}\0${name}`;
  let size = labelSizes.get(key);
  if (!size) {
    measureLabel.className = cls;
    measureLabel.textContent = name;
    size = { width: measureLabel.offsetWidth, height: measureLabel.offsetHeight };
    labelSizes.set(key, size);
  }
  return { key, ...size };
}
function layoutBlockers() {
  const rects = [];
  for (const el of document.querySelectorAll(labelZones)) {
    if (el.id === 'toast' && !el.textContent.trim()) continue;
    const r = visibleRect(el);
    if (r) rects.push(r);
  }
  for (const el of document.querySelectorAll('.bubble')) {
    const r = visibleRect(el);
    if (r) rects.push(r);
  }
  return rects;
}
function fadeLabel(el) {
  if (el.dataset.hiding === 'true') return;
  el.dataset.hiding = 'true';
  el.style.opacity = '0';
  clearTimeout(el.hideTimer);
  el.hideTimer = setTimeout(() => {
    if (el.dataset.hiding === 'true') el.style.display = 'none';
  }, 220);
}
function updateLabels() {
  const blockers = layoutBlockers();
  const overlayOpen = document.body.classList.contains('talking') ||
    document.querySelector('.panel:not([hidden]), .welcome:not([hidden]), .talk:not([hidden]), .hist.on, #bigmap:not([hidden]), [role="dialog"]:not([hidden]), dialog[open]');
  const show = settings.labels && started && !overlayOpen;
  const range = P.mode === 'fly' ? 1400 : 380, cands = [];
  v3.set(P.pos.x, P.pos.y + 1, P.pos.z).project(camera);
  const px = (v3.x + 1) / 2 * innerWidth, py = (1 - v3.y) / 2 * innerHeight, pw = Math.max(90, innerHeight / Math.max(1, cam.cur ?? cam.dist) * 0.9);
  if (show) for (const l of LBL) {
    const d = Math.hypot(l.x - camera.position.x, l.z - camera.position.z);
    if (d > (l.big ? range * 1.6 : l.area ? (P.mode === 'fly' ? range * 2 : 0) : P.mode === 'fly' ? 250 : 110) || d < 8) continue;
    v3.set(l.x, l.y, l.z).project(camera); if (v3.z > 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.05) continue;
    const sx = (v3.x + 1) / 2 * innerWidth, sy = (1 - v3.y) / 2 * innerHeight;
    if (player.visible && Math.abs(sx - px) < pw && Math.abs(sy - py) < pw * 1.4) continue;
    const cls = 'lbl' + (l.big ? ' big' : '') + (l.area ? ' area' : ''), m = measuredLabel(cls, l.name);
    const rect = padRect({ left: sx - m.width / 2, top: sy - m.height, right: sx + m.width / 2, bottom: sy, width: m.width, height: m.height });
    const basePr = d * (l.big ? 0.4 : l.area ? 0.6 : 1);
    cands.push({ l, d, sx, sy, cls, key: m.key, rect, pr: basePr * (previousLabels.has(m.key) ? 0.7 : 1) });
  }
  cands.sort((a, b) => a.pr - b.pr);
  const placed = [], selected = new Map(), priorRects = new Map(), fadingRects = new Map();
  for (const el of pool) {
    const key = el.dataset.labelKey, r = visibleRect(el);
    if (!key || !r) continue;
    if (el.dataset.hiding === 'true') fadingRects.set(key, padRect(r));
    else priorRects.set(key, padRect(r));
  }
  for (const c of cands) {
    if (selected.size >= (P.mode === 'fly' ? 7 : 3)) break;
    const overlaps = blockers.some(r => intersects(c.rect, r)) ||
      placed.some(r => intersects(c.rect, r)) ||
      [...priorRects].some(([key, r]) => key !== c.key && intersects(c.rect, r)) ||
      [...fadingRects].some(([key, r]) => key !== c.key && intersects(c.rect, r));
    if (overlaps) continue;
    priorRects.delete(c.key);
    fadingRects.delete(c.key);
    placed.push(c.rect);
    selected.set(c.key, c);
  }
  const used = new Set();
  for (const [key, c] of selected) {
    let el = pool.find(p => p.dataset.labelKey === key);
    if (!el) {
      el = pool.find(p => p.style.display === 'none');
      if (!el) { el = document.createElement('div'); labelDiv.appendChild(el); pool.push(el); }
    }
    const wasHidden = el.style.display === 'none' || el.dataset.hiding === 'true';
    clearTimeout(el.hideTimer);
    el.dataset.hiding = 'false';
    el.dataset.labelKey = key;
    el.className = c.cls;
    if (el.textContent !== c.l.name) el.textContent = c.l.name;
    el.style.display = '';
    el.style.transform = `translate(${c.sx.toFixed(0)}px, ${c.sy.toFixed(0)}px) translate(-50%, -100%)`;
    if (wasHidden) { el.style.opacity = '0'; void el.offsetWidth; }
    el.style.opacity = Math.max(0, Math.min(1, (range * 1.6 - c.d) / 150)).toFixed(2);
    used.add(el);
  }
  for (const el of pool) if (!used.has(el)) fadeLabel(el);
  previousLabels.clear();
  for (const key of selected.keys()) previousLabels.add(key);
}

// ---------- location ----------
function updatePlace() {
  const b = W.buildingAt(P.pos.x, P.pos.z);
  let name = null, sub = '';
  if (P.onTower) { name = 'McGraw Tower'; sub = 'Belfry, 21 bells'; }
  else if (b && b.name) { name = b.name; sub = 'On the roof'; }
  else {
    let bd = 1e9, best = null;
    for (const p of PLACES) { const d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z) - (p.area ? 60 : (p.b ? Math.max(p.b.maxx - p.b.minx, p.b.maxz - p.b.minz) / 2 : 0)); if (d < bd) { bd = d; best = p; } }
    if (best && bd < 50) { name = best.name; sub = best.area ? best.sub : 'Near'; }
    else if (best && bd < 300) { name = 'Near ' + best.name; sub = ''; }
  }
  if (!name) name = P.pos.x < -700 ? 'Ithaca' : 'Cornell University';
  if (P.mode === 'fly') sub = `${Math.round((P.pos.y - W.groundAt(P.pos.x, P.pos.z)) * 3.28)} ft up`;
  $('placeName').textContent = name; $('placeSub').textContent = sub;
  if (P.mode !== 'fly' && sub && sub !== 'Near' && sub !== 'On the roof' && name !== lastArrive) {
    lastArrive = name; const now = performance.now();
    if ((arrived.get(name) ?? -1e9) < now - 90000) {
      arrived.set(name, now); const a = $('arrive');
      a.querySelector('.arrive-name').textContent = name; a.querySelector('.arrive-sub').textContent = sub;
      a.classList.remove('on'); void a.offsetWidth; a.classList.add('on');
    }
  }
}
let lastArrive = null; const arrived = new Map();

// ---------- compass ----------
const compass = (() => {
  const strip = $('compassStrip'), items = [];
  const add = (cls, text, x, z, b) => { const el = document.createElement('div'); el.className = 'cp ' + cls; el.textContent = text; strip.appendChild(el); const it = { el, x, z, b }; items.push(it); return it; };
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].forEach((t, i) => add('card' + (i % 2 ? ' minor' : ''), t, null, null, i * Math.PI / 4));
  add('lm', 'McGraw Tower', tower.x, tower.z);
  for (const n of ['Arts Quad', 'Libe Slope', 'Beebe Lake', 'Collegetown', 'The Commons', 'Engineering Quad', 'Ag Quad']) { const p = PLACES.find(q => q.name === n); if (p) add('lm', n, p.x, p.z); }
  const goal = add('lm goal', '', 0, 0); return { items, goal };
})();
const _cd = new THREE.Vector3();
function updateCompass() {
  const w = $('compass').clientWidth; camera.getWorldDirection(_cd);
  const head = Math.atan2(_cd.x, -_cd.z), tgt = C.raceTarget;
  $('compass').hidden = !tgt; if (!tgt) return;
  compass.goal.el.textContent = tgt ? tgt.name : ''; if (tgt) { compass.goal.x = tgt.x; compass.goal.z = tgt.z; }
  for (const it of compass.items) {
    if (it === compass.goal && !tgt) { it.el.style.display = 'none'; continue; }
    const b = it.b ?? Math.atan2(it.x - camera.position.x, -(it.z - camera.position.z));
    let d = b - head; d = Math.atan2(Math.sin(d), Math.cos(d));
    const far = it.b === undefined && it !== compass.goal && Math.hypot(it.x - P.pos.x, it.z - P.pos.z) < 40;
    if (Math.abs(d) > 1.3 || far) { it.el.style.display = 'none'; continue; }
    it.el.style.display = ''; it.el.style.transform = `translateX(${(w / 2 + d / 1.3 * w / 2).toFixed(1)}px) translateX(-50%)`;
  }
}

// ---------- photo mode and bucket-list stamps ----------
let photoReq = false;
function photo() { if (started) photoReq = true; }
function savePhoto() {
  photoReq = false;
  canvas.toBlob(b => {
    if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b);
    a.download = `cornell-${$('placeName').textContent.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
  const f = $('flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); toast('Photo saved to your downloads');
}
$('photoBtn').onclick = photo;
addEventListener('bucket', e => {
  const st = $('stamp'); $('stampN').textContent = `${e.detail.n}/${e.detail.of}`; $('stampT').textContent = e.detail.text;
  st.classList.remove('on'); void st.offsetWidth; st.classList.add('on'); if (audio.ctx) { audio.bell(784, audio.ctx.currentTime, 0.2); audio.bell(1175, audio.ctx.currentTime + 0.18, 0.18); }
});

// ---------- player physics ----------
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), mv = new THREE.Vector3();
function stepPlayer(dt) {
  const inF = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0) - stick.y, inR = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0) + stick.x;
  const run = keys.has('shift') || Math.hypot(stick.x, stick.y) > 0.92;
  fwd.set(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)); right.set(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
  const prev = P.pos.clone();
  if (P.mode === 'fly') {
    const sp = run ? 95 : 32, cp = Math.cos(cam.pitch);
    const f3 = new THREE.Vector3(-Math.sin(cam.yaw) * cp, -Math.sin(cam.pitch), -Math.cos(cam.yaw) * cp);
    mv.set(0, 0, 0).addScaledVector(f3, inF).addScaledVector(right, inR);
    if (keys.has(' ')) mv.y += 1; if (keys.has('q') || keys.has('control') || keys.has('c')) mv.y -= 1;
    if (mv.lengthSq() > 1) mv.normalize();
    P.flyV.lerp(mv.multiplyScalar(sp), 1 - Math.exp(-dt * 3));
    P.pos.addScaledVector(P.flyV, dt);
    const g = W.groundAt(P.pos.x, P.pos.z, P.pos.y) + 1.5; if (P.pos.y < g) P.pos.y = g;
    P.pos.y = Math.min(P.pos.y, 2200);
    const hs = Math.hypot(P.flyV.x, P.flyV.z); if (hs > 1) P.yaw = Math.atan2(-P.flyV.x, -P.flyV.z);
    P.speed = P.flyV.length();
  } else if (P.mode === 'bike') {
    const steer = -inR * dt * (1.9 - Math.min(1, P.speed / 14) * 0.8);
    P.heading += steer * (P.speed > 0.2 ? 1 : 0.6);
    const target = inF > 0 ? (run ? 16 : 10) * inF * (settings.fast ? 2.5 : 1) : 0;
    if (inF < 0) P.speed = Math.max(0, P.speed - dt * 12); else P.speed += (target - P.speed) * (1 - Math.exp(-dt * (target > P.speed ? 0.9 : 0.5)));
    // gravity on slopes
    const ahead = W.terrain.at(P.pos.x - Math.sin(P.heading) * 2, P.pos.z - Math.cos(P.heading) * 2) - W.terrain.at(P.pos.x, P.pos.z);
    P.speed = Math.max(0, Math.min(settings.fast ? 50 : 22, P.speed - ahead * dt * 2.2));
    P.pos.x -= Math.sin(P.heading) * P.speed * dt; P.pos.z -= Math.cos(P.heading) * P.speed * dt;
    P.yaw = P.heading;
    if (performance.now() - cam.lastDrag > 1200) cam.yaw += (angDiff(P.heading, cam.yaw)) * (1 - Math.exp(-dt * 2.5));
  } else if (C.sledding) C.stepSled(dt, inF, inR);
  else {
    mv.set(0, 0, 0).addScaledVector(fwd, inF).addScaledVector(right, inR); if (mv.lengthSq() > 1) mv.normalize();
    const sp = (run ? 10 : 4.6) * (P.onTower ? 0.5 : 1) * (settings.fast ? 3 : 1) * (settings.giant ? 2 : 1), want = mv.length() * sp;
    P.speed += (want - P.speed) * (1 - Math.exp(-dt * (!P.grounded ? 1.5 : want > P.speed ? 7 : 11)));
    if (mv.lengthSq() > 0.001) { const ty = Math.atan2(-mv.x, -mv.z); P.yaw += angDiff(ty, P.yaw) * (1 - Math.exp(-dt * (P.grounded ? 10 : 2))); P.pos.x += mv.x / mv.length() * P.speed * dt; P.pos.z += mv.z / mv.length() * P.speed * dt; }
  }
  if (P.mode !== 'fly') {
    if (P.onTower) tower.clamp(P.pos);
    else W.collide(P.pos, P.mode === 'bike' ? 0.6 : 0.35, P.pos.y, prev);
    const g = P.onTower ? tower.floorY : W.groundAt(P.pos.x, P.pos.z, P.pos.y + 0.01);
    if (P.grounded && keys.has(' ') && !C.sledding) { P.vy = (P.mode === 'bike' ? 4.5 : 5.2) * (settings.giant ? 1.6 : 1); P.grounded = false; }
    P.vy -= (settings.moon ? 3.2 : 20) * dt; P.pos.y += P.vy * dt;
    if (P.pos.y <= g + 0.02 || (P.grounded && P.pos.y - g < 0.6 && P.vy <= 0)) { P.pos.y = g; P.vy = 0; P.grounded = true; } else if (P.pos.y > g + 0.6) P.grounded = false;
  }
  const B = W.world.outer; P.pos.x = Math.max(B[0] + 50, Math.min(B[1] - 50, P.pos.x)); P.pos.z = Math.max(B[2] + 50, Math.min(B[3] - 50, P.pos.z));
  player.rotation.y = P.yaw;
  player.userData.umbrella.visible = !umbOff && (wx.kind === 'rain' || wx.kind === 'storm') && P.mode === 'walk' && !C.sledding && !P.onTower;
  const real = P.pos.distanceTo(prev) / Math.max(dt, 1e-4);
  animatePerson(player, dt, P.mode === 'walk' ? Math.min(real, 12) : P.speed, P.mode === 'fly' ? 'fly' : P.mode === 'bike' ? 'bike' : (!P.grounded || C.sledding ? 'air' : 'walk'));
}
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

// ---------- camera ----------
const camDir = new THREE.Vector3(), tmp = new THREE.Vector3(), finalCamPos = new THREE.Vector3(), INTRO = 5.5;
function updateCamera(dt) {
  const gs = settings.giant ? 3 : 1, sh = cam.view === 2 && P.mode !== 'fly' && !cam.fp ? 0.55 * cam.side * gs : 0;
  cam.target.lerp(tmp.set(P.pos.x + Math.cos(cam.yaw) * sh, P.pos.y + (P.mode === 'fly' ? 1.2 : 1.55) * gs, P.pos.z - Math.sin(cam.yaw) * sh), started ? 1 - Math.exp(-dt * 14) : 1);
  const cp = Math.cos(cam.pitch);
  camDir.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp);
  if (cam.intro > 0 && cam.fp) { cam.intro = 0; document.body.classList.remove('cine'); }
  if (cam.fp && P.mode !== 'fly' && !P.onTower) {
    if (camera.near !== 0.05) { camera.near = 0.05; camera.updateProjectionMatrix(); }
    camera.position.set(P.pos.x, P.pos.y + 1.66 * gs, P.pos.z);
    camera.lookAt(tmp.copy(camera.position).addScaledVector(camDir, -10)); player.visible = false; cam.cur = 0.8; return;
  }
  if (camera.near !== 0.3) { camera.near = 0.3; camera.updateProjectionMatrix(); }
  let d = cam.dist * gs;
  for (let t = 0.8; t < d; t += Math.max(0.6, d / 14)) {
    tmp.copy(cam.target).addScaledVector(camDir, t);
    const b = W.buildingAt(tmp.x, tmp.z);
    if (b && tmp.y < W.solidTopAt(b, tmp.x, tmp.z) && tmp.y > b.base - 2) { d = Math.max(0.8, t - 1.5); break; }
  }
  cam.cur = cam.cur === undefined ? d : (d < cam.cur ? d : cam.cur + (d - cam.cur) * (1 - Math.exp(-dt * 3)));
  camera.position.copy(cam.target).addScaledVector(camDir, cam.cur);
  if (cam.intro > 0) { // opening shot: swoop in from above Cayuga Lake to behind the player
    if (keys.size || looks.size) cam.intro = Math.min(cam.intro, 0.6);
    cam.intro -= dt; const t = 1 - Math.max(0, cam.intro) / INTRO, e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    finalCamPos.copy(camera.position);
    tmp.set(cam.target.x - 520 + Math.sin(t * 2.2) * 90, cam.target.y + 340, cam.target.z - 640);
    const ev = 1 - Math.sqrt(1 - e);
    camera.position.x = tmp.x + (finalCamPos.x - tmp.x) * e;
    camera.position.z = tmp.z + (finalCamPos.z - tmp.z) * e;
    camera.position.y = tmp.y + (finalCamPos.y - tmp.y) * ev;
    const b = W.buildingAt(camera.position.x, camera.position.z);
    if (b) { const top = W.solidTopAt(b, camera.position.x, camera.position.z) + 3; if (camera.position.y < top) camera.position.y = top; }
    if (cam.intro <= 0) document.body.classList.remove('cine');
  }
  const gy = W.groundAt(camera.position.x, camera.position.z, camera.position.y) + 0.4; if (camera.position.y < gy) camera.position.y = gy;
  camera.lookAt(cam.target);
  player.visible = cam.cur > 1.2;
}

// ---------- main loop ----------
const C = makeCornell({ scene, W, PLACES, P, player, tower, audio, toast, store, save, settings, wx, sky,
  setTime: m => { timeS.real = false; $('realTime').checked = false; timeS.min = m; saveTime(); },
  setSnow: v => { wx.snowGround = v; $('snowGround').checked = v; } });
S = makePeople({ scene, camera, P, npcs, PLACES, toast, wx, C, player, timeMin: () => ithacaParts(simDate()).min, placeName: () => $('placeName').textContent });
const hist = makeHistory({ PLACES, P, statues: C.statues });
C.setHooks({ targets: () => npcs, onNpcHit: n => S.hit(n) });
sky.onFlash(() => audio.thunder());
let fpsN = 0, fpsT = 0, last = performance.now(), acc = 0, frame = 0, lastHour = -1, treeT = 0, slow = 0;
function loop(now) {
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; frame++;
  const date = simDate(), parts = ithacaParts(date);
  if (!started) { // title fly-around
    titleT += dt;
    const a = titleT * 0.05 + 2.2;
    camera.position.set(tower.x + Math.sin(a) * 210, tower.baseY + 95, tower.z + Math.cos(a) * 210);
    camera.lookAt(tower.x, tower.baseY + 25, tower.z);
    cam.target.set(P.pos.x, P.pos.y + 1.55, P.pos.z);
  } else { stepPlayer(dt); updateCamera(dt); }
  if (settings.npc) tickNPCs(dt);
  tower.update(date, dt);
  C.update(dt, parts.min, started); if (started) S.update(dt);
  hist.update(dt, started && !P.onTower && P.mode !== 'fly');
  document.body.classList.toggle('talking', S.open);
  const focus = started ? P.pos : tmp.set(tower.x, tower.baseY, tower.z);
  const hi = settings.q !== 'low', ext = P.mode === 'fly' ? 420 : 110;
  const sc = sky.sun.shadow.camera; if (sc.right !== ext) { sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.updateProjectionMatrix(); }
  sky.update(date, wx.kind, focus); sky.tickPrecip(dt, camera.position);
  W.wallMat.emissiveIntensity = sky.state.night * 1.4;
  landmarks.setNight(sky.state.night);
  lamps.update(sky.state.night);
  lantern.position.set(P.pos.x, P.pos.y + 3.2, P.pos.z); lantern.intensity = started && P.mode !== 'fly' ? sky.state.night * 60 : 0;
  bloom.strength = 0.12 + 0.55 * sky.state.night;
  grade.uniforms.t.value = now / 1000; grade.uniforms.night.value = sky.state.night; grade.uniforms.wet.value = wx.kind === 'rain' || wx.kind === 'storm' ? 1 : 0;
  grade.uniforms.lowSun.value = (1 - THREE.MathUtils.smoothstep(sky.state.alt, 0, 12 * Math.PI / 180)) * (1 - sky.state.night);
  const sm = settings.q === 'ultra' ? 4096 : 2048; if (sky.sun.shadow.mapSize.x !== sm) { sky.sun.shadow.mapSize.setScalar(sm); sky.sun.shadow.map?.dispose(); sky.sun.shadow.map = null; }
  snowUniform.value += ((wx.snowGround ? 1 : 0) - snowUniform.value) * Math.min(1, dt * 0.8);
  if ((treeT -= dt) < 0) { treeT = 0.4; W.trees.update(camera.position, hi ? (P.mode === 'fly' ? 3200 : 1800) : (P.mode === 'fly' ? 1600 : 650)); }
  if (frame % 2 === 0) updateLabels();
  if (started) updateCompass();
  if (frame % 15 === 0 && started) { updateTelemetry(now); updatePlace(); updatePrompt(); drawMini(); store.pos = P.onTower ? null : [P.pos.x, P.pos.y, P.pos.z]; if (frame % 300 === 0) save(); }
  else if (frame % 3 === 0 && started) drawMini();
  if (frame % 30 === 0 || wx.dirty) {
    wx.dirty = false;
    const dl = date.toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' });
    $('clock').textContent = `${dl} · ${fmtT(parts.min)} · ${wx.live && wx.real ? Math.round(wx.live.t) + '°F ' + wx.live.label : WXN[wx.kind]}`;
    $('dateLabel').textContent = dl; $('todLabel').textContent = fmtT(parts.min);
    if (document.activeElement !== tod) tod.value = parts.min;
    const hr = Math.floor(parts.min / 60);
    if (lastHour !== -1 && hr !== lastHour && timeS.real && started && settings.sound && !C.concert) audio.strike(hr % 12 || 12, Math.hypot(P.pos.x - tower.x, P.pos.z - tower.z));
    lastHour = hr;
  }
  audio.update(P.mode === 'fly' ? P.speed : 0);
  fpsN++; if ((fpsT += raw) > 0.5) {
    const f = fpsN / fpsT; if (settings.fps) $('fps').textContent = Math.round(f) + ' fps'; fpsN = 0; fpsT = 0;
    slow = settings.q === 'ultra' && started && !softGPU && f < 28 ? slow + 1 : 0;
    if (slow > 10) { slow = 0; settings.q = 'high'; applyQuality(); syncSet(); toast('Graphics set to High to keep things smooth'); }
  }
  finishPeople();
  if (hi && canBloom) composer.render(); else renderer.render(scene, camera);
  if (photoReq) savePhoto();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
if (new URLSearchParams(location.search).has('play')) start();
const panelBtn = { searchBtn: 'searchPanel', timeBtn: 'timePanel', lookBtn: 'lookPanel', bucketBtn: 'bucketPanel', setBtn: 'setPanel' };
new MutationObserver(() => { for (const [b, p] of Object.entries(panelBtn)) $(b).classList.toggle('on', !$(p).hidden); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
window.__sim = { get S() { return S; }, ao, grade, npcs, C, wx, sky, camera, lamps, get frame() { return frame; }, P, cam, W, tower, setMode, go, PLACES, renderer, start, timeS, setWx };
