// Cornell-only things: bucket list, Ezra & A.D. White statues, traying, snowballs, Touchdown the bear, Dairy Bar, Chimes concerts.
import * as THREE from 'three';
import { makePerson, animatePerson, randomLook } from './character.js';

const LIST = [
  ['tower', 'Climb the 161 steps of McGraw Tower'],
  ['chimes', 'Play the Alma Mater on the Chimes'],
  ['dairy', 'Get a Bear Tracks cone at the Dairy Bar'],
  ['tray', 'Go traying down Libe Slope'],
  ['statues', 'See Ezra and A.D. White shake hands at midnight'],
  ['sunset', 'Watch the sunset from Libe Slope'],
  ['suspension', 'Cross the Suspension Bridge'],
  ['falls', 'Visit Ithaca Falls'],
  ['beebe', 'Walk by Beebe Lake'],
  ['collegetown', 'Hang out in Collegetown'],
  ['commons', 'Head downtown to the Commons'],
  ['touchdown', 'High-five Touchdown the bear'],
  ['snowball', 'Throw a snowball on the Arts Quad'],
  ['umbrella', 'Walk Ho Plaza in the rain with a Cornell umbrella'],
  ['hill', 'Sled down a hill that is not Libe Slope'],
  ['friend', 'Make a friend and walk across campus together'],
  ['fight', 'Start a snowball fight with another student'],
  ['dash', 'Finish the Campus Dash from Ho Plaza'],
];
const CONCERTS = [465, 790, 1080]; // 7:45 am, 1:10 pm, 6:00 pm

export function makeCornell({ scene, W, PLACES, P, player, tower, audio, toast, store, save, settings, wx, setTime, setSnow, sky }) {
  const done = new Set(store.bucket || []);
  const listEl = document.getElementById('bucketList'), countEl = document.getElementById('bucketCount');
  const render = () => {
    listEl.innerHTML = LIST.map(([id, l]) => `<li class="${done.has(id) ? 'done' : ''}">${l}</li>`).join('');
    countEl.textContent = `${done.size}/${LIST.length}`;
  };
  render();
  const check = id => {
    if (done.has(id)) return; done.add(id); store.bucket = [...done]; save(); render();
    dispatchEvent(new CustomEvent('bucket', { detail: { n: done.size, of: LIST.length, text: LIST.find(e => e[0] === id)[1] } }));
  };
  const place = n => PLACES.find(p => p.name === n);
  const dist = (p, x = P.pos.x, z = P.pos.z) => p ? Math.hypot(x - p.x, z - p.z) : Infinity;

  // ---- Ezra Cornell and A.D. White, facing each other across the Arts Quad
  const bronze = new THREE.MeshStandardMaterial({ color: '#86683f', metalness: 0.35, roughness: 0.5 });
  const stone = new THREE.MeshStandardMaterial({ color: '#a29c92', roughness: 0.9 });
  const statues = [];
  const M = place('McGraw Hall'), G = place('Goldwin Smith Hall');
  let mid = null;
  if (M && G) {
    const dx = G.x - M.x, dz = G.z - M.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    const outside = (p, s) => { let d = 0; while (d < L / 2 && W.buildingAt(p.x + ux * s * d, p.z + uz * s * d)) d += 1; return d + 14; };
    const dE = outside(M, 1), dA = outside(G, -1);
    const E = [M.x + ux * dE, M.z + uz * dE], A = [G.x - ux * dA, G.z - uz * dA];
    mid = [(E[0] + A[0]) / 2, (E[1] + A[1]) / 2];
    const yawTo = (a, b) => Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
    for (const [name, at, other] of [['Ezra Cornell', E, A], ['Andrew Dickson White', A, E]]) {
      const gy = W.groundAt(at[0], at[1]);
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.7, 1.6), stone); ped.position.set(at[0], gy + 0.85, at[1]); ped.castShadow = ped.receiveShadow = true; scene.add(ped);
      const s = makePerson(randomLook(), { logo: false, real: true, model: 't1', statue: bronze });
      s.traverse(o => { if (o.isMesh) { o.material = bronze; o.castShadow = true; } });
      s.scale.setScalar(1.35); s.position.set(at[0], gy + 1.7, at[1]); s.rotation.y = yawTo(at, other); scene.add(s);
      statues.push({ name, s, home: at, gy, yaw: s.rotation.y, t: 0 });
    }
    // painted footprints: red from Ezra, white from A.D. White, meeting in the middle
    const fg = new THREE.PlaneGeometry(0.17, 0.32); fg.rotateX(-Math.PI / 2);
    const mk = (color, from) => {
      const n = Math.floor(Math.hypot(mid[0] - from[0], mid[1] - from[1]) / 0.62) - 2, im = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ color, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }), Math.max(1, n));
      const fx = (mid[0] - from[0]), fz = (mid[1] - from[1]), fl = Math.hypot(fx, fz), ax = fx / fl, az = fz / fl, m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-ax, -az));
      for (let i = 0; i < n; i++) {
        const d = 1.4 + i * 0.62, side = i % 2 ? 0.13 : -0.13, x = from[0] + ax * d - az * side, z = from[1] + az * d + ax * side;
        m.compose(new THREE.Vector3(x, W.groundAt(x, z) + 0.04, z), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m);
      }
      im.receiveShadow = true; scene.add(im);
    };
    mk('#b31b1b', E); mk('#f4f4f4', A);
  }
  let met = false;
  function tickStatues(dt, min) {
    if (!mid) return;
    const midnight = min < 4 || min >= 1439;
    for (const st of statues) {
      st.t = Math.max(0, Math.min(1, st.t + (midnight ? dt : -dt) * 0.09));
      const hx = st.home[0], hz = st.home[1], ex = mid[0] + (hx - mid[0]) * (0.42 / Math.hypot(hx - mid[0], hz - mid[1])), ez = mid[1] + (hz - mid[1]) * (0.42 / Math.hypot(hx - mid[0], hz - mid[1]));
      const t = st.t, x = hx + (ex - hx) * t, z = hz + (ez - hz) * t, lift = Math.max(0, 1 - t * 8);
      const moving = t > 0 && t < 1;
      st.s.position.set(x, W.groundAt(x, z) + 1.7 * lift, z);
      st.s.rotation.y = midnight || t === 0 ? st.yaw : st.yaw + Math.PI;
      animatePerson(st.s, dt, moving ? 1.1 : 0, 'walk');
      if (t >= 1) st.s.userData.arms[1].rotation.x = -1.25 + Math.sin(performance.now() / 180) * 0.12;
    }
    const together = statues.every(s => s.t >= 1);
    if (together && !met) { met = true; if (dist({ x: mid[0], z: mid[1] }) < 120) { toast('At midnight, Ezra Cornell and A.D. White meet to shake hands'); check('statues'); } }
    if (!together) met = false;
  }

  // ---- Dairy Bar cone
  const S = place('Stocking Hall');
  const cone = new THREE.Group();
  { const c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 10), new THREE.MeshStandardMaterial({ color: '#c58f4e', roughness: 0.9 })); c.rotation.x = Math.PI; c.position.y = 0;
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), new THREE.MeshStandardMaterial({ color: '#ead6ae', roughness: 0.7 })); s.position.y = 0.1;
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), new THREE.MeshStandardMaterial({ color: '#4a2a18' })); f.position.set(0.03, 0.13, 0.02);
    cone.add(c, s, f); cone.position.set(0.3, 1.0, -0.22); cone.visible = false; player.add(cone); }
  let coneT = 0;

  // ---- Libe Slope traying
  const LS = place('Libe Slope');
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 0.75), new THREE.MeshStandardMaterial({ color: '#8a1b1b', roughness: 0.5 }));
  tray.position.y = 0.02; tray.visible = false; player.add(tray);
  let sled = null;
  const startSled = (libe = false) => {
    if (!wx.snowGround) { setSnow(true); toast('Fresh snow on Libe Slope. Grab a tray!'); }
    sled = { vx: -Math.sin(P.yaw) * 2, vz: -Math.cos(P.yaw) * 2, t: 0, run: 0, libe }; tray.visible = true;
  };
  const slope = () => { const x = P.pos.x, z = P.pos.z, e = 2, T = W.terrain; return Math.hypot(T.at(x + e, z) - T.at(x - e, z), T.at(x, z + e) - T.at(x, z - e)) / (2 * e); };
  const stopSled = () => { sled = null; tray.visible = false; P.speed = 0; };
  function stepSled(dt, inF, inR) {
    const x = P.pos.x, z = P.pos.z, e = 1.5, T = W.terrain;
    const gx = (T.at(x + e, z) - T.at(x - e, z)) / (2 * e), gz = (T.at(x, z + e) - T.at(x, z - e)) / (2 * e);
    sled.vx -= gx * 9.8 * dt; sled.vz -= gz * 9.8 * dt;
    let sp = Math.hypot(sled.vx, sled.vz);
    if (inF > 0 && sp < 3) { sled.vx -= Math.sin(P.yaw) * 2 * dt; sled.vz -= Math.cos(P.yaw) * 2 * dt; }
    const turn = -inR * dt * 1.3, c = Math.cos(turn), s = Math.sin(turn), vx = sled.vx * c + sled.vz * s, vz = -sled.vx * s + sled.vz * c;
    const fr = Math.exp(-dt * (inF < 0 ? 1.6 : 0.07)); sled.vx = vx * fr; sled.vz = vz * fr;
    sp = Math.hypot(sled.vx, sled.vz); if (sp > 16) { sled.vx *= 16 / sp; sled.vz *= 16 / sp; sp = 16; }
    P.pos.x += sled.vx * dt; P.pos.z += sled.vz * dt; sled.t += dt; sled.run += sp * dt; P.speed = sp;
    if (sp > 0.4) P.yaw += ((Math.atan2(-sled.vx, -sled.vz) - P.yaw + Math.PI * 3) % (Math.PI * 2) - Math.PI) * (1 - Math.exp(-dt * 6));
    if (sled.run > 30) check(sled.libe ? 'tray' : 'hill');
    if (sled.t > 3 && sp < 0.35) { stopSled(); toast('What a run. Press E on the slope to go again.'); }
  }

  // ---- Chimes concerts and visits
  let lastMin = -1, concertT = 0;
  const visits = [['suspension', 'Suspension Bridge', 14], ['falls', 'Ithaca Falls', 70], ['beebe', 'Beebe Lake', 130], ['collegetown', 'Collegetown', 90], ['commons', 'The Commons', 90]].map(([id, n, r]) => [id, place(n), r]);
  // ---- Touchdown the bear, wandering Ho Plaza
  const HP = place('Ho Plaza');
  let TD = null;
  if (HP) {
    const root = makePerson({ top: '#b31b1b', bottom: '#5b3b24', skin: '#6e4a2c', hair: '#5b3b24' }, { real: false });
    const fur = new THREE.MeshStandardMaterial({ color: '#5b3b24', roughness: 1 }), tan = new THREE.MeshStandardMaterial({ color: '#b48a5c', roughness: 1 });
    const bx = (w, h, d, m, x, y, z) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.position.set(x, y, z); me.castShadow = true; root.userData.body.add(me); };
    bx(0.09, 0.09, 0.05, fur, -0.1, 1.8, 0.02); bx(0.09, 0.09, 0.05, fur, 0.1, 1.8, 0.02); bx(0.13, 0.09, 0.08, tan, 0, 1.57, -0.15); bx(0.05, 0.03, 0.02, fur, 0, 1.6, -0.195);
    root.scale.setScalar(1.25); scene.add(root);
    let cx = HP.x, cz = HP.z;
    find: for (let d = 0; d < 80; d += 4) for (let k = 0; k < 12; k++) {
      const x0 = HP.x + Math.cos(k / 12 * Math.PI * 2) * d, z0 = HP.z + Math.sin(k / 12 * Math.PI * 2) * d;
      let ok = true; for (let j = 0; j < 24 && ok; j++) ok = !W.buildingAt(x0 + Math.cos(j / 24 * Math.PI * 2) * 9, z0 + Math.sin(j / 24 * Math.PI * 2) * 9);
      if (ok) { cx = x0; cz = z0; break find; }
    }
    TD = { root, a: 0, wave: 0, cx, cz };
  }
  function tickTD(dt) {
    if (!TD) return;
    const near = dist(TD.root.position) < 5;
    if (!near) TD.a += dt * 0.12;
    const x = TD.cx + Math.cos(TD.a) * 9, z = TD.cz + Math.sin(TD.a) * 9;
    TD.root.position.set(x, W.groundAt(x, z), z);
    TD.root.rotation.y = near ? Math.atan2(-(P.pos.x - x), -(P.pos.z - z)) : -TD.a;
    animatePerson(TD.root, dt, near ? 0 : 1.1, 'walk');
    if (TD.wave > 0) { TD.wave -= dt; TD.root.userData.arms[0].rotation.x = -2.6 + Math.sin(TD.wave * 14) * 0.25; }
  }

  // ---- snowballs
  const AQ = place('Arts Quad');
  const ballGeo = new THREE.SphereGeometry(0.11, 8, 6), ballMat = new THREE.MeshStandardMaterial({ color: '#f4f6fa', roughness: 0.9 });
  const balls = [];
  let hooks = { targets: () => [], onNpcHit() {} };
  function launch(from, vel, owner) {
    let b = balls.find(b => !b.m.visible);
    if (!b) { if (balls.length >= 24) b = balls[0]; else { b = { m: new THREE.Mesh(ballGeo, ballMat), v: new THREE.Vector3() }; b.m.castShadow = true; scene.add(b.m); balls.push(b); } }
    b.m.position.copy(from); b.v.copy(vel); b.m.visible = true; b.t = 0; b.owner = owner;
  }
  function throwBall() {
    if (!wx.snowGround) { toast('You need snow on the ground for a snowball'); return; }
    if (P.mode !== 'walk' || sled) return;
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
    launch(new THREE.Vector3(P.pos.x + fx * 0.5, P.pos.y + 1.6, P.pos.z + fz * 0.5), new THREE.Vector3(fx * 15, 5.5, fz * 15), 'p');
    player.userData.waveT = 0.25;
    if (dist(AQ) < 140) check('snowball');
  }
  function tickBalls(dt) {
    for (const b of balls) {
      if (!b.m.visible) continue;
      b.v.y -= 9.8 * dt; b.m.position.addScaledVector(b.v, dt); b.t += dt;
      const p = b.m.position;
      if (b.owner === 'p') {
        const n = hooks.targets().find(n => n.root.visible && Math.hypot(p.x - n.root.position.x, p.z - n.root.position.z) < 0.6 && p.y > n.root.position.y && p.y < n.root.position.y + 1.95);
        if (n) { b.m.visible = false; hooks.onNpcHit(n); continue; }
      } else if (Math.hypot(p.x - P.pos.x, p.z - P.pos.z) < 0.6 && p.y > P.pos.y && p.y < P.pos.y + 2) { b.m.visible = false; toast('Splat! You got hit'); continue; }
      if (TD && Math.hypot(p.x - TD.root.position.x, p.z - TD.root.position.z) < 0.8 && p.y - TD.root.position.y < 2.4) { b.m.visible = false; TD.wave = 1.2; toast('Direct hit on Touchdown!'); continue; }
      const building = W.buildingAt(p.x, p.z), roof = building ? (building.hAt ? building.hAt([p.x, p.z]) : building.top) : -1e9;
      if (p.y < W.groundAt(p.x, p.z, p.y + 0.5) || p.y < roof || b.t > 6) b.m.visible = false;
    }
  }

  // ---- Campus Dash: timed checkpoint race from Ho Plaza around central campus
  const DASH = ['Arts Quad', 'Suspension Bridge', 'Willard Straight Hall', 'Libe Slope', 'Ho Plaza'].map(place).filter(Boolean);
  const raceEl = document.getElementById('race');
  const gate = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 90, 40, 1, true),
    new THREE.MeshBasicMaterial({ color: '#e0312b', transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  gate.visible = false; scene.add(gate);
  let race = null;
  const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  const gateR = p => p.b ? Math.min(40, Math.hypot(p.b.maxx - p.b.minx, p.b.maxz - p.b.minz) / 2 + 6) : 16;
  const ding = () => { if (audio.ctx) audio.bell(988, audio.ctx.currentTime, 0.25); };
  const startDash = () => { race = { i: 0, t: 0, t0: performance.now() }; gate.visible = true; ding(); toast(`Campus Dash: reach ${DASH.length} checkpoints. First: ${DASH[0].name}!`); };
  const stopDash = msg => { race = null; gate.visible = false; raceEl.hidden = true; if (msg) toast(msg); };
  function stepDash(dt) {
    if (!race) return;
    if (P.mode === 'fly') return stopDash('Campus Dash cancelled: no flying allowed');
    race.t = (performance.now() - race.t0) / 1000;
    const c = DASH[race.i], r = gateR(c);
    gate.scale.set(r, 1, r); gate.position.set(c.x, P.pos.y, c.z); gate.material.opacity = 0.18 + Math.sin(race.t * 4) * 0.06;
    raceEl.hidden = false;
    raceEl.innerHTML = `<b>${fmt(race.t)}</b><span>${race.i + 1}/${DASH.length} · ${c.name} · ${Math.round(dist(c))} m</span>${store.dash ? `<i>Best ${fmt(store.dash)}</i>` : ''}`;
    if (dist(c) > r) return;
    ding(); if (++race.i < DASH.length) { toast(`Checkpoint! Next: ${DASH[race.i].name}`); return; }
    const best = !store.dash || race.t < store.dash; if (best) { store.dash = race.t; save(); }
    check('dash'); stopDash(`Campus Dash finished in ${fmt(race.t)}${best ? ', a new personal best!' : ''}`);
  }

  function update(dt, min, started) {
    stepDash(dt);
    tickStatues(dt, min); tickTD(dt); tickBalls(dt);
    if (started && P.mode === 'walk' && player.userData.umbrella.visible && (wx.kind === 'rain' || wx.kind === 'storm') && dist(HP) < 60) check('umbrella');
    if (coneT > 0 && (coneT -= dt) <= 0) cone.visible = false;
    if (!started) { lastMin = min; return; }
    if (lastMin >= 0 && !tower.playing() && concertT <= 0) for (const c of CONCERTS) if (lastMin < c && min >= c && min - lastMin < 30) {
      const d = Math.hypot(P.pos.x - tower.x, P.pos.z - tower.z), g = 0.22 / (1 + d / 220);
      if (settings.sound && g > 0.01) concertT = audio.chimes(true, g);
      if (d < 900) toast('The Chimes concert is starting at McGraw Tower');
    }
    concertT -= dt; lastMin = min;
    if (P.mode !== 'fly') for (const [id, p, r] of visits) if (dist(p) < r) check(id);
    if (dist(LS) < 150 && sky.state.alt > -0.04 && sky.state.alt < 0.07 && min > 720 && P.mode !== 'fly') check('sunset');
  }
  function prompt() {
    if (sled) return ['Stand up', stopSled];
    const ground = P.mode !== 'fly' && P.grounded;
    if (mid && ground && statues.some(s => dist({ x: s.home[0], z: s.home[1] }) < 7)) return ['Wait for midnight on the Arts Quad', () => { setTime(0); toast('Legend says the statues walk the painted footprints at midnight to shake hands'); }];
    if (LS && ground && P.mode === 'walk' && dist(LS) < 60) return ['Grab a dining-hall tray and sled down Libe Slope', () => startSled(true)];
    if (TD && ground && dist(TD.root.position) < 4) return ['High-five Touchdown', () => { TD.wave = 2; toast('Touchdown, the Big Red bear, gives you a high five'); check('touchdown'); }];
    if (S && ground && dist(S) < Math.hypot(S.b.maxx - S.b.minx, S.b.maxz - S.b.minz) / 2 + 8) return ['Get a cone of Bear Tracks at the Cornell Dairy Bar', () => { cone.visible = true; coneT = 180; toast('Bear Tracks from the Cornell Dairy Bar'); check('dairy'); }];
    if (!race && DASH.length && ground && P.mode !== 'fly' && dist(HP) < 20) return ['Start the Campus Dash race', startDash];
    if (wx.snowGround && ground && P.mode === 'walk' && !P.onTower && slope() > 0.09) return ['Sled down this hill', () => startSled(false)];
    return null;
  }
  return { statues, get concert() { return concertT > 0; }, update, prompt, check, stepSled, throwBall, launch, setHooks: h => { hooks = h; }, get sledding() { return !!sled; }, stopSled, get racing() { return !!race; }, get raceTarget() { return race ? DASH[race.i] : null; }, stopDash: () => race && stopDash('Campus Dash cancelled: no teleporting') };
}
