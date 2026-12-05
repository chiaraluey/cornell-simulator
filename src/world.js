import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const loadBin = async (u, onp) => new Uint8Array(await (await fetch(u)).arrayBuffer());
const loadOptionalBin = async u => {
  try {
    const r = await fetch(u);
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  } catch {
    return null;
  }
};
const loadOptionalJson = async u => {
  try {
    const r = await fetch(u);
    return r.ok ? await r.json() : {};
  } catch {
    return {};
  }
};

export async function loadWorld(progress) {
  const files = ['data/world.json', 'data/terrain.bin', 'data/outer.bin', 'data/trees.bin', 'data/roofs.bin', 'data/levels.json'];
  let done = 0; const tick = () => progress(++done / (files.length + 5));
  const [world, terr, outer, trees, roofs, levels] = await Promise.all([
    fetch(files[0]).then(r => r.json()).then(j => (tick(), j)),
    loadBin(files[1]).then(b => (tick(), b)), loadBin(files[2]).then(b => (tick(), b)), loadBin(files[3]).then(b => (tick(), b)),
    loadOptionalBin(files[4]).then(b => (tick(), b)),
    loadOptionalJson(files[5]).then(j => (tick(), j)),
  ]);
  const tl = new THREE.TextureLoader();
  const loadTex = u => new Promise(res => tl.load(u, t => { t.colorSpace = THREE.SRGBColorSpace; tick(); res(t); }));
  // CC0 photo textures from Poly Haven (castle_wall_varriation, red_brick_03, grass_ground), pre-processed by hand
  const loadImg = u => new Promise(res => { const im = new Image(); im.onload = () => (tick(), res(im)); im.onerror = () => (tick(), res(null)); im.src = u; });
  const [aerial, outerTex, stone, brick, grassImg] = await Promise.all([loadTex('data/ground.jpg'), loadTex('data/outer.jpg'), loadImg('data/tex/stone.jpg'), loadImg('data/tex/brick.jpg'), loadImg('data/tex/grass.jpg')]);
  // a missing photo falls back to neutral gray (the shader doubles it) instead of blocking the load
  const grass = grassImg ? new THREE.Texture(grassImg) : new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  grass.needsUpdate = true; grass.colorSpace = THREE.NoColorSpace; grass.wrapS = grass.wrapT = THREE.RepeatWrapping; grass.anisotropy = 8;
  return { world, terr, outer, trees, roofs, levels, aerial, outerTex, photos: { stone, brick }, grass };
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

function parseRoofBin(bytes) {
  const roofs = new Map();
  if (!bytes || bytes.length < 4) return roofs;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = dv.getUint32(0, true);
  let offset = 4;
  for (let i = 0; i < count; i++) {
    const id = dv.getUint32(offset, true), vertexCount = dv.getUint32(offset + 4, true), triangleCount = dv.getUint32(offset + 8, true);
    offset += 12;
    const vertices = new Float32Array(vertexCount * 3);
    for (let j = 0; j < vertices.length; j++, offset += 4) vertices[j] = dv.getFloat32(offset, true);
    const indices = new Uint32Array(triangleCount * 3);
    for (let j = 0; j < indices.length; j++, offset += 4) indices[j] = dv.getUint32(offset, true);
    roofs.set(id, { vertices, indices });
  }
  return roofs;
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
  mat.customProgramCacheKey = () => 'snow' + flatOnly + detail;
  mat.onBeforeCompile = sh => {
    sh.uniforms.uSnow = snowUniform; sh.uniforms.uDetail = { value: getDetail() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying vec3 vWP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n#ifdef USE_INSTANCING\nvWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal); vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvWN = normalize(mat3(modelMatrix) * objectNormal); vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow; uniform sampler2D uDetail; varying vec3 vWN; varying vec3 vWP;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      ${detail ? `{ float dd = length(vWP - cameraPosition); float dn = texture2D(uDetail, vWP.xz * 0.8).r * 0.5 + texture2D(uDetail, vWP.xz * 0.11).r * 0.5;
        diffuseColor.rgb *= mix(0.6 + 0.8 * dn, 1.0, smoothstep(40.0, 300.0, dd)); }` : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float n = fract(sin(dot(floor(vWP.xz * 1.7), vec2(12.9898, 78.233))) * 43758.5453);
        float flat_ = ${flatOnly ? 'smoothstep(0.3, 0.6, vWN.y)' : '0.55 + 0.45 * smoothstep(-0.2, 0.6, vWN.y)'};
        float s = uSnow * flat_ * (0.82 + 0.18 * n);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), clamp(s, 0.0, 1.0)); }`);
  };
  return mat;
}

// facade atlas cell = one bay x one floor; alpha = wall (tinted by vertex colour) vs glass/trim (untinted)
function facadeTextures(style, photos) {
  const C = 128, N = C * 8, extra = {};
  const mk = lit => {
    const cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d');
    let seed = 11 + style.length * 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = lit ? '#000' : '#fff'; g.fillRect(0, 0, N, N);
    const photo = style === 'classic' || style === 'gothic' ? photos?.stone : photos?.[style];
    if (!lit && photo) {
      g.fillStyle = '#d4c7ad'; g.fillRect(0, 0, N, N);
      g.filter = 'saturate(45%) contrast(68%) brightness(116%)';
      for (let y = 0; y < N; y += C) for (let x = 0; x < N; x += C) g.drawImage(photo, x, y, C, C);
      g.filter = 'none';
    } // softened photographed masonry, tinted per building
    else if (!lit) { // wall surface detail (kept in the alpha=wall region)
      if (style === 'stone') for (let y = 0; y < N; y += 16) for (let x = (y / 16 % 2) * 22; x < N; x += 44) { const v = 222 + rnd() * 30; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + 1, y + 1, 42, 14); }
      if (style === 'brick') for (let y = 0; y < N; y += 8) for (let x = (y / 8 % 2) * 11; x < N; x += 22) { const v = 205 + rnd() * 50; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + 1, y + 1, 20, 6); }
      if (style === 'house') for (let y = 0; y < N; y += 10) { g.fillStyle = '#e4e4e4'; g.fillRect(0, y + 8, N, 2); }
      if (style === 'modern') for (let x = 0; x < N; x += 64) { g.fillStyle = '#e8e8e8'; g.fillRect(x, 0, 2, N); }
      if (style === 'ribbon') {
        g.fillStyle = '#dededb'; g.fillRect(0, 0, N, N);
        g.fillStyle = '#c9c9c5';
        for (let y = C - 2; y < N; y += C) g.fillRect(0, y, N, 1);
      }
    }
    const glass = (x, y, w, h) => {
      if (lit) { const on = rnd() < 0.6; g.fillStyle = on ? `hsl(${36 + rnd() * 12},${75 + rnd() * 20}%,${58 + rnd() * 18}%)` : '#000'; g.fillRect(x, y, w, h); return; }
      const gr = g.createLinearGradient(x, y, x + w * 0.4, y + h); gr.addColorStop(0, '#6f8597'); gr.addColorStop(0.45, '#2d3a47'); gr.addColorStop(1, '#1d252e');
      g.fillStyle = gr; g.fillRect(x, y, w, h);
    };
    const stoneGlass = (x, y, w, h) => {
      if (lit) { glass(x, y, w, h); return; }
      const gr = g.createLinearGradient(x, y, x + w * 0.35, y + h);
      gr.addColorStop(0, '#333c40'); gr.addColorStop(0.42, '#1d2226'); gr.addColorStop(1, '#151a1d');
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      g.strokeStyle = 'rgba(215,225,228,0.14)'; g.lineWidth = Math.max(1, w * 0.035);
      g.beginPath(); g.moveTo(x + w * 0.16, y + h * 0.86); g.lineTo(x + w * 0.66, y + h * 0.18); g.stroke(); g.restore();
    };
    const facadeGlass = style === 'stone' ? stoneGlass : glass;
    const trim = (col, x, y, w, h) => { if (!lit) { g.fillStyle = col; g.fillRect(x, y, w, h); } };
    const fourPaneWindow = (x, y, w = 44, h = 70) => {
      const gap = 2, pw = (w - gap) / 2, ph = (h - gap) / 2;
      glass(x, y, pw, ph); glass(x + pw + gap, y, pw, ph);
      glass(x, y + ph + gap, pw, ph); glass(x + pw + gap, y + ph + gap, pw, ph);
    };
    const classicWindow = (x, y) => {
      trim('#c7beae', x + 38, y + 34, 52, 78);
      fourPaneWindow(x + 42, y + 38);
      trim('#c1b7a6', x + 62, y + 38, 4, 70);
      trim('#c1b7a6', x + 42, y + 71, 44, 4);
      trim('#d4cbbb', x + 35, y + 29, 58, 5);
      if (!lit) {
        g.fillStyle = '#d4cbbb'; g.beginPath();
        g.moveTo(x + 57, y + 29); g.lineTo(x + 64, y + 21); g.lineTo(x + 71, y + 29); g.closePath(); g.fill();
      }
      trim('#bdb4a3', x + 35, y + 109, 58, 6);
      trim('#d8d0c2', x + 33, y + 115, 62, 3);
    };
    const classicDoor = (x, y) => {
      trim('#d0c7b8', x + 34, y + 10, 60, 108);
      glass(x + 42, y + 18, 44, 22);
      trim('#b9b0a1', x + 62, y + 18, 4, 22);
      g.fillStyle = lit ? '#000' : '#55483d'; g.fillRect(x + 42, y + 43, 44, 68);
      if (!lit) {
        g.strokeStyle = '#806f5d'; g.lineWidth = 2;
        g.strokeRect(x + 47, y + 49, 34, 26); g.strokeRect(x + 47, y + 80, 34, 24);
      }
      trim('#bdb4a3', x + 32, y + 112, 64, 6);
    };
    const pointedPath = (x, y, w, h) => {
      const spring = Math.sqrt(3) * w / 2;
      g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + spring);
      g.arc(x + w, y + spring, w, Math.PI, Math.PI * 4 / 3);
      g.arc(x, y + spring, w, Math.PI * 5 / 3, Math.PI * 2);
      g.lineTo(x + w, y + h); g.closePath();
    };
    const pointedGlass = (x, y, w, h) => {
      g.save(); pointedPath(x, y, w, h); g.clip(); glass(x, y, w, h); g.restore();
    };
    const gothicWindows = (x, y) => {
      const frameX = x + 34, frameY = y + 29, lancetY = y + 35;
      if (!lit) { g.fillStyle = '#c7beae'; pointedPath(frameX, frameY, 60, 80); g.fill(); }
      pointedGlass(x + 39, lancetY, 18, 66);
      pointedGlass(x + 71, lancetY, 18, 66);
      trim('#b9af9f', x + 38, y + 79, 52, 4);
      if (!lit) {
        g.strokeStyle = '#d8d0c2'; g.lineWidth = 4; g.beginPath();
        g.moveTo(x + 30, y + 32); g.lineTo(x + 64, y + 22); g.lineTo(x + 98, y + 32); g.stroke();
      }
    };
    const gothicDoor = (x, y) => {
      if (!lit) { g.fillStyle = '#c7beae'; pointedPath(x + 35, y + 12, 58, 104); g.fill(); }
      g.fillStyle = lit ? '#000' : '#55483d'; pointedPath(x + 41, y + 18, 46, 96); g.fill();
      glass(x + 47, y + 26, 34, 18);
      if (!lit) { g.strokeStyle = '#806f5d'; g.lineWidth = 2; g.strokeRect(x + 47, y + 53, 34, 50); }
    };
    const ribbonFloor = (x, y, ground = false) => {
      const bandY = y + (ground ? 19 : 35), bandH = ground ? 90 : 58;
      glass(x, bandY, C, bandH);
      for (let xx = x; xx < x + C; xx += 32) {
        if (lit) { g.fillStyle = '#000'; g.fillRect(xx, bandY, 3, bandH); }
        else trim('#939a9a', xx, bandY, 3, bandH);
      }
    };
    for (let fy = 0; fy < 8; fy++) for (let bx = 0; bx < 8; bx++) {
      const x = bx * C, y = fy * C;
      if (fy === 7) { // ground floor (v=0 is the canvas bottom): stone plinth, entrances and shopfronts
        if (style === 'modern') { glass(x, y + 12, C, 116); trim('#7d868d', x, y + 12, 5, 116); trim('#7d868d', x + 64, y + 12, 4, 116); trim('#c8ccce', x, y + 8, C, 5); continue; }
        if (style === 'classic') {
          trim('#a39c8f', x, y + 121, C, 7);
          if (bx % 3 === 1) classicDoor(x, y);
          else classicWindow(x, y + 3);
          continue;
        }
        if (style === 'gothic') {
          trim('#a39c8f', x, y + 116, C, 12);
          if (bx % 3 === 1) gothicDoor(x, y);
          else gothicWindows(x, y);
          continue;
        }
        if (style === 'ribbon') { ribbonFloor(x, y, true); continue; }
        const fr = style === 'stone' ? '#a39b8e' : style === 'brick' ? '#ece8e0' : '#f6f4ef';
        trim('#a39c8f', x, y + 112, C, 16);
        if (bx % 3 === 1) { trim(fr, x + 34, y + 10, 60, 118); facadeGlass(x + 42, y + 18, 44, 40); trim(style === 'stone' ? '#817a70' : '#3a2c22', x + 42, y + 60, 21, 68); trim(style === 'stone' ? '#817a70' : '#3a2c22', x + 65, y + 60, 21, 68); trim(style === 'stone' ? '#aaa293' : '#7a6a55', x + 30, y + 6, 68, 6); }
        else { trim(fr, x + 30, y + 22, 68, 84); facadeGlass(x + 38, y + 30, 52, 68); trim(fr, x + 62, y + 30, 4, 68); trim(style === 'stone' ? '#aaa293' : '#e2dccf', x + 28, y + 104, 72, 8); }
        continue;
      }
      if (style === 'stone') {
        trim('#a39b8e', x + 34, y + 18, 60, 96);
        if (!lit) { g.fillStyle = '#a39b8e'; g.beginPath(); g.ellipse(x + 64, y + 42, 30, 24, 0, Math.PI, 0); g.fill(); }
        stoneGlass(x + 44, y + 42, 40, 70);
        if (!lit) { g.fillStyle = '#1d2226'; g.beginPath(); g.ellipse(x + 64, y + 43, 20, 18, 0, Math.PI, 0); g.fill(); }
        else if (rnd() < 0.3) { g.fillStyle = '#e8b870'; g.beginPath(); g.ellipse(x + 64, y + 41, 26, 20, 0, Math.PI, 0); g.fill(); }
        trim('#aaa293', x + 62, y + 22, 4, 88); trim('#aaa293', x + 44, y + 76, 40, 4); trim('#aaa293', x + 34, y + 108, 60, 8);
      } else if (style === 'classic') {
        classicWindow(x, y);
      } else if (style === 'gothic') {
        gothicWindows(x, y);
      } else if (style === 'ribbon') {
        ribbonFloor(x, y);
      } else if (style === 'brick') {
        trim('#ece8e0', x + 34, y + 20, 60, 86); glass(x + 40, y + 26, 48, 74);
        trim('#ece8e0', x + 62, y + 26, 4, 74); trim('#ece8e0', x + 40, y + 58, 48, 4); trim('#d8d2c6', x + 30, y + 104, 68, 8);
      } else if (style === 'modern') {
        glass(x, y + 34, C, 94); trim('#9aa4ac', x, y + 34, 4, 94); trim('#9aa4ac', x + 64, y + 34, 3, 94); trim('#c8ccce', x, y + 30, C, 4);
      } else {
        trim('#f6f4ef', x + 40, y + 30, 48, 70); glass(x + 45, y + 35, 38, 60); trim('#f6f4ef', x + 62, y + 35, 4, 60); trim('#f6f4ef', x + 45, y + 62, 38, 3);
        trim('#3c4448', x + 26, y + 30, 12, 70); trim('#3c4448', x + 90, y + 30, 12, 70);
      }
    }
    if (!lit) { // alpha mask: wall = opaque white areas; also derive relief (normal) and gloss (roughness) maps
      const im = g.getImageData(0, 0, N, N), d = im.data;
      const nc = document.createElement('canvas'), rc = document.createElement('canvas'); nc.width = nc.height = rc.width = rc.height = N;
      const ni = nc.getContext('2d').createImageData(N, N), nd = ni.data, ri = rc.getContext('2d').createImageData(N, N), rd = ri.data;
      const H = (x, y) => { const k = (((y + N) % N) * N + (x + N) % N) * 4; return (d[k] + d[k + 1] + d[k + 2]) / 765; };
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const k = (y * N + x) * 4, dx = (H(x + 1, y) - H(x - 1, y)) * 3, dy = (H(x, y + 1) - H(x, y - 1)) * 3, l = Math.hypot(dx, dy, 1);
        nd[k] = (-dx / l * 0.5 + 0.5) * 255; nd[k + 1] = (dy / l * 0.5 + 0.5) * 255; nd[k + 2] = (0.5 / l + 0.5) * 255; nd[k + 3] = 255;
        const wall = d[k] > 200 && Math.abs(d[k] - d[k + 2]) < 5, lum = H(x, y);
        rd[k] = rd[k + 1] = rd[k + 2] = wall ? 235 : lum < 0.45 ? 22 : 190; rd[k + 3] = 255;
      }
      nc.getContext('2d').putImageData(ni, 0, 0); rc.getContext('2d').putImageData(ri, 0, 0);
      const hs = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
      for (let k = 0; k < d.length; k += 4) {
        const wall = d[k] > 200 && Math.abs(d[k] - d[k + 2]) < 5; d[k + 3] = wall ? 255 : 160;
        if (wall) { const i = k >> 2, x = i % N, y = (i / N) | 0, f = 0.84 + 0.1 * hs(x >> 4, y >> 4) + 0.06 * hs(x >> 1, y >> 1); d[k] *= f; d[k + 1] *= f; d[k + 2] *= f; }
      }
      g.putImageData(im, 0, 0);
      const tx = c => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
      extra.normal = tx(nc); extra.rough = tx(rc);
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = false;
    return t;
  };
  const map = mk(false);
  return { map, lit: mk(true), normal: extra.normal, rough: extra.rough };
}
const tintByMask = mat => {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vec3(1.0), vColor, step(0.85, diffuseColor.a)); diffuseColor.a = 1.0;');
  };
  mat.customProgramCacheKey = () => 'wall-mask';
  return mat;
};

// Cornell's historic core: gray Llenroc / Cayuga bluestone under dark slate roofs.
const HIST = new Set(['Morrill Hall', 'White Hall', 'McGraw Hall', 'Uris Library', 'Lincoln Hall', 'Franklin Hall', 'Tjaden Hall', 'Stimson Hall', 'Sage Hall',
  'Sage Chapel', 'Barnes Hall', 'Willard Straight Hall', 'Risley Hall', 'Balch Hall', 'Anabel Taylor Hall', 'Myron Taylor Hall', 'Boardman Hall', 'Cascadilla Hall',
  'Lyon Hall', 'McFaddin Hall', 'Boldt Hall', 'Boldt Tower', 'Baker Tower', 'Founders Hall', 'North Baker Hall', 'South Baker Hall', 'Sheldon Court', 'Llenroc', 'A.D. White House']);
const BRICK = new Set(['Warren Hall', 'Kennedy Hall', 'Roberts Hall', 'Mann Library', 'Fernow Hall', 'Rice Hall', 'Caldwell Hall', 'Comstock Hall',
  'Statler Hall', 'Rand Hall', 'Risley Hall', 'Martha Van Rensselaer Hall', 'Day Hall', 'Bradfield Hall', 'Emerson Hall', 'Wing Hall',
  'Stocking Hall', 'Morrison Hall', 'Riley-Robb Hall']);
const GOTHIC = new Set(['Balch Hall', 'Anabel Taylor Hall', 'Myron Taylor Hall', 'Sage Hall', 'McFaddin Hall', 'Sheldon Court']);
const RIBBON = new Set(['Upson Hall', 'Phillips Hall', 'Hollister Hall', 'Carpenter Hall', 'Uris Hall', 'Olin Library', 'Clark Hall', 'Malott Hall',
  'Snee Hall', 'Rhodes Hall', 'Frank H. T. Rhodes Hall', 'Corson Hall', 'Mudd Hall', 'Space Sciences Building', 'Biotechnology Building', 'Bard Hall',
  'Frank H T Rhodes Hall', 'Dale R Corson Hall', 'Seeley G Mudd Hall', 'Hollister Hall / DeFrees Laboratory']);
const CURTAIN = new Set(['Duffield Hall', 'Weill Hall', 'Physical Sciences Building', 'Bill & Melinda Gates Hall', 'Gates Hall', 'Milstein Hall', 'Human Ecology Building', 'Bill and Melinda Gates Hall']);
export const PALETTE = {
  limestone: '#cbbfa6',
  brick: '#9c4a36',
  slate: '#424c49',
  trim: '#e0d4bb',
};
const PAL = {
  hist: ['#908674', '#9a8f7c', '#a1947f', '#978a76', '#a99d86'],
  llenroc: ['#8f8676', '#988d7b', '#a09482', '#a89c88', '#948a7d', '#9c907f'],
  stone: ['#cbbfa6', '#c4b79d', '#d2c5aa', '#bdb096', '#c8b99e', '#d4c8ae', '#b7a98f'],
  brick: ['#b27e63', '#ad7860', '#b98467'],
  modern: ['#c9c9c4', '#a7aaa8', '#d8d4cc', '#8d9396'],
  house: ['#d7c3ad', '#c9b6a4', '#c4c8c2', '#b9c6b4', '#d9c9ae', '#b8c4cd', '#d2bfa2', '#e2ddd1', '#c18e7c'],
  ribbon: ['#cfccc3', '#c6c3ba', '#d6d2c8'],
};
const hash = n => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };
const ringArea = ring => ring.reduce((sum, a, i) => { const b = ring[(i + 1) % ring.length]; return sum + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
const pointInRing = (ring, x, z) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
};
const pointInOrOnRing = (ring, p) => pointInRing(ring, p[0], p[1]) || ring.some((a, i) => pointSegmentDistance(p, a, ring[(i + 1) % ring.length]) < 1e-5);
const pointSegmentDistance = (p, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
const minRingEdgeDistance = (ring, p) => {
  let distance = Infinity;
  for (let i = 0; i < ring.length; i++) distance = Math.min(distance, pointSegmentDistance(p, ring[i], ring[(i + 1) % ring.length]));
  return distance;
};
const orientation = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const segmentsIntersect = (a, b, c, d) => {
  const eps = 1e-8, abC = orientation(a, b, c), abD = orientation(a, b, d), cdA = orientation(c, d, a), cdB = orientation(c, d, b);
  const onSegment = (p, q, r) => q[0] >= Math.min(p[0], r[0]) - eps && q[0] <= Math.max(p[0], r[0]) + eps && q[1] >= Math.min(p[1], r[1]) - eps && q[1] <= Math.max(p[1], r[1]) + eps;
  if ((abC > eps && abD < -eps || abC < -eps && abD > eps) && (cdA > eps && cdB < -eps || cdA < -eps && cdB > eps)) return true;
  return Math.abs(abC) <= eps && onSegment(a, c, b) || Math.abs(abD) <= eps && onSegment(a, d, b) || Math.abs(cdA) <= eps && onSegment(c, a, d) || Math.abs(cdB) <= eps && onSegment(c, b, d);
};
function insetRing(ring, distance) {
  const area = ringArea(ring), sign = Math.sign(area);
  if (ring.length < 3 || !sign) return null;
  const lines = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < 1e-5) return null;
    const nx = -dz / length * sign, nz = dx / length * sign;
    lines.push({ p: [a[0] + nx * distance, a[1] + nz * distance], d: [dx, dz] });
  }
  const inset = [];
  for (let i = 0; i < ring.length; i++) {
    const prev = lines[(i + ring.length - 1) % ring.length], next = lines[i];
    const cross = prev.d[0] * next.d[1] - prev.d[1] * next.d[0];
    if (Math.abs(cross) < 1e-8) return null;
    const qx = next.p[0] - prev.p[0], qz = next.p[1] - prev.p[1], t = (qx * next.d[1] - qz * next.d[0]) / cross;
    const p = [prev.p[0] + prev.d[0] * t, prev.p[1] + prev.d[1] * t];
    if (!p.every(Number.isFinite)) return null;
    inset.push(p);
  }
  return inset;
}
function validInset(ring, inset, distance) {
  if (!inset || inset.length !== ring.length || Math.sign(ringArea(inset)) !== Math.sign(ringArea(ring)) || Math.abs(ringArea(inset)) < Math.abs(ringArea(ring)) * 0.15) return false;
  for (let i = 0; i < inset.length; i++) {
    if (!pointInRing(ring, inset[i][0], inset[i][1]) || minRingEdgeDistance(ring, inset[i]) < distance * 0.9) return false;
    for (let j = i + 1; j < inset.length; j++) {
      if ((i + 1) % inset.length === j || i === (j + 1) % inset.length) continue;
      if (segmentsIntersect(inset[i], inset[(i + 1) % inset.length], inset[j], inset[(j + 1) % inset.length])) return false;
    }
  }
  return true;
}
function minOrientedBoxWidth(ring) {
  let bestArea = Infinity, width = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-5) continue;
    const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length, vx = -uz, vz = ux;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of ring) {
      const u = p[0] * ux + p[1] * uz, v = p[0] * vx + p[1] * vz;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const w = Math.min(u1 - u0, v1 - v0), area = (u1 - u0) * (v1 - v0);
    if (area < bestArea) { bestArea = area; width = w; }
  }
  return width;
}

// Give a flat OSM footprint a slate ridge roof along its long axis (same format as OSM gables: [cx, cz, ux, uz, halfWidth, eave]).
function addRidge(b) {
  const xs = [], zs = []; for (let i = 0; i < b.r.length; i += 2) { xs.push(b.r[i]); zs.push(b.r[i + 1]); }
  const n = xs.length, cx = xs.reduce((a, v) => a + v) / n, cz = zs.reduce((a, v) => a + v) / n;
  let sxx = 0, szz = 0, sxz = 0; for (let i = 0; i < n; i++) { const dx = xs[i] - cx, dz = zs[i] - cz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
  const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), ux = Math.cos(ang), uz = Math.sin(ang);
  let hw = 0, l0 = 1e9, l1 = -1e9, w0 = 1e9, w1 = -1e9, area = 0;
  for (let i = 0; i < n; i++) {
    const w = (xs[i] - cx) * -uz + (zs[i] - cz) * ux, l = (xs[i] - cx) * ux + (zs[i] - cz) * uz, j = (i + 1) % n;
    hw = Math.max(hw, Math.abs(w)); w0 = Math.min(w0, w); w1 = Math.max(w1, w); l0 = Math.min(l0, l); l1 = Math.max(l1, l);
    area += xs[i] * zs[j] - xs[j] * zs[i];
  }
  // only near-rectangular footprints: on L/U shapes the ridge planes would not match the walls
  if (hw < 3 || hw > 30 || Math.abs(area) / 2 < 0.85 * (w1 - w0) * (l1 - l0) || Math.abs(w0 + w1) > 0.2 * (w1 - w0)) return;
  b.g = [cx, cz, ux, uz, hw, b.t]; b.t += Math.min(hw * 0.7, 9);
}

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
  const lidarRoofs = parseRoofBin(data.roofs);
  const toGame = (lat, lon) => [(lon - world.origin[1]) * world.k[0], -(lat - world.origin[0]) * world.k[1]];
  const coreA = toGame(42.4525, -76.4920), coreB = toGame(42.4435, -76.4740);
  const core = [Math.min(coreA[0], coreB[0]), Math.max(coreA[0], coreB[0]), Math.min(coreA[1], coreB[1]), Math.max(coreA[1], coreB[1])];
  const terrain = heightGrid(data.terr, world.inner);
  const outerG = heightGrid(data.outer, world.outer);
  const [ix0, ix1, iz0, iz1] = world.inner;
  data.aerial.anisotropy = 8;
  const terrMat = addSnow(new THREE.MeshStandardMaterial({ map: data.aerial, roughness: 1, metalness: 0, envMapIntensity: 0.35 }), true, true);
  { // lawns: sun-bleached and lush patches, plus fine blade texture up close
    const snowCompile = terrMat.onBeforeCompile; terrMat.customProgramCacheKey = () => 'terrain';
    terrMat.onBeforeCompile = sh => {
      snowCompile(sh); sh.uniforms.uGrass = { value: data.grass };
      sh.fragmentShader = sh.fragmentShader.replace('uniform float uSnow;', 'uniform float uSnow; uniform sampler2D uGrass;').replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 c = diffuseColor.rgb; float gr = smoothstep(0.0, 0.04, c.g - max(c.r, c.b));
        float big = texture2D(uDetail, vWP.xz * 0.013).r, mid = texture2D(uDetail, vWP.xz * 0.07).r, fine = texture2D(uDetail, vWP.xz * 3.1).r;
        vec3 g2 = c * (0.75 + 0.5 * mid) * mix(vec3(1.0), vec3(1.25, 1.1, 0.7), smoothstep(0.55, 0.8, big));
        float gd = length(vWP - cameraPosition);
        g2 *= mix(texture2D(uGrass, vWP.xz * 0.4).rgb * 2.0 * (0.85 + 0.3 * fine), vec3(1.0), smoothstep(25.0, 140.0, gd));
        diffuseColor.rgb = mix(c, g2, gr); }`);
    };
  }
  const terrMesh = gridMesh(terrain, terrMat);
  scene.add(terrMesh);
  const outerMat = addSnow(new THREE.MeshStandardMaterial({ map: data.outerTex, roughness: 1 }));
  const outerMesh = gridMesh(outerG, outerMat, (x, z) => x > ix0 + 30 && x < ix1 - 30 && z > iz0 + 30 && z < iz1 - 30, 1.2);
  outerMesh.receiveShadow = false;
  scene.add(outerMesh);

  // ------------ buildings ------------
  const STY = ['stone', 'brick', 'modern', 'house', 'classic', 'gothic', 'ribbon'];
  const wallMats = STY.map(st => { const fac = facadeTextures(st, data.photos); return tintByMask(addSnow(new THREE.MeshStandardMaterial({ map: fac.map, normalMap: fac.normal, normalScale: new THREE.Vector2(1.2, 1.2), roughnessMap: fac.rough, vertexColors: true, side: THREE.DoubleSide, roughness: st === 'modern' ? 0.8 : 1, envMapIntensity: 1.2, metalness: st === 'modern' ? 0.15 : 0, emissiveMap: fac.lit, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0 }), true)); });
  const wallMat = { set emissiveIntensity(v) { wallMats.forEach(m => m.emissiveIntensity = v); } };
  const roofMat = addSnow(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), true, true);
  const makeRoofIndex = (roof, ring) => {
    const { vertices, indices } = roof;
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    for (let i = 0; i < vertices.length; i += 3) {
      minx = Math.min(minx, vertices[i]); maxx = Math.max(maxx, vertices[i]);
      minz = Math.min(minz, vertices[i + 2]); maxz = Math.max(maxz, vertices[i + 2]);
    }
    const cols = Math.max(1, Math.ceil(maxx - minx)), rows = Math.max(1, Math.ceil(maxz - minz));
    const cellBounds = (x, z) => [
      Math.max(0, Math.min(cols - 1, Math.floor(x - minx))),
      Math.max(0, Math.min(rows - 1, Math.floor(z - minz))),
    ];
    const count = new Uint32Array(cols * rows);
    const bounds = [];
    for (let t = 0; t < indices.length; t += 3) {
      const ia = indices[t] * 3, ib = indices[t + 1] * 3, ic = indices[t + 2] * 3;
      const x0 = Math.min(vertices[ia], vertices[ib], vertices[ic]), x1 = Math.max(vertices[ia], vertices[ib], vertices[ic]);
      const z0 = Math.min(vertices[ia + 2], vertices[ib + 2], vertices[ic + 2]), z1 = Math.max(vertices[ia + 2], vertices[ib + 2], vertices[ic + 2]);
      const [c0, r0] = cellBounds(x0, z0), [c1, r1] = cellBounds(x1, z1);
      bounds.push([c0, r0, c1, r1]);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) count[r * cols + c]++;
    }
    const offsets = new Uint32Array(count.length + 1);
    for (let i = 0; i < count.length; i++) offsets[i + 1] = offsets[i] + count[i];
    const cursor = offsets.slice(0, -1), triangles = new Uint32Array(offsets[count.length]);
    bounds.forEach(([c0, r0, c1, r1], t) => {
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) triangles[cursor[r * cols + c]++] = t;
    });
    const sample = (x, z) => {
      if (x < minx - 1e-4 || x > maxx + 1e-4 || z < minz - 1e-4 || z > maxz + 1e-4) return null;
      const [c, r] = cellBounds(x, z), cell = r * cols + c;
      let height = null;
      for (let k = offsets[cell]; k < offsets[cell + 1]; k++) {
        const t = triangles[k] * 3, ia = indices[t] * 3, ib = indices[t + 1] * 3, ic = indices[t + 2] * 3;
        const ax = vertices[ia], az = vertices[ia + 2], bx = vertices[ib], bz = vertices[ib + 2], cx = vertices[ic], cz = vertices[ic + 2];
        const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(den) < 1e-9) continue;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den;
        const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, w = 1 - u - v;
        if (u >= -1e-5 && v >= -1e-5 && w >= -1e-5) {
          const y = u * vertices[ia + 1] + v * vertices[ib + 1] + w * vertices[ic + 1];
          height = height === null ? y : Math.max(height, y);
        }
      }
      return height;
    };
    const edgeSamples = ring.map(() => []);
    for (let i = 0; i < vertices.length; i += 3) {
      for (let e = 0; e < ring.length; e++) {
        const a = ring[e], b = ring[(e + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((vertices[i] - a[0]) * dx + (vertices[i + 2] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(vertices[i] - a[0] - dx * t, vertices[i + 2] - a[1] - dz * t);
        if (d < 0.08) edgeSamples[e].push([t, vertices[i + 1]]);
      }
    }
    for (const samples of edgeSamples) samples.sort((a, b) => a[0] - b[0]);
    const edgeHeight = (x, z) => {
      let best = null;
      for (let e = 0; e < ring.length; e++) {
        const a = ring[e], b = ring[(e + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        const d2 = (x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2;
        if (!best || d2 < best.d2) best = { e, t, d2 };
      }
      const samples = edgeSamples[best.e];
      if (!samples.length) return vertices[1];
      let lo = samples[0], hi = samples[samples.length - 1];
      for (let i = 1; i < samples.length; i++) if (samples[i][0] >= best.t) { lo = samples[i - 1]; hi = samples[i]; break; }
      if (lo && hi) {
        const f = hi[0] === lo[0] ? 0 : (best.t - lo[0]) / (hi[0] - lo[0]);
        return lo[1] + (hi[1] - lo[1]) * f;
      }
      return vertices[1];
    };
    const insideRing = (x, z) => {
      let contained = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) contained = !contained;
      }
      return contained;
    };
    const inHole = (x, z) => {
      if (!insideRing(x, z) || sample(x, z) !== null) return false;
      let distanceSq = Infinity;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        distanceSq = Math.min(distanceSq, (x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2);
      }
      return distanceSq > 1;
    };
    return { ...roof, minx, maxx, minz, maxz, cols, rows, offsets, triangles, sample, edgeHeight, inHole };
  };
  const densifyRing = (ring, spacing) => {
    const dense = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length], length = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const steps = Math.max(1, Math.ceil(length / spacing));
      for (let j = 0; j < steps; j++) {
        const t = j / steps;
        dense.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]);
      }
    }
    return dense;
  };
  const landmarkPhotos = Object.fromEntries(Object.entries(data.photos || {}).map(([style, image]) => {
    if (!image) return [style, null];
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
    const context = canvas.getContext('2d'); context.filter = 'saturate(55%)';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < pixels.data.length; i += 4) for (let channel = 0; channel < 3; channel++) {
      pixels.data[i + channel] = Math.max(0, Math.min(255, 235 + (pixels.data[i + channel] - 235) * 1.8));
    }
    context.putImageData(pixels, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = 8; texture.colorSpace = THREE.SRGBColorSpace;
    return [style, texture];
  }));
  const WA = STY.map(() => ({ p: [], n: [], u: [], c: [] })), rp = [], rc = [];
  const rcol = new THREE.Color(), tv = new THREE.Vector3(), tw = new THREE.Vector3();
  const tri = (a, b, c, ny, cc) => { // roof/cornice triangle, flipped so its normal agrees with ny-ish hint
    tv.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); tw.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); tv.cross(tw);
    const ok = tv.x * ny[0] + tv.y * ny[1] + tv.z * ny[2] >= 0;
    for (const q of ok ? [a, b, c] : [a, c, b]) { rp.push(q[0], q[1], q[2]); rc.push(cc.r, cc.g, cc.b); }
  };
  const quad = (a, b, c, d, ny, cc) => { tri(a, b, c, ny, cc); tri(a, c, d, ny, cc); };
  const blds = [], roofStats = { eligible: 0, mansard: 0, fallback: 0, lidar: 0 }, chimneyGeometries = [];
  const chimneyMat = new THREE.MeshStandardMaterial({ color: '#8f8676', roughness: 0.95 });
  const col = new THREE.Color();
  const UVx = x => (x - ix0) / (ix1 - ix0), UVz = z => 1 - (z - iz0) / (iz1 - iz0);
  const skipNames = new Set(['McGraw Tower', 'Uris Library', 'Willard Straight Hall', 'Sage Chapel', 'Goldwin Smith Hall', 'Bailey Hall', 'Morrill Hall', 'McGraw Hall', 'White Hall', 'Sibley Hall', 'Barnes Hall', 'Lincoln Hall', 'Baker Tower', 'North Baker Hall', 'South Baker Hall', 'Founders Hall', 'Boldt Hall', 'Boldt Tower', 'Lyon Hall', 'McFaddin', 'McFaddin Hall', 'Mcfaddin Hall']);
  for (const b of world.buildings) {
    const hist = HIST.has(b.n);
    const lidarData = lidarRoofs.get(b.id);
    let ring = []; for (let i = 0; i < b.r.length; i += 2) ring.push([b.r[i], b.r[i + 1]]);
    let area = ringArea(ring) * 2;
    if (area < 0) ring.reverse(); // CCW in x/z (x right, z down) => outward normals computed below
    const absoluteArea = Math.abs(area) / 2, name = (b.n || '').replace(/;/g, ' / '), custom = skipNames.has(name);
    let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
    for (const [x, z] of ring) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z); }
    const cx = (minx + maxx) / 2, cz = (minz + maxz) / 2, central = cx >= core[0] && cx <= core[1] && cz >= core[2] && cz <= core[3];
    const originalHeight = b.t - b.b, roofCandidate = !lidarData && !custom && (central || hist) && (b.k || 0) !== 1 && !b.g && originalHeight >= 6 && originalHeight <= 28 && absoluteArea >= 150 && absoluteArea <= 6000;
    if (!lidarData && hist && !b.g && !roofCandidate && b.r.length >= 8) addRidge(b);
    const rec = { ring, base: b.b, top: b.t, name, kind: b.k || 0, minx, maxx, minz, maxz, cx, cz, id: b.id };
    blds.push(rec);
    if (custom) { rec.custom = true; continue; }
    if (lidarData) {
      rec.lidarRoof = makeRoofIndex(lidarData, ring);
      rec.roof = true;
      rec.hAt = p => {
        const height = rec.lidarRoof.sample(p[0], p[1]);
        return height === null ? rec.lidarRoof.edgeHeight(p[0], p[1]) : height;
      };
      roofStats.lidar++;
    }
    const roofFaceStart = rp.length / 9;
    let roofInset = null, roofD = 0, roofRise = 0, roofEave = 0;
    if (roofCandidate) {
      roofStats.eligible++;
      let distance = Math.max(2, Math.min(6, 0.22 * minOrientedBoxWidth(ring)));
      for (let attempt = 0; attempt < 2; attempt++) {
        const inset = insetRing(ring, distance);
        if (validInset(ring, inset, distance)) { roofInset = inset; break; }
        distance *= 0.5;
      }
      if (roofInset) {
        roofD = distance; roofRise = 0.9 * roofD; roofEave = b.t - roofRise;
        rec.roof = true; rec.roofInset = roofInset; rec.roofD = roofD; rec.eave = roofEave;
        roofStats.mansard++;
      } else roofStats.fallback++;
    }
    let hAt = rec.hAt || (() => b.t), halves = [ring];
    if (rec.lidarRoof) {
      hAt = rec.hAt;
    } else if (rec.roof) {
      hAt = p => {
        if (pointInOrOnRing(roofInset, p)) return b.t;
        for (let i = 0; i < ring.length; i++) {
          const next = (i + 1) % ring.length, quad = [ring[i], ring[next], roofInset[next], roofInset[i]];
          if (!pointInOrOnRing(quad, p)) continue;
          const a = ring[i], c = ring[next], dx = c[0] - a[0], dz = c[1] - a[1], length = Math.hypot(dx, dz) || 1;
          const distance = Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / length;
          return roofEave + roofRise * Math.max(0, Math.min(1, distance / roofD));
        }
        return roofEave + roofRise * Math.min(1, minRingEdgeDistance(ring, p) / roofD);
      };
    } else if (b.g) {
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
    let pal = PAL.stone, st = 0;
    if (rec.kind === 1) { pal = PAL.house; st = 3; }
    else if (BRICK.has(name)) { pal = PAL.brick; st = 1; }
    else if (GOTHIC.has(name)) { pal = PAL.hist; st = 5; }
    else if (RIBBON.has(name)) { pal = PAL.ribbon; st = 6; }
    else if (CURTAIN.has(name)) { pal = PAL.modern; st = 2; }
    else {
      if (central) {
        if (b.t - b.b > 30 && h > 0.6) pal = PAL.modern;
        else pal = PAL.llenroc;
      } else if (hist) pal = PAL.hist;
      else if (rec.kind === 3) pal = ['#dfe8e6'];
      else if (b.t - b.b > 30 && h > 0.5) pal = PAL.modern;
      else if (h < 0.12) pal = PAL.brick;
      else if (h > 0.8) pal = PAL.modern;
      st = hist ? 0 : pal === PAL.brick ? 1 : pal === PAL.modern || (!central && rec.kind === 3) ? 2 : 0;
      if (st === 0 && !hist) st = 4;
    }
    const A = WA[st];
    col.set(pal[Math.floor(hash(b.id * 7 % 10007) * pal.length)]);
    if (st === 2 || st === 3) col.convertSRGBToLinear();
    col.multiplyScalar(hist ? 1.2 : 1.12);
    const flatTop = !b.g && rec.kind !== 1 && !rec.roof;
    const h2 = hash(b.id * 3 % 9973);
    if (flatTop) rcol.set(['#9a978f', '#a8a49a', '#8e8c86', '#b1ada3'][Math.floor(h2 * 4)]);
    else if (hist) rcol.set(['#454e4b', '#505752', '#414b48'][Math.floor(h2 * 3)]);
    else if (b.g) rcol.set(rec.kind === 1 ? ['#414b49', '#55574e', '#4b514c', '#55463e', '#3b4643'][Math.floor(h2 * 5)] : ['#3b4645', '#48524e', '#4a4b43', '#405b50'][Math.floor(h2 * 4)]);
    else rcol.set(['#424c49', '#4b5550', '#3d4845', '#51584f', '#3d4545'][Math.floor(h2 * 5)]);
    const corn = new THREE.Color(PALETTE.trim).convertSRGBToLinear();
    const defaultFloorH = (rec.kind === 1 ? 2.9 : 3.6) * (0.95 + hash(b.id * 17 + 3) * 0.15);
    const levelCount = data.levels?.[b.id];
    const wallTop = rec.lidarRoof ? ring.reduce((height, p) => Math.min(height, hAt(p)), Infinity) : rec.eave ?? rec.gable?.eave ?? b.t;
    const floorH = Number.isInteger(levelCount) && levelCount > 0
      ? THREE.MathUtils.clamp((wallTop - b.b) / levelCount, 2.7, 5.5)
      : defaultFloorH;
    const bay = (rec.kind === 1 ? 3.4 : 3.8) * (0.85 + hash(b.id * 23 + 7) * 0.4);
    let u0 = hash(b.id) * 8;
    const wallRing = rec.lidarRoof ? densifyRing(ring, 2) : ring;
    for (let i = 0; i < wallRing.length; i++) {
      const a = wallRing[i], c = wallRing[(i + 1) % wallRing.length];
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.05) continue;
      const nx = (c[1] - a[1]) / L, nz = -(c[0] - a[0]) / L;
      const ha = hAt(a), hc = hAt(c), y0 = b.b;
      const u1 = u0 + L / bay / 8;
      const v = y => (y - y0) / floorH / 8;
      A.p.push(a[0], y0, a[1], c[0], y0, c[1], c[0], hc, c[1], a[0], y0, a[1], c[0], hc, c[1], a[0], ha, a[1]);
      A.u.push(u0, v(y0), u1, v(y0), u1, v(hc), u0, v(y0), u1, v(hc), u0, v(ha));
      const ao = 0.8;
      for (const k of [ao, ao, 1, ao, 1, 1]) { A.n.push(nx, 0, nz); A.c.push(col.r * k, col.g * k, col.b * k); }
      u0 = u1;
      if (flatTop) { // parapet: outer lip, top and inner face
        const o = 0.22, ins = 0.45, t0 = hc, t1 = hc + 0.75;
        const ao_ = [a[0] + nx * o, a[1] + nz * o], co = [c[0] + nx * o, c[1] + nz * o], ai = [a[0] - nx * ins, a[1] - nz * ins], ci = [c[0] - nx * ins, c[1] - nz * ins];
        quad([ao_[0], t0 - 0.5, ao_[1]], [co[0], t0 - 0.5, co[1]], [co[0], t1, co[1]], [ao_[0], t1, ao_[1]], [nx, 0, nz], corn);
        quad([ao_[0], t1, ao_[1]], [co[0], t1, co[1]], [ci[0], t1, ci[1]], [ai[0], t1, ai[1]], [0, 1, 0], corn);
        quad([ai[0], t0, ai[1]], [ci[0], t0, ci[1]], [ci[0], t1, ci[1]], [ai[0], t1, ai[1]], [-nx, 0, -nz], rcol);
      }
    }
    if (rec.lidarRoof) {
      const vertices = rec.lidarRoof.vertices, indices = rec.lidarRoof.indices;
      const roofTone = hash(b.id);
      const lidarSlate = ['#454e4b', '#505752', '#414b48'][Math.floor(roofTone * 3)];
      const lidarFlat = ['#9a978f', '#a8a49a', '#8e8c86', '#b1ada3'][Math.floor(roofTone * 4)];
      for (let i = 0; i < indices.length; i += 3) {
        const ia = indices[i] * 3, ib = indices[i + 1] * 3, ic = indices[i + 2] * 3;
        const a = [vertices[ia], vertices[ia + 1], vertices[ia + 2]];
        const c = [vertices[ib], vertices[ib + 1], vertices[ib + 2]];
        const d = [vertices[ic], vertices[ic + 1], vertices[ic + 2]];
        tv.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
        tw.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
        const normal = tv.clone().cross(tw);
        const slope = Math.atan2(Math.hypot(normal.x, normal.z), Math.abs(normal.y)) * 180 / Math.PI;
        if (slope > 20) rcol.set(lidarSlate);
        else rcol.set(lidarFlat);
        normal.normalize();
        if (normal.y < 0) normal.negate();
        tri(a, c, d, [normal.x, normal.y, normal.z], rcol);
      }
    } else if (rec.roof && roofInset) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length], ai = roofInset[i], ci = roofInset[(i + 1) % ring.length];
        const L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = (c[1] - a[1]) / L, nz = -(c[0] - a[0]) / L;
        quad([a[0], roofEave, a[1]], [c[0], roofEave, c[1]], [ci[0], b.t, ci[1]], [ai[0], b.t, ai[1]], [nx * roofRise / roofD, 1, nz * roofRise / roofD], rcol);
      }
      const capTriangles = THREE.ShapeUtils.triangulateShape(roofInset.map(p => new THREE.Vector2(p[0], p[1])), []);
      for (const indices of capTriangles) {
        const q = indices.map(i => [roofInset[i][0], b.t, roofInset[i][1]]);
        tri(q[0], q[1], q[2], [0, 1, 0], rcol);
      }
      const chimneyCount = hist ? 1 + Math.floor(hash(b.id * 31 + 5) * 2) : hash(b.id * 37 + 11) < 0.4 ? 1 + Math.floor(hash(b.id * 41 + 13) * 2) : 0;
      if (chimneyCount) {
        const centroid = roofInset.reduce((sum, p) => [sum[0] + p[0] / roofInset.length, sum[1] + p[1] / roofInset.length], [0, 0]);
        const corners = roofInset.map((_, i) => i).sort((i, j) => hash(rec.id * 53 + i) - hash(rec.id * 53 + j)).slice(0, chimneyCount);
        for (const i of corners) {
          const p = roofInset[i], dx = centroid[0] - p[0], dz = centroid[1] - p[1], length = Math.hypot(dx, dz) || 1;
          const x = p[0] + dx / length * 0.65, z = p[1] + dz / length * 0.65;
          const center = pointInRing(roofInset, x, z) ? [x, z] : p;
          (rec.units ||= []).push({ x: center[0], z: center[1], sx: 0.45, sz: 0.45, y: b.t + 2.5, y0: b.t });
          const chimney = new THREE.BoxGeometry(0.9, 2.5, 0.9); chimney.translate(center[0], b.t + 1.25, center[1]); chimneyGeometries.push(chimney);
        }
      }
    } else for (const half of halves) {
      if (half.length < 3) continue;
      const tris = THREE.ShapeUtils.triangulateShape(half.map(p => new THREE.Vector2(p[0], p[1])), []);
      for (const t of tris) { const q = [t[0], t[2], t[1]].map(k => [half[k][0], hAt(half[k]) + 0.02, half[k][1]]); tri(q[0], q[1], q[2], [0, 1, 0], rcol); }
    }
    if (flatTop && Math.abs(area) > 900) { // rooftop plant: HVAC units, stair housings
      const inRing = (x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], q = ring[j]; if ((a[1] > z) !== (q[1] > z) && x < (q[0] - a[0]) * (z - a[1]) / (q[1] - a[1]) + a[0]) c = !c; } return c; };
      const nb = Math.min(5, 1 + Math.floor(Math.abs(area) / 2500)), w0 = rec.maxx - rec.minx, d0 = rec.maxz - rec.minz;
      for (let k = 0; k < nb; k++) {
        const hx = hash(b.id * 7 + k * 13), hz = hash(b.id * 11 + k * 17), bx = rec.minx + w0 * (0.2 + 0.6 * hx), bz = rec.minz + d0 * (0.2 + 0.6 * hz);
        const sx = 1.6 + hash(b.id + k) * 3.2, sz = 1.4 + hash(b.id * 3 + k) * 2.6, sy = 1.1 + hash(b.id * 5 + k) * 1.8;
        if (![[bx - sx, bz - sz], [bx + sx, bz - sz], [bx + sx, bz + sz], [bx - sx, bz + sz]].every(([x, z]) => inRing(x, z))) continue;
        const y0 = hAt([bx, bz]), y1 = y0 + sy, cc = rcol.clone().setRGB(0.42, 0.43, 0.44).multiplyScalar(0.85 + 0.3 * hx);
        (rec.units ||= []).push({ x: bx, z: bz, sx, sz, y: y1, y0 });
        const A_ = [bx - sx, bz - sz], B_ = [bx + sx, bz - sz], C_ = [bx + sx, bz + sz], D_ = [bx - sx, bz + sz];
        quad([A_[0], y1, A_[1]], [B_[0], y1, B_[1]], [C_[0], y1, C_[1]], [D_[0], y1, D_[1]], [0, 1, 0], cc);
        for (const [p, q, n] of [[A_, B_, [0, 0, -1]], [B_, C_, [1, 0, 0]], [C_, D_, [0, 0, 1]], [D_, A_, [-1, 0, 0]]])
          quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], n, cc.clone().multiplyScalar(0.8));
      }
    }
    rec.roofFaceStart = roofFaceStart;
    rec.roofFaceCount = rp.length / 9 - roofFaceStart;
  }
  const walls = new THREE.Group();
  WA.forEach((A, k) => {
    for (let t = 0; t < A.p.length; t += 9) { // wind every wall triangle to face its outward normal so lighting/AO see the lit side
      const P = A.p, e1x = P[t + 3] - P[t], e1z = P[t + 5] - P[t + 2], e2x = P[t + 6] - P[t], e2z = P[t + 8] - P[t + 2], e1y = P[t + 4] - P[t + 1], e2y = P[t + 7] - P[t + 1];
      const fx = e1y * e2z - e1z * e2y, fz = e1x * e2y - e1y * e2x;
      if (fx * A.n[t] + fz * A.n[t + 2] >= 0) continue;
      const sw = (arr, n, i) => { for (let j = 0; j < n; j++) { const q = arr[i + n + j]; arr[i + n + j] = arr[i + 2 * n + j]; arr[i + 2 * n + j] = q; } };
      sw(A.p, 3, t); sw(A.n, 3, t); sw(A.c, 3, t); sw(A.u, 2, t / 9 * 6);
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(A.p, 3));
    wg.setAttribute('normal', new THREE.Float32BufferAttribute(A.n, 3));
    wg.setAttribute('uv', new THREE.Float32BufferAttribute(A.u, 2));
    wg.setAttribute('color', new THREE.Float32BufferAttribute(A.c, 3));
    const m = new THREE.Mesh(wg, wallMats[k]); m.castShadow = m.receiveShadow = true; walls.add(m);
  });
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
  rg.computeVertexNormals();
  const roofs = new THREE.Mesh(rg, roofMat); roofs.castShadow = roofs.receiveShadow = true;
  scene.add(walls, roofs);
  const chimneys = chimneyGeometries.length ? new THREE.Mesh(mergeGeometries(chimneyGeometries), chimneyMat) : null;
  if (chimneys) { chimneys.castShadow = chimneys.receiveShadow = true; scene.add(chimneys); }

  // spatial hash for buildings
  const CELL = 40, grid = new Map();
  const key = (cx, cz) => cx * 100003 + cz;
  const insertBuilding = (i, b) => {
    for (let cx = Math.floor(b.minx / CELL); cx <= Math.floor(b.maxx / CELL); cx++)
      for (let cz = Math.floor(b.minz / CELL); cz <= Math.floor(b.maxz / CELL); cz++) {
        const k = key(cx, cz); if (!grid.has(k)) grid.set(k, []); const ids = grid.get(k);
        if (!ids.includes(i)) ids.push(i);
      }
  };
  blds.forEach((b, i) => {
    insertBuilding(i, b);
  });
  const near = (x, z) => grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [];
  const reindexBuilding = b => { const i = blds.indexOf(b); if (i >= 0) insertBuilding(i, b); };
  const inside = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const isRoofHole = (b, x, z) => !!b.lidarRoof?.inHole(x, z);
  const buildingContains = (b, x, z) => inside(b.ring, x, z) && !isRoofHole(b, x, z);
  const unitLocal = (u, x, z) => {
    const angle = u.angle || 0, dx = x - u.x, dz = z - u.z;
    const lx = Math.cos(angle) * dx + Math.sin(angle) * dz;
    const lz = -Math.sin(angle) * dx + Math.cos(angle) * dz;
    return [lx, lz];
  };
  const unitContains = (u, x, z) => {
    const [lx, lz] = unitLocal(u, x, z);
    if (u.radius) return lx * lx + lz * lz <= u.radius * u.radius + 1e-6;
    return Math.abs(lx) < u.sx && Math.abs(lz) < u.sz;
  };
  const unitTopAt = (u, x, z) => {
    const [lx, lz] = unitLocal(u, x, z);
    return u.heightAt ? u.heightAt(lx, lz) : u.y;
  };
  const baseRoofAt = (b, x, z) => isRoofHole(b, x, z) ? -Infinity : b.gable || b.roof ? (b.hAt ? b.hAt([x, z]) : b.top) : b.top;
  const roofAt = (b, x, z) => {
    if (isRoofHole(b, x, z)) return -Infinity;
    let top = baseRoofAt(b, x, z);
    if (b.units) for (const u of b.units) if (u.standable !== false && unitContains(u, x, z)) top = Math.max(top, unitTopAt(u, x, z));
    return top;
  };
  const solidTopAt = (b, x, z) => {
    if (isRoofHole(b, x, z)) return -Infinity;
    let top = baseRoofAt(b, x, z);
    if (b.units) for (const u of b.units) if (unitContains(u, x, z)) top = Math.max(top, unitTopAt(u, x, z));
    return top;
  };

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
      const inHole = isRoofHole(b, x, z);
      const top = baseRoofAt(b, x, z);
      if (yRef >= top - 1.3 && top > y && buildingContains(b, x, z)) y = top;
      if (!inHole && b.units) for (const u of b.units) if (u.standable !== false && unitContains(u, x, z)) {
        const unitTop = unitTopAt(u, x, z);
        if (yRef >= unitTop - 1.3 && unitTop > y) y = unitTop;
      }
    }
    for (const s of extraSurfaces) if (Math.hypot(x - s.x, z - s.z) < s.r && yRef >= s.y - 1.3 && s.y > y) y = s.y;
    return y;
  };
  const collide = (p, r, yFeet, prev = null) => {
    for (let iter = 0; iter < 2; iter++) for (const i of near(p.x, p.z)) {
      const b = blds[i];
      if (p.x < b.minx - r || p.x > b.maxx + r || p.z < b.minz - r || p.z > b.maxz + r) continue;
      const inHole = isRoofHole(b, p.x, p.z);
      if (!inHole && b.units) for (const u of b.units) { // rooftop units are solid
        const angle = u.angle || 0, dx = p.x - u.x, dz = p.z - u.z;
        const lx = Math.cos(angle) * dx + Math.sin(angle) * dz;
        const lz = -Math.sin(angle) * dx + Math.cos(angle) * dz;
        const unitTop = u.heightAt ? u.heightAt(lx, lz) : u.y;
        if (yFeet >= unitTop - 0.6 || yFeet < u.y0 - 1) continue;
        let pushX = 0, pushZ = 0;
        if (u.radius) {
          const distance = Math.hypot(lx, lz), overlap = u.radius + r - distance;
          if (overlap > 0) { pushX = (distance ? lx / distance : 1) * overlap; pushZ = distance ? lz / distance * overlap : 0; }
        } else {
          const ox = u.sx + r - Math.abs(lx), oz = u.sz + r - Math.abs(lz);
          if (ox > 0 && oz > 0) {
            if (ox < oz) pushX = Math.sign(lx || 1) * ox; else pushZ = Math.sign(lz || 1) * oz;
          }
        }
        if (pushX || pushZ) {
          p.x += Math.cos(angle) * pushX - Math.sin(angle) * pushZ;
          p.z += Math.sin(angle) * pushX + Math.cos(angle) * pushZ;
        }
      }
      const ins = buildingContains(b, p.x, p.z);
      const stepTop = yFeet + 0.6;
      if (ins && prev && (buildingContains(b, prev.x, prev.z) ? baseRoofAt(b, prev.x, prev.z) <= stepTop : isRoofHole(b, prev.x, prev.z)) && baseRoofAt(b, p.x, p.z) > stepTop) {
        const blockedAt = (x, z) => buildingContains(b, x, z) && baseRoofAt(b, x, z) > stepTop;
        const nextX = p.x, nextZ = p.z;
        if (blockedAt(nextX, prev.z)) p.x = prev.x;
        if (blockedAt(prev.x, nextZ)) p.z = prev.z;
        if (blockedAt(p.x, p.z)) {
          p.x = prev.x;
          if (blockedAt(p.x, p.z)) p.z = prev.z;
        }
        continue;
      }
      if (yFeet >= baseRoofAt(b, p.x, p.z) - 0.6 || yFeet < b.base - 3) continue;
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
  const buildingAt = (x, z) => { for (const i of near(x, z)) { const b = blds[i]; if (x >= b.minx && x <= b.maxx && z >= b.minz && z <= b.maxz && buildingContains(b, x, z)) return b; } return null; };

  const trees = buildTrees(scene, data.trees, terrain, opts, buildingAt);
  return { terrain, outerG, blds, groundAt, collide, buildingAt, roofAt, solidTopAt, near, reindexBuilding, walls, roofs, chimneys, roofStats, wallMat, terrMat, waterMat, lake, ponds, trees, extraSurfaces, bounds: world.inner, world, photos: landmarkPhotos };
}

// Soft, lumpy crowns: clustered noisy puffs with outward normals and darker undersides.
function crownGeometry(det = 0) {
  const puffs = [[0, 0, 0, .78], [.48, .12, .22, .55], [-.44, .08, -.26, .56], [.06, .46, -.08, .52], [-.12, -.3, .38, .46], [.22, -.22, -.42, .44], [-.38, .34, .3, .4]];
  const parts = puffs.map(([x, y, z, r], k) => {
    const g = new THREE.IcosahedronGeometry(r, det), p = g.attributes.position, nrm = g.attributes.normal, col = new Float32Array(p.count * 3), v = new THREE.Vector3(), n = new THREE.Vector3();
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
function coniferGeometry(radialSegments, heightSegments) {
  const g = new THREE.ConeGeometry(1, 1, radialSegments, heightSegments, true).toNonIndexed();
  g.translate(0, 0.5, 0);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let k = 0; k < p.count; k++) {
    const y = p.getY(k), x = p.getX(k), z = p.getZ(k), angle = Math.atan2(z, x);
    if (x || z) {
      const branch = 1 + 0.075 * Math.sin(y * Math.PI * 14 + Math.sin(angle * 3) * 0.7) + 0.035 * Math.sin(y * Math.PI * 29 + angle * 6.1);
      p.setXYZ(k, x * branch, y, z * branch);
    }
    const shade = (0.68 + 0.32 * y) * (0.96 + 0.04 * Math.sin(angle * 8 + y * 23));
    col[k * 3] = col[k * 3 + 1] = col[k * 3 + 2] = shade;
  }
  p.needsUpdate = true; g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeBoundingSphere();
  return g;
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
  const crownGeo = crownGeometry(), crownHi = crownGeometry(1);
  const coneGeo = coniferGeometry(12, 20), coneLow = coniferGeometry(8, 3);
  const trunkGeo = new THREE.CylinderGeometry(0.7, 1, 1, 5, 1, true); trunkGeo.translate(0, 0.5, 0);
  const leafMat = addSnow(new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true, envMapIntensity: 0.5 }), false);
  const coniferMat = addSnow(new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true, envMapIntensity: 0.5, side: THREE.DoubleSide }), false);
  { // leaf clumps: light/dark leaf texture in world space and a ragged, see-through silhouette
    const snowCompile = leafMat.onBeforeCompile; leafMat.customProgramCacheKey = () => 'leaf';
    leafMat.onBeforeCompile = sh => {
      snowCompile(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float la = texture2D(uDetail, vWP.xz * 1.7 + vWP.y * 0.9).r, lb = texture2D(uDetail, vWP.zy * 2.1 + vWP.x * 0.4).r, leaf = la * 0.5 + lb * 0.5;
        diffuseColor.rgb *= 0.5 + leaf;
        vec3 vv = normalize(cameraPosition - vWP); float edge = 1.0 - abs(dot(normalize(vWN), vv));
        if (length(cameraPosition - vWP) < 260.0 && leaf < edge * 1.1 - 0.42) discard; }`);
    };
  }
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3b2f', roughness: 1 });
  const group = new THREE.Group(); scene.add(group);
  const list = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), e = new THREE.Euler();
  for (const arr of chunks.values()) {
    const dec = arr.filter(t => !t.con), con = arr.filter(t => t.con);
    const crowns = new THREE.InstancedMesh(crownGeo, leafMat, Math.max(1, dec.length));
    const cones = new THREE.InstancedMesh(opts.q === 'low' ? coneLow : coneGeo, coniferMat, Math.max(1, con.length));
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, arr.length);
    crowns.count = dec.length; cones.count = con.length;
    let cx = 0, cz = 0;
    arr.forEach((t, i) => {
      const y = terrain.at(t.x, t.z);
      t.y = y; t.crownBase = THREE.MathUtils.clamp(t.h * 0.3, 2.5, 6);
      t.crownRy = (t.h - t.crownBase) / 2;
      cx += t.x; cz += t.z;
      const tr = (0.12 + t.h * 0.012) * 1.3;
      const trunkHeight = t.con ? Math.max(1.5, t.h - t.r * 1.1) : Math.max(1.5, t.crownBase + t.crownRy * 0.16 + 0.3);
      m.compose(p.set(t.x, y - 0.3, t.z), q.identity(), s.set(tr, trunkHeight, tr)); trunks.setMatrixAt(i, m);
    });
    const tint = (t, conifer = false) => {
      if (conifer) return c.set('#203a42').offsetHSL((t.c[0] % 11 - 5) * 0.004, (t.c[1] % 9 - 4) * 0.008, (t.c[2] % 11 - 5) * 0.004);
      const fall = Math.sin(t.x * 13.17 + t.z * 47.77) * 43758.5453;
      const season = fall - Math.floor(fall);
      if (season < 0.12) {
        const leaves = ['#9a5a2c', '#8c4128', '#a8863a'];
        const hue = Math.sin(t.x * 5.7 + t.z * 11.9) * 0.012;
        return c.set(leaves[Math.floor(season / 0.12 * leaves.length)]).offsetHSL(hue, 0.01, -0.005);
      }
      const k = 1.25; c.setRGB(Math.min(1, t.c[0] / 255 * k), Math.min(1, t.c[1] / 255 * k * 1.05), Math.min(1, t.c[2] / 255 * k)).convertSRGBToLinear();
      const hsl = {}; c.getHSL(hsl); c.setHSL(0.2 + (hsl.h - 0.2) * 0.35 + (t.c[0] % 7) * 0.006, Math.max(0.32, Math.min(0.6, hsl.s * 1.3)), Math.min(0.2, Math.max(0.07, hsl.l * 1.05))); return c;
    };
    dec.forEach((t, i) => {
      const ry = t.crownRy, base = t.y + t.crownBase, radius = Math.max(t.r * 0.95 * 1.25, ry * 0.45);
      e.set(0, t.x * 13 % 6.28, (t.z % 1) * 0.2 - 0.1); q.setFromEuler(e);
      m.compose(p.set(t.x, base + ry, t.z), q, s.set(radius, ry, radius)); crowns.setMatrixAt(i, m); crowns.setColorAt(i, tint(t));
    });
    con.forEach((t, i) => {
      const r = Math.min(t.r, t.h * 0.3);
      e.set(0, t.z * 11 % 6.28, 0); q.setFromEuler(e);
      m.compose(p.set(t.x, t.y + t.h * 0.12, t.z), q, s.set(r, t.h * 0.9, r)); cones.setMatrixAt(i, m); cones.setColorAt(i, tint(t, true));
    });
    for (const im of [crowns, cones, trunks]) { im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); im.frustumCulled = true; group.add(im); }
    list.push({ x: cx / arr.length, z: cz / arr.length, crowns, cones, trunks });
  }
  const update = (camPos, far) => {
    for (const ch of list) {
      const d = Math.hypot(ch.x - camPos.x, ch.z - camPos.z);
      const vis = d < far;
      ch.crowns.visible = ch.cones.visible = vis;
      ch.crowns.geometry = d < 320 ? crownHi : crownGeo;
      ch.cones.geometry = opts.q !== 'low' && d < 320 ? coneGeo : coneLow;
      ch.trunks.visible = d < Math.min(far, 420);
    }
  };
  return { group, update, leafMat, count: n };
}
