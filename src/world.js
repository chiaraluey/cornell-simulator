import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

const loadBin = async (u, onp) => new Uint8Array(await (await fetch(u)).arrayBuffer());

export async function loadWorld(progress) {
  const files = ['data/world.json', 'data/terrain.bin', 'data/outer.bin', 'data/trees.bin'];
  let done = 0; const tick = () => progress(++done / (files.length + 2));
  const [world, terr, outer, trees] = await Promise.all([
    fetch(files[0]).then(r => r.json()).then(j => (tick(), j)),
    loadBin(files[1]).then(b => (tick(), b)), loadBin(files[2]).then(b => (tick(), b)), loadBin(files[3]).then(b => (tick(), b)),
  ]);
  const tl = new THREE.TextureLoader();
  const loadTex = u => new Promise(res => tl.load(u, t => { t.colorSpace = THREE.SRGBColorSpace; tick(); res(t); }));
  const [aerial, outerTex] = await Promise.all([loadTex('data/aerial.jpg'), loadTex('data/outer.jpg')]);
  return { world, terr, outer, trees, aerial, outerTex };
}

function heightGrid(bytes, b) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset);
  const w = dv.getUint32(0, true), h = dv.getUint32(4, true);
  const q = new Uint16Array(bytes.buffer.slice(bytes.byteOffset + 8, bytes.byteOffset + 8 + w * h * 2));
  const H = new Float32Array(w * h);
  for (let i = 0; i < H.length; i++) H[i] = q[i] / 50 + 100;
  const [x0, x1, z0, z1] = b, dx = (x1 - x0) / w, dz = (z1 - z0) / h;
  const at = (x, z) => {
    let fc = (x - x0) / dx - 0.5, fr = (z - z0) / dz - 0.5;
    fc = Math.min(Math.max(fc, 0), w - 1.001); fr = Math.min(Math.max(fr, 0), h - 1.001);
    const c = fc | 0, r = fr | 0, tc = fc - c, tr = fr - r, i = r * w + c;
    // match the mesh triangulation (diagonal from (c+1,r) to (c,r+1))
    if (tc + tr <= 1) return H[i] + (H[i + 1] - H[i]) * tc + (H[i + w] - H[i]) * tr;
    return H[i + w + 1] + (H[i + w] - H[i + w + 1]) * (1 - tc) + (H[i + 1] - H[i + w + 1]) * (1 - tr);
  };
  return { w, h, H, x0, x1, z0, z1, dx, dz, at };
}

function gridMesh(g, mat, skip, drop = 0) {
  const { w, h, H, x0, x1, z0, z1, dx, dz } = g;
  const pos = new Float32Array(w * h * 3), uv = new Float32Array(w * h * 2);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const i = r * w + c, x = x0 + (c + 0.5) * dx, z = z0 + (r + 0.5) * dz;
    pos[i * 3] = x; pos[i * 3 + 1] = H[i] - drop; pos[i * 3 + 2] = z;
    uv[i * 2] = (x - x0) / (x1 - x0); uv[i * 2 + 1] = 1 - (z - z0) / (z1 - z0);
  }
  const idx = [];
  for (let r = 0; r < h - 1; r++) for (let c = 0; c < w - 1; c++) {
    if (skip && skip(x0 + (c + 1) * dx, z0 + (r + 1) * dz)) continue;
    const i = r * w + c;
    idx.push(i, i + w, i + 1, i + 1, i + w, i + w + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx.length > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}

// snow: blend towards white on flat-ish surfaces
export const snowUniform = { value: 0 };
let detailTex = null;
function getDetail() {
  if (detailTex) return detailTex;
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'), im = g.createImageData(N, N);
  const v = new Float32Array(N * N); for (let i = 0; i < v.length; i++) v[i] = Math.random();
  for (let pass = 0; pass < 2; pass++) { const o = v.slice(); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let k = -1; k <= 1; k++) s += o[y * N + (x + k + N) % N] + o[((y + k + N) % N) * N + x]; v[y * N + x] = (s / 6) * 0.7 + o[y * N + x] * 0.3; } }
  for (let i = 0; i < v.length; i++) { const c = Math.max(0, Math.min(255, (v[i] - 0.5) * 3 * 128 + 128)); im.data.set([c, c, c, 255], i * 4); }
  g.putImageData(im, 0, 0); detailTex = new THREE.CanvasTexture(cv); detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping; detailTex.anisotropy = 8;
  return detailTex;
}
export function addSnow(mat, flatOnly = true, detail = false) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uSnow = snowUniform; sh.uniforms.uDetail = { value: getDetail() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying vec3 vWP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal); vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow; uniform sampler2D uDetail; varying vec3 vWN; varying vec3 vWP;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      ${detail ? `{ float dd = length(vWP - cameraPosition); float dn = texture2D(uDetail, vWP.xz * 0.8).r * 0.5 + texture2D(uDetail, vWP.xz * 0.11).r * 0.5;
        diffuseColor.rgb *= mix(0.6 + 0.8 * dn, 1.0, smoothstep(40.0, 300.0, dd)); }` : ''}
      { float n = fract(sin(dot(floor(vWP.xz * 1.7), vec2(12.9898, 78.233))) * 43758.5453);
        float flat_ = ${flatOnly ? 'smoothstep(0.55, 0.85, vWN.y)' : '1.0'};
        float s = uSnow * flat_ * (0.82 + 0.18 * n);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), clamp(s, 0.0, 1.0)); }`);
  };
  return mat;
}

function facadeTextures() {
  const mk = lit => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 512;
    const g = cv.getContext('2d');
    g.fillStyle = lit ? '#000' : '#fff'; g.fillRect(0, 0, 512, 512);
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let fy = 0; fy < 8; fy++) for (let bx = 0; bx < 8; bx++) {
      const x = bx * 64, y = fy * 64;
      if (lit) {
        const on = rnd() < 0.42;
        g.fillStyle = on ? `hsl(${38 + rnd() * 10},${70 + rnd() * 20}%,${55 + rnd() * 20}%)` : '#000';
        g.fillRect(x + 14, y + 12, 36, 40);
      } else {
        g.fillStyle = '#d7d5d1'; g.fillRect(x + 11, y + 9, 42, 46);
        g.fillStyle = '#38414b'; g.fillRect(x + 14, y + 12, 36, 40);
        g.fillStyle = 'rgba(160,180,200,.35)'; g.fillRect(x + 14, y + 12, 36, 14);
        g.fillStyle = '#8a8a8a'; g.fillRect(x + 31, y + 12, 2, 40);
      }
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    if (!lit) t.colorSpace = THREE.SRGBColorSpace; else t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(false), lit: mk(true) };
}

const PAL = {
  stone: ['#b9ab94', '#a89a83', '#c3b9a8', '#9d917f', '#b4a58c', '#c9c1b2', '#8f8679'],
  brick: ['#8e4a3a', '#9c5a45', '#7f4335'],
  modern: ['#c9c9c4', '#a7aaa8', '#d8d4cc', '#8d9396'],
  house: ['#e7e2d6', '#d9d2c1', '#c8cfd4', '#b9c4b5', '#e3d4bd', '#a9b3bd', '#d6c3a6', '#f1eee6', '#8d5b4c'],
};
const hash = n => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };

function clipHalf(ring, f, sign) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], da = f(a) * sign, db = f(b) * sign;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

export function buildWorld(scene, data, opts) {
  const { world } = data;
  const terrain = heightGrid(data.terr, world.inner);
  const outerG = heightGrid(data.outer, world.outer);
  const [ix0, ix1, iz0, iz1] = world.inner;
  data.aerial.anisotropy = 8;
  const terrMat = addSnow(new THREE.MeshStandardMaterial({ map: data.aerial, roughness: 1, metalness: 0, envMapIntensity: 0.35 }), true, true);
  const terrMesh = gridMesh(terrain, terrMat);
  scene.add(terrMesh);
  const outerMat = addSnow(new THREE.MeshStandardMaterial({ map: data.outerTex, roughness: 1 }));
  const outerMesh = gridMesh(outerG, outerMat, (x, z) => x > ix0 + 30 && x < ix1 - 30 && z > iz0 + 30 && z < iz1 - 30, 1.2);
  outerMesh.receiveShadow = false;
  scene.add(outerMesh);

  // ------------ buildings ------------
  const fac = facadeTextures();
  const wallMat = addSnow(new THREE.MeshStandardMaterial({ map: fac.map, vertexColors: true, roughness: 0.88, emissiveMap: fac.lit, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0 }), true);
  const roofMat = addSnow(new THREE.MeshStandardMaterial({ map: data.aerial, roughness: 0.9 }), true);
  const wp = [], wn = [], wu = [], wc = [], rp = [], ru = [];
  const blds = [];
  const col = new THREE.Color();
  const UVx = x => (x - ix0) / (ix1 - ix0), UVz = z => 1 - (z - iz0) / (iz1 - iz0);
  const skipNames = new Set(['McGraw Tower']);
  for (const b of world.buildings) {
    let ring = []; for (let i = 0; i < b.r.length; i += 2) ring.push([b.r[i], b.r[i + 1]]);
    let area = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], c = ring[(i + 1) % ring.length]; area += a[0] * c[1] - c[0] * a[1]; }
    if (area < 0) ring.reverse(); // CCW in x/z (x right, z down) => outward normals computed below
    const rec = { ring, base: b.b, top: b.t, name: (b.n || '').replace(/;/g, ' / '), kind: b.k || 0, minx: 1e9, maxx: -1e9, minz: 1e9, maxz: -1e9, id: b.id };
    for (const [x, z] of ring) { rec.minx = Math.min(rec.minx, x); rec.maxx = Math.max(rec.maxx, x); rec.minz = Math.min(rec.minz, z); rec.maxz = Math.max(rec.maxz, z); }
    rec.cx = (rec.minx + rec.maxx) / 2; rec.cz = (rec.minz + rec.maxz) / 2;
    blds.push(rec);
    if (skipNames.has(rec.name)) { rec.custom = true; continue; }
    let hAt = () => b.t, halves = [ring];
    if (b.g) {
      const [cx, cz, ux, uz, hw, eave] = b.g, nx = -uz, nz = ux;
      const f = p => (p[0] - cx) * nx + (p[1] - cz) * nz;
      hAt = p => eave + (b.t - eave) * Math.max(0, 1 - Math.abs(f(p)) / hw);
      const ins = [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length]; ins.push(a);
        const da = f(a), dc = f(c);
        if ((da > 0 && dc < 0) || (da < 0 && dc > 0)) { const t = da / (da - dc); ins.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]); }
      }
      ring = ins; halves = [clipHalf(ring, f, 1), clipHalf(ring, f, -1)];
      rec.gable = { cx, cz, nx, nz, hw, eave };
    }
    rec.hAt = hAt;
    const h = hash(b.id % 100000);
    let pal = PAL.stone;
    if (rec.kind === 1) pal = PAL.house; else if (rec.kind === 3) pal = ['#dfe8e6']; else if (b.t - b.b > 30 && h > 0.5) pal = PAL.modern; else if (h < 0.12) pal = PAL.brick; else if (h > 0.8) pal = PAL.modern;
    col.set(pal[Math.floor(hash(b.id * 7 % 10007) * pal.length)]).convertSRGBToLinear();
    const floorH = rec.kind === 1 ? 2.9 : 3.6, bay = rec.kind === 1 ? 3.4 : 3.8;
    let u0 = hash(b.id) * 8;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length];
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.05) continue;
      const nx = (c[1] - a[1]) / L, nz = -(c[0] - a[0]) / L;
      const ha = hAt(a), hc = hAt(c), y0 = b.b;
      const u1 = u0 + L / bay / 8;
      const v = y => (y - y0) / floorH / 8;
      wp.push(a[0], y0, a[1], c[0], y0, c[1], c[0], hc, c[1], a[0], y0, a[1], c[0], hc, c[1], a[0], ha, a[1]);
      wu.push(u0, v(y0), u1, v(y0), u1, v(hc), u0, v(y0), u1, v(hc), u0, v(ha));
      for (let k = 0; k < 6; k++) { wn.push(nx, 0, nz); wc.push(col.r, col.g, col.b); }
      u0 = u1;
    }
    for (const half of halves) {
      if (half.length < 3) continue;
      const tris = THREE.ShapeUtils.triangulateShape(half.map(p => new THREE.Vector2(p[0], p[1])), []);
      for (const t of tris) for (const k of [t[0], t[2], t[1]]) { const p = half[k]; rp.push(p[0], hAt(p) + 0.02, p[1]); ru.push(UVx(p[0]), UVz(p[1])); }
    }
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  wg.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(wu, 2));
  wg.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3));
  const walls = new THREE.Mesh(wg, wallMat); walls.castShadow = walls.receiveShadow = true;
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2));
  rg.computeVertexNormals();
  const roofs = new THREE.Mesh(rg, roofMat); roofs.castShadow = roofs.receiveShadow = true;
  scene.add(walls, roofs);

  // spatial hash for buildings
  const CELL = 40, grid = new Map();
  const key = (cx, cz) => cx * 100003 + cz;
  blds.forEach((b, i) => {
    for (let cx = Math.floor(b.minx / CELL); cx <= Math.floor(b.maxx / CELL); cx++)
      for (let cz = Math.floor(b.minz / CELL); cz <= Math.floor(b.maxz / CELL); cz++) {
        const k = key(cx, cz); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i);
      }
  });
  const near = (x, z) => grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [];
  const inside = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const roofAt = (b, x, z) => b.gable ? (b.hAt ? b.hAt([x, z]) : b.top) : b.top;

  // ------------ water ------------
  const waterMat = new THREE.MeshStandardMaterial({ color: '#3c5560', roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.92 });
  const wgeos = [];
  for (const w of world.water) {
    const pts = []; for (let i = 0; i < w.r.length; i += 2) pts.push(new THREE.Vector2(w.r[i], -w.r[i + 1]));
    const sh = new THREE.Shape(pts);
    for (const hr of w.h) { const hp = []; for (let i = 0; i < hr.length; i += 2) hp.push(new THREE.Vector2(hr[i], -hr[i + 1])); sh.holes.push(new THREE.Path(hp)); }
    const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2); g.translate(0, w.y, 0); wgeos.push(g);
  }
  // streams as ribbons draped on the terrain, white where steep (falls)
  const sp = [], sc = [], si = [];
  for (const s of world.streams) {
    const P = []; for (let i = 0; i < s.p.length; i += 2) P.push([s.p[i], s.p[i + 1]]);
    const dense = [];
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 3)); for (let k = 0; k < n; k++) dense.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    dense.push(P[P.length - 1]);
    const base = sp.length / 3;
    dense.forEach((p, i) => {
      const q = dense[Math.min(i + 1, dense.length - 1)], o = dense[Math.max(i - 1, 0)];
      let dx = q[0] - o[0], dz = q[1] - o[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const y = terrain.at(p[0], p[1]) + 0.35, yq = terrain.at(q[0], q[1]);
      const steep = Math.min(1, Math.max(0, (Math.abs(terrain.at(o[0], o[1]) - yq) / (Math.hypot(q[0] - o[0], q[1] - o[1]) || 1) - 0.25) * 2.5));
      for (const sgn of [-1, 1]) { sp.push(p[0] - dz * s.w / 2 * sgn, y, p[1] + dx * s.w / 2 * sgn); const c = new THREE.Color('#3f5a62').lerp(new THREE.Color('#e9f1f2'), steep); sc.push(c.r, c.g, c.b); }
      if (i < dense.length - 1) { const j = base + i * 2; si.push(j, j + 2, j + 1, j + 1, j + 2, j + 3); }
    });
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3)); sg.setIndex(si); sg.computeVertexNormals();
  const streams = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 }));
  streams.receiveShadow = true;
  const ponds = new THREE.Mesh(mergeGeometries(wgeos), waterMat); ponds.receiveShadow = true;
  const lake = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#365563', roughness: 0.1, metalness: 0.25 }));
  lake.position.y = world.lake + 0.1;
  scene.add(ponds, streams, lake);
  const waterPolys = world.water.map(w => { const r = []; for (let i = 0; i < w.r.length; i += 2) r.push([w.r[i], w.r[i + 1]]); return { r, y: w.y }; });

  // ------------ bridges ------------
  const deckMat = new THREE.MeshStandardMaterial({ color: '#8d8a84', roughness: 0.9 });
  const railMat = new THREE.MeshStandardMaterial({ color: '#40444a', roughness: 0.6, metalness: 0.4 });
  const bsegs = [], bg = [], rgs = [];
  for (const b of world.bridges) {
    const P = []; for (let i = 0; i < b.p.length; i += 2) {
      const q = [b.p[i], b.p[i + 1]], l = P[P.length - 1];
      if (l) { const n = Math.ceil(Math.hypot(q[0] - l[0], q[1] - l[1]) / 6); for (let k = 1; k < n; k++) P.push([l[0] + (q[0] - l[0]) * k / n, l[1] + (q[1] - l[1]) * k / n]); }
      P.push(q);
    }
    let total = 0; const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(total += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], c = P[i + 1], L = cum[i + 1] - cum[i]; if (L < 0.1) continue;
      let ya = b.y0 + (b.y1 - b.y0) * cum[i] / total, yc = b.y0 + (b.y1 - b.y0) * cum[i + 1] / total;
      ya = Math.max(ya, terrain.at(a[0], a[1]) + 0.15); yc = Math.max(yc, terrain.at(c[0], c[1]) + 0.15);
      bsegs.push({ ax: a[0], az: a[1], bx: c[0], bz: c[1], ya, yc, w: b.w, L });
      const ang = Math.atan2(c[1] - a[1], c[0] - a[0]), pitch = Math.atan2(yc - ya, L);
      const g = new THREE.BoxGeometry(L + 0.4, 0.7, b.w);
      const m = new THREE.Matrix4().makeRotationY(-ang).multiply(new THREE.Matrix4().makeRotationZ(pitch));
      m.setPosition((a[0] + c[0]) / 2, (ya + yc) / 2 - 0.36, (a[1] + c[1]) / 2);
      g.applyMatrix4(m); bg.push(g);
      for (const s of [-1, 1]) {
        const r = new THREE.BoxGeometry(L + 0.2, 1.05, 0.12); r.translate(0, 0.52, s * (b.w / 2 - 0.06)); r.applyMatrix4(m); rgs.push(r);
      }
    }
  }
  if (bg.length) {
    const d = new THREE.Mesh(mergeGeometries(bg), deckMat); d.castShadow = d.receiveShadow = true;
    const r = new THREE.Mesh(mergeGeometries(rgs), railMat); r.castShadow = true;
    scene.add(d, r);
  }
  const bridgeAt = (x, z, yRef) => {
    let best = null;
    for (const s of bsegs) {
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (s.L * s.L)));
      const d = Math.hypot(x - s.ax - t * dx, z - s.az - t * dz);
      if (d < s.w / 2 - 0.15) { const y = s.ya + (s.yc - s.ya) * t; if (y <= yRef + 1.3 && (best === null || y > best)) best = y; }
    }
    return best;
  };

  const extraSurfaces = []; // {x,z,r,y} discs (e.g. tower platforms)
  // ground under a point, given the walker's current height (lets you walk under bridges / onto roofs)
  const groundAt = (x, z, yRef = 1e9) => {
    let y = terrain.at(x, z);
    if (x < ix0 || x > ix1 || z < iz0 || z > iz1) y = Math.max(outerG.at(x, z) - 1.2, world.lake);
    else for (const w of waterPolys) if (Math.abs(w.y - y) < 4 && inside(w.r, x, z)) { y = Math.min(y, w.y - 1.1); break; }
    if (y < world.lake - 1.1) y = world.lake - 1.1;
    const by = bridgeAt(x, z, yRef); if (by !== null && by > y) y = by;
    for (const i of near(x, z)) {
      const b = blds[i];
      if (x < b.minx || x > b.maxx || z < b.minz || z > b.maxz) continue;
      const top = roofAt(b, x, z);
      if (yRef >= top - 1.3 && top > y && inside(b.ring, x, z)) y = top;
    }
    for (const s of extraSurfaces) if (Math.hypot(x - s.x, z - s.z) < s.r && yRef >= s.y - 1.3 && s.y > y) y = s.y;
    return y;
  };
  const collide = (p, r, yFeet) => {
    for (let iter = 0; iter < 2; iter++) for (const i of near(p.x, p.z)) {
      const b = blds[i];
      if (p.x < b.minx - r || p.x > b.maxx + r || p.z < b.minz - r || p.z > b.maxz + r) continue;
      if (yFeet >= roofAt(b, p.x, p.z) - 0.6 || yFeet < b.base - 3) continue;
      const ins = inside(b.ring, p.x, p.z);
      let bd = 1e9, bx = 0, bz = 0;
      for (let k = 0, j = b.ring.length - 1; k < b.ring.length; j = k++) {
        const a = b.ring[j], c = b.ring[k], dx = c[0] - a[0], dz = c[1] - a[1], L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / L2));
        const qx = a[0] + dx * t, qz = a[1] + dz * t, d = Math.hypot(p.x - qx, p.z - qz);
        if (d < bd) { bd = d; bx = qx; bz = qz; }
      }
      if (ins || bd < r) {
        let nx = p.x - bx, nz = p.z - bz; const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
        if (ins) { nx = -nx; nz = -nz; }
        p.x = bx + nx * r; p.z = bz + nz * r;
      }
    }
  };
  const buildingAt = (x, z) => { for (const i of near(x, z)) { const b = blds[i]; if (x >= b.minx && x <= b.maxx && z >= b.minz && z <= b.maxz && inside(b.ring, x, z)) return b; } return null; };

  const trees = buildTrees(scene, data.trees, terrain, opts, buildingAt);
  return { terrain, outerG, blds, groundAt, collide, buildingAt, near, walls, roofs, wallMat, terrMat, waterMat, lake, ponds, trees, extraSurfaces, bounds: world.inner, world };
}

// Soft, lumpy crowns: clustered noisy puffs with outward normals and darker undersides.
function crownGeometry() {
  const puffs = [[0, 0, 0, .78], [.48, .12, .22, .55], [-.44, .08, -.26, .56], [.06, .46, -.08, .52], [-.12, -.3, .38, .46], [.22, -.22, -.42, .44], [-.38, .34, .3, .4]];
  const parts = puffs.map(([x, y, z, r], k) => {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position, nrm = g.attributes.normal, col = new Float32Array(p.count * 3), v = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const d = 1 + 0.16 * Math.sin(v.x * 9 + k) * Math.sin(v.y * 7 + 2 * k) * Math.sin(v.z * 8 - k);
      v.multiplyScalar(d).add(n.set(x, y, z)); p.setXYZ(i, v.x, v.y, v.z);
      n.copy(v).multiplyScalar(0.6).add(new THREE.Vector3().fromBufferAttribute(p, i).sub(n.set(x, y, z)).normalize()).normalize(); nrm.setXYZ(i, n.x, n.y, n.z);
      const sh = 0.5 + 0.5 * THREE.MathUtils.smoothstep(v.y, -0.9, 0.8), j = 0.92 + 0.16 * Math.abs(Math.sin(v.x * 23 + v.z * 17));
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = sh * j;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  });
  return mergeGeometries(parts);
}
function coniferGeometry() {
  const parts = [0, 1, 2, 3].map(i => {
    const r = 1 - i * 0.22, g = new THREE.ConeGeometry(r, 0.46 - i * 0.04, 9, 1, false).toNonIndexed(); g.translate(0, 0.23 + i * 0.21, 0);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) { const yy = p.getY(k) - (i * 0.21); col[k * 3] = col[k * 3 + 1] = col[k * 3 + 2] = 0.55 + 0.45 * Math.min(1, yy / 0.46) + (i * 0.04); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  });
  return mergeGeometries(parts);
}
function buildTrees(scene, bytes, terrain, opts, buildingAt) {
  const n = Math.floor(bytes.length / 9), dv = new DataView(bytes.buffer, bytes.byteOffset);
  const CH = 260, chunks = new Map();
  for (let i = 0; i < n; i++) {
    const o = i * 9;
    const t = { x: dv.getInt16(o, true) / 4, z: dv.getInt16(o + 2, true) / 4, h: bytes[o + 4] / 4, r: bytes[o + 5] / 10, c: [bytes[o + 6], bytes[o + 7], bytes[o + 8] & 0xfe], con: bytes[o + 8] & 1 };
    if (buildingAt && buildingAt(t.x, t.z)) continue;
    const k = Math.floor(t.x / CH) + ',' + Math.floor(t.z / CH);
    if (!chunks.has(k)) chunks.set(k, []); chunks.get(k).push(t);
  }
  const crownGeo = crownGeometry();
  const coneGeo = coniferGeometry();
  const trunkGeo = new THREE.CylinderGeometry(0.7, 1, 1, 5, 1, true); trunkGeo.translate(0, 0.5, 0);
  const leafMat = addSnow(new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true, envMapIntensity: 0.5 }), false);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3b2f', roughness: 1 });
  const group = new THREE.Group(); scene.add(group);
  const list = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), e = new THREE.Euler();
  for (const arr of chunks.values()) {
    const dec = arr.filter(t => !t.con), con = arr.filter(t => t.con);
    const crowns = new THREE.InstancedMesh(crownGeo, leafMat, Math.max(1, dec.length));
    const cones = new THREE.InstancedMesh(coneGeo, leafMat, Math.max(1, con.length));
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, arr.length);
    crowns.count = dec.length; cones.count = con.length;
    let cx = 0, cz = 0;
    arr.forEach((t, i) => {
      const y = terrain.at(t.x, t.z), rnd = Math.sin(t.x * 3.1 + t.z * 7.7) * 0.5 + 0.5;
      t.y = y; cx += t.x; cz += t.z;
      const tr = 0.12 + t.h * 0.012;
      m.compose(p.set(t.x, y - 0.3, t.z), q.identity(), s.set(tr, Math.max(1.5, t.h - t.r * 1.1), tr)); trunks.setMatrixAt(i, m);
    });
    const tint = (t) => {
      const k = 1.25; c.setRGB(Math.min(1, t.c[0] / 255 * k), Math.min(1, t.c[1] / 255 * k * 1.05), Math.min(1, t.c[2] / 255 * k)).convertSRGBToLinear();
      const hsl = {}; c.getHSL(hsl); c.setHSL(0.2 + (hsl.h - 0.2) * 0.35 + (t.c[0] % 7) * 0.006, Math.max(0.32, Math.min(0.6, hsl.s * 1.3)), Math.min(0.2, Math.max(0.07, hsl.l * 1.05))); return c;
    };
    dec.forEach((t, i) => {
      const ry = t.r * (0.75 + (t.h % 1) * 0.3);
      e.set(0, t.x * 13 % 6.28, (t.z % 1) * 0.2 - 0.1); q.setFromEuler(e);
      m.compose(p.set(t.x, t.y + Math.max(ry + 1, t.h - ry), t.z), q, s.set(t.r * 0.95, ry, t.r * 0.95)); crowns.setMatrixAt(i, m); crowns.setColorAt(i, tint(t));
    });
    con.forEach((t, i) => {
      const r = Math.min(t.r, t.h * 0.3);
      e.set(0, t.z * 11 % 6.28, 0); q.setFromEuler(e);
      m.compose(p.set(t.x, t.y + t.h * 0.12, t.z), q, s.set(r, t.h * 0.9, r)); cones.setMatrixAt(i, m); cones.setColorAt(i, tint(t));
    });
    for (const im of [crowns, cones, trunks]) { im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); im.frustumCulled = true; group.add(im); }
    list.push({ x: cx / arr.length, z: cz / arr.length, crowns, cones, trunks });
  }
  const update = (camPos, far) => {
    for (const ch of list) {
      const d = Math.hypot(ch.x - camPos.x, ch.z - camPos.z);
      const vis = d < far;
      ch.crowns.visible = ch.cones.visible = vis;
      ch.trunks.visible = d < Math.min(far, 420);
    }
  };
  return { group, update, leafMat, count: n };
}
