import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SU from 'three/addons/utils/SkeletonUtils.js';

export const LOOK_OPTS = {
  top: ['#b31b1b', '#f2efe8', '#222428', '#2f4f7f', '#5c6b4f', '#d9a441', '#7a3e6b', '#e3e7ea'],
  bottom: ['#2c3440', '#1d1e22', '#4f5a6b', '#857563', '#cfc6b4', '#6b2f2f'],
  skin: ['#f3d2bd', '#e6b896', '#c99572', '#a5704f', '#7a4f36', '#4f3426'],
  hair: ['#1c1714', '#4a3022', '#8a5a33', '#c9a06a', '#d9d3c7', '#9b3d24'],
};
export const randomLook = () => Object.fromEntries(Object.entries(LOOK_OPTS).map(([k, v]) => [k, v[Math.floor(Math.random() * v.length)]]));

function chestTex(color) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const g = cv.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 256, 256);
  const c = new THREE.Color(color), light = c.r * 0.3 + c.g * 0.59 + c.b * 0.11 > 0.6;
  g.fillStyle = light ? '#b31b1b' : '#f4f1ea'; g.font = '600 44px Georgia, serif'; g.textAlign = 'center'; g.fillText('CORNELL', 128, 120);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// A small low-poly person, ~1.75 m. pivot at the feet.
export function makePerson(look, { logo = true, bike = false, real = true, model, statue } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const mats = { top: M(look.top), bottom: M(look.bottom), skin: M(look.skin), hair: M(look.hair), shoe: M('#ececec') };
  const box = (w, h, d, m, x, y, z, parent = body) => { const g = new THREE.BoxGeometry(w, h, d); const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); return me; };
  const limb = (x, y, parent = body) => { const g = new THREE.Group(); g.position.set(x, y, 0); parent.add(g); return g; };
  const torso = box(0.42, 0.58, 0.24, mats.top, 0, 1.17, 0);
  if (logo) {
    const fm = [mats.top, mats.top, mats.top, mats.top, new THREE.MeshStandardMaterial({ map: chestTex(look.top), roughness: 0.85 }), mats.top];
    torso.material = fm; mats.front = fm[4];
  }
  const head = box(0.25, 0.27, 0.25, mats.skin, 0, 1.62, 0);
  box(0.27, 0.1, 0.27, mats.hair, 0, 1.76, 0); box(0.27, 0.16, 0.08, mats.hair, 0, 1.68, 0.11);
  box(0.03, 0.04, 0.01, M('#222'), -0.06, 1.63, -0.126); box(0.03, 0.04, 0.01, M('#222'), 0.06, 1.63, -0.126);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const L = limb(s * 0.11, 0.88); box(0.17, 0.82, 0.19, mats.bottom, 0, -0.41, 0, L); box(0.18, 0.1, 0.28, mats.shoe, 0, -0.83, -0.04, L); legs.push(L);
    const A = limb(s * 0.28, 1.42); box(0.12, 0.56, 0.14, mats.top, 0, -0.27, 0, A); box(0.1, 0.1, 0.1, mats.skin, 0, -0.58, 0, A); arms.push(A);
  }
  let bikeG = null;
  {
    bikeG = new THREE.Group(); root.add(bikeG); bikeG.visible = bike;
    const fm = new THREE.MeshStandardMaterial({ color: '#b31b1b', roughness: 0.4, metalness: 0.5 }), tm = new THREE.MeshStandardMaterial({ color: '#1b1b1b', roughness: 0.8 });
    for (const z of [-0.55, 0.55]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.04, 6, 18), tm); w.rotation.y = Math.PI / 2; w.position.set(0, 0.35, z); w.castShadow = true; bikeG.add(w); }
    const bar = (len, x, y, z, rx) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 5), fm); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; bikeG.add(m); };
    bar(1.0, 0, 0.62, 0, Math.PI / 2); bar(0.6, 0, 0.6, 0.3, 0.5); bar(0.62, 0, 0.62, -0.42, -0.35); bar(0.5, 0, 1.0, -0.5, 0); bar(0.3, 0, 0.82, 0.2, 0.2);
    const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 5), tm); hb.rotation.z = Math.PI / 2; hb.position.set(0, 1.08, -0.5); bikeG.add(hb);
  }
  const umbrella = new THREE.Group(); umbrella.visible = false; body.add(umbrella);
  {
    const um = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
    const pos = [], col = [], R = 0.78, red = new THREE.Color('#b31b1b').convertSRGBToLinear(), wht = new THREE.Color('#f4f1ea').convertSRGBToLinear();
    for (let i = 0; i < 8; i++) {
      const a0 = i / 8 * Math.PI * 2, a1 = (i + 1) / 8 * Math.PI * 2, c = i % 2 ? wht : red;
      pos.push(0, 0.3, 0, Math.cos(a1) * R, 0, Math.sin(a1) * R, Math.cos(a0) * R, 0, Math.sin(a0) * R);
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); cg.computeVertexNormals();
    const canopy = new THREE.Mesh(cg, um); canopy.position.y = 2.2; canopy.castShadow = true;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.35, 5), M('#2a2a2a')); pole.position.y = 1.65;
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 4, 8, Math.PI), M('#2a2a2a')); hook.position.set(0.045, 0.98, 0); hook.rotation.z = Math.PI;
    umbrella.add(canopy, pole, hook); umbrella.position.set(0.24, 0, -0.42);
  }
  root.userData = { body, legs, arms, mats, bike: bikeG, head, umbrella, phase: Math.random() * 6, look: { ...look }, statue };
  if (real) { root.userData.model = model ?? (Math.random() < 0.6 ? 'rpm' : 'mich'); crowd.push(root); if (RIG) rig(root); }
  return root;
}

// Realistic skinned humans (three.js example avatars) driven by retargeted Mixamo clips.
// The box person above stays as the fallback while they load, and its limb groups remain the
// pose API: other modules set arms[i].rotation.x and finishPeople() aims the real bones to match.
const MODELS = {
  rpm: { file: 'readyplayer.me.glb', yaw: 0, pre: '', hide: ['Wolf3D_Headwear'], hair: true },
  mich: { file: 'Michelle.glb', yaw: Math.PI, pre: 'mixamorig' },
};
const crowd = [];
let RIG = null;
export const peopleReady = (async () => {
  const L = new GLTFLoader(), base = './data/people/';
  const [anims, ...g] = await Promise.all([fetch(base + 'anims.json').then(r => r.json()), ...Object.values(MODELS).map(m => L.loadAsync(base + m.file))]);
  RIG = {};
  Object.keys(MODELS).forEach((k, i) => { RIG[k] = { scene: g[i].scene, clips: Object.fromEntries(anims[k].map(c => [c.name, THREE.AnimationClip.parse(c)])) }; });
  for (const p of crowd) rig(p);
})().catch(e => console.warn('people models unavailable', e));

// Forget a person removed from the scene so its model and animation state can be freed.
export function dropPerson(p) {
  const i = crowd.indexOf(p); if (i >= 0) crowd.splice(i, 1);
  const r = p.userData.rig; if (r) { r.mixer.stopAllAction(); r.mixer.uncacheRoot(r.m); }
}

const WHITE = new THREE.Color('#ffffff');
function rig(p) {
  const u = p.userData, M = MODELS[u.model], R = RIG[u.model];
  if (!R || u.rig) return;
  const shadow = u.body.children.some(o => o.isMesh && o.castShadow);
  u.body.traverse(o => { if (o.isMesh && !isIn(o, u.umbrella)) o.visible = false; });
  const m = SU.clone(R.scene); m.rotation.y = M.yaw;
  const mats = {};
  m.traverse(o => {
    if (!o.isMesh) return;
    if (M.hide?.includes(o.name)) { o.visible = false; return; }
    o.material = u.statue ?? o.material.clone(); mats[o.name] = o.material;
    o.castShadow = shadow || !!u.statue; o.frustumCulled = false;
  });
  u.body.add(m);
  const mixer = new THREE.AnimationMixer(m), act = {};
  for (const [n, c] of Object.entries(R.clips)) { act[n] = mixer.clipAction(c); act[n].play(); act[n].setEffectiveWeight(n === 'Idle' ? 1 : 0); }
  mixer.update(Math.random() * 2);
  const b = n => m.getObjectByName(M.pre + n);
  u.rig = { m, mixer, act, mats, w: { Idle: 1, Walk: 0, Run: 0 },
    arm: ['Left', 'Right'].map(s => [b(s + 'Arm'), b(s + 'ForeArm'), b(s + 'Hand')]),
    leg: ['Left', 'Right'].map(s => [b(s + 'UpLeg'), b(s + 'Leg'), b(s + 'Foot')]) };
  if (M.hair) addHair(m, b('Head'), mats, u.statue);
  if (!u.statue) setLook(p, u.look);
}
// The sample model only ships with a hat, so give it a short haircut instead of a bald head.
const hairGeo = (() => {
  const g = new THREE.SphereGeometry(0.114, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), z = pos.getZ(i);
    if (z > 0 && y < 0.035) pos.setY(i, Math.max(y, 0.035 - z * 0.05)); // keep the forehead clear
  }
  g.scale(1, 0.98, 1.1); g.translate(0, 0.088, -0.012); g.computeVertexNormals(); return g;
})();
function addHair(m, head, mats, statue) {
  if (!head) return;
  m.updateMatrixWorld(true);
  const k = m.getWorldScale(_a).x / head.getWorldScale(_b).x;
  const mat = statue ?? new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.75 });
  const h = new THREE.Mesh(hairGeo, mat); h.scale.setScalar(k); h.castShadow = true; h.frustumCulled = false;
  head.add(h); mats.__hair = mat;
}
const isIn = (o, g) => { for (; o; o = o.parent) if (o === g) return true; return false; };

function lookRig(p, look) {
  const u = p.userData, m = u.rig.mats;
  if (u.model === 'rpm') {
    const solid = (k, c) => { const x = m[k]; if (!x) return; x.map = null; x.color.set(c); x.roughness = 0.9; x.needsUpdate = true; };
    solid('Wolf3D_Outfit_Top', look.top); solid('Wolf3D_Outfit_Bottom', look.bottom);
    const sk = new THREE.Color(look.skin).lerp(WHITE, 0.25);
    for (const k of ['Wolf3D_Head', 'Wolf3D_Body']) m[k]?.color.copy(sk);
    m.Wolf3D_Beard?.color.set(look.hair).lerp(WHITE, 0.15);
    m.__hair?.color.set(look.hair);
  }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _e = new THREE.Euler();
function aim(bone, child, rx, rz, body) {
  _d.set(0, -1, 0).applyEuler(_e.set(-rx, 0, rz)).transformDirection(body.matrixWorld);
  bone.getWorldPosition(_a); child.getWorldPosition(_b); _c.subVectors(_b, _a).normalize();
  _q.setFromUnitVectors(_c, _d); bone.parent.getWorldQuaternion(_p);
  bone.quaternion.premultiply(_p.clone().invert().multiply(_q).multiply(_p));
  bone.updateMatrixWorld(true);
}
function blendRig(u, dt, speed, pose) {
  const r = u.rig, walk = pose === 'walk', tgt = { Idle: 1, Walk: 0, Run: 0 };
  if (walk && speed > 0.3) { const k = THREE.MathUtils.smoothstep(speed, 3.2, 5.5); tgt.Idle = 0; tgt.Walk = 1 - k; tgt.Run = k; }
  const f = 1 - Math.exp(-dt * 8);
  for (const n in r.w) { r.w[n] += (tgt[n] - r.w[n]) * f; r.act[n].setEffectiveWeight(r.w[n]); }
  r.act.Walk.timeScale = THREE.MathUtils.clamp(speed / 1.6, 0.6, 3);
  r.act.Run.timeScale = THREE.MathUtils.clamp(speed / 5.2, 0.7, 2.4);
  r.mixer.update(dt);
  r.dirty = true; r.pose = pose; r.swing = [u.arms[0].rotation.x, u.arms[1].rotation.x];
}
// Call once per frame after every system has set its gestures, right before rendering.
export function finishPeople() {
  for (const p of crowd) {
    const u = p.userData, r = u.rig;
    if (!r || !r.dirty || !p.visible || !p.parent) continue;
    r.dirty = false;
    const free = r.pose === 'walk';
    const armOn = [0, 1].map(i => !free || Math.abs(u.arms[i].rotation.x - r.swing[i]) > 1e-3 || (i === 0 && u.waveT > 0));
    if (!armOn[0] && !armOn[1] && free && !u.umbrella.visible) continue;
    p.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const [up, fore, hand] = r.arm[i];
      if (i === 1 && u.umbrella.visible && !armOn[1]) { aim(up, fore, 0.35, 0.12, u.body); aim(fore, hand, -1.35, 0, u.body); continue; }
      if (!armOn[i]) continue;
      const rx = u.arms[i].rotation.x, rz = u.arms[i].rotation.z;
      if (i === 1 && u.umbrella.visible) { aim(up, fore, 0.35, 0.12, u.body); aim(fore, hand, -1.35, 0, u.body); continue; }
      aim(up, fore, rx, rz, u.body); aim(fore, hand, rx * 1.05, rz, u.body);
    }
    if (!free) for (let i = 0; i < 2; i++) {
      const [up, knee, foot] = r.leg[i], lx = u.legs[i].rotation.x;
      aim(up, knee, lx, 0, u.body); aim(knee, foot, r.pose === 'bike' ? lx + 1.35 : lx * 0.4 + (r.pose === 'air' ? 0.6 : 0), 0, u.body);
    }
  }
}

export function setLook(p, look) {
  p.userData.look = { ...look };
  if (p.userData.rig) lookRig(p, look);
  const m = p.userData.mats;
  m.top.color.set(look.top); m.bottom.color.set(look.bottom); m.skin.color.set(look.skin); m.hair.color.set(look.hair);
  if (m.front) { m.front.map?.dispose(); m.front.map = chestTex(look.top); m.front.needsUpdate = true; }
}

// pose: 'walk' | 'bike' | 'fly' | 'air'; speed in m/s
export function animatePerson(p, dt, speed, pose) {
  const u = p.userData; u.phase += dt * Math.min(speed, 9) * 2.1;
  const s = Math.sin(u.phase), amp = Math.min(0.9, speed * 0.16);
  u.bike.visible = pose === 'bike';
  u.body.rotation.set(0, 0, 0); u.body.position.set(0, 0, 0);
  if (pose === 'bike') {
    u.body.position.set(0, -0.1, 0.12); u.body.rotation.x = -0.35;
    u.legs[0].rotation.x = -1.1 + Math.sin(u.phase * 1.4) * 0.5; u.legs[1].rotation.x = -1.1 - Math.sin(u.phase * 1.4) * 0.5;
    u.arms[0].rotation.x = u.arms[1].rotation.x = -1.05;
  } else if (pose === 'fly') {
    u.body.rotation.x = -1.35; u.body.position.set(0, 1.2, 0.9);
    u.arms[0].rotation.x = u.arms[1].rotation.x = -2.9 + Math.sin(u.phase * 0.3) * 0.05;
    u.legs[0].rotation.x = 0.08 + s * 0.06; u.legs[1].rotation.x = 0.08 - s * 0.06;
  } else if (pose === 'air') {
    u.legs[0].rotation.x = -0.5; u.legs[1].rotation.x = 0.3; u.arms[0].rotation.x = -2.2; u.arms[1].rotation.x = -2.0;
  } else {
    u.legs[0].rotation.x = s * amp; u.legs[1].rotation.x = -s * amp;
    u.arms[0].rotation.x = -s * amp * 0.8; u.arms[1].rotation.x = s * amp * 0.8;
    u.body.position.y = Math.abs(Math.cos(u.phase)) * amp * 0.06;
  }
  if (u.rig) blendRig(u, dt, speed, pose);
  if (u.umbrella.visible) { u.arms[1].rotation.x = 1.05; u.arms[1].rotation.z = 0.15; } else u.arms[1].rotation.z = 0;
  if (u.waveT > 0) { u.waveT -= dt; u.arms[0].rotation.x = -2.75; u.arms[0].rotation.z = -0.25 + Math.sin(u.waveT * 16) * 0.3; } else u.arms[0].rotation.z = 0;
}
