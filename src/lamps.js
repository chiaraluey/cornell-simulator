import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const glowTex = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})();

// Lamp posts along campus paths and streets, with lantern glow and light pools at night.
export async function makeLamps(scene, W) {
  const pts = await fetch('data/lamps.json').then(r => r.json()).catch(() => []);
  const L = [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i], z = pts[i + 1];
    if (!W.buildingAt(x, z)) L.push([x, W.terrain.at(x, z), z]);
  }
  const n = Math.max(1, L.length);
  const post = new THREE.CylinderGeometry(0.06, 0.1, 3.7, 6, 1, true); post.translate(0, 1.85, 0);
  const cap = new THREE.ConeGeometry(0.32, 0.28, 6); cap.translate(0, 4.26, 0);
  const base = new THREE.CylinderGeometry(0.16, 0.2, 0.5, 6); base.translate(0, 0.25, 0);
  const head = new THREE.CylinderGeometry(0.17, 0.24, 0.55, 6); head.translate(0, 3.86, 0);
  const iron = new THREE.MeshStandardMaterial({ color: '#1d2023', roughness: 0.55, metalness: 0.5 });
  const lantern = new THREE.MeshStandardMaterial({ color: '#f3ead6', roughness: 0.4, emissive: new THREE.Color('#ffc46e'), emissiveIntensity: 0 });
  const posts = new THREE.InstancedMesh(mergeGeometries([post, cap, base]), iron, n);
  const heads = new THREE.InstancedMesh(head, lantern, n);
  const poolMat = new THREE.MeshBasicMaterial({ map: glowTex, color: '#ffb866', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(pg, poolMat, n);
  const gp = new Float32Array(n * 3), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  L.forEach(([x, y, z], i) => {
    m.compose(p.set(x, y - 0.05, z), q, s.set(1, 1, 1)); posts.setMatrixAt(i, m); heads.setMatrixAt(i, m);
    m.compose(p.set(x, W.groundAt(x, z, y + 0.5) + 0.1, z), q, s.set(15, 1, 15)); pools.setMatrixAt(i, m);
    gp.set([x, y + 3.86, z], i * 3);
  });
  posts.count = heads.count = pools.count = L.length;
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp.subarray(0, L.length * 3), 3));
  const glow = new THREE.Points(gg, new THREE.PointsMaterial({ map: glowTex, color: '#ffd08a', size: 3.4, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  posts.receiveShadow = true; pools.renderOrder = 2; glow.renderOrder = 3;
  for (const o of [posts, heads, pools, glow]) { o.frustumCulled = false; scene.add(o); }
  return {
    count: L.length,
    update(night) {
      const on = night > 0.02;
      lantern.emissiveIntensity = night * 3.2;
      poolMat.opacity = night * 0.5; glow.material.opacity = night * 0.9;
      pools.visible = glow.visible = on;
    },
  };
}
