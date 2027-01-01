// The camp: heroes wander here between maps. Pick one up, dangle it, and drop it on the map device.
const HUB = (() => {
  const w = Object.create(World.prototype), C = 27 * N + 27, X0 = cx(C), Z0 = cz(C), RAD = 6;
  Object.assign(w, { hub: true, biome: BIOMES[0], t: 0, events: [], mons: [], props: [], projs: [], zones: [], hs: [], fields: new Map(), walk: new Uint8Array(N * N), wall: new Uint8Array(N * N), dent: new Uint8Array(N * N), cx: X0, cz: Z0, device: null, plan: [], held: null, over: false });
  { let ring = [C]; const seen = new Set(ring); for (let d = 0; d <= RAD + 5; d++) { const next = []; for (const i of ring) { if (d <= RAD) w.walk[i] = 1; else w.wall[i] = 2 + Math.floor((d - RAD) * .7) + ((i * 7919) % 3 === 0 ? 1 : 0); for (const q of NBR[i]) if (!seen.has(q)) { seen.add(q); next.push(q); } } ring = next; } }
  w.device = { x: X0 + Math.sin(.5 + Math.PI) * 7.6, z: Z0 + Math.cos(.5 + Math.PI) * 7.6 }; const DV = w.device, ux = (X0 - DV.x) / 7.6, uz = (Z0 - DV.z) / 7.6; // ux,uz point from the device to the fire
  const at = (a, r) => ({ x: X0 + Math.sin(a) * r, z: Z0 + Math.cos(a) * r });
  [['fire', 0, 0], ['log', .3, 2.4], ['log', 2.3, 2.5], ['log', 4.4, 2.4], ['house', 1.75, 9.6], ['house', -.95, 9.8], ['chest', 1.25, 7.6], ['crate', 1.45, 8.9], ['barrel', -.65, 9.4], ['barrel', -.75, 10.2], ['tree', .2, 11.4], ['tree', .75, 11.3], ['tree', -.25, 11.2], ['urn', 2.15, 9.2], ['tree', -1.45, 11], ['tree', -1.8, 11.3], ['tree', 2.3, 11.3], ['tree', 2.65, 11], ['wtower', -2.05, 10.6], ['wtower', 3.02, 10.6], ['stall', 4.72, 7.7]].forEach(([kind, a, r], i) => w.props.push(Object.assign({ id: -100 - i, kind, hp: 9, r: 1, rot: kind === 'log' ? a : -a, s: 1, room: 0 }, at(a, r))));
  { const s = w.props.find(p => p.kind === 'stall'), a = Math.atan2(X0 - s.x, Z0 - s.z); s.rot = a; w.shop = s; w.mons.push({ id: -99, kind: 'vendor', x: s.x + Math.sin(a) * .9 + Math.cos(a) * 2.3, z: s.z + Math.cos(a) * .9 - Math.sin(a) * 2.3, face: a, moving: false, atkT: 0, rar: 0, life: 1, max: 1, r: .8, ph: .5 }); } // the shopkeeper stands beside the stall, clear of the awning
  const free = () => { for (let k = 0; k < 30; k++) { const p = at(rnd(0, 6.3), rnd(3.2, 9)); if (!w.props.some(q => dist(p, q) < (q.kind === 'stall' ? 3.6 : 1.7)) && dist(p, DV) > 4.6) return p; } return at(0, 5); };
  const onDevice = (x, z, r) => Math.hypot(DV.x - x, DV.z - z) < r;
  const HK = { said() {}, planned() {} };
  function drop(e) { e.held = false; if (partyOf(e.hero)) goHome(e.hero); e.air = 1; e.vy = 2; e.vx = ux * 3; e.vz = uz * 3; e.goal = null; w.ev('ring', { x: DV.x, z: DV.z, r: 3.2, el: 'cold' }); SFX.play('portal'); HK.planned(e.hero); }
  const spotFor = (k, n, r) => { const a = Math.atan2(ux, uz) + (k - (n - 1) / 2) * .5; return { x: DV.x + Math.sin(a) * r, z: DV.z + Math.cos(a) * r }; };
  w.step = dt => {
    w.t += dt; const here = G.heroes.filter(h => { const p = partyOf(h); return !p || runOf(p).phase !== 'map'; });
    for (const e of w.hs) if (!here.some(h => h.id === e.id)) { w.ev('ring', { x: e.x, z: e.z, r: 1.8, el: 'cold' }); if (w.held === e) w.held = null; }
    w.hs = w.hs.filter(e => here.some(h => h.id === e.id));
    for (const h of here) if (!w.hs.some(e => e.id === h.id)) { const p = partyOf(h), g = DV, back = !!h.back, s = back ? { x: g.x + rnd(-.5, .5), z: g.z + rnd(-.5, .5) } : free(); w.hs.push({ id: h.id, hero: h, S: { life: 1, area: 1 }, life: 1, x: s.x, z: s.z, face: 0, moving: false, castT: 0, wait: rnd(0, 2), hy: 0, sw: 0, swv: 0, goal: null }); if (back) { h.back = 0; w.openT = 1.6; w.ev('ring', { x: g.x, z: g.z, r: 3, el: 'cold' }); } }
    if (w.openT > 0) w.openT -= dt; const out = w.hs.filter(e => partyOf(e.hero));
    for (const e of w.hs) {
      const p = partyOf(e.hero); e.moving = false; if (e.squash > 0) e.squash -= dt;
      if (e.held) { e.swv += (-e.sw * 60 - e.swv * 3.2) * dt; e.sw = clamp(e.sw + e.swv * dt, -1.5, 1.5); w.over = onDevice(e.x, e.z, 3); continue; }
      if (e.air) { e.vy -= 26 * dt; e.hy += e.vy * dt; const nx = e.x + e.vx * dt, nz = e.z + e.vz * dt; if (w.open(nx, nz)) { e.x = nx; e.z = nz; } else { e.vx *= -.4; e.vz *= -.4; } e.sw *= Math.exp(-dt * 8); if (e.toss && e.vy < 0 && onDevice(e.x, e.z, 2.2)) { e.toss = 0; drop(e); continue; }
        if (e.hy <= 0) { e.hy = 0; if (e.vy < -7) { e.vy *= -.32; e.vx *= .5; e.vz *= .5; e.squash = .2; SFX.play('drop'); w.ev('ring', { x: e.x, z: e.z, r: 1, el: 'phys' }); } else { e.air = 0; e.toss = 0; e.sw = 0; e.squash = .18; e.wait = 1; e.goal = null; } } continue; }
      if (p || w.plan.includes(e.id)) { const r = p && runOf(p), leaving = r && r.t < 1.7, k = p ? out.indexOf(e) : w.plan.indexOf(e.id), t = leaving ? DV : spotFor(k, p ? out.length : w.plan.length, p ? 4.4 : 3.1), d = Math.hypot(t.x - e.x, t.z - e.z); if (leaving) w.openT = Math.max(w.openT || 0, .4); if (d > .25) w.step1(e, t.x - e.x, t.z - e.z, Math.min(d, 4.6 * dt)); else e.face = p ? Math.atan2(X0 - e.x, Z0 - e.z) : Math.atan2(DV.x - e.x, DV.z - e.z); continue; }
      if (e.goal) { const d = dist(e, e.goal); if (d < .3 || (e.stuck = (e.stuck || 0) + dt) > 6) { e.goal = null; e.wait = rnd(1.5, 5); if (Math.random() < .5) e.face = Math.atan2(X0 - e.x, Z0 - e.z); } else w.step1(e, e.goal.x - e.x, e.goal.z - e.z, Math.min(d, 2.4 * dt)); }
      else if ((e.wait -= dt) <= 0) { e.goal = free(); e.stuck = 0; }
    }
    for (const a of w.hs) for (const b of w.hs) if (a !== b && !a.held && !b.held && !a.air) { const dx = a.x - b.x, dz = a.z - b.z, l = Math.hypot(dx, dz); if (l < 1.1 && l > .01) { const k = (1.1 - l) * .12 / l; if (w.open(a.x + dx * k, a.z + dz * k)) { a.x += dx * k; a.z += dz * k; } } }
    if (!w.held) w.over = false;
  };
  // called by the view while the pointer moves; x,z is the pointer on the plane at carrying height, px the sideways pixels moved
  w.grab = e => { SFX.play('grab'); e.held = true; e.air = 0; e.goal = null; w.held = e; e.trail = []; e.hy = 1; };
  w.drag = (x, z, px, t) => { const e = w.held; if (!e) return; const d = Math.hypot(x - X0, z - Z0), k = d > 13 ? 13 / d : 1; e.x = X0 + (x - X0) * k; e.z = Z0 + (z - Z0) * k; e.hy = Math.min(2.5, e.hy + .5); e.swv -= clamp(px, -60, 60) * .11; e.trail.push([t, e.x, e.z]); while (e.trail.length > 2 && t - e.trail[0][0] > 90) e.trail.shift(); };
  w.release = () => { const e = w.held; if (!e) return; w.held = null; if (onDevice(e.x, e.z, 3)) return drop(e); e.toss = 1; if (w.plan.includes(e.id)) { w.plan.splice(w.plan.indexOf(e.id), 1); HK.said(''); } const a = e.trail[0], b = e.trail[e.trail.length - 1], dt = a && b && b[0] > a[0] ? (b[0] - a[0]) / 1000 : 0; e.held = false; e.air = 1; e.vy = 1.5; e.vx = dt ? clamp((b[1] - a[1]) / dt, -11, 11) * .6 : 0; e.vz = dt ? clamp((b[2] - a[2]) / dt, -11, 11) * .6 : 0; if (partyOf(e.hero)) { goHome(e.hero); HK.said(`${e.hero.name} is staying in camp`); } if (!w.open(e.x, e.z)) { const l = Math.hypot(e.x - X0, e.z - Z0); while (!w.open(e.x, e.z)) { e.x -= (e.x - X0) / l * .3; e.z -= (e.z - Z0) / l * .3; } } };
  w.HK = HK; w.X = { drop }; return w;
})();
