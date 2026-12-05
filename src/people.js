// Talking to students: names, majors, Cornell chat, directions, walking together, waves and snowball fights.
import * as THREE from 'three';

const FIRST = {
  f: ['Maya', 'Priya', 'Sofia', 'Aiko', 'Hannah', 'Lily', 'Grace', 'Zoe', 'Chloe', 'Isabel', 'Mei', 'Amara', 'Nadia', 'Elena', 'Ava'],
  m: ['Ethan', 'Jordan', 'Marcus', 'Diego', 'Kwame', 'Omar', 'Noah', 'Ravi', 'Sam', 'Leo', 'Tyler', 'Ben', 'Owen', 'Jamal', 'Felix'],
};
const MAJORS = [
  ['Computer Science', 'Gates Hall at 3 am is basically my second home.'],
  ['ILR', 'ILR, so I live in Ives Hall. Ask me anything about labor law.'],
  ['Hotel Administration', 'Hotelies run a real hotel, the Statler. I work the front desk on Fridays.'],
  ['Architecture', 'AAP kids live in Milstein Hall. I have not slept since September.'],
  ['Mechanical Engineering', 'Engineering means a prelim every single week. Send help.'],
  ['Animal Science', 'CALS! I help out at the dairy barns. The cows are the best part of my week.'],
  ['Applied Economics', 'Dyson, so everyone asks me for stock tips. I have none.'],
  ['Government', 'Government major. I will be running for Student Assembly, vote for me.'],
  ['Biology', 'Bio major. Organic chem is the boss fight of Cornell.'],
  ['Human Development', 'Human Ecology. We have the nicest building on campus, fight me.'],
  ['Information Science', 'Info Sci. Half my classes are in Gates, half are in a coffee shop.'],
  ['Physics', 'Physics. Clark Hall is a maze, I got lost there for an hour once.'],
];
const FACTS = [
  'McGraw Tower has 161 steps. The Chimes play three concerts every day.',
  'Cornell was founded in 1865 by Ezra Cornell and Andrew Dickson White.',
  'Ezra\u2019s motto: "I would found an institution where any person can find instruction in any study."',
  'Ezra Cornell and A.D. White are both buried in Sage Chapel.',
  'Every March, first-year architects build a giant dragon and parade it across the Arts Quad. Dragon Day!',
  'Slope Day is the last day of spring classes. Everyone ends up on Libe Slope for a concert.',
  'Ithaca is Gorges. There are around 150 waterfalls within ten miles of here.',
  'The A.D. White Library in Uris is the "Harry Potter library". Go look, it is unreal.',
  'The Johnson Museum was designed by I.M. Pei. People call it the filing cabinet.',
  'We call midterms "prelims". Do not ask why, nobody knows.',
  'Late-night food means the Hot Truck. Get a PMP, a Poor Man\u2019s Pizza.',
  'Cornell is the only Ivy that is also a land-grant university.',
  'Legend says the Ezra and A.D. White statues walk out to shake hands at midnight.',
  'Cornell Dairy makes its own ice cream on campus. Bear Tracks is the classic.',
];
const HELLO = ['Hey!', 'Go Big Red!', 'Hi there!', 'Morning!', 'Yo!', 'Ithaca is Gorges!', 'Hey, nice shirt'];
const SPOTS = ['Uris Library', 'Olin Library', 'Sage Chapel', 'Willard Straight Hall', 'Herbert F. Johnson Museum of Art', 'Beebe Lake', 'Libe Slope', 'Arts Quad', 'Collegetown', 'Duffield Hall', 'Statler Hotel', 'Barton Hall', 'Stocking Hall', 'Suspension Bridge', 'Ithaca Falls', 'Cornell Botanic Gardens', 'Goldwin Smith Hall', 'Gates Hall', 'Rand Hall'];
const DIRS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const pick = a => a[Math.floor(Math.random() * a.length)];

export function makePeople({ scene, camera, P, npcs, PLACES, toast, wx, C, player, timeMin, placeName }) {
  const $ = id => document.getElementById(id);
  const ui = { box: $('talk'), name: $('talkName'), sub: $('talkSub'), line: $('talkLine'), opts: $('talkOpts') };
  const placeBy = n => PLACES.find(p => p.name === n);
  const spots = SPOTS.map(placeBy).filter(Boolean);
  let talking = null, opts = [], followers = [], walkedTogether = 0;

  // identity, assigned once per NPC
  const who = n => n.who || (n.who = { name: pick(FIRST[(n.root.userData.model ? /^f/.test(n.root.userData.model) : Math.random() < 0.5) ? 'f' : 'm']), year: 27 + Math.floor(Math.random() * 4), major: pick(MAJORS), seen: 0 });

  // ---- speech bubbles over heads
  const layer = $('bubbles'), pool = [];
  const v = new THREE.Vector3();
  const bubbleZones = '#place, #telemetry, #minimap, #prompt, #toast, #modes, .hud-tr, #compass, #clock, #fps, #race, #keys, #talk, #hist.on, #arrive.on, #stamp.on, #stick, #jump, #act, #snowb, .panel:not([hidden]), .welcome:not([hidden]), #bigmap:not([hidden]), [role="dialog"]:not([hidden]), dialog[open]';
  const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  function visibleRect(el) {
    if (!el || !el.getClientRects().length) return null;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return null;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null;
  }
  function say(root, text, t = 3.5) {
    let b = pool.find(b => b.root === root) || pool.find(b => b.t <= 0);
    if (!b) { const el = document.createElement('div'); el.className = 'bubble'; layer.appendChild(el); b = { el, t: 0 }; pool.push(b); }
    b.root = root; b.t = t; b.el.textContent = text; b.el.hidden = false;
  }
  function tickBubbles(dt) {
    const blockers = [];
    for (const el of document.querySelectorAll(bubbleZones)) {
      if (el.id === 'toast' && !el.textContent.trim()) continue;
      const r = visibleRect(el);
      if (r) blockers.push(r);
    }
    for (const el of document.querySelectorAll('.lbl')) {
      const r = visibleRect(el);
      if (r) blockers.push(r);
    }
    const placed = [];
    for (const b of pool) {
      if (b.t <= 0) continue;
      b.t -= dt;
      v.copy(b.root.position); v.y += 2.25 * b.root.scale.y; v.project(camera);
      const off = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1 || !b.root.visible || b.root.position.distanceTo(P.pos) > 40;
      b.el.hidden = b.t <= 0 || off;
      if (b.el.hidden) continue;
      const x = (v.x * 0.5 + 0.5) * innerWidth;
      let y = (-v.y * 0.5 + 0.5) * innerHeight;
      let r = null, tries = 0;
      while (tries <= 4) {
        b.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
        r = visibleRect(b.el);
        if (!r) break;
        const hit = [...placed, ...blockers].find(q => intersects(r, q));
        if (!hit) break;
        if (tries === 4) { b.el.hidden = true; break; }
        const off = r.bottom - y;
        y = (hit.top - 4 - r.height < 0 ? hit.bottom + 4 + r.height : hit.top - 4) - off;
        tries++;
      }
      if (!b.el.hidden && r) {
        if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) b.el.hidden = true;
        else placed.push(r);
      }
    }
  }

  // ---- direction beacon
  const beacon = new THREE.Group();
  beacon.add(new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 160, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#d3302a', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide })));
  beacon.children[0].position.y = 80; beacon.visible = false; scene.add(beacon);
  let goal = null;

  const near = () => {
    if (P.mode !== 'walk' || !P.grounded) return null;
    let best = null, bd = 3.4;
    for (const n of npcs) { if (!n.root.visible) continue; const d = n.root.position.distanceTo(P.pos); if (d < bd) { bd = d; best = n; } }
    return best;
  };
  const face = (n, x, z) => { n.root.rotation.y = Math.atan2(-(x - n.root.position.x), -(z - n.root.position.z)); };
  const compass = (dx, dz) => DIRS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];

  function smallTalk(n) {
    const w = who(n), min = timeMin(), here = placeName();
    const lines = [w.major[1]];
    if (wx.kind === 'rain' || wx.kind === 'storm') lines.push('Classic Ithaca. It was sunny ten minutes ago.', 'My umbrella flipped inside out on the Arts Quad again.');
    if (wx.snowGround) lines.push('Snow day! Grab a dining-hall tray, Libe Slope is calling.', 'Watch out, snowball fights break out on the Arts Quad all the time.');
    if (min >= 1320 || min < 300) lines.push('Heading to Olin? It is the only place open this late.', 'Hot Truck run? I could really go for a PMP.');
    else if (min < 600) lines.push('8:40 am class up the Slope. My legs hate me.', 'Getting coffee at Libe Caf\u00e9 before lecture.');
    else lines.push('Just got out of a prelim. I think it went okay?', 'Grabbing lunch at Trillium, want to come?', 'Heading to the Dairy Bar for a Bear Tracks cone.');
    if (/Libe Slope/.test(here)) lines.push('Best sunset view on campus is right here on the Slope.');
    if (/Collegetown/.test(here)) lines.push('Collegetown Bagels is the move. Always.');
    if (/Arts Quad/.test(here)) lines.push('See the statues? They shake hands at midnight, supposedly.');
    if (/Ho Plaza|McGraw/.test(here)) lines.push('Have you climbed the tower? You can play the Chimes up there.');
    if (/Commons/.test(here)) lines.push('The Commons is the best part of downtown. Try the Moosewood.');
    if (/Engineering/.test(here)) lines.push('Engineering Quad. You can hear the prelim stress from here.');
    return pick(lines);
  }

  function open(n) {
    const w = who(n); talking = n; n.wasIdle = n.state === 'idle'; n.state = 'talk'; w.seen++;
    face(n, P.pos.x, P.pos.z); P.yaw = Math.atan2(-(n.root.position.x - P.pos.x), -(n.root.position.z - P.pos.z));
    n.root.userData.waveT = 1.2;
    ui.name.textContent = w.name; ui.sub.textContent = `Class of \u2019${w.year} \u00b7 ${w.major[0]}`;
    line(w.seen > 1 ? `Oh hey, you again! ${smallTalk(n)}` : `Hi, I'm ${w.name}! ${smallTalk(n)}`);
  }
  function line(text) {
    const n = talking; if (!n) return;
    ui.line.textContent = text; say(n.root, text.length > 70 ? text.slice(0, 68) + '\u2026' : text, 5);
    const f = followers.includes(n);
    opts = [
      ['Tell me something about Cornell', () => line(pick(FACTS))],
      ['Where should I go?', () => directions(n)],
      [f ? 'See you later' : 'Want to walk with me?', () => f ? unfollow(n, true) : follow(n)],
      ['High five', () => { n.root.userData.waveT = 1; player.userData.waveT = 1; line(pick(['Up top!', 'Nice!', 'Go Big Red!'])); }],
      ['Bye', close],
    ];
    if (wx.snowGround) opts.splice(3, 0, ['Snowball fight?', () => { const m = n; close(); C.check('fight'); say(m.root, 'Oh, it is ON.'); m.fight = 4; m.fightT = 0.6; }]);
    ui.opts.innerHTML = opts.map(([t], i) => `<button data-i="${i}"><kbd>${i + 1}</kbd>${t}</button>`).join('');
    ui.box.hidden = false;
  }
  ui.opts.addEventListener('click', e => { const b = e.target.closest('button'); if (b) choose(+b.dataset.i); });
  function choose(i) { opts[i]?.[1](); }
  function close() { if (talking && talking.state === 'talk') talking.state = followers.includes(talking) ? 'follow' : talking.wasIdle ? 'idle' : null; talking = null; ui.box.hidden = true; }

  function directions(n) {
    const g = pick(spots.filter(s => Math.hypot(s.x - P.pos.x, s.z - P.pos.z) > 120)) || pick(spots); if (!g) return;
    const d = Math.hypot(g.x - P.pos.x, g.z - P.pos.z);
    goal = g; beacon.position.set(g.x, 0, g.z); beacon.position.y = n.root.position.y - 20; beacon.visible = true;
    n.root.userData.pointT = 3; face(n, g.x, g.z);
    line(`You have to see ${g.name}. It's about ${Math.round(d / 10) * 10} m ${compass(g.x - P.pos.x, g.z - P.pos.z)} of here. I marked it in red for you.`);
  }
  function follow(n) {
    if (followers.length >= 3) { line('Looks like you already have a crew. Next time!'); return; }
    followers.push(n); n.state = 'follow'; line(pick(['Sure, I have time before my next class.', 'Let\u2019s go! Lead the way.', 'Okay! Where are we headed?']));
  }
  function unfollow(n, talk) { followers = followers.filter(f => f !== n); n.state = talk ? 'talk' : 'idle'; if (talk) line('This was fun. See you around!'); else say(n.root, pick(['See you later!', 'Bye! Go Big Red!'])); }

  // ---- per-NPC driving; returns true when it moved the NPC itself
  let greetT = 0;
  function drive(n, dt, ground) {
    const u = n.root.userData;
    if (n.fight > 0) {
      face(n, P.pos.x, P.pos.z); n.anim = 0;
      if ((n.fightT -= dt) <= 0) {
        n.fightT = 1.6 + Math.random() * 1.4; n.fight--;
        const o = n.root.position, dx = P.pos.x - o.x, dz = P.pos.z - o.z, d = Math.hypot(dx, dz);
        if (d < 35 && wx.snowGround) { const sp = 13, t = d / sp, dy = P.pos.y + 1 - (o.y + 1.6); C.launch(new THREE.Vector3(o.x + dx / d * 0.5, o.y + 1.6, o.z + dz / d * 0.5), new THREE.Vector3(dx / d * sp, (dy + 4.9 * t * t) / t, dz / d * sp), n); u.throwT = 0.4; }
        if (n.fight === 0) say(n.root, pick(['Truce!', 'Okay okay, you win', 'Good fight!']));
      }
      return true;
    }
    if (n.state === 'talk') { face(n, P.pos.x, P.pos.z); n.anim = 0; return true; }
    if (n.state === 'idle') { n.anim = 0; if (n.root.position.distanceTo(P.pos) > 60) { n.state = null; n.path = null; } return true; }
    if (n.state === 'follow') {
      if (P.mode !== 'walk' || P.onTower) { unfollow(n, false); return false; }
      const i = followers.indexOf(n), back = 2.2 + i * 1.3, side = (i - 1) * 1.1;
      const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
      const tx = P.pos.x - fx * back + fz * side, tz = P.pos.z - fz * back - fx * side;
      const o = n.root.position, dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
      if (d > 40) { o.x = tx; o.z = tz; }
      const sp = d > 0.4 ? Math.min(d * 2.2, 9) : 0;
      if (sp) { o.x += dx / d * sp * dt; o.z += dz / d * sp * dt; n.root.rotation.y = Math.atan2(-dx, -dz); }
      o.y = ground(o.x, o.z, o.y + 1.2); n.anim = sp; walkedTogether += sp * dt;
      if (walkedTogether > 150) C.check('friend');
      return true;
    }
    return false;
  }
  function animate(n, dt) {
    const u = n.root.userData;
    if (u.pointT > 0) { u.pointT -= dt; u.arms[0].rotation.x = -1.5; }
    if (u.throwT > 0) { u.throwT -= dt; u.arms[0].rotation.x = -2.6 + (0.4 - u.throwT) * 6; }
  }

  function hit(n) { // the player's snowball hit a student
    C.check('fight');
    if (n.state === 'follow' || n.state === 'talk') { say(n.root, 'Hey! Traitor!'); }
    else say(n.root, pick(['Hey!', 'Oh, you\u2019re going down!', 'It\u2019s ON!', 'Ow, that was cold!']));
    n.fight = Math.max(n.fight || 0, 3); n.fightT = 0.7;
  }

  function update(dt) {
    tickBubbles(dt);
    if (talking && (talking.root.position.distanceTo(P.pos) > 6 || !talking.root.visible || P.mode !== 'walk')) close();
    if (goal && Math.hypot(goal.x - P.pos.x, goal.z - P.pos.z) < 25) { toast(`You made it to ${goal.name}`); goal = null; beacon.visible = false; }
    if ((greetT -= dt) <= 0) {
      greetT = 1.2;
      for (const n of npcs) {
        if (!n.root.visible || n.state || n.fight > 0 || (n.greetCD || 0) > performance.now()) continue;
        if (n.root.position.distanceTo(P.pos) < 6 && Math.random() < 0.35) {
          n.greetCD = performance.now() + 40000; n.root.userData.waveT = 1.1;
          const extra = (wx.kind === 'rain' || wx.kind === 'storm') && player.userData.umbrella.visible ? ['Nice umbrella!'] : wx.snowGround ? ['Brr! Stay warm!', 'Snow day!'] : [];
          say(n.root, pick([...HELLO, ...extra]), 2.5); break;
        }
      }
    }
  }

  return {
    prompt() { const n = near(); if (!n || n === talking) return null; const w = who(n); return [`Talk to ${w.name} (\u2019${w.year}, ${w.major[0]})`, () => open(n)]; },
    get open() { return !!talking; }, choose, close, drive, animate, hit, update, say,
    release(n) { if (followers.includes(n)) followers = followers.filter(f => f !== n); if (talking === n) close(); n.state = null; n.fight = 0; },
  };
}
