import * as THREE from 'three';
import { PALETTE } from './world.js';

export function makeLandmarks(scene, W) {
  const slate = new THREE.MeshStandardMaterial({ color: PALETTE.slate, roughness: 0.9 });
  const slateBoth = new THREE.MeshStandardMaterial({ color: PALETTE.slate, roughness: 0.9, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: PALETTE.trim, roughness: 0.9 });
  const pane = new THREE.MeshStandardMaterial({ color: '#4d4035', emissive: '#ffc45c', emissiveIntensity: 0, roughness: 0.6, side: THREE.DoubleSide });
  const unlitPane = new THREE.MeshStandardMaterial({ color: '#1d2226', roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide });
  const windowGeometries = new Map();
  const boxGeometries = new Map();
  const windowInstances = new Map();
  const instanceMatrix = new THREE.Matrix4(), instanceRotation = new THREE.Quaternion();
  const instancePosition = new THREE.Vector3(), instanceScale = new THREE.Vector3(1, 1, 1), instanceAxis = new THREE.Vector3(0, 1, 0);
  const stoneShades = ['#8f8574', '#968b79', '#887e6e', '#9b907e', '#918674'];
  const stoneMap = W.photos?.stone || null, brickMap = W.photos?.brick || null;
  const stoneFrame = new THREE.MeshStandardMaterial({ color: '#a19684', map: stoneMap, bumpMap: stoneMap, bumpScale: 0.08, roughness: 0.93 });
  const paleDome = new THREE.MeshStandardMaterial({ color: '#c5c3ba', map: stoneMap, bumpMap: stoneMap, bumpScale: 0.12, roughness: 0.88 });
  const terracotta = new THREE.MeshStandardMaterial({ color: '#a65a4a', map: brickMap, bumpMap: brickMap, bumpScale: 0.16, roughness: 0.92 });
  const scaledBox = (w, h, d) => {
    const geometry = new THREE.BoxGeometry(w, h, d), uv = geometry.getAttribute('uv');
    const repeats = [[d / 3, h / 3], [d / 3, h / 3], [w / 3, d / 3], [w / 3, d / 3], [w / 3, h / 3], [w / 3, h / 3]];
    for (let face = 0; face < 6; face++) for (let vertex = 0; vertex < 4; vertex++) {
      const index = face * 4 + vertex, [u, v] = repeats[face];
      uv.setXY(index, uv.getX(index) * u, uv.getY(index) * v);
    }
    uv.needsUpdate = true;
    return geometry;
  };
  const box = (parent, w, h, d, material, x, y, z) => {
    const mesh = new THREE.Mesh(scaledBox(w, h, d), material);
    mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh);
    return mesh;
  };
  const addWindowPart = (parent, geometry, material, x, y, z, turn) => {
    const key = `${parent.uuid}:${geometry.uuid}:${material.uuid}`;
    if (!windowInstances.has(key)) windowInstances.set(key, { parent, geometry, material, matrices: [] });
    instanceMatrix.compose(instancePosition.set(x, y, z), instanceRotation.setFromAxisAngle(instanceAxis, turn), instanceScale);
    windowInstances.get(key).matrices.push(instanceMatrix.clone());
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
      const geometry = new THREE.ShapeGeometry(shape, 3), position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
      for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 3, position.getY(i) / 3);
      uv.needsUpdate = true;
      windowGeometries.set(key, geometry);
    }
    return windowGeometries.get(key);
  };
  const pointedGeometry = (w, h) => {
    const key = `pointed:${w.toFixed(2)}:${h.toFixed(2)}`;
    if (!windowGeometries.has(key)) {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, 0); shape.lineTo(-w / 2, h * 0.72);
      shape.quadraticCurveTo(-w * 0.18, h * 0.92, 0, h);
      shape.quadraticCurveTo(w * 0.18, h * 0.92, w / 2, h * 0.72);
      shape.lineTo(w / 2, 0); shape.closePath();
      const geometry = new THREE.ShapeGeometry(shape, 3), position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
      for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 3, position.getY(i) / 3);
      uv.needsUpdate = true;
      windowGeometries.set(key, geometry);
    }
    return windowGeometries.get(key);
  };
  const pointedFrameGeometry = (w, h, border = 0.15) => {
    const key = `pointed-frame:${w.toFixed(2)}:${h.toFixed(2)}:${border.toFixed(2)}`;
    if (!windowGeometries.has(key)) {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2 - border, -border); shape.lineTo(-w / 2 - border, h * 0.72);
      shape.quadraticCurveTo(-w * 0.18 - border, h * 0.92 + border, 0, h + border);
      shape.quadraticCurveTo(w * 0.18 + border, h * 0.92 + border, w / 2 + border, h * 0.72);
      shape.lineTo(w / 2 + border, -border); shape.closePath();
      const hole = new THREE.Path();
      hole.moveTo(-w / 2, 0); hole.lineTo(w / 2, 0); hole.lineTo(w / 2, h * 0.72);
      hole.quadraticCurveTo(w * 0.18, h * 0.92, 0, h);
      hole.quadraticCurveTo(-w * 0.18, h * 0.92, -w / 2, h * 0.72);
      hole.closePath(); shape.holes.push(hole);
      const geometry = new THREE.ShapeGeometry(shape, 4), position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
      for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 3, position.getY(i) / 3);
      uv.needsUpdate = true;
      windowGeometries.set(key, geometry);
    }
    return windowGeometries.get(key);
  };
  const archWindow = (parent, x, y, z, w, h, turn = 0) => {
    addWindowPart(parent, archGeometry(w + 0.34, h + 0.3), trim, x, y, z - 0.015, turn);
    addWindowPart(parent, archGeometry(w, h), Math.random() < 0.6 ? pane : unlitPane, x, y + 0.08, z + 0.025, turn);
    addWindowPart(parent, windowBox(0.1, h * 0.62, 0.06), trim, x, y + h * 0.33, z + 0.06, turn);
  };
  const pointedWindow = (parent, x, y, z, w, h, turn = 0) => {
    const nx = Math.sin(turn), nz = Math.cos(turn);
    addWindowPart(parent, pointedFrameGeometry(w, h), stoneFrame, x + nx * 0.02, y, z + nz * 0.02, turn);
    addWindowPart(parent, pointedGeometry(w, h), unlitPane, x + nx * 0.05, y + 0.02, z + nz * 0.05, turn);
    addWindowPart(parent, windowBox(0.08, h * 0.76, 0.06), stoneFrame, x + nx * 0.1, y + h * 0.36, z + nz * 0.1, turn);
  };
  const rectangularWindow = (parent, x, y, z, w, h, turn = 0, frameMaterial = stoneFrame) => {
    const frameZ = z + 0.1;
    addWindowPart(parent, windowBox(w, h, 0.05), unlitPane, x, y + h / 2, z + 0.035, turn);
    addWindowPart(parent, windowBox(w + 0.16, 0.1, 0.08), frameMaterial, x, y + 0.05, frameZ, turn);
    addWindowPart(parent, windowBox(w + 0.16, 0.1, 0.08), frameMaterial, x, y + h - 0.05, frameZ, turn);
    addWindowPart(parent, windowBox(0.1, h, 0.08), frameMaterial, x - w / 2, y + h / 2, frameZ, turn);
    addWindowPart(parent, windowBox(0.1, h, 0.08), frameMaterial, x + w / 2, y + h / 2, frameZ, turn);
    addWindowPart(parent, windowBox(0.06, h, 0.06), frameMaterial, x, y + h / 2, frameZ + 0.02, turn);
  };
  const rows = (parent, length, depth, height, gothic = true, floorCount = null, pointed = false, widthOverride = null, heightOverride = null, frameMaterial = stoneFrame) => {
    const floors = floorCount || Math.max(2, Math.min(5, Math.floor(height / 5.4)));
    const spanLength = Math.max(5, length - 3);
    const spanDepth = Math.max(5, depth - 2.5);
    const n = Math.max(4, Math.min(18, Math.floor(spanLength / 4.8)));
    const width = widthOverride ?? (gothic ? 1.65 : 1.55), winH = heightOverride ?? (gothic ? 3.15 : 2.25);
    const addWindow = pointed ? pointedWindow : gothic ? archWindow : (p, x, y, z, w, h, turn) => rectangularWindow(p, x, y, z, w, h, turn, frameMaterial);
    for (let floor = 0; floor < floors; floor++) {
      const y = 2.3 + floor * (height - 4) / floors;
      for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
        const x = -spanLength / 2 + (i + 0.5) * spanLength / n;
        addWindow(parent, x, y, side * (depth / 2 + 0.09), width, winH, side < 0 ? Math.PI : 0);
      }
      const sideN = Math.max(2, Math.floor(spanDepth / 5.5));
      for (const side of [-1, 1]) for (let i = 0; i < sideN; i++) {
        const z = -spanDepth / 2 + (i + 0.5) * spanDepth / sideN;
        addWindow(parent, side * (length / 2 + 0.09), y, z, width, winH, side > 0 ? Math.PI / 2 : -Math.PI / 2);
      }
    }
  };
  const frame = rec => {
    const unique = [...new Map(rec.ring.map(p => [`${p[0]}:${p[1]}`, p])).values()];
    if (unique.length < 3) return null;
    const sorted = unique.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [], upper = [];
    for (const p of sorted) { while (lower.length > 1 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
    for (const p of sorted.slice().reverse()) { while (upper.length > 1 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
    const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
    let best = null;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length], angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const ux = Math.cos(angle), uz = Math.sin(angle), vx = -uz, vz = ux;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [x, z] of hull) {
        const u = x * ux + z * uz, v = x * vx + z * vz;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }
      const area = (u1 - u0) * (v1 - v0);
      if (!best || area < best.area) best = { area, angle, u0, u1, v0, v1, ux, uz, vx, vz };
    }
    let { angle, u0, u1, v0, v1, ux, uz, vx, vz } = best;
    let length = u1 - u0, depth = v1 - v0;
    if (length < depth) { angle += Math.PI / 2; [length, depth] = [depth, length]; }
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    return { x: u * ux + v * vx, z: u * uz + v * vz, angle, length, depth };
  };
  const roof = (parent, length, depth, eave, rise, wallMaterial, gableMaterial = wallMaterial, flushRidge = false) => {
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
    const gablePositions = gableGeo.getAttribute('position'), gableUv = gableGeo.getAttribute('uv');
    for (let i = 0; i < gablePositions.count; i++) gableUv.setXY(i, gablePositions.getX(i) / 3, gablePositions.getY(i) / 3);
    gableUv.needsUpdate = true;
    for (const side of [-1, 1]) {
      const end = new THREE.Mesh(gableGeo, gableMaterial); end.rotation.y = side * Math.PI / 2; end.position.set(side * (length / 2 - 0.03), eave, 0); end.castShadow = true; parent.add(end);
    }
    if (flushRidge) box(parent, length + 0.3, 0.08, 0.24, slate, 0, eave + rise - 0.04, 0);
    else box(parent, length + 0.6, 0.35, 0.38, slate, 0, eave + rise, 0);
  };
  const inside2d = (ring, x, z) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  };
  const mansardRect = (parent, length, depth, eave, rise, inset) => {
    const outer = [[-length / 2, -depth / 2], [length / 2, -depth / 2], [length / 2, depth / 2], [-length / 2, depth / 2]];
    const inner = [[-length / 2 + inset, -depth / 2 + inset], [length / 2 - inset, -depth / 2 + inset], [length / 2 - inset, depth / 2 - inset], [-length / 2 + inset, depth / 2 - inset]];
    const quads = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, quad = [outer[i], outer[j], inner[j], inner[i]];
      quads.push(quad);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(quad.flatMap(([x, z], k) => [x, k < 2 ? eave : eave + rise, z]), 3));
      geometry.setIndex([0, 1, 2, 0, 2, 3]); geometry.computeVertexNormals();
      const panel = new THREE.Mesh(geometry, slateBoth); panel.castShadow = panel.receiveShadow = true; parent.add(panel);
    }
    const top = eave + rise;
    box(parent, length - inset * 2, 0.06, depth - inset * 2, slate, 0, top - 0.03, 0);
    const heightAt = (x, z) => {
      if (Math.abs(x) <= length / 2 - inset && Math.abs(z) <= depth / 2 - inset) return top;
      for (const quad of quads) if (inside2d(quad, x, z)) {
        const a = quad[0], b = quad[1], dx = b[0] - a[0], dz = b[1] - a[1], span = Math.hypot(dx, dz) || 1;
        const distance = Math.abs(dx * (z - a[1]) - dz * (x - a[0])) / span;
        return eave + rise * Math.max(0, Math.min(1, distance / inset));
      }
      return eave + rise * Math.max(0, Math.min(1, Math.min(length / 2 - Math.abs(x), depth / 2 - Math.abs(z)) / inset));
    };
    return { top, heightAt, cap: inner };
  };
  const squarePyramid = (parent, x, z, width, eave, rise, material) => {
    const corners = [[x - width / 2, z - width / 2], [x + width / 2, z - width / 2], [x + width / 2, z + width / 2], [x - width / 2, z + width / 2]];
    const positions = [];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4];
      positions.push(a[0], eave, a[1], b[0], eave, b[1], x, eave + rise, z);
    }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh);
    return (px, pz) => {
      const d = Math.max(Math.abs(px - x), Math.abs(pz - z));
      return d <= width / 2 ? eave + rise * (1 - d / (width / 2)) : -Infinity;
    };
  };
  const localPoint = (size, x, z) => {
    const dx = x - size.x, dz = z - size.z;
    return [Math.cos(size.angle) * dx + Math.sin(size.angle) * dz, -Math.sin(size.angle) * dx + Math.cos(size.angle) * dz];
  };
  const worldPoint = (size, x, z) => [
    size.x + Math.cos(size.angle) * x - Math.sin(size.angle) * z,
    size.z + Math.sin(size.angle) * x + Math.cos(size.angle) * z,
  ];
  const ringCentroid = (ring, size) => {
    const points = ring.map(p => localPoint(size, p[0], p[1]));
    let area = 0, x = 0, z = 0;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const cross = points[j][0] * points[i][1] - points[i][0] * points[j][1];
      area += cross; x += (points[j][0] + points[i][0]) * cross; z += (points[j][1] + points[i][1]) * cross;
    }
    return Math.abs(area) > 1e-6 ? [x / (3 * area), z / (3 * area)] : [0, 0];
  };
  const ringClearance = (ring, x, z) => {
    if (!inside2d(ring, x, z)) return -Infinity;
    let clearance = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      clearance = Math.min(clearance, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
    }
    return clearance;
  };
  const fitTowerPosition = (ring, x, z, extent) => {
    const samplePoints = [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]];
    const cornersInside = (cx, cz) => samplePoints.every(([u, v]) => inside2d(ring, cx + u * extent, cz + v * extent));
    if (cornersInside(x, z)) return [x, z];
    const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]), step = 0.5;
    let nearest = null, nearestDistance = Infinity, clearest = null, bestClearance = -Infinity;
    for (let cx = Math.min(...xs); cx <= Math.max(...xs); cx += step) for (let cz = Math.min(...zs); cz <= Math.max(...zs); cz += step) {
      const clearance = ringClearance(ring, cx, cz);
      if (clearance > bestClearance) { bestClearance = clearance; clearest = [cx, cz]; }
      if (!cornersInside(cx, cz)) continue;
      const distance = (cx - x) ** 2 + (cz - z) ** 2;
      if (distance < nearestDistance) { nearestDistance = distance; nearest = [cx, cz]; }
    }
    return nearest || clearest || [x, z];
  };
  const ringArea = ring => ring.reduce((area, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return area + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2;
  const polygonWalls = (parent, ring, height, material) => {
    const reverse = ringArea(ring) > 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const positions = reverse
        ? [b[0], 0, b[1], a[0], 0, a[1], a[0], height, a[1], b[0], height, b[1]]
        : [a[0], 0, a[1], b[0], 0, b[1], b[0], height, b[1], a[0], height, a[1]];
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(reverse
        ? [length / 3, 0, 0, 0, 0, height / 3, length / 3, height / 3]
        : [0, 0, length / 3, 0, length / 3, height / 3, 0, height / 3], 2));
      geometry.setIndex([0, 1, 2, 0, 2, 3]); geometry.computeVertexNormals();
      const wall = new THREE.Mesh(geometry, material); wall.castShadow = wall.receiveShadow = true; parent.add(wall);
    }
  };
  const polygonRows = (parent, ring, height, pointed = true, width = 1.7, winH = 3.1, frameMaterial = stoneFrame) => {
    const area = ringArea(ring), floors = Math.min(5, Math.max(3, Math.floor(height / 4.2)));
    const addWindow = pointed ? pointedWindow : (p, x, y, z, w, h, turn) => rectangularWindow(p, x, y, z, w, h, turn, frameMaterial);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      const count = Math.floor(length / 4.8), nx = (area > 0 ? dz : -dz) / (length || 1), nz = (area > 0 ? -dx : dx) / (length || 1);
      const turn = -Math.atan2(dz, dx) + (area > 0 ? Math.PI : 0);
      for (let floor = 0; floor < floors; floor++) {
        const y = 2.1 + floor * (height - 4) / floors;
        for (let j = 0; j < count; j++) {
          const t = (j + 0.5) / count;
          addWindow(parent, a[0] + dx * t + nx * 0.08, y, a[1] + dz * t + nz * 0.08, width, winH, turn);
        }
      }
    }
  };
  const polygonMansard = (parent, ring, eave, rise, inset, material, holes = []) => {
    const area = ringArea(ring), sign = Math.sign(area) || 1;
    const offset = distance => ring.map((p, i) => {
      const prev = ring[(i + ring.length - 1) % ring.length], next = ring[(i + 1) % ring.length];
      const edgeNormal = (a, b) => {
        const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
        return [-sign * dz / length, sign * dx / length];
      };
      const n0 = edgeNormal(prev, p), n1 = edgeNormal(p, next);
      const a = [prev[0] + n0[0] * distance, prev[1] + n0[1] * distance];
      const b = [p[0] + n0[0] * distance, p[1] + n0[1] * distance];
      const c = [p[0] + n1[0] * distance, p[1] + n1[1] * distance];
      const d = [next[0] + n1[0] * distance, next[1] + n1[1] * distance];
      const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
      const den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-7) return [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
      const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
      return [a[0] + t * rx, a[1] + t * rz];
    });
    const valid = inner => {
      const innerArea = ringArea(inner);
      if (Math.sign(innerArea) !== sign || Math.abs(innerArea) < Math.abs(area) * 0.15) return false;
      for (let i = 0; i < inner.length; i++) {
        const a = inner[i], b = inner[(i + 1) % inner.length];
        for (let j = i + 1; j < inner.length; j++) {
          if (j === i || j === (i + 1) % inner.length || (j + 1) % inner.length === i) continue;
          const c = inner[j], d = inner[(j + 1) % inner.length];
          const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
          const onSegment = (p, q, r) => r[0] >= Math.min(p[0], q[0]) - 1e-7 && r[0] <= Math.max(p[0], q[0]) + 1e-7
            && r[1] >= Math.min(p[1], q[1]) - 1e-7 && r[1] <= Math.max(p[1], q[1]) + 1e-7;
          const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
          if ((abC * abD < 0 && cdA * cdB < 0)
            || (Math.abs(abC) < 1e-7 && onSegment(a, b, c))
            || (Math.abs(abD) < 1e-7 && onSegment(a, b, d))
            || (Math.abs(cdA) < 1e-7 && onSegment(c, d, a))
            || (Math.abs(cdB) < 1e-7 && onSegment(c, d, b))) return false;
        }
        if (!inside2d(ring, a[0], a[1])) return false;
        let minDist = Infinity;
        for (let j = 0; j < ring.length; j++) {
          const p = ring[j], q = ring[(j + 1) % ring.length], dx = q[0] - p[0], dz = q[1] - p[1];
          const t = Math.max(0, Math.min(1, ((a[0] - p[0]) * dx + (a[1] - p[1]) * dz) / (dx * dx + dz * dz || 1)));
          minDist = Math.min(minDist, Math.hypot(a[0] - p[0] - t * dx, a[1] - p[1] - t * dz));
        }
        if (minDist < distance * 0.9) return false;
      }
      return true;
    };
    let distance = inset, inner = offset(distance), roofRise = rise;
    if (!valid(inner)) { distance = inset / 2; roofRise = rise / 2; inner = offset(distance); }
    if (!valid(inner)) {
      const top = eave + rise;
      const vertices = ring.map(p => new THREE.Vector2(p[0], p[1]));
      const cutouts = holes.map(hole => hole.map(p => new THREE.Vector2(p[0], p[1])));
      const flatPoints = [ring, ...holes].flat();
      for (const indices of THREE.ShapeUtils.triangulateShape(vertices, cutouts)) {
        const points = indices.map(i => [flatPoints[i][0], top, flatPoints[i][1]]);
        const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
        geometry.computeVertexNormals(); const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh);
      }
      return { top, heightAt: () => top, fallback: true, cap: [] };
    }
    const top = eave + roofRise;
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length, points = [ring[i], ring[j], inner[j], inner[i]];
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([x, z], k) => [x, k < 2 ? eave : top, z]), 3));
      geometry.setIndex([0, 1, 2, 0, 2, 3]); geometry.computeVertexNormals();
      const panel = new THREE.Mesh(geometry, material); panel.castShadow = panel.receiveShadow = true; parent.add(panel);
    }
    const cap = THREE.ShapeUtils.triangulateShape(inner.map(p => new THREE.Vector2(p[0], p[1])), []);
    for (const indices of cap) {
      const points = indices.map(i => [inner[i][0], top, inner[i][1]]);
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
      geometry.computeVertexNormals(); const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh);
    }
    const quads = ring.map((p, i) => [p, ring[(i + 1) % ring.length], inner[(i + 1) % inner.length], inner[i]]);
    const heightAt = (x, z) => {
      if (inside2d(inner, x, z)) return top;
      for (const quad of quads) if (inside2d(quad, x, z)) {
        const [a, b] = quad, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
        const dist = Math.abs(dx * (z - a[1]) - dz * (x - a[0])) / length;
        return eave + roofRise * Math.max(0, Math.min(1, dist / distance));
      }
      return eave + roofRise * Math.max(0, Math.min(1, distance / inset));
    };
    return { top, heightAt, fallback: false, cap: inner };
  };
  const face = (parent, points, material, normal) => {
    const ordered = points.slice(), a = ordered[0], b = ordered[1], c = ordered[2];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cross = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    if (cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2] < 0) {
      ordered.splice(1, ordered.length - 1, ...ordered.slice(1).reverse());
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(ordered.flat(), 3));
    geometry.setIndex(ordered.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh);
    return mesh;
  };
  const gableWing = (parent, wing, eave, rise, roofMaterial, gableMaterial) => {
    const { x, z, length, depth, axis = 'x' } = wing;
    const lo = axis === 'x' ? x - length / 2 : z - length / 2;
    const hi = axis === 'x' ? x + length / 2 : z + length / 2;
    const half = depth / 2;
    if (axis === 'x') {
      for (const side of [-1, 1]) {
        const edgeZ = z + side * half;
        const points = [[lo, eave, edgeZ], [hi, eave, edgeZ], [hi, eave + rise, z], [lo, eave + rise, z]];
        face(parent, points, roofMaterial, [0, rise, side * half]);
      }
      for (const side of [-1, 1]) {
        const endX = x + side * length / 2;
        face(parent, [[endX, eave, z - half], [endX, eave, z + half], [endX, eave + rise, z]], gableMaterial, [side, 0, 0]);
      }
    } else {
      for (const side of [-1, 1]) {
        const edgeX = x + side * half;
        const points = [[edgeX, eave, lo], [edgeX, eave, hi], [x, eave + rise, hi], [x, eave + rise, lo]];
        face(parent, points, roofMaterial, [side * half, rise, 0]);
      }
      for (const side of [-1, 1]) {
        const endZ = z + side * length / 2;
        face(parent, [[x - half, eave, endZ], [x + half, eave, endZ], [x, eave + rise, endZ]], gableMaterial, [0, 0, side]);
      }
    }
    return (px, pz) => {
      const along = axis === 'x' ? px - x : pz - z, across = axis === 'x' ? pz - z : px - x;
      if (Math.abs(along) > length / 2 || Math.abs(across) > half) return -Infinity;
      return eave + rise * (1 - Math.abs(across) / half);
    };
  };
  const eaveCap = (parent, ring, eave, material) => {
    const triangles = THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(p[0], p[1])), []);
    for (const indices of triangles) face(parent, indices.map(i => [ring[i][0], eave, ring[i][1]]), material, [0, 1, 0]);
  };
  const addColumns = (parent, length, depth, height, count, stone, stoneDark, footprintDepth) => {
    const porticoLength = Math.min(length * 0.62, count * 4.3 + 2);
    const z = footprintDepth / 2 - 3.8;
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
  const battlements = (parent, x, z, width, top, stone, stoneDark) => {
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
    const length = Math.max(18, size.length - 1);
    const portico = kind === 'goldwin' || kind === 'bailey';
    const depth = Math.max(13, size.depth - (portico ? 9.5 : 1));
    const collisionLength = portico ? Math.min(size.length, length + 1) : size.length;
    const collisionDepth = portico ? Math.min(size.depth, depth + 1) : size.depth;
    const ux = Math.cos(size.angle), uz = Math.sin(size.angle), vx = -uz, vz = ux;
    rec.ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [
      size.x + u * collisionLength / 2 * ux + v * collisionDepth / 2 * vx,
      size.z + u * collisionLength / 2 * uz + v * collisionDepth / 2 * vz,
    ]);
    rec.minx = Math.min(...rec.ring.map(p => p[0])); rec.maxx = Math.max(...rec.ring.map(p => p[0]));
    rec.minz = Math.min(...rec.ring.map(p => p[1])); rec.maxz = Math.max(...rec.ring.map(p => p[1]));
    rec.cx = size.x; rec.cz = size.z; W.reindexBuilding?.(rec);
    const group = new THREE.Group(); group.name = rec.name; group.position.set(size.x, rec.base, size.z); group.rotation.y = -size.angle; scene.add(group);
    const total = Math.max(17, rec.top - rec.base);
    const shade = stoneShades[Math.floor(Math.abs(Math.sin(rec.id * 0.001) * 43758.5453) % stoneShades.length)];
    const stone = new THREE.MeshStandardMaterial({ color: kind === 'goldwin' ? PALETTE.limestone : shade, map: stoneMap, bumpMap: stoneMap, bumpScale: 0.2, roughness: 0.96 });
    const stoneDark = new THREE.MeshStandardMaterial({ color: kind === 'goldwin' ? '#837966' : '#70685b', map: stoneMap, bumpMap: stoneMap, bumpScale: 0.2, roughness: 0.99 });
    const brick = new THREE.MeshStandardMaterial({ color: PALETTE.brick, map: brickMap, bumpMap: brickMap, bumpScale: 0.2, roughness: 0.94 });
    const material = kind === 'bailey' ? brick : kind === 'rough' ? stoneDark : stone;
    const pitched = ['uris', 'straight', 'sage', 'row', 'morrill', 'mcgraw', 'white'].includes(kind);
    const rise = pitched ? Math.min(9, depth * (kind === 'uris' ? 0.4 : 0.34)) : 0;
    const wallHeight = total - (pitched ? rise : 4.4);
    box(group, length, wallHeight, depth, material, 0, wallHeight / 2, 0);
    box(group, length + 0.6, 1.2, depth + 0.6, stoneDark, 0, 0.6, 0);
    box(group, length + 1, 0.75, depth + 1, trim, 0, wallHeight - 0.38, 0);
    const quoin = kind === 'rough' ? stoneDark : trim;
    for (const x of [-1, 1]) for (const z of [-1, 1]) box(group, 0.8, wallHeight - 1, 0.8, quoin, x * (length / 2 - 0.2), (wallHeight - 1) / 2 + 0.7, z * (depth / 2 - 0.2));
    rows(group, length, depth, wallHeight, pitched);
    if (pitched) roof(group, length + 0.8, depth + 0.5, wallHeight, rise, material);
    if (kind === 'straight') {
      const tw = Math.min(13, depth * 0.38), th = wallHeight + 2;
      const tx = -length * 0.28, tz = depth / 2 - tw / 2;
      box(group, tw, th, tw, stone, tx, th / 2, tz);
      for (let y = 3; y < th - 2; y += 5) archWindow(group, tx, y, tz + tw / 2 + 0.08, 1.7, 3.2);
      battlements(group, tx, tz, tw, th, stone, stoneDark);
    } else if (kind === 'sage') {
      const tw = Math.min(9, depth * 0.34), th = wallHeight + 1;
      const tx = -length * 0.26, tz = depth / 2 - tw / 2;
      box(group, tw, th, tw, brick, tx, th / 2, tz);
      battlements(group, tx, tz, tw, th, stone, stoneDark);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(tw * 0.64, 5.4, 4), slate);
      spire.position.set(tx, th + 2.7, tz); spire.rotation.y = Math.PI / 4; spire.castShadow = true; group.add(spire);
    } else if (kind === 'goldwin') {
      addColumns(group, length, depth, wallHeight - 1.2, 6, stone, stoneDark, size.depth);
    } else if (kind === 'bailey') {
      addColumns(group, length, depth, wallHeight - 1.2, 6, brick, stoneDark, size.depth);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(Math.min(depth * 0.22, 8), 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), brick);
      dome.scale.y = 0.48; dome.position.set(0, wallHeight + 0.3, 0); dome.castShadow = dome.receiveShadow = true; group.add(dome);
    } else if (kind === 'morrill' || kind === 'mcgraw' || kind === 'white') {
      const tw = Math.min(8, depth * 0.24), th = wallHeight + 3;
      const tx = length * 0.34, tz = depth / 2 - tw / 2;
      box(group, tw, th, tw, stoneDark, tx, th / 2, tz);
      battlements(group, tx, tz, tw, th, stone, stoneDark);
    }
    let modelRoofTop = wallHeight + rise;
    if (kind === 'straight') modelRoofTop = Math.max(modelRoofTop, wallHeight + 3.2);
    else if (kind === 'sage') modelRoofTop = Math.max(modelRoofTop, wallHeight + 6.4);
    else if (kind === 'goldwin') modelRoofTop = Math.max(modelRoofTop, wallHeight + 2.3);
    else if (kind === 'bailey') modelRoofTop = Math.max(modelRoofTop, wallHeight + 0.3 + Math.min(depth * 0.22, 8) * 0.48);
    else if (kind === 'morrill' || kind === 'mcgraw' || kind === 'white') modelRoofTop = Math.max(modelRoofTop, wallHeight + 4.2);
    rec.top = rec.base + modelRoofTop;
    rec.wallTop = rec.base + wallHeight;
  };
  const addUnit = (rec, size, x, z, sx, sz, y, y0, radius = null, standable = true) => {
    const [wx, wz] = worldPoint(size, x, z);
    rec.units ||= [];
    rec.units.push({ x: wx, z: wz, sx, sz, angle: size.angle, radius, standable, y: rec.base + y, y0: rec.base + y0 });
  };
  const addChimney = (parent, rec, size, x, z, baseY, height, stone, stoneDark) => {
    box(parent, 0.9, height, 0.9, stone, x, baseY + height / 2, z);
    box(parent, 1.12, 0.16, 1.12, stoneDark, x, baseY + height - 0.08, z);
    addUnit(rec, size, x, z, 0.56, 0.56, baseY + height, baseY);
    return (px, pz) => Math.abs(px - x) <= 0.56 && Math.abs(pz - z) <= 0.56 ? baseY + height : -Infinity;
  };
  const addCrenellatedTower = (parent, rec, size, x, z, width, wallTop, stone, stoneDark, baseY = 0, unitBase = baseY) => {
    box(parent, width, wallTop - baseY, width, stone, x, (wallTop + baseY) / 2, z);
    const winW = Math.min(2.1, width * 0.24), winH = Math.min(3.4, Math.max(2.2, (wallTop - baseY) * 0.17));
    for (let y = Math.max(2.8, baseY + 2.8); y < wallTop - 1.5; y += 4.2) {
      pointedWindow(parent, x, y, z + width / 2 + 0.1, winW, winH);
      pointedWindow(parent, x, y, z - width / 2 - 0.1, winW, winH, Math.PI);
      pointedWindow(parent, x + width / 2 + 0.1, y, z, winW, winH, Math.PI / 2);
      pointedWindow(parent, x - width / 2 - 0.1, y, z, winW, winH, -Math.PI / 2);
    }
    battlements(parent, x, z, width, wallTop, stone, stoneDark);
    addUnit(rec, size, x, z, width / 2 + 0.4, width / 2 + 0.4, wallTop, unitBase);
    for (let i = 0; i < 5; i++) {
      const step = -width / 2 + (i + 0.5) * width / 5, sx = width / 16, sz = 0.4;
      addUnit(rec, size, x + step, z + width / 2, sx, sz, wallTop + 1.2, wallTop);
      addUnit(rec, size, x + step, z - width / 2, sx, sz, wallTop + 1.2, wallTop);
      addUnit(rec, size, x + width / 2, z + step, sz, sx, wallTop + 1.2, wallTop);
      addUnit(rec, size, x - width / 2, z + step, sz, sx, wallTop + 1.2, wallTop);
    }
    return (px, pz) => {
      if (Math.max(Math.abs(px - x), Math.abs(pz - z)) > width / 2 + 0.4) return -Infinity;
      for (let i = 0; i < 5; i++) {
        const step = -width / 2 + (i + 0.5) * width / 5;
        if (Math.abs(px - (x + step)) < width / 16 && Math.abs(Math.abs(pz - z) - width / 2) < 0.4) return wallTop + 1.2;
        if (Math.abs(pz - (z + step)) < width / 16 && Math.abs(Math.abs(px - x) - width / 2) < 0.4) return wallTop + 1.2;
      }
      return wallTop;
    };
  };
  const gothicRange = (parent, rec, size, sourceRing, kind, length, depth, total, stone, stoneDark) => {
    const rectangularGable = kind === 'northBaker' || kind === 'southBaker';
    const followsFootprint = ['bakerTower', 'founders', 'boldt', 'lyon'].includes(kind);
    const towered = kind === 'bakerTower' || kind === 'boldt' || kind === 'lyon';
    const localRing = sourceRing.map(p => localPoint(size, p[0], p[1]));
    const wings = {
      bakerTower: [
        { x: 0, z: -3, length: 44, depth: 8, axis: 'x' },
        { x: -17, z: -5, length: 18, depth: 12, axis: 'z' },
        { x: 17, z: -5, length: 18, depth: 12, axis: 'z' },
        { x: 0, z: 9.5, length: 20, depth: 8, axis: 'x' },
      ],
      founders: [
        { x: 0, z: -3.7, length: 46, depth: 7.4, axis: 'x' },
        { x: 0, z: 3.7, length: 46, depth: 7.4, axis: 'x' },
      ],
      boldt: [
        { x: 0, z: -3.7, length: 52, depth: 7.4, axis: 'x' },
        { x: 0, z: 3.7, length: 52, depth: 7.4, axis: 'x' },
      ],
      lyon: [
        { x: 0, z: -6.7, length: 52, depth: 13.4, axis: 'x' },
        { x: 0, z: 6.7, length: 52, depth: 13.4, axis: 'x' },
        { x: -30, z: 0, length: 27, depth: 13, axis: 'z' },
        { x: 30, z: 0, length: 27, depth: 13, axis: 'z' },
      ],
    };
    const specs = rectangularGable
      ? [{ x: 0, z: 0, length, depth, axis: 'x' }]
      : wings[kind] || [];
    const eave = kind === 'bakerTower' ? total * 0.58 : Math.max(6, total - (towered ? 8.5 : 7.2));
    const roofAllowance = Math.max(2, total - eave - (towered ? 2.2 : 2.5));
    const pitch = Math.tan(50 * Math.PI / 180);
    const roofSpecs = specs.map(wing => ({ ...wing, rise: Math.min(wing.depth / 2 * pitch, roofAllowance) }));
    const gothicFloors = Math.min(5, Math.max(3, Math.floor(eave / 4.2)));
    rec.wallTop = rec.base + eave;
    if (followsFootprint) {
      polygonWalls(parent, localRing, eave, stone);
      polygonRows(parent, localRing, eave);
      eaveCap(parent, localRing, eave, slateBoth);
    } else {
      box(parent, length, eave, depth, stone, 0, eave / 2, 0);
      box(parent, length + 0.5, 0.9, depth + 0.5, stoneDark, 0, 0.45, 0);
      rows(parent, length, depth, eave, true, gothicFloors, true);
      eaveCap(parent, [[-length / 2, -depth / 2], [length / 2, -depth / 2], [length / 2, depth / 2], [-length / 2, depth / 2]], eave, slateBoth);
    }
    const roofHeights = roofSpecs.map(wing => gableWing(parent, wing, eave, wing.rise, slateBoth, stone));
    const frontSign = kind === 'bakerTower' || kind === 'lyon' ? -1 : 1;
    const crossXs = kind === 'bakerTower' ? [-11, 10] : kind === 'lyon' ? [-18, 18] : [-13, 13];
    const crossZ = frontSign * (depth / 2 - 3.7);
    const crossLength = Math.min(8, depth * 0.38), crossDepth = 6;
    const crossRise = Math.min(crossDepth / 2 * pitch, roofAllowance);
    const crossHeights = crossXs.map(x => gableWing(parent, {
      x, z: crossZ, length: crossLength, depth: crossDepth, axis: 'z',
    }, eave, crossRise, slateBoth, stone));
    const towerSpecs = [];
    if (kind === 'bakerTower') {
      const width = Math.min(8.2, depth * 0.33);
      const target = ringCentroid(sourceRing, size);
      const center = fitTowerPosition(localRing, target[0], target[1], width / 2 + 0.25);
      towerSpecs.push({ x: center[0], z: center[1], width });
    } else if (kind === 'boldt') {
      const width = Math.min(8.5, depth * 0.44);
      const center = fitTowerPosition(localRing, length * 0.42, 0, width / 2 + 0.5);
      towerSpecs.push({ x: center[0], z: center[1], width });
    } else if (kind === 'lyon') {
      const width = Math.min(9.2, depth * 0.34);
      const first = fitTowerPosition(localRing, length * 0.38, 0, width / 2 + 0.5);
      const secondWidth = width * 0.82, second = fitTowerPosition(localRing, -length * 0.38, 0, secondWidth / 2 + 0.5);
      towerSpecs.push({ x: first[0], z: first[1], width }, { x: second[0], z: second[1], width: secondWidth });
    }
    const towerHeights = towerSpecs.map(tower => addCrenellatedTower(
      parent, rec, size, tower.x, tower.z, tower.width, total - 1.2, stone, stoneDark, 0, eave,
    ));
    const chimneyCount = 2 + Math.floor(Math.abs(Math.sin(rec.id * 0.031) * 3));
    const chimneyHeights = [];
    for (let i = 0; i < chimneyCount; i++) {
      const wing = roofSpecs[i % roofSpecs.length], side = i % 2 ? 1 : -1;
      const x = wing.axis === 'x' ? wing.x + (i % 3 - 1) * wing.length * 0.2 : wing.x + side * wing.depth * 0.29;
      const z = wing.axis === 'x' ? wing.z + side * wing.depth * 0.29 : wing.z + (i % 3 - 1) * wing.length * 0.18;
      const base = roofHeights[i % roofHeights.length](x, z);
      if (!Number.isFinite(base)) continue;
      const chimneyTop = Math.min(total, base + 2.5);
      if (chimneyTop - base < 1) continue;
      chimneyHeights.push(addChimney(parent, rec, size, x, z, base, chimneyTop - base, stone, stoneDark));
    }
    rec.roofType = 'gable'; rec.roofFallback = false; rec.roofHoles = towerSpecs.length;
    return (x, z) => Math.max(
      eave,
      ...roofHeights.map(height => height(x, z)),
      ...crossHeights.map(height => height(x, z)),
      ...towerHeights.map(height => height(x, z)),
      ...chimneyHeights.map(height => height(x, z)),
    );
  };
  const buildNew = (rec, kind) => {
    const size = frame(rec); if (!size) return;
    const sourceRing = rec.ring.map(p => p.slice()), total = rec.top - rec.base;
    if (!(total > 0)) return;
    const length = size.length, depth = size.depth;
    const ux = Math.cos(size.angle), uz = Math.sin(size.angle), vx = -uz, vz = ux;
    if (!['sibley', 'barnes', 'lincoln', 'bakerTower', 'founders', 'boldt', 'lyon'].includes(kind)) {
      rec.ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [
        size.x + u * length / 2 * ux + v * depth / 2 * vx,
        size.z + u * length / 2 * uz + v * depth / 2 * vz,
      ]);
    }
    rec.minx = Math.min(...rec.ring.map(p => p[0])); rec.maxx = Math.max(...rec.ring.map(p => p[0]));
    rec.minz = Math.min(...rec.ring.map(p => p[1])); rec.maxz = Math.max(...rec.ring.map(p => p[1]));
    rec.cx = size.x; rec.cz = size.z; rec.units = []; W.reindexBuilding?.(rec);
    const group = new THREE.Group(); group.name = rec.name; group.position.set(size.x, rec.base, size.z); group.rotation.y = -size.angle; scene.add(group);
    const localRing = sourceRing.map(p => localPoint(size, p[0], p[1]));
    const seed = Math.abs(Math.sin(rec.id * 0.001) * 43758.5453);
    const shade = stoneShades[Math.floor(seed) % stoneShades.length];
    const stone = new THREE.MeshStandardMaterial({ color: shade, map: stoneMap, bumpMap: stoneMap, bumpScale: 0.18, roughness: 0.96 });
    const stoneDark = new THREE.MeshStandardMaterial({ color: '#70685b', map: stoneMap, bumpMap: stoneMap, bumpScale: 0.18, roughness: 0.99 });
    const brick = new THREE.MeshStandardMaterial({ color: '#754236', map: brickMap, bumpMap: brickMap, bumpScale: 0.2, roughness: 0.94 });
    let heightAt;
    if (kind === 'sibley') {
      const inset = Math.max(2, Math.min(6, depth * 0.22)), roofRise = inset * 0.9;
      const drumHeight = 3.5, domeHeight = Math.min(3.8, total * 0.18), lanternHeight = 1.2;
      const wallHeight = total - roofRise - drumHeight - domeHeight - lanternHeight;
      rec.wallTop = rec.base + wallHeight;
      polygonWalls(group, localRing, wallHeight, stone);
      polygonRows(group, localRing, wallHeight);
      const roof = polygonMansard(group, localRing, wallHeight, roofRise, inset, slateBoth);
      rec.roofFallback = roof.fallback; rec.roofType = roof.fallback ? 'flat' : 'mansard';
      const pavilionWidth = Math.min(18, length * 0.18), pavilionDepth = Math.min(8, depth * 0.32);
      const pavilionZ = depth / 2 - pavilionDepth / 2;
      const pavilionHeight = wallHeight + 1.2, frontZ = depth / 2;
      box(group, pavilionWidth, pavilionHeight, pavilionDepth, stone, 0, pavilionHeight / 2, pavilionZ);
      for (const x of [-pavilionWidth * 0.43, pavilionWidth * 0.43]) {
        box(group, 0.62, pavilionHeight, 0.52, stoneFrame, x, pavilionHeight / 2, frontZ - 0.28);
      }
      for (const x of [-pavilionWidth * 0.28, pavilionWidth * 0.28]) {
        box(group, 0.42, pavilionHeight - 1, 0.4, stoneFrame, x, (pavilionHeight - 1) / 2 + 0.5, frontZ - 0.25);
      }
      archWindow(group, 0, 0.35, frontZ + 0.08, 2.8, 4.3);
      const rotundaX = 0, rotundaZ = 0;
      const drumBase = roof.heightAt(rotundaX, rotundaZ), drumTop = drumBase + drumHeight, radius = Math.min(6.6, depth * 0.28);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, drumHeight, 20), paleDome);
      drum.position.set(rotundaX, drumBase + drumHeight / 2, rotundaZ); drum.castShadow = drum.receiveShadow = true; group.add(drum);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        const x = rotundaX + Math.sin(a) * (radius + 0.05), z = rotundaZ + Math.cos(a) * (radius + 0.05), y = drumBase + drumHeight * 0.6;
        const outer = new THREE.CircleGeometry(0.72, 16), inner = new THREE.CircleGeometry(0.56, 16);
        addWindowPart(group, outer, stoneFrame, x, y, z, a);
        addWindowPart(group, inner, unlitPane, x + Math.sin(a) * 0.04, y, z + Math.cos(a) * 0.04, a);
      }
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), paleDome);
      dome.scale.set(radius, domeHeight, radius); dome.position.set(rotundaX, drumTop, rotundaZ); dome.castShadow = dome.receiveShadow = true; group.add(dome);
      const domeTop = drumTop + domeHeight;
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 1.1, 0.82, 12), paleDome);
      lantern.position.set(rotundaX, domeTop + 0.41, rotundaZ); lantern.castShadow = lantern.receiveShadow = true; group.add(lantern);
      const lanternRoof = new THREE.Mesh(new THREE.ConeGeometry(1.08, 0.38, 12), slateBoth);
      lanternRoof.position.set(rotundaX, domeTop + 0.82 + 0.19, rotundaZ); lanternRoof.castShadow = lanternRoof.receiveShadow = true; group.add(lanternRoof);
      addUnit(rec, size, rotundaX, rotundaZ, radius, radius, drumTop, drumBase, radius);
      addUnit(rec, size, rotundaX, rotundaZ, 0.82, 0.82, domeTop + 0.82, domeTop, 0.82);
      const dormers = [];
      const polygonArea = ringArea(localRing);
      for (let i = 0; i < localRing.length; i++) {
        const a = localRing[i], b = localRing[(i + 1) % localRing.length], dx = b[0] - a[0], dz = b[1] - a[1], edgeLength = Math.hypot(dx, dz);
        if (edgeLength < 18 || Math.abs(dz) > Math.abs(dx) * 0.12) continue;
        const nx = (polygonArea > 0 ? dz : -dz) / edgeLength, nz = (polygonArea > 0 ? -dx : dx) / edgeLength;
        const count = Math.max(1, Math.floor(edgeLength / 6));
        for (let j = 1; j < count; j++) {
          const t = j / count, x = a[0] + dx * t - nx * 1.35, z = a[1] + dz * t - nz * 1.35;
          const base = roof.heightAt(x, z), top = base + 1.75, faceTurn = nz > 0 ? 0 : Math.PI;
          if (base < wallHeight + 0.3 || top > total - 0.15) continue;
          box(group, 1.5, 1.15, 1.3, stone, x, base + 0.58, z);
          const dormerRoof = gableWing(group, { x, z, length: 1.7, depth: 1.45, axis: 'x' }, base + 1.05, 0.7, slateBoth, stone);
          archWindow(group, x, base + 0.08, z + Math.sign(nz || 1) * 0.68, 0.88, 0.95, faceTurn);
          dormers.push({ x, z, base, roof: dormerRoof });
          addUnit(rec, size, x, z, 0.82, 0.74, base + 1.05, base);
        }
      }
      heightAt = (x, z) => {
        let h = roof.heightAt(x, z);
        const radial = ((x - rotundaX) ** 2 + (z - rotundaZ) ** 2) / (radius * radius);
        if (radial <= 1) {
          h = Math.max(h, drumTop);
          h = Math.max(h, drumTop + domeHeight * Math.sqrt(Math.max(0, 1 - radial)));
        }
        const lanternRadius = Math.hypot(x - rotundaX, z - rotundaZ);
        if (lanternRadius <= 1.1) {
          h = Math.max(h, domeTop + 0.82 * Math.max(0, Math.min(1, (1.1 - lanternRadius) / 0.28)));
        }
        if (lanternRadius <= 1.08) h = Math.max(h, domeTop + 0.82 + 0.38 * (1 - lanternRadius / 1.08));
        for (const dormer of dormers) if (Math.abs(x - dormer.x) <= 0.85 && Math.abs(z - dormer.z) <= 0.73) {
          h = Math.max(h, dormer.base + 1.15, dormer.roof(x, z));
        }
        return h;
      };
    } else if (kind === 'barnes') {
      const inset = Math.max(2, Math.min(6, depth * 0.22)), rise = inset * 0.9;
      const eave = total * 0.58, radius = depth / 2, bodyLength = length - radius, bodyShift = radius / 2;
      const apseX = -length / 2 + radius, bodyEnd = bodyShift + bodyLength / 2;
      const footprint = [];
      for (let i = 0; i <= 12; i++) {
        const angle = Math.PI / 2 + i * Math.PI / 12;
        footprint.push([apseX + Math.cos(angle) * radius, Math.sin(angle) * radius]);
      }
      footprint.push([bodyEnd, -radius], [bodyEnd, radius]);
      rec.ring = footprint.map(([x, z]) => worldPoint(size, x, z));
      rec.minx = Math.min(...rec.ring.map(p => p[0])); rec.maxx = Math.max(...rec.ring.map(p => p[0]));
      rec.minz = Math.min(...rec.ring.map(p => p[1])); rec.maxz = Math.max(...rec.ring.map(p => p[1]));
      W.reindexBuilding?.(rec);
      const body = new THREE.Group(); body.position.x = bodyShift; group.add(body);
      box(body, bodyLength, eave, depth, brick, 0, eave / 2, 0);
      box(body, bodyLength + 0.5, 0.9, depth + 0.5, stoneDark, 0, 0.45, 0);
      rows(body, bodyLength, depth, eave, true, 3);
      roof(body, bodyLength, depth, eave, rise, brick, brick, true);
      const apseWall = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, eave, 18, 1, true, Math.PI, Math.PI), brick);
      apseWall.position.set(apseX, eave / 2, 0); apseWall.castShadow = apseWall.receiveShadow = true; group.add(apseWall);
      const apseRise = Math.min(2.6, rise * 0.55);
      const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(radius, apseRise, 18, 1, false, Math.PI, Math.PI), slateBoth);
      apseRoof.position.set(apseX, eave + apseRise / 2, 0); apseRoof.castShadow = apseRoof.receiveShadow = true; group.add(apseRoof);
      for (const z of [-radius * 0.42, 0, radius * 0.42]) archWindow(group, apseX - radius * 0.8, 2.4, z, 1.35, 2.7, -Math.PI / 2);
      const width = Math.min(8.4, depth * 0.35), towerTop = total - 3;
      const tx = length / 2 - width / 2, tz = depth / 2 - width / 2;
      box(group, width, towerTop, width, brick, tx, towerTop / 2, tz);
      for (let y = 2.5; y < towerTop - 1.5; y += 4.2) {
        archWindow(group, tx, y, tz + width / 2 + 0.1, 1.45, 2.8);
        archWindow(group, tx + width / 2 + 0.1, y, tz, 1.45, 2.8, Math.PI / 2);
      }
      const towerRoof = squarePyramid(group, tx, tz, width, towerTop, 3, slateBoth);
      addUnit(rec, size, tx, tz, width / 2 + 0.2, width / 2 + 0.2, towerTop, eave, null, false);
      rec.roofType = 'gable'; rec.roofFallback = false;
      rec.wallTop = rec.base + eave;
      heightAt = (x, z) => {
        const bodyX = x - bodyShift;
        const main = bodyX >= -bodyLength / 2 && bodyX <= bodyLength / 2
          ? eave + rise * Math.max(0, 1 - Math.abs(z) / (depth / 2)) : -Infinity;
        const dx = x - apseX, radial = Math.hypot(dx, z);
        const apse = dx <= 0 && radial <= radius ? eave + apseRise * (1 - radial / radius) : -Infinity;
        return Math.max(main, apse, towerRoof(x, z));
      };
    } else if (kind === 'lincoln') {
      const rise = Math.min(6.5, total * 0.34), bellHeight = 1.2, wallHeight = total - rise - bellHeight;
      const sandstone = new THREE.MeshStandardMaterial({ color: '#7a5248', map: stoneMap, bumpMap: stoneMap, bumpScale: 0.17, roughness: 0.96 });
      const sandstoneFrame = new THREE.MeshStandardMaterial({ color: '#957268', roughness: 0.92 });
      const terracottaGable = new THREE.MeshStandardMaterial({ color: '#a65a4a', map: brickMap, bumpMap: brickMap, bumpScale: 0.12, roughness: 0.94 });
      polygonWalls(group, localRing, wallHeight, sandstone);
      eaveCap(group, localRing, 0.9, stoneDark);
      polygonRows(group, localRing, wallHeight, false, 1.15, 3.0, sandstoneFrame);
      eaveCap(group, localRing, wallHeight, slateBoth);
      const wings = [
        { x: 0, z: depth / 2 - 7, length: length - 1, depth: 14, axis: 'x' },
        { x: 0, z: 5, length: length - 1, depth: 8.4, axis: 'x' },
        { x: 0, z: -17.45, length: 38, depth: 12.3, axis: 'x' },
        { x: 0, z: -5.7, length: 30, depth: 9.2, axis: 'x' },
      ];
      const wingHeight = (wing, x, z) => {
        const along = wing.axis === 'x' ? x - wing.x : z - wing.z;
        const across = wing.axis === 'x' ? z - wing.z : x - wing.x;
        return Math.abs(along) <= wing.length / 2 && Math.abs(across) <= wing.depth / 2
          ? wallHeight + rise * (1 - Math.abs(across) / (wing.depth / 2)) : -Infinity;
      };
      for (const wing of wings) gableWing(group, wing, wallHeight, rise, slateBoth, sandstone);
      const crossRise = Math.min(5.2, rise * 0.82), frontZ = depth / 2;
      for (const x of [-length * 0.3, 0, length * 0.3]) {
        const crossWing = { x, z: frontZ - 5, length: 10, depth: 9, axis: 'z' };
        gableWing(group, crossWing, wallHeight, crossRise, slateBoth, terracottaGable);
        archWindow(group, x, wallHeight + 1.9, frontZ + 0.08, 1.0, 1.35);
      }
      const dormers = [];
      const dormerZ = depth / 2 - 7;
      for (const x of [-length * 0.32, -length * 0.11, length * 0.11, length * 0.32]) {
        const base = wingHeight(wings[0], x, dormerZ - 2.1);
        box(group, 1.55, 1.1, 1.3, sandstone, x, base + 0.55, dormerZ - 2.1);
        const dormerRoof = gableWing(group, { x, z: dormerZ - 2.1, length: 1.75, depth: 1.45, axis: 'x' }, base + 1.0, 0.7, slateBoth, sandstone);
        archWindow(group, x, base + 0.05, dormerZ - 1.42, 0.9, 1.0);
        dormers.push({ x, z: dormerZ - 2.1, base, roof: dormerRoof });
        addUnit(rec, size, x, dormerZ - 2.1, 0.86, 0.74, base + 1.0, base);
      }
      const bellX = 0, bellZ = 4.5, bellBase = wingHeight(wings[1], bellX, bellZ), bellWidth = 2.6;
      box(group, bellWidth, 0.7, bellWidth, sandstone, bellX, bellBase + 0.35, bellZ);
      const bellRoof = squarePyramid(group, bellX, bellZ, bellWidth, bellBase + 0.7, 0.5, slateBoth);
      addUnit(rec, size, bellX, bellZ, bellWidth / 2, bellWidth / 2, bellBase + 0.7, bellBase);
      rec.roofType = 'gable'; rec.roofFallback = false;
      rec.wallTop = rec.base + wallHeight;
      heightAt = (x, z) => {
        let h = wallHeight;
        for (const wing of wings) h = Math.max(h, wingHeight(wing, x, z));
        for (const cross of [-length * 0.3, 0, length * 0.3]) {
          const across = Math.abs(x - cross);
          if (across <= 4.5 && Math.abs(z - (frontZ - 5)) <= 5) h = Math.max(h, wallHeight + crossRise * (1 - across / 4.5));
        }
        for (const dormer of dormers) if (Math.abs(x - dormer.x) <= 0.88 && Math.abs(z - dormer.z) <= 0.74) {
          h = Math.max(h, dormer.base + 1.1, dormer.roof(x, z));
        }
        return Math.max(h, bellRoof(x, z));
      };
    } else {
      heightAt = gothicRange(group, rec, size, sourceRing, kind, length, depth, total, stone, stoneDark);
    }
    rec.roof = true;
    rec.hAt = p => {
      const [x, z] = localPoint(size, p[0], p[1]);
      return rec.base + heightAt(x, z);
    };
  };
  const models = new Map([
    ['Uris Library', 'uris'], ['Willard Straight Hall', 'straight'], ['Sage Chapel', 'sage'],
    ['Goldwin Smith Hall', 'goldwin'], ['Bailey Hall', 'bailey'], ['Morrill Hall', 'morrill'],
    ['McGraw Hall', 'mcgraw'], ['White Hall', 'white'],
  ]);
  const newModels = new Map([
    ['Sibley Hall', 'sibley'], ['Barnes Hall', 'barnes'], ['Lincoln Hall', 'lincoln'],
    ['Baker Tower', 'bakerTower'], ['North Baker Hall', 'northBaker'], ['South Baker Hall', 'southBaker'],
    ['Founders Hall', 'founders'], ['Boldt Hall', 'boldt'], ['Lyon Hall', 'lyon'],
  ]);
  for (const [name, kind] of newModels) {
    const rec = W.blds.find(b => b.name === name);
    if (rec) buildNew(rec, kind);
  }
  for (const [name, kind] of models) {
    const rec = W.blds.find(b => b.name === name);
    if (rec) build(rec, kind);
  }
  for (const { parent, geometry, material, matrices } of windowInstances.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); parent.add(mesh);
  }
  return { setNight(value) { pane.emissiveIntensity = value * 1.5; } };
}
