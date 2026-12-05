import * as THREE from 'three';

// Generated MakeHuman avatars bind in an A-pose while the source clips assume Mixamo's T-pose.
// Re-binding the mesh in the source rest pose lets SkeletonUtils.retargetClip map rotations 1:1.
const PREF = /(Spine|Neck|Middle1)$/, MAJOR = /(Arm|Hand)$/; // only the arms differ (A vs T); other MakeHuman bones are placed differently but rest alike
const lead = b => { const k = b.children.filter(c => c.isBone); return k.find(c => PREF.test(c.name)) ?? k[0]; };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion();

export function restDirs(root) {
  root.updateMatrixWorld(true);
  const out = {};
  root.traverse(b => {
    const c = b.isBone && MAJOR.test(b.name) && lead(b); if (!c) return;
    out[b.name] = c.getWorldPosition(_b).sub(b.getWorldPosition(_a)).normalize().toArray().map(v => +v.toFixed(5));
  });
  return out;
}

export function matchRest(root, dirs) {
  root.updateMatrixWorld(true);
  const bones = [], skins = [];
  root.traverse(o => { if (o.isBone) bones.push(o); if (o.isSkinnedMesh) skins.push(o); });
  for (const b of bones) {
    const d = dirs[b.name], c = lead(b); if (!d || !c || !MAJOR.test(b.name)) continue;
    _c.subVectors(c.getWorldPosition(_b), b.getWorldPosition(_a)).normalize();
    _q.setFromUnitVectors(_c, _b.fromArray(d)); b.parent.getWorldQuaternion(_p);
    b.quaternion.premultiply(_p.clone().invert().multiply(_q).multiply(_p)); b.updateMatrixWorld(true);
  }
  for (const m of skins) {
    const g = m.geometry, pos = g.attributes.position, nor = g.attributes.normal, P = [], N = [];
    for (let i = 0; i < pos.count; i++) {
      _a.fromBufferAttribute(pos, i); m.applyBoneTransform(i, _a); P.push(_a.x, _a.y, _a.z);
      if (!nor) continue;
      _b.fromBufferAttribute(pos, i).addScaledVector(_c.fromBufferAttribute(nor, i), 0.01); m.applyBoneTransform(i, _b);
      _b.sub(_a).normalize(); N.push(_b.x, _b.y, _b.z);
    }
    pos.array.set(P); pos.needsUpdate = true;
    if (nor) { nor.array.set(N); nor.needsUpdate = true; }
    g.computeBoundingBox(); g.computeBoundingSphere();
  }
  for (const m of skins) m.bind(m.skeleton);
}

// Bake a source clip onto a target by carrying each bone's world-space rotation away from its
// rest pose. Unlike SkeletonUtils.retargetClip this ignores how each rig orients its bone axes.
export function retarget(tRoot, sRoot, clip, fps = 30) {
  const Q = THREE.Quaternion, tb = [], sb = {};
  tRoot.traverse(b => b.isBone && tb.push(b)); sRoot.traverse(b => b.isBone && (sb[b.name] = b));
  tRoot.updateMatrixWorld(true); sRoot.updateMatrixWorld(true);
  const Rt = new Map(tb.map(b => [b, b.getWorldQuaternion(new Q())])), Rs = {};
  for (const k in sb) Rs[k] = sb[k].getWorldQuaternion(new Q()).invert();
  const save = Object.values(sb).map(b => [b, b.quaternion.clone(), b.position.clone()]);
  const mixer = new THREE.AnimationMixer(sRoot); mixer.clipAction(clip).play();
  const n = Math.max(2, Math.round(clip.duration * fps) + 1), times = [], vals = new Map(tb.map(b => [b, []]));
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) * clip.duration; times.push(t);
    mixer.setTime(t); sRoot.updateMatrixWorld(true);
    const W = new Map();
    for (const b of tb) {
      const s = sb[b.name], up = W.get(b.parent);
      const D = s ? s.getWorldQuaternion(new Q()).multiply(Rs[b.name]) : up ? up.D : new Q();
      const w = D.clone().multiply(Rt.get(b)); W.set(b, { D, w });
      const l = (up ? up.w.clone() : b.parent.getWorldQuaternion(new Q())).invert().multiply(w);
      vals.get(b).push(l.x, l.y, l.z, l.w);
    }
  }
  mixer.stopAllAction(); mixer.uncacheRoot(sRoot);
  for (const [b, q, p] of save) { b.quaternion.copy(q); b.position.copy(p); }
  sRoot.updateMatrixWorld(true);
  return new THREE.AnimationClip(clip.name, clip.duration, tb.map(b => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, vals.get(b))));
}

// Relaxed standing pose for a T-posed MakeHuman rig: arms down, slight elbow bend, gentle breathing.
export function idleClip(root, dur = 4) {
  root.updateMatrixWorld(true);
  const Q = THREE.Quaternion, Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0), tracks = [];
  const bones = []; root.traverse(b => b.isBone && bones.push(b));
  const save = bones.map(b => b.quaternion.clone());
  const turn = (b, axis, a) => {
    const p = b.parent.getWorldQuaternion(new Q());
    b.quaternion.premultiply(p.clone().invert().multiply(new Q().setFromAxisAngle(axis, a)).multiply(p));
    b.updateMatrixWorld(true);
  };
  for (const [s, k] of [['Left', -1], ['Right', 1]]) {
    const arm = bones.find(b => b.name.endsWith(s + 'Arm')), fore = bones.find(b => b.name.endsWith(s + 'ForeArm'));
    if (arm) turn(arm, Z, k * 1.32);
    if (fore) turn(fore, X, -0.18);
  }
  const breathe = bones.find(b => /Spine1$/.test(b.name));
  for (const b of bones) {
    const q = b.quaternion;
    if (b === breathe) {
      const times = [0, dur / 2, dur], a = q.clone(), c = q.clone().multiply(new Q().setFromAxisAngle(X, -0.025));
      tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, [...a.toArray(), ...c.toArray(), ...a.toArray()]));
    } else tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', [0, dur], [...q.toArray(), ...q.toArray()]));
  }
  bones.forEach((b, i) => b.quaternion.copy(save[i]));
  root.updateMatrixWorld(true);
  return new THREE.AnimationClip('Idle', dur, tracks);
}
