import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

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
export function goldenHourMinute(date = new Date()) {
  const { y, mo, d } = ithacaParts(date), target = 5 * Math.PI / 180;
  let best = 16 * 60, error = Infinity;
  for (let min = 0; min < 1440; min++) {
    const { alt, az } = sunPos(ithacaDate(y, mo, d, min));
    const compassAz = (az + Math.PI * 2) % (Math.PI * 2);
    if (compassAz <= Math.PI) continue;
    const nextError = Math.abs(alt - target);
    if (nextError < error) { best = min; error = nextError; }
  }
  return best;
}

const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
export function makeSky(scene, renderer) {
  const sky = new Sky(); sky.scale.setScalar(45000); scene.add(sky);
  const u = sky.material.uniforms;
  u.lowSun = { value: 0 };
  sky.material.fragmentShader = sky.material.fragmentShader
    .replace('uniform float mieDirectionalG;', 'uniform float mieDirectionalG;\n\t\tuniform float lowSun;')
    .replace('gl_FragColor = vec4( retColor, 1.0 );', `float warmHorizon = lowSun * ( 1.0 - smoothstep( 0.0, 0.9, direction.y ) );
			retColor = mix( retColor, retColor * vec3( 2.0, 1.3, 0.6 ) + vec3( 0.04, 0.01, 0.0 ), warmHorizon * 0.95 );
			gl_FragColor = vec4( retColor, 1.0 );`);
  u.turbidity.value = 6; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8;
  const sun = new THREE.DirectionalLight('#fff3e0', 3); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -140; sc.right = sc.top = 140; sc.near = 1; sc.far = 1400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight('#fff0d7', '#766552', 1.2); scene.add(hemi);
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

  // clouds: procedural fbm on a camera-centred dome
  const cu = { cover: { value: 0.3 }, dark: { value: 0 }, t: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, lit: { value: new THREE.Color(1, 1, 1) }, shade: { value: new THREE.Color(0.6, 0.65, 0.72) } };
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), new THREE.ShaderMaterial({
    uniforms: cu, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float cover, dark, t; uniform vec3 sunDir, lit, shade; varying vec3 vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
      void main(){
        if (vD.y < 0.0) discard;
        vec2 uv = vD.xz / (vD.y + 0.12) * 1.6 + vec2(t * 0.012, t * 0.004);
        float d = fbm(uv), c = smoothstep(1.0 - cover, 1.0 - cover + 0.28, d + 0.1);
        float thick = smoothstep(0.0, 0.5, d + cover - 0.6);
        vec3 col = mix(lit, shade, clamp(thick * 0.8 + dark, 0.0, 1.0));
        col += lit * pow(max(dot(vD, sunDir), 0.0), 12.0) * 0.35 * (1.0 - thick);
        gl_FragColor = vec4(col, c * smoothstep(0.0, 0.12, vD.y) * 0.96);
      }`,
  }));
  clouds.renderOrder = -1; clouds.frustumCulled = false; scene.add(clouds);

  // precipitation: rain streaks and snowflakes in a box that follows the camera
  const PN = 7000, BX = 70, BY = 40, drops = new Float32Array(PN * 3);
  for (let i = 0; i < PN; i++) { drops[i * 3] = (Math.random() - 0.5) * BX; drops[i * 3 + 1] = Math.random() * BY; drops[i * 3 + 2] = (Math.random() - 0.5) * BX; }
  const rg = new THREE.BufferGeometry(), rp = new Float32Array(PN * 6); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#c3ced9', transparent: true, opacity: 0.42, depthWrite: false }));
  const sg2 = new THREE.BufferGeometry(); sg2.setAttribute('position', new THREE.BufferAttribute(drops, 3));
  const fc2 = document.createElement('canvas'); fc2.width = fc2.height = 32; const fx = fc2.getContext('2d'), gr = fx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); fx.fillStyle = gr; fx.fillRect(0, 0, 32, 32);
  const snow = new THREE.Points(sg2, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(fc2), size: 0.2, transparent: true, opacity: 0.9, depthWrite: false }));
  const precip = new THREE.Group(); precip.add(rain, snow); precip.frustumCulled = false; rain.frustumCulled = snow.frustumCulled = false; precip.visible = false; scene.add(precip);
  let flashT = 0, nextFlash = 6, lastT = performance.now(); const flashCbs = [];

  const state = { night: 0, alt: 0 };
  const sunDir = new THREE.Vector3();
  const fogDay = new THREE.Color('#c9d6e3'), fogDusk = new THREE.Color('#d9a988'), fogNight = new THREE.Color('#1a2334'), fogGrey = new THREE.Color('#9aa3ab');
  function update(date, wx, focus) {
    const { alt, az } = sunPos(date);
    state.alt = alt;
    sunDir.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
    u.sunPosition.value.copy(sunDir);
    const cloudy = wx === 'cloudy' || wx === 'rain' || wx === 'snow' || wx === 'storm', storm = wx === 'storm';
    cu.cover.value += ((wx === 'clear' ? 0.32 : wx === 'cloudy' ? 0.72 : 0.97) - cu.cover.value) * 0.02;
    cu.dark.value += ((storm ? 0.75 : wx === 'rain' ? 0.5 : wx === 'snow' ? 0.3 : wx === 'cloudy' ? 0.15 : 0) - cu.dark.value) * 0.02;
    cu.t.value = performance.now() / 1000 * (storm ? 3 : 1); cu.sunDir.value.copy(sunDir); clouds.position.copy(focus);
    const lowSun = 1 - THREE.MathUtils.smoothstep(alt, 2 * Math.PI / 180, 12 * Math.PI / 180);
    u.turbidity.value = cloudy ? 14 : 3 + lowSun * 1.4; u.rayleigh.value = cloudy ? 3.2 : 1.6 + lowSun * 0.7;
    const day = THREE.MathUtils.smoothstep(alt, -0.1, 0.12);
    const golden = 1 - THREE.MathUtils.smoothstep(alt, 0.02, 0.35);
    state.night = 1 - THREE.MathUtils.smoothstep(alt, -0.14, 0.02);
    u.lowSun.value = lowSun * (1 - state.night);
    const ld = alt > -0.02 ? sunDir : sunDir.clone().set(-sunDir.x, 0.6, -sunDir.z).normalize(); // moonlight from opposite side
    { // snap the shadow frustum to whole shadow-map texels so shadows don't shimmer as you move
      const sc = sun.shadow.camera, tx = (sc.right - sc.left) / sun.shadow.mapSize.x;
      _r.crossVectors(_up, ld).normalize(); _u.crossVectors(ld, _r);
      _f.copy(_r).multiplyScalar(Math.round(focus.dot(_r) / tx) * tx).addScaledVector(_u, Math.round(focus.dot(_u) / tx) * tx).addScaledVector(ld, focus.dot(ld));
      sun.position.copy(_f).addScaledVector(ld, 600); sun.target.position.copy(_f);
    }
    sun.intensity = (cloudy ? 1.25 : 3.0) * day + (cloudy ? 0.35 : 0.7) * state.night;
    sun.color.set('#fffaf0').lerp(new THREE.Color('#ffb877'), lowSun * day).lerp(new THREE.Color('#8fa6d6'), state.night);
    hemi.intensity = (cloudy ? 1.25 : 1.0) * day + 0.8 * state.night;
    hemi.color.set('#fff0d7').lerp(new THREE.Color('#ffd0a4'), lowSun * day).lerp(new THREE.Color('#8290ad'), state.night);
    hemi.groundColor.set('#89735d').lerp(new THREE.Color('#a67b59'), lowSun * day).lerp(new THREE.Color('#454c5d'), state.night);
    renderer.toneMappingExposure = 0.8 + 0.1 * day;
    const nightC = new THREE.Color('#2b3550'), duskC = new THREE.Color('#ffd5ad');
    cu.lit.value.set('#ffffff').lerp(duskC, golden * day * 0.8).lerp(nightC, state.night);
    cu.shade.value.set('#8f99a6').lerp(new THREE.Color('#b08a7c'), golden * day * 0.5).lerp(new THREE.Color('#0b0f17'), state.night);
    const now = performance.now(), fdt = Math.min(1, (now - lastT) / 1000); lastT = now;
    if (storm && (nextFlash -= fdt) < 0) { nextFlash = 4 + Math.random() * 9; flashT = 0.35; flashCbs.forEach(f => f()); }
    const fl = flashT > 0 ? (Math.sin(flashT * 60) > 0 ? 1 : 0.3) * flashT / 0.35 : 0; flashT = Math.max(0, flashT - fdt);
    hemi.intensity += fl * 3; cu.lit.value.lerp(new THREE.Color('#e8eeff'), fl);
    stars.material.opacity = state.night * (cloudy ? 0.1 : 0.9);
    const horizon = fogDay.clone().lerp(fogDusk, golden * day).lerp(fogNight, state.night);
    if (cloudy) horizon.lerp(fogGrey, 0.5);
    scene.fog.color.copy(horizon);
    const wet = wx === 'rain' || storm;
    scene.fog.near = wx === 'snow' || wet ? 60 : 600; scene.fog.far = wx === 'snow' ? 1100 : storm ? 1500 : wet ? 2200 : cloudy ? 6000 : 11000;
    scene.background = null;
    precip.visible = wet || wx === 'snow'; rain.visible = wet; snow.visible = wx === 'snow';
    rain.material.color.set(state.night > 0.5 ? '#5d6878' : '#c3ced9');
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
    precip.position.set(cam.x, cam.y - 16, cam.z);
    const isSnow = precip.userData.kind === 'snow', storm = precip.userData.kind === 'storm', vy = isSnow ? 1.4 : storm ? 22 : 16, wind = storm ? 5 : 1.5, t = performance.now() / 1000, a = drops;
    for (let i = 0; i < PN; i++) {
      const o = i * 3; a[o + 1] -= vy * dt;
      if (isSnow) { a[o] += Math.sin(t * 0.8 + i) * 0.5 * dt; a[o + 2] += Math.cos(t * 0.6 + i * 1.3) * 0.4 * dt; } else a[o] += wind * dt;
      if (a[o + 1] < 0) { a[o + 1] += BY; a[o] = (Math.random() - 0.5) * BX; a[o + 2] = (Math.random() - 0.5) * BX; }
      if (a[o] > BX / 2) a[o] -= BX;
    }
    if (isSnow) sg2.attributes.position.needsUpdate = true;
    else {
      const L = storm ? 1.3 : 0.9, sx = wind / vy * L;
      for (let i = 0; i < PN; i++) { const o = i * 3, q = i * 6; rp[q] = a[o]; rp[q + 1] = a[o + 1]; rp[q + 2] = a[o + 2]; rp[q + 3] = a[o] - sx; rp[q + 4] = a[o + 1] + L; rp[q + 5] = a[o + 2]; }
      rg.attributes.position.needsUpdate = true;
    }
  }
  return { update, tickPrecip, state, sun, onFlash: f => flashCbs.push(f) };
}
