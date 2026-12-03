import * as THREE from 'three';

// McGraw Tower (1891): 173 ft, square stone shaft, clock stage, open belfry with the Cornell Chimes, octagonal lantern.
export function makeTower(scene, rec, W, plaza) {
  const ring = rec.ring;
  let best = 0, ang = 0;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
  const cx = rec.cx, cz = rec.cz, s = Math.min(9, Math.max(6.5, best)), base = W.terrain.at(cx, cz);
  const H = 52.7, g = new THREE.Group(); g.position.set(cx, base, cz); g.rotation.y = -ang; scene.add(g);
  rec.base = base - 2; rec.top = base + H + 2.1; rec.custom = true;
  rec.ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [
    cx + (u * (s + 0.8) * Math.cos(ang) - v * (s + 0.8) * Math.sin(ang)) / 2,
    cz + (u * (s + 0.8) * Math.sin(ang) + v * (s + 0.8) * Math.cos(ang)) / 2,
  ]);
  rec.minx = Math.min(...rec.ring.map(p => p[0])); rec.maxx = Math.max(...rec.ring.map(p => p[0]));
  rec.minz = Math.min(...rec.ring.map(p => p[1])); rec.maxz = Math.max(...rec.ring.map(p => p[1]));
  W.reindexBuilding?.(rec);
  const stone = new THREE.MeshStandardMaterial({ color: '#8f8574', map: W.photos?.stone || null, roughness: 0.96 });
  const stone2 = new THREE.MeshStandardMaterial({ color: '#70685b', map: W.photos?.stone || null, roughness: 0.98 });
  const dark = new THREE.MeshStandardMaterial({ color: '#424c49', roughness: 0.9 });
  const trim = new THREE.MeshStandardMaterial({ color: '#e0d4bb', roughness: 0.9 });
  const box = (w, h, d, m, x, y, z, p = g) => {
    const geo = new THREE.BoxGeometry(w, h, d), uv = geo.getAttribute('uv');
    const repeats = [[d / 3, h / 3], [d / 3, h / 3], [w / 3, d / 3], [w / 3, d / 3], [w / 3, h / 3], [w / 3, h / 3]];
    for (let face = 0; face < 6; face++) for (let vertex = 0; vertex < 4; vertex++) {
      const index = face * 4 + vertex, [u, v] = repeats[face];
      uv.setXY(index, uv.getX(index) * u, uv.getY(index) * v);
    }
    uv.needsUpdate = true;
    const me = new THREE.Mesh(geo, m); me.position.set(x, y + h / 2, z); me.castShadow = me.receiveShadow = true; p.add(me); return me;
  };
  box(s + 0.8, 1.2, s + 0.8, stone2, 0, 0, 0);
  box(s, 31, s, stone, 0, 1, 0);
  // buttress strips and slit windows
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.9, 30, 0.9, stone2, sx * (s / 2 - 0.1), 1, sz * (s / 2 - 0.1));
  for (let f = 0; f < 4; f++) {
    const a = f * Math.PI / 2, fx = Math.sin(a), fz = Math.cos(a);
    for (const y of [9, 16, 23]) { const w = box(0.7, 2.6, 0.2, dark, fx * (s / 2 + 0.02), y, fz * (s / 2 + 0.02)); w.rotation.y = a; }
    const door = f === 0 ? box(1.6, 3, 0.2, dark, fx * (s / 2 + 0.02), 0, fz * (s / 2 + 0.02)) : null; if (door) door.rotation.y = a;
  }
  box(s + 0.6, 0.7, s + 0.6, trim, 0, 30.6, 0);
  box(s + 0.5, 0.6, s + 0.5, stone2, 0, 31.5, 0); // string course
  box(s, 5.5, s, stone, 0, 32, 0); // clock stage
  // clocks
  const faceMat = new THREE.MeshStandardMaterial({ color: '#f2eee4', roughness: 0.6 }), handMat = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.5 });
  const hands = [];
  for (let f = 0; f < 4; f++) {
    const a = f * Math.PI / 2, fg = new THREE.Group(); fg.rotation.y = a; fg.position.y = 34.8; g.add(fg);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.12, 32), faceMat); face.rotation.x = Math.PI / 2; face.position.z = s / 2 + 0.06; fg.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.1, 6, 32), dark); rim.position.z = s / 2 + 0.1; fg.add(rim);
    for (let k = 0; k < 12; k++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.04), handMat); const ta = k / 12 * Math.PI * 2; t.position.set(Math.sin(ta) * 1.3, Math.cos(ta) * 1.3, s / 2 + 0.14); t.rotation.z = -ta; fg.add(t); }
    const mk = (len, w) => { const p = new THREE.Group(); p.position.z = s / 2 + 0.18; const h = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.04), handMat); h.position.y = len / 2 - 0.1; p.add(h); fg.add(p); return p; };
    hands.push({ h: mk(0.85, 0.12), m: mk(1.3, 0.08) });
  }
  // belfry
  const floorH = 37.5;
  box(s, 0.4, s, stone2, 0, floorH - 0.4, 0);
  const pw = 1.5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(pw, 7, pw, stone, sx * (s / 2 - pw / 2), floorH, sz * (s / 2 - pw / 2));
  for (let f = 0; f < 4; f++) { // mullion + arch heads + low parapet
    const a = f * Math.PI / 2, fx = Math.sin(a), fz = Math.cos(a);
    const p = box(s - 2 * pw, 1.0, 0.35, stone2, fx * (s / 2 - 0.2), floorH, fz * (s / 2 - 0.2)); p.rotation.y = a;
    for (const o of [-1, 1]) { const ah = box((s - 2 * pw) / 2 - 0.3, 1.2, 0.5, stone, fx * (s / 2 - 0.25) + Math.cos(a) * o * (s - 2 * pw) / 4, floorH + 5.8, fz * (s / 2 - 0.25) - Math.sin(a) * o * (s - 2 * pw) / 4); ah.rotation.y = a; }
  }
  box(s + 0.6, 1.4, s + 0.6, stone2, 0, floorH + 7, 0);
  // bells: hang from a frame at the belfry top, around a central clear space for the player
  const bronze = new THREE.MeshStandardMaterial({ color: '#8a6630', roughness: 0.35, metalness: 0.8 });
  const bellGeo = new THREE.LatheGeometry([[0, 0.85], [0.18, 0.84], [0.32, 0.72], [0.38, 0.4], [0.46, 0.12], [0.6, 0.02], [0.58, 0]].map(p => new THREE.Vector2(p[0], p[1])), 18);
  bellGeo.translate(0, -0.85, 0);
  const bells = [];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, r = s / 2 - 1.7, sc = 0.7 + ((i * 7) % 12) / 12 * 0.9;
    const pivot = new THREE.Group(); pivot.position.set(Math.cos(a) * r, floorH + 5.4 - (i % 2) * 1.2, Math.sin(a) * r); g.add(pivot);
    const b = new THREE.Mesh(bellGeo, bronze); b.scale.setScalar(sc); b.castShadow = true; pivot.add(b); bells.push(pivot);
  }
  box(s - 1, 0.3, 0.3, dark, 0, floorH + 5.5, 0); const beam = box(0.3, 0.3, s - 1, dark, 0, floorH + 5.5, 0);
  // lantern + roof
  const oct = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.43, s * 0.47, 2.5, 8), stone); oct.position.y = floorH + 8.1 + 1.25; oct.rotation.y = Math.PI / 8; oct.castShadow = true; g.add(oct);
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + Math.PI / 8; const w = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.4, 0.2), dark); w.position.set(Math.sin(a) * s * 0.45, floorH + 9.5, Math.cos(a) * s * 0.45); w.rotation.y = a; g.add(w); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.6, 6), stone); pin.position.set(sx * (s / 2 - 0.3), floorH + 9.7, sz * (s / 2 - 0.3)); g.add(pin);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.8, 6), stone2); cap.position.set(sx * (s / 2 - 0.3), floorH + 11.9, sz * (s / 2 - 0.3)); g.add(cap);
  }
  const spireStart = floorH + 10.6, spireHeight = H - spireStart;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(s * 0.62, spireHeight, 8), new THREE.MeshStandardMaterial({ color: '#424c49', roughness: 0.85 }));
  roof.position.y = spireStart + spireHeight / 2; roof.rotation.y = Math.PI / 8; roof.castShadow = true; g.add(roof);
  const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 2.2, 5), dark); fin.position.y = H + 1; g.add(fin);

  const floorY = base + floorH, half = s / 2 - pw - 0.25;
  let endAt = 0, prev = null;
  const toLocal = p => { const dx = p.x - cx, dz = p.z - cz, c = Math.cos(ang), sn = Math.sin(ang); return [dx * c + dz * sn, -dx * sn + dz * c]; };
  const toWorld = (lx, lz) => { const c = Math.cos(ang), sn = Math.sin(ang); return [cx + lx * c - lz * sn, cz + lx * sn + lz * c]; };
  const groundExit = () => {
    const angle = Math.atan2(plaza.x - cx, plaza.z - cz), offsets = [0];
    for (let i = 1; i <= 8; i++) offsets.push(-i * Math.PI / 8, i * Math.PI / 8);
    const clearAt = (x, z) => {
      if (W.buildingAt(x, z) || Math.abs(W.terrain.at(x, z) - base) >= 3) return false;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        if (W.buildingAt(x + Math.cos(a), z + Math.sin(a))) return false;
      }
      return true;
    };
    for (let d = s / 2 + 1.5; d <= s / 2 + 50; d += 1) for (const offset of offsets) {
      const a = angle + offset, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
      if (clearAt(x, z)) return [x, z];
    }
    throw new Error('No building-free ground exit near McGraw Tower');
  };
  return {
    x: cx, z: cz, r: s / 2, faceYaw: -ang, baseY: base, topY: base + H, floorY, group: g,
    door(d) { return toWorld(0, s / 2 + d); },
    enter(P) { prev = P.pos.clone(); P.pos.set(cx, floorY, cz); },
    leave(P, inPlace = false) { if (!prev) return; prev = null; if (inPlace) return; const [x, z] = groundExit(); P.pos.set(x, W.groundAt(x, z), z); },
    groundExit,
    clamp(p) { let [lx, lz] = toLocal(p); lx = Math.max(-half, Math.min(half, lx)); lz = Math.max(-half, Math.min(half, lz)); const [x, z] = toWorld(lx, lz); p.x = x; p.z = z; },
    atKeys(p) { const [lx, lz] = toLocal(p); return Math.hypot(lx, lz) < half * 0.5; },
    playing: () => performance.now() < endAt,
    play(audio, on) { const dur = audio.chimes(on); endAt = performance.now() + dur * 1000 + 600; },
    update(date, dt) {
      const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit' }).formatToParts(date);
      const h = +p.find(x => x.type === 'hour').value % 12, m = +p.find(x => x.type === 'minute').value;
      for (const hd of hands) { hd.h.rotation.z = -(h + m / 60) / 12 * Math.PI * 2; hd.m.rotation.z = -m / 60 * Math.PI * 2; }
      const t = performance.now() / 1000, on = performance.now() < endAt;
      bells.forEach((b, i) => { b.rotation.x = on ? Math.sin(t * 5 + i) * 0.06 : b.rotation.x * 0.95; });
    },
  };
}
