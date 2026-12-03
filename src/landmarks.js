import * as THREE from 'three';
import { PALETTE } from './world.js';

export function makeLandmarks(scene, W) {
  const stone = new THREE.MeshStandardMaterial({ color: PALETTE.limestone, roughness: 0.95 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: '#a89c85', roughness: 0.98 });
  const brick = new THREE.MeshStandardMaterial({ color: PALETTE.brick, roughness: 0.92 });
  const slate = new THREE.MeshStandardMaterial({ color: PALETTE.slate, roughness: 0.9 });
  const trim = new THREE.MeshStandardMaterial({ color: PALETTE.trim, roughness: 0.9 });
  const pane = new THREE.MeshStandardMaterial({ color: '#4d4035', emissive: '#ffc45c', emissiveIntensity: 0, roughness: 0.6, side: THREE.DoubleSide });
  const unlitPane = new THREE.MeshStandardMaterial({ color: '#353b3e', roughness: 0.75, side: THREE.DoubleSide });
  const windowGeometries = new Map();
  const boxGeometries = new Map();
  const windowInstances = new Map();
  const instanceMatrix = new THREE.Matrix4(), instanceRotation = new THREE.Quaternion();
  const instancePosition = new THREE.Vector3(), instanceScale = new THREE.Vector3(1, 1, 1), instanceAxis = new THREE.Vector3(0, 1, 0);
  const box = (parent, w, h, d, material, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh);
    return mesh;
  };
  const addWindowPart = (parent, geometry, material, x, y, z, turn) => {
    const key = `${geometry.uuid}:${material.uuid}`;
    if (!windowInstances.has(key)) windowInstances.set(key, { geometry, material, matrices: [] });
    parent.updateWorldMatrix(true, false);
    instanceMatrix.compose(instancePosition.set(x, y, z), instanceRotation.setFromAxisAngle(instanceAxis, turn), instanceScale);
    windowInstances.get(key).matrices.push(instanceMatrix.clone().premultiply(parent.matrixWorld));
  };
  const windowBox = (w, h, d) => {
    const key = `box:${w.toFixed(2)}:${h.toFixed(2)}:${d.toFixed(2)}`;
    if (!boxGeometries.has(key)) boxGeometries.set(key, new THREE.BoxGeometry(w, h, d));
    return boxGeometries.get(key);
  };
  const archGeometry = (w, h) => {
    const key = `${w.toFixed(2)}:${h.toFixed(2)}`;
    if (!windowGeometries.has(key)) {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, 0); shape.lineTo(-w / 2, h * 0.68);
      shape.quadraticCurveTo(-w / 2, h * 0.92, 0, h);
      shape.quadraticCurveTo(w / 2, h * 0.92, w / 2, h * 0.68);
      shape.lineTo(w / 2, 0); shape.closePath();
      windowGeometries.set(key, new THREE.ShapeGeometry(shape, 3));
    }
    return windowGeometries.get(key);
  };
  const archWindow = (parent, x, y, z, w, h, turn = 0) => {
    addWindowPart(parent, archGeometry(w + 0.34, h + 0.3), trim, x, y, z - 0.015, turn);
    addWindowPart(parent, archGeometry(w, h), Math.random() < 0.6 ? pane : unlitPane, x, y + 0.08, z + 0.025, turn);
    addWindowPart(parent, windowBox(0.1, h * 0.62, 0.06), trim, x, y + h * 0.33, z + 0.06, turn);
  };
  const rectangularWindow = (parent, x, y, z, w, h, turn = 0) => {
    addWindowPart(parent, windowBox(w + 0.34, h + 0.28, 0.16), trim, x, y + h / 2, z, turn);
    addWindowPart(parent, windowBox(w, h, 0.05), Math.random() < 0.6 ? pane : unlitPane, x, y + h / 2, z + 0.1, turn);
    addWindowPart(parent, windowBox(0.1, h, 0.06), trim, x, y + h / 2, z + 0.14, turn);
  };
  const rows = (parent, length, depth, height, gothic = true) => {
    const floors = Math.max(2, Math.min(5, Math.floor(height / 5.4)));
    const n = Math.max(4, Math.min(18, Math.floor(length / 4.8)));
    const width = gothic ? 1.65 : 1.55, winH = gothic ? 3.15 : 2.25;
    for (let floor = 0; floor < floors; floor++) {
      const y = 2.3 + floor * (height - 4) / floors;
      for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
        const x = -length / 2 + (i + 0.5) * length / n;
        (gothic ? archWindow : rectangularWindow)(parent, x, y, side * (depth / 2 + 0.07), width, winH, side < 0 ? Math.PI : 0);
      }
      const sideN = Math.max(2, Math.floor(depth / 5.5));
      for (const side of [-1, 1]) for (let i = 0; i < sideN; i++) {
        const z = -depth / 2 + (i + 0.5) * depth / sideN;
        (gothic ? archWindow : rectangularWindow)(parent, side * (length / 2 + 0.07), y, z, width, winH, side > 0 ? Math.PI / 2 : -Math.PI / 2);
      }
    }
  };
  const frame = rec => {
    const ring = rec.ring, n = ring.length;
    if (n < 3) return null;
    let twiceArea = 0, cx = 0, cz = 0, mx = 0, mz = 0;
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n], cross = a[0] * b[1] - b[0] * a[1];
      twiceArea += cross; cx += (a[0] + b[0]) * cross; cz += (a[1] + b[1]) * cross;
      mx += a[0]; mz += a[1];
    }
    if (Math.abs(twiceArea) > 0.01) { cx /= 3 * twiceArea; cz /= 3 * twiceArea; }
    else { cx = mx / n; cz = mz / n; }
    let xx = 0, zz = 0, xz = 0;
    for (const [x, z] of ring) { const dx = x - cx, dz = z - cz; xx += dx * dx; zz += dz * dz; xz += dx * dz; }
    let angle = 0.5 * Math.atan2(2 * xz, xx - zz);
    const extents = theta => {
      const ux = Math.cos(theta), uz = Math.sin(theta), vx = -uz, vz = ux;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [x, z] of ring) {
        const dx = x - cx, dz = z - cz, u = dx * ux + dz * uz, v = dx * vx + dz * vz;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }
      return { length: u1 - u0, depth: v1 - v0 };
    };
    let size = extents(angle);
    if (size.length < size.depth) { angle += Math.PI / 2; size = extents(angle); }
    return { x: cx, z: cz, angle, length: size.length, depth: size.depth };
  };
  const roof = (parent, length, depth, eave, rise) => {
    const positions = [
      -length / 2, eave, -depth / 2, -length / 2, eave + rise, 0, length / 2, eave + rise, 0,
      -length / 2, eave, -depth / 2, length / 2, eave + rise, 0, length / 2, eave, -depth / 2,
      -length / 2, eave, depth / 2, length / 2, eave + rise, 0, -length / 2, eave + rise, 0,
      -length / 2, eave, depth / 2, length / 2, eave, depth / 2, length / 2, eave + rise, 0,
    ];
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.computeVertexNormals();
    const panels = new THREE.Mesh(geo, slate); panels.castShadow = panels.receiveShadow = true; parent.add(panels);
    const gable = new THREE.Shape(); gable.moveTo(-depth / 2, 0); gable.lineTo(depth / 2, 0); gable.lineTo(0, rise); gable.closePath();
    const gableGeo = new THREE.ShapeGeometry(gable);
    for (const side of [-1, 1]) {
      const end = new THREE.Mesh(gableGeo, stone); end.rotation.y = side * Math.PI / 2; end.position.set(side * (length / 2 - 0.03), eave, 0); end.castShadow = true; parent.add(end);
    }
    box(parent, length + 0.6, 0.35, 0.38, slate, 0, eave + rise, 0);
  };
  const addColumns = (parent, length, depth, height, count) => {
    const porticoLength = Math.min(length * 0.62, count * 4.3 + 2);
    const z = depth / 2 + 4.2;
    box(parent, porticoLength + 3, 1.2, 7.5, stoneDark, 0, 0.6, z - 0.3);
    box(parent, porticoLength + 3, 0.65, 7.5, trim, 0, height - 1.2, z - 0.3);
    for (let i = 0; i < count; i++) {
      const x = -porticoLength / 2 + i * porticoLength / (count - 1);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, height - 2.5, 10), stone);
      shaft.position.set(x, (height - 2.5) / 2 + 1, z); shaft.castShadow = shaft.receiveShadow = true; parent.add(shaft);
      for (const y of [1.25, height - 0.45]) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.58, 0.45, 10), trim);
        cap.position.set(x, y, z); cap.castShadow = true; parent.add(cap);
      }
    }
    const pediment = new THREE.Shape();
    pediment.moveTo(-porticoLength / 2 - 1.4, 0); pediment.lineTo(porticoLength / 2 + 1.4, 0);
    pediment.lineTo(0, 4.2); pediment.closePath();
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(pediment), trim);
    mesh.position.set(0, height - 0.7, z + 0.01); mesh.castShadow = true; parent.add(mesh);
    box(parent, porticoLength + 3, 0.8, 8.4, trim, 0, height - 1.1, z - 0.4);
  };
  const battlements = (parent, x, z, width, top) => {
    box(parent, width + 0.8, 0.8, width + 0.8, stoneDark, x, top - 0.4, z);
    for (let i = 0; i < 5; i++) {
      const step = -width / 2 + (i + 0.5) * width / 5;
      box(parent, width / 8, 1.2, 0.8, stone, x + step, top + 0.6, z + width / 2);
      box(parent, width / 8, 1.2, 0.8, stone, x + step, top + 0.6, z - width / 2);
      box(parent, 0.8, 1.2, width / 8, stone, x + width / 2, top + 0.6, z + step);
      box(parent, 0.8, 1.2, width / 8, stone, x - width / 2, top + 0.6, z + step);
    }
  };
  const build = (rec, kind) => {
    const size = frame(rec); if (!size) return;
    const group = new THREE.Group(); group.position.set(size.x, rec.base, size.z); group.rotation.y = -size.angle; scene.add(group);
    const length = Math.max(18, size.length - 1.5), depth = Math.max(13, size.depth - 1.5), total = Math.max(17, rec.top - rec.base);
    const material = kind === 'brick' || kind === 'bailey' ? brick : kind === 'rough' ? stoneDark : stone;
    const pitched = ['uris', 'straight', 'sage', 'row'].includes(kind);
    const rise = pitched ? Math.min(9, depth * (kind === 'uris' ? 0.4 : 0.34)) : 0;
    const wallHeight = total - (pitched ? rise : 4.4);
    box(group, length, wallHeight, depth, material, 0, wallHeight / 2, 0);
    box(group, length + 1.2, 1.1, depth + 1.2, stoneDark, 0, 0.55, 0);
    box(group, length + 1, 0.75, depth + 1, trim, 0, wallHeight - 0.38, 0);
    const quoin = kind === 'rough' ? stoneDark : trim;
    for (const x of [-1, 1]) for (const z of [-1, 1]) box(group, 0.8, wallHeight - 1, 0.8, quoin, x * (length / 2 - 0.2), (wallHeight - 1) / 2 + 0.7, z * (depth / 2 - 0.2));
    rows(group, length - 3, depth - 2.5, wallHeight, pitched);
    if (pitched) roof(group, length + 0.8, depth + 0.5, wallHeight, rise);
    if (kind === 'straight') {
      const tw = Math.min(13, depth * 0.38), th = wallHeight + 2;
      const tx = -length * 0.28, tz = depth / 2 - tw / 2;
      box(group, tw, th, tw, stone, tx, th / 2, tz);
      for (let y = 3; y < th - 2; y += 5) archWindow(group, tx, y, tz + tw / 2 + 0.08, 1.7, 3.2);
      battlements(group, tx, tz, tw, th);
    } else if (kind === 'sage') {
      const tw = Math.min(9, depth * 0.34), th = wallHeight + 1;
      const tx = -length * 0.26, tz = depth / 2 - tw / 2;
      box(group, tw, th, tw, brick, tx, th / 2, tz);
      battlements(group, tx, tz, tw, th);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(tw * 0.64, 5.4, 4), slate);
      spire.position.set(tx, th + 2.7, tz); spire.rotation.y = Math.PI / 4; spire.castShadow = true; group.add(spire);
    } else if (kind === 'goldwin') {
      addColumns(group, length, depth, wallHeight - 1.2, 6);
    } else if (kind === 'bailey') {
      addColumns(group, length, depth, wallHeight - 1.2, 6);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(Math.min(depth * 0.22, 8), 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), brick);
      dome.scale.y = 0.48; dome.position.set(0, wallHeight + 0.3, 0); dome.castShadow = dome.receiveShadow = true; group.add(dome);
    } else if (kind === 'morrill' || kind === 'mcgraw' || kind === 'white') {
      const tw = Math.min(8, depth * 0.24), th = wallHeight + 3;
      const tx = length * 0.34, tz = depth / 2 - tw / 2;
      box(group, tw, th, tw, stoneDark, tx, th / 2, tz);
      battlements(group, tx, tz, tw, th);
    }
  };
  const models = new Map([
    ['Uris Library', 'uris'], ['Willard Straight Hall', 'straight'], ['Sage Chapel', 'sage'],
    ['Goldwin Smith Hall', 'goldwin'], ['Bailey Hall', 'bailey'], ['Morrill Hall', 'morrill'],
    ['McGraw Hall', 'mcgraw'], ['White Hall', 'white'],
  ]);
  for (const [name, kind] of models) {
    const rec = W.blds.find(b => b.name === name);
    if (rec) build(rec, kind);
  }
  for (const { geometry, material, matrices } of windowInstances.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); scene.add(mesh);
  }
  return { setNight(value) { pane.emissiveIntensity = value * 1.5; } };
}
