import * as THREE from 'three';
import { Sky } from 'three/addons/Sky.js';

const LAT = 42.4475, LON = -76.4851;
// NOAA-style solar position; returns {alt, az} in radians (az from north, clockwise)
export function sunPos(date) {
  const rad = Math.PI / 180, d = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, lst = (gmst * 15 + LON) * rad, ha = lst - ra, lat = LAT * rad;
  const alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(ha));
  return { alt, az };
}
// Ithaca wall-clock helpers
export function ithacaParts(date) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(date).map(x => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, min: (+p.hour % 24) * 60 + +p.minute };
}
export function ithacaDate(y, mo, d, min) { // Ithaca local -> Date
  const guess = new Date(Date.UTC(y, mo - 1, d, 0, min));
  const off = ithacaParts(guess).min - (min % 1440); // minutes local - utc
  let o = off; if (o > 720) o -= 1440; if (o < -720) o += 1440;
  return new Date(guess.getTime() - o * 60000);
}

export function makeSky(scene, renderer) {
  const sky = new Sky(); sky.scale.setScalar(45000); scene.add(sky);
  const u = sky.material.uniforms;
  u.turbidity.value = 6; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8;
  const sun = new THREE.DirectionalLight('#fff3e0', 3); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -140; sc.right = sc.top = 140; sc.near = 1; sc.far = 1400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight('#bcd4ff', '#5a5040', 0.9); scene.add(hemi);
  // stars
  const sg = new THREE.BufferGeometry(), sp = [];
  for (let i = 0; i < 2500; i++) { const v = new THREE.Vector3().randomDirection(); if (v.y < 0.02) v.y = -v.y + 0.02; v.multiplyScalar(30000); sp.push(v.x, v.y, v.z); }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#fff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);
  scene.fog = new THREE.Fog('#c8d4e0', 600, 9000);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(1000); envScene.add(envSky);
  let envRT = null, lastEnvAlt = 99, lastWx = '';

  // precipitation
  const PN = 6000, pg = new THREE.BufferGeometry(), pp = new Float32Array(PN * 3);
  for (let i = 0; i < PN; i++) { pp[i * 3] = (Math.random() - 0.5) * 80; pp[i * 3 + 1] = Math.random() * 40; pp[i * 3 + 2] = (Math.random() - 0.5) * 80; }
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const pmat = new THREE.PointsMaterial({ color: '#fff', size: 0.12, transparent: true, opacity: 0.85, depthWrite: false });
  const precip = new THREE.Points(pg, pmat); precip.frustumCulled = false; precip.visible = false; scene.add(precip);

  const state = { night: 0, alt: 0 };
  const sunDir = new THREE.Vector3();
  const fogDay = new THREE.Color('#c9d6e3'), fogDusk = new THREE.Color('#d9a988'), fogNight = new THREE.Color('#0d131d'), fogGrey = new THREE.Color('#9aa3ab');
  function update(date, wx, focus) {
    const { alt, az } = sunPos(date);
    state.alt = alt;
    sunDir.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
    u.sunPosition.value.copy(sunDir);
    const cloudy = wx === 'cloudy' || wx === 'rain' || wx === 'snow';
    u.turbidity.value = cloudy ? 14 : 6; u.rayleigh.value = cloudy ? 3.2 : 1.6;
    const day = THREE.MathUtils.smoothstep(alt, -0.1, 0.12);
    const golden = 1 - THREE.MathUtils.smoothstep(alt, 0.02, 0.35);
    state.night = 1 - THREE.MathUtils.smoothstep(alt, -0.14, 0.02);
    const ld = alt > -0.02 ? sunDir : sunDir.clone().set(-sunDir.x, 0.6, -sunDir.z).normalize(); // moonlight from opposite side
    sun.position.copy(focus).addScaledVector(ld, 600); sun.target.position.copy(focus);
    sun.intensity = (cloudy ? 0.8 : 2.3) * day + 0.25 * state.night;
    sun.color.set('#fff6ea').lerp(new THREE.Color('#ffb070'), golden * day).lerp(new THREE.Color('#8fa6d6'), state.night);
    hemi.intensity = (cloudy ? 1.0 : 0.6) * day + 0.18 * state.night;
    hemi.color.set('#bcd4ff').lerp(new THREE.Color('#5a6f9a'), state.night);
    renderer.toneMappingExposure = 0.55 + 0.33 * day;
    stars.material.opacity = state.night * (cloudy ? 0.1 : 0.9);
    const fc = fogDay.clone().lerp(fogDusk, golden * day * 0.7).lerp(fogNight, state.night);
    if (cloudy) fc.lerp(fogGrey.clone().multiplyScalar(0.25 + 0.75 * day), 0.6);
    scene.fog.color.copy(fc);
    scene.fog.near = wx === 'snow' || wx === 'rain' ? 120 : 600; scene.fog.far = wx === 'snow' ? 1800 : wx === 'rain' ? 3000 : cloudy ? 6000 : 11000;
    scene.background = null;
    precip.visible = wx === 'rain' || wx === 'snow';
    pmat.size = wx === 'snow' ? 0.14 : 0.05; pmat.opacity = wx === 'snow' ? 0.9 : 0.55;
    precip.userData.kind = wx;
    if (Math.abs(alt - lastEnvAlt) > 0.04 || wx !== lastWx) {
      lastEnvAlt = alt; lastWx = wx;
      for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) envSky.material.uniforms[k].value = u[k].value;
      envSky.material.uniforms.sunPosition.value.copy(sunDir.y < 0.05 ? sunDir.clone().setY(0.05) : sunDir);
      if (envRT) envRT.dispose(); envRT = pmrem.fromScene(envScene); scene.environment = envRT.texture;
      scene.environmentIntensity = 0.1 + 0.35 * day;
    }
  }
  function tickPrecip(dt, cam) {
    if (!precip.visible) return;
    precip.position.set(cam.x, cam.y - 15, cam.z);
    const snow = precip.userData.kind === 'snow', vy = snow ? 1.6 : 14, a = pg.attributes.position.array, t = performance.now() / 1000;
    for (let i = 0; i < PN; i++) {
      a[i * 3 + 1] -= vy * dt; if (snow) a[i * 3] += Math.sin(t + i) * 0.3 * dt;
      if (a[i * 3 + 1] < 0) a[i * 3 + 1] += 40;
    }
    pg.attributes.position.needsUpdate = true;
  }
  return { update, tickPrecip, state, sun };
}
