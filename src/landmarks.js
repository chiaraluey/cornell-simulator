import * as THREE from 'three';
import { PALETTE } from './world.js';

export function makeLandmarks(scene, W) {
  const slate = new THREE.MeshStandardMaterial({ color: PALETTE.slate, roughness: 0.9 });
  const slateBoth = new THREE.MeshStandardMaterial({ color: PALETTE.slate, roughness: 0.9, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: PALETTE.trim, roughness: 0.9 });
  const pane = new THREE.MeshStandardMaterial({ color: '#4d4035', emissive: '#ffc45c', emissiveIntensity: 0, roughness: 0.6, side: THREE.DoubleSide });
  const unlitPane = new THREE.MeshStandardMaterial({ color: '#353b3e', roughness: 0.75, side: THREE.DoubleSide });
  const windowGeometries = new Map();
  const boxGeometries = new Map();
  const windowInstances = new Map();
  const instanceMatrix = new THREE.Matrix4(), instanceRotation = new THREE.Quaternion();
  const instancePosition = new THREE.Vector3(), instanceScale = new THREE.Vector3(1, 1, 1), instanceAxis = new THREE.Vector3(0, 1, 0);
  const stoneShades = ['#8f8574', '#968b79', '#887e6e', '#9b907e', '#918674'];
  const stoneMap = W.photos?.stone || null, brickMap = W.photos?.brick || null;
  const paleDome = new THREE.MeshStandardMaterial({ color: '#c5c3ba', map: stoneMap, bumpMap: stoneMap, bumpScale: 0.12, roughness: 0.88 });
  const warmGable = new THREE.MeshStandardMaterial({ color: '#98786d', map: stoneMap, bumpMap: stoneMap, bumpScale: 0.14, roughness: 0.93 });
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
  const archWindow = (parent, x, y, z, w, h, turn = 0) => {
    addWindowPart(parent, archGeometry(w + 0.34, h + 0.3), trim, x, y, z - 0.015, turn);
    addWindowPart(parent, archGeometry(w, h), Math.random() < 0.6 ? pane : unlitPane, x, y + 0.08, z + 0.025, turn);
    addWindowPart(parent, windowBox(0.1, h * 0.62, 0.06), trim, x, y + h * 0.33, z + 0.06, turn);
  };
  const pointedWindow = (parent, x, y, z, w, h, turn = 0) => {
    addWindowPart(parent, pointedGeometry(w + 0.3, h + 0.26), trim, x, y, z - 0.015, turn);
    addWindowPart(parent, pointedGeometry(w, h), unlitPane, x, y + 0.08, z + 0.025, turn);
    addWindowPart(parent, windowBox(0.08, h * 0.76, 0.06), trim, x, y + h * 0.36, z + 0.06, turn);
  };
  const rectangularWindow = (parent, x, y, z, w, h, turn = 0) => {
    addWindowPart(parent, windowBox(w + 0.34, h + 0.28, 0.16), trim, x, y + h / 2, z, turn);
    addWindowPart(parent, windowBox(w, h, 0.05), Math.random() < 0.6 ? pane : unlitPane, x, y + h / 2, z + 0.1, turn);
    addWindowPart(parent, windowBox(0.1, h, 0.06), trim, x, y + h / 2, z + 0.14, turn);
  };
  const rows = (parent, length, depth, height, gothic = true, floorCount = null, pointed = false) => {
    const floors = floorCount || Math.max(2, Math.min(5, Math.floor(height / 5.4)));
    const spanLength = Math.max(5, length - 3);
    const spanDepth = Math.max(5, depth - 2.5);
    const n = Math.max(4, Math.min(18, Math.floor(spanLength / 4.8)));
    const width = gothic ? 1.65 : 1.55, winH = gothic ? 3.15 : 2.25;
    const addWindow = pointed ? pointedWindow : gothic ? archWindow : rectangularWindow;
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
    const cornersInside = (cx, cz) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([u, v]) => inside2d(ring, cx + u * extent, cz + v * extent));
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
  const polygonRows = (parent, ring, height) => {
    const area = ringArea(ring), floors = Math.min(5, Math.max(3, Math.floor(height / 4.2)));
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      const count = Math.floor(length / 4.8), nx = (area > 0 ? dz : -dz) / (length || 1), nz = (area > 0 ? -dx : dx) / (length || 1);
      const turn = -Math.atan2(dz, dx) + (area > 0 ? Math.PI : 0);
      for (let floor = 0; floor < floors; floor++) {
        const y = 2.1 + floor * (height - 4) / floors;
        for (let j = 0; j < count; j++) {
          const t = (j + 0.5) / count;
          pointedWindow(parent, a[0] + dx * t + nx * 0.08, y, a[1] + dz * t + nz * 0.08, 1.7, 3.1, turn);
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
  };
  const addUnit = (rec, size, x, z, sx, sz, y, y0) => {
    const [wx, wz] = worldPoint(size, x, z);
    rec.units ||= [];
    rec.units.push({ x: wx, z: wz, sx, sz, y: rec.base + y, y0: rec.base + y0 });
  };
  const addChimney = (parent, rec, size, x, z, baseY, height, stone, stoneDark) => {
    box(parent, 0.9, height, 0.9, stone, x, baseY + height / 2, z);
    box(parent, 1.12, 0.16, 1.12, stoneDark, x, baseY + height - 0.08, z);
    addUnit(rec, size, x, z, 0.56, 0.56, baseY + height, baseY);
  };
  const addCrenellatedTower = (parent, rec, size, x, z, width, wallTop, stone, stoneDark, baseY = 0) => {
    box(parent, width, wallTop - baseY, width, stone, x, (wallTop + baseY) / 2, z);
    const winW = Math.min(2.1, width * 0.24), winH = Math.min(3.4, Math.max(2.2, (wallTop - baseY) * 0.17));
    for (let y = Math.max(2.8, baseY + 2.8); y < wallTop - 1.5; y += 4.2) {
      pointedWindow(parent, x, y, z + width / 2 + 0.1, winW, winH);
      pointedWindow(parent, x, y, z - width / 2 - 0.1, winW, winH, Math.PI);
      pointedWindow(parent, x + width / 2 + 0.1, y, z, winW, winH, Math.PI / 2);
      pointedWindow(parent, x - width / 2 - 0.1, y, z, winW, winH, -Math.PI / 2);
    }
    battlements(parent, x, z, width, wallTop, stone, stoneDark);
    addUnit(rec, size, x, z, width / 2 + 0.4, width / 2 + 0.4, wallTop, baseY);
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
    const inset = Math.max(2, Math.min(6, depth * 0.22));
    const rise = inset * 0.9;
    const gothicFloors = Math.min(5, Math.max(3, Math.floor(total / 4.2)));
    const rectangularGable = kind === 'northBaker' || kind === 'southBaker';
    const followsFootprint = ['bakerTower', 'founders', 'boldt', 'lyon'].includes(kind);
    const chimneys = kind === 'northBaker' || kind === 'southBaker' || kind === 'founders';
    const chimneyHeight = chimneys ? 2.5 : 0;
    const towered = kind === 'bakerTower' || kind === 'boldt' || kind === 'lyon';
    const towerAllowance = towered ? 6 : chimneyHeight;
    const eave = Math.max(6, total - rise - towerAllowance);
    const localRing = followsFootprint ? sourceRing.map(p => localPoint(size, p[0], p[1])) : null;
    const towerSpecs = [];
    if (kind === 'bakerTower' || kind === 'boldt') {
      const width = kind === 'bakerTower' ? Math.min(11, depth * 0.43) : Math.min(8.5, depth * 0.44);
      const center = fitTowerPosition(localRing, ...ringCentroid(sourceRing, size), width / 2 + 0.5);
      towerSpecs.push({ x: center[0], z: center[1], width });
    } else if (kind === 'lyon') {
      const width = Math.min(9.2, depth * 0.34);
      const first = fitTowerPosition(localRing, length * 0.3, 0, width / 2 + 0.5);
      const secondWidth = width * 0.82, second = fitTowerPosition(localRing, -length * 0.3, 0, secondWidth / 2 + 0.5);
      towerSpecs.push({ x: first[0], z: first[1], width }, { x: second[0], z: second[1], width: secondWidth });
    }
    if (followsFootprint) {
      polygonWalls(parent, localRing, eave, stone);
      polygonRows(parent, localRing, eave);
    } else {
      box(parent, length, eave, depth, stone, 0, eave / 2, 0);
      box(parent, length + 0.5, 0.9, depth + 0.5, stoneDark, 0, 0.45, 0);
      rows(parent, length, depth, eave, true, gothicFloors, true);
    }
    let roofHeight, roofCap = null;
    if (rectangularGable) {
      roof(parent, length, depth, eave, rise, stone, stone, true);
      roofHeight = (x, z) => eave + rise * Math.max(0, 1 - Math.abs(z) / (depth / 2));
      rec.roofType = 'gable'; rec.roofFallback = false;
    } else if (followsFootprint) {
      const towerHoles = towerSpecs.map(({ x, z, width }) => [
        [x - width / 2, z - width / 2], [x + width / 2, z - width / 2],
        [x + width / 2, z + width / 2], [x - width / 2, z + width / 2],
      ]).filter(hole => hole.every(p => inside2d(localRing, p[0], p[1])));
      const modelRoof = polygonMansard(parent, localRing, eave, rise, inset, slateBoth, towerHoles);
      roofHeight = modelRoof.heightAt; roofCap = modelRoof.cap;
      rec.roofFallback = modelRoof.fallback; rec.roofType = modelRoof.fallback ? 'flat' : 'mansard'; rec.roofHoles = towerHoles.length;
    } else {
      const modelRoof = mansardRect(parent, length, depth, eave, rise, inset);
      roofHeight = modelRoof.heightAt; roofCap = modelRoof.cap;
      rec.roofType = 'mansard'; rec.roofFallback = false;
    }
    const towerHeights = [];
    for (const tower of towerSpecs) towerHeights.push(addCrenellatedTower(parent, rec, size, tower.x, tower.z, tower.width, tower.height ?? total - 1.2, stone, stoneDark));
    if (chimneys) {
      if (rectangularGable) {
        const top = roofHeight(0, 0);
        addChimney(parent, rec, size, -length * 0.25, 0, top, chimneyHeight, stone, stoneDark);
        addChimney(parent, rec, size, length * 0.25, 0, top, chimneyHeight, stone, stoneDark);
      } else {
        const center = roofCap?.length
          ? roofCap.reduce((p, q) => [p[0] + q[0] / roofCap.length, p[1] + q[1] / roofCap.length], [0, 0])
          : ringCentroid(sourceRing, size);
        const corners = roofCap?.length ? [roofCap[0], roofCap[Math.floor(roofCap.length / 2)]] : [center, center];
        for (const p of corners) {
          const x = p[0] * 0.84 + center[0] * 0.16, z = p[1] * 0.84 + center[1] * 0.16;
          addChimney(parent, rec, size, x, z, roofHeight(x, z), chimneyHeight, stone, stoneDark);
        }
      }
    }
    return (x, z) => Math.max(roofHeight(x, z), ...towerHeights.map(h => h(x, z)));
  };
  const buildNew = (rec, kind) => {
    const size = frame(rec); if (!size) return;
    const sourceRing = rec.ring.map(p => p.slice()), total = rec.top - rec.base;
    if (!(total > 0)) return;
    const length = size.length, depth = size.depth;
    const ux = Math.cos(size.angle), uz = Math.sin(size.angle), vx = -uz, vz = ux;
    if (!['sibley', 'barnes', 'bakerTower', 'founders', 'boldt', 'lyon'].includes(kind)) {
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
      const drumHeight = 3.5, domeHeight = Math.min(4.4, total * 0.2);
      const wallHeight = total - roofRise - drumHeight - domeHeight;
      polygonWalls(group, localRing, wallHeight, stone);
      polygonRows(group, localRing, wallHeight);
      const roof = polygonMansard(group, localRing, wallHeight, roofRise, inset, slateBoth);
      rec.roofFallback = roof.fallback; rec.roofType = roof.fallback ? 'flat' : 'mansard';
      const [rotundaX, rotundaZ] = ringCentroid(sourceRing, size);
      const drumBase = roof.top, drumTop = drumBase + drumHeight, radius = Math.min(6.6, depth * 0.28);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, drumHeight, 20), paleDome);
      drum.position.set(rotundaX, drumBase + drumHeight / 2, rotundaZ); drum.castShadow = drum.receiveShadow = true; group.add(drum);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        archWindow(group, rotundaX + Math.sin(a) * (radius + 0.02), drumBase + 0.45, rotundaZ + Math.cos(a) * (radius + 0.02), 0.95, 2.2, a);
      }
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), paleDome);
      dome.scale.set(radius, domeHeight, radius); dome.position.set(rotundaX, drumTop, rotundaZ); dome.castShadow = dome.receiveShadow = true; group.add(dome);
      heightAt = (x, z) => {
        let h = roof.heightAt(x, z);
        const radial = ((x - rotundaX) ** 2 + (z - rotundaZ) ** 2) / (radius * radius);
        if (radial <= 1) {
          h = Math.max(h, drumTop);
          h = Math.max(h, drumTop + domeHeight * Math.sqrt(Math.max(0, 1 - radial)));
        }
        return h;
      };
    } else if (kind === 'barnes') {
      const inset = Math.max(2, Math.min(6, depth * 0.22)), rise = inset * 0.9;
      const eave = total * 0.58, radius = depth / 2, bodyLength = length - radius, bodyShift = radius / 2;
      const body = new THREE.Group(); body.position.x = bodyShift; group.add(body);
      box(body, bodyLength, eave, depth, brick, 0, eave / 2, 0);
      box(body, bodyLength + 0.5, 0.9, depth + 0.5, stoneDark, 0, 0.45, 0);
      rows(body, bodyLength, depth, eave, true, 3);
      roof(body, bodyLength, depth, eave, rise, brick, brick, true);
      const apseX = -length / 2 + radius;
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
      addUnit(rec, size, tx, tz, width / 2 + 0.2, width / 2 + 0.2, towerTop, 0);
      rec.roofType = 'gable'; rec.roofFallback = false;
      heightAt = (x, z) => {
        const bodyX = x - bodyShift;
        const main = bodyX >= -bodyLength / 2 && bodyX <= bodyLength / 2
          ? eave + rise * Math.max(0, 1 - Math.abs(z) / (depth / 2)) : -Infinity;
        const dx = x - apseX, radial = Math.hypot(dx, z);
        const apse = dx <= 0 && radial <= radius ? eave + apseRise * (1 - radial / radius) : -Infinity;
        return Math.max(main, apse, towerRoof(x, z));
      };
    } else if (kind === 'lincoln') {
      const rise = 7.4, bellHeight = 1.2, wallHeight = total - rise - bellHeight;
      box(group, length, wallHeight, depth, stone, 0, wallHeight / 2, 0);
      box(group, length + 0.5, 0.9, depth + 0.5, stoneDark, 0, 0.45, 0);
      rows(group, length, depth, wallHeight, false, 3);
      roof(group, length, depth, wallHeight, rise, stone, warmGable, true);
      const top = wallHeight + rise, width = 2.6, base = top + 0.7;
      box(group, width, 0.7, width, warmGable, 0, top + 0.35, 0);
      const bellRoof = squarePyramid(group, 0, 0, width, base, 0.5, slateBoth);
      addUnit(rec, size, 0, 0, width / 2, width / 2, base, top);
      rec.roofType = 'gable'; rec.roofFallback = false;
      heightAt = (x, z) => Math.max(
        wallHeight + rise * Math.max(0, 1 - Math.abs(z) / (depth / 2)),
        bellRoof(x, z),
      );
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
