'use strict';
// ============================================================
// Void Descent: top-down roguelite engine (3 classes x 3 elements)
// ============================================================

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const W = 1280, H = 720;
const ARENA = { x: 30, y: 30, w: W - 60, h: H - 60 };

const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const FONT = n => `${n}px VT323, monospace`;
const PIXFONT = n => `${n}px "Press Start 2P", monospace`;

// ---------------- Save ----------------
const SAVE_KEY = 'voidDescent.save.v1';
function loadSave() {
  const def = { glimmer: 0, ranks: {}, runs: 0, wins: 0, bestSector: 0, cls: 'arcanist', el: 'void' };
  try { return Object.assign(def, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); }
  catch (e) { return def; }
}
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* storage unavailable */ } }
let save = loadSave();
if (!CLASSES[save.cls]) save.cls = 'arcanist';
if (!ELEMENTS[save.el]) save.el = 'void';
const rank = id => save.ranks[id] || 0;

// ---------------- State ----------------
const keys = {};
const mouse = { x: W / 2, y: H / 2, down: false };
let mode = 'hub'; // hub | run | choose | pause | over
let G = null;
function P() { return G.p; }
function elColor(el) { return (ELEMENTS[el] || ELEMENTS.void).color; }
function elLight(el) { return (ELEMENTS[el] || ELEMENTS.void).light; }

// ---------------- Input ----------------
function toCanvas(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}
window.addEventListener('mousemove', e => { const c = toCanvas(e); mouse.x = c.x; mouse.y = c.y; });
canvas.addEventListener('mousedown', e => {
  if (mode !== 'run') return;
  if (e.button === 0) mouse.down = true;
  if (e.button === 2) { if (P().mode) superAlt(); else pressMelee(); }
});
window.addEventListener('mouseup', e => {
  if (e.button === 0) mouse.down = false;
  if (e.button === 2 && mode === 'run') releaseMelee();
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; if (mode === 'run') openPause(); });

window.addEventListener('keydown', e => {
  if (['Space', 'Tab', 'ShiftLeft', 'ShiftRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  if (mode === 'choose') {
    const n = { Digit1: 0, Digit2: 1, Digit3: 2 }[e.code];
    if (n !== undefined && G.offer[n]) chooseUpgrade(n);
    return;
  }
  if (e.code === 'Escape') { if (mode === 'run') openPause(); else if (mode === 'pause') closePause(); return; }
  if (mode !== 'run') return;
  if (e.code === 'KeyQ') pressGrenade();
  if (e.code === 'KeyE') pressMelee();
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') castClass();
  if (e.code === 'KeyF') castSuper();
  if (e.code === 'Space') { if (P().mode) superAlt(); else if (has('a_flicker')) flickerBlink(); }
  if (e.code === 'KeyR') { const p = P(); if (p.mag < p.magMax && p.reload <= 0) startReload(); }
});
window.addEventListener('keyup', e => {
  keys[e.code] = false;
  if (mode !== 'run') return;
  if (e.code === 'KeyQ') releaseGrenade();
  if (e.code === 'KeyE') releaseMelee();
});

// ---------------- Upgrade helpers ----------------
function has(id) { return !!G && (G.taken[id] || 0) > 0; }
function takenList() { return Object.keys(G.taken).filter(id => G.taken[id] > 0).map(id => UPG_BY_ID[id]).filter(Boolean); }
function fire(ev, ...args) { for (const u of takenList()) if (u.on && u.on[ev]) u.on[ev](...args); }
function aspectCount() { return takenList().filter(u => u.cat === 'aspect').length; }
function fragCount() { return takenList().filter(u => u.cat === 'fragment').length; }
function fragSlots() { return 2 + aspectCount(); }
function exoticId() { const u = takenList().find(u => u.cat === 'exotic'); return u ? u.id : null; }
function kitKey() { return `${P().cls}.${P().el}`; }

// ---------------- Player ----------------
function makeAbility(max, id) { return { id, charges: max, max, prog: 0, cdMult: 1 }; }
function makePlayer(cls, el) {
  const C = CLASSES[cls], K = KITS[`${cls}.${el}`], Wp = WEAPONS[C.weapon];
  const maxHp = C.hp + 10 * rank('vitality');
  const p = {
    cls, el, x: W / 2, y: H / 2, r: 14, aim: 0,
    hp: maxHp, maxHp, maxShield: C.shield + 10 * rank('resil'), shield: 0, shieldDelay: 0, shieldDelayMax: 3.2,
    overshield: 0, osTime: 0, speed: 235 * C.speed,
    wpn: Wp, wpnMult: 1 + 0.06 * rank('weapons'), fireRate: Wp.rate, fireCd: 0, mag: Wp.mag, magMax: Wp.mag, reload: 0, reloadTime: Wp.reload,
    grenade: makeAbility(1, K.grenades[0]), melee: makeAbility(1, K.melees[0]), clsAb: makeAbility(1, C.abilities[0]),
    sup: { id: K.supers[0], energy: Math.min(100, 12 * rank('intellect')) }, supRegen: 1,
    b: {}, st: {}, mode: null, invuln: 0, hurtFlash: 0, dash: null, leap: null, meleeCharge: 0, gCharge: 0,
    keg: 0, sinceDodge: 99, liveWire: 0, revived: false, meleeRadius: 65, overcharge: 0, killTimes: [], voltShots: 0, killSinceReload: false,
    blinkCharges: 2, blinkProg: 0, casting: 0, altCd: 0, m: null, lift: 0,
  };
  p.shield = p.maxShield;
  p.grenade.cdMult = 1 - 0.06 * rank('discipline');
  p.melee.cdMult = 1 - 0.06 * rank('strength');
  return p;
}

function startRun() {
  G = {
    p: null, enemies: [], projs: [], zones: [], effects: [], particles: [], texts: [], pickups: [], allies: [], spawns: [], walls: [],
    obstacles: [], sector: 0, room: 0, waves: [], wave: 0, waveDelay: 0, glimmer: 0, kills: 0, time: 0, shake: 0,
    taken: {}, rerolls: rank('reroll'), roomState: 'fight', clearTimer: 0, offer: [], offerKind: 'normal', banner: null, tip: 7,
  };
  G.p = makePlayer(save.cls, save.el);
  G.p.m = computeMods();
  save.runs++; writeSave();
  mode = 'run';
  hideOverlay();
  startRoom();
}

function power() { return 1 + 0.15 * G.sector; }
function sectorData() { return SECTORS[G.sector]; }
function isBossRoom() { return G.room >= ROOMS_PER_SECTOR; }

function startRoom() {
  const p = P();
  G.enemies = []; G.projs = []; G.zones = []; G.effects = []; G.pickups = []; G.spawns = []; G.allies = []; G.walls = [];
  p.x = W / 2; p.y = H / 2; p.mode = null; p.dash = null; p.leap = null; p.beam = null; p.lift = 0;
  G.obstacles = [];
  const n = isBossRoom() ? 2 : randi(3, 6);
  let guard = 0;
  while (G.obstacles.length < n && guard++ < 200) {
    const w = randi(50, 150), h = randi(40, 120);
    const o = { x: randi(ARENA.x + 60, ARENA.x + ARENA.w - w - 60), y: randi(ARENA.y + 60, ARENA.y + ARENA.h - h - 60), w, h };
    if (Math.hypot(o.x + w / 2 - W / 2, o.y + h / 2 - H / 2) < 200) continue;
    if (G.obstacles.some(q => o.x < q.x + q.w + 60 && o.x + o.w + 60 > q.x && o.y < q.y + q.h + 60 && o.y + o.h + 60 > q.y)) continue;
    G.obstacles.push(o);
  }
  G.waves = [];
  if (isBossRoom()) {
    G.waves.push([SECTOR_BOSS[G.sector]]);
    G.banner = { text: ENEMIES[SECTOR_BOSS[G.sector]].name, sub: 'Boss', t: 3 };
  } else {
    const numWaves = 2 + (G.room >= 1 ? 1 : 0);
    for (let w = 0; w < numWaves; w++) {
      let budget = 6 + G.sector * 4 + G.room * 2 + w * 2;
      const list = [], pool = SECTOR_POOL[G.sector];
      let tries = 0;
      while (budget > 0.9 && tries++ < 50) {
        const t = pick(pool);
        if (ENEMIES[t].cost <= budget + 0.5) { list.push(t); budget -= ENEMIES[t].cost; }
      }
      G.waves.push(list);
    }
    G.banner = { text: sectorData().name, sub: `Sector ${G.sector + 1} · Encounter ${G.room + 1}/${ROOMS_PER_SECTOR}`, t: 2.5 };
  }
  G.wave = 0; G.waveDelay = 1.2; G.roomState = 'fight';
}

function spawnWave(list) {
  for (const type of list) {
    let pos = null;
    for (let i = 0; i < 40; i++) {
      const c = { x: rand(ARENA.x + 40, ARENA.x + ARENA.w - 40), y: rand(ARENA.y + 40, ARENA.y + ARENA.h - 40) };
      if (dist(c, P()) < 260) continue;
      if (G.obstacles.some(o => c.x > o.x - 25 && c.x < o.x + o.w + 25 && c.y > o.y - 25 && c.y < o.y + o.h + 25)) continue;
      pos = c; break;
    }
    if (!pos) pos = { x: ARENA.x + 60, y: ARENA.y + 60 };
    G.spawns.push({ type, x: pos.x, y: pos.y, t: ENEMIES[type].boss ? 1.6 : rand(0.7, 1.2) });
  }
}

function makeEnemy(type, x, y) {
  const d = ENEMIES[type], s = sectorData();
  const hp = d.hp * s.hpMult;
  return {
    type, d, x, y, r: d.r, hp, maxHp: hp, speed: d.speed * rand(0.9, 1.1), dmg: d.dmg * s.dmgMult,
    kx: 0, ky: 0, atkCd: rand(0.5, 1.5), state: 'move', stateT: 0, dir: 0, flash: 0,
    volatile: 0, weaken: 0, burn: 0, burnT: 0, burnDecay: 0, shock: 0, daze: 0, slow: 0, tethered: 0,
    strafe: Math.random() < 0.5 ? 1 : -1, phase: 0, phaseT: 3, hitThisDash: false, boss: !!d.boss, wander: Math.random() * 6,
  };
}

// ---------------- Collision ----------------
function collideCircle(c, isEnemy = false) {
  c.x = clamp(c.x, ARENA.x + c.r, ARENA.x + ARENA.w - c.r);
  c.y = clamp(c.y, ARENA.y + c.r, ARENA.y + ARENA.h - c.r);
  const solids = isEnemy ? G.obstacles.concat(G.walls) : G.obstacles;
  for (const o of solids) {
    const nx = clamp(c.x, o.x, o.x + o.w), ny = clamp(c.y, o.y, o.y + o.h);
    const dx = c.x - nx, dy = c.y - ny, d2 = dx * dx + dy * dy;
    if (d2 < c.r * c.r) {
      if (d2 === 0) {
        const l = c.x - o.x, r = o.x + o.w - c.x, t = c.y - o.y, b = o.y + o.h - c.y, m = Math.min(l, r, t, b);
        if (m === l) c.x = o.x - c.r; else if (m === r) c.x = o.x + o.w + c.r; else if (m === t) c.y = o.y - c.r; else c.y = o.y + o.h + c.r;
      } else { const d = Math.sqrt(d2); c.x = nx + dx / d * c.r; c.y = ny + dy / d * c.r; }
    }
  }
}
function pointBlocked(x, y) {
  if (x < ARENA.x || x > ARENA.x + ARENA.w || y < ARENA.y || y > ARENA.y + ARENA.h) return true;
  return G.obstacles.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h);
}
function wallAt(x, y) { return G.walls.find(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h); }
function nearestEnemy(x, y, maxD = 1e9, exclude = null) {
  let best = null, bd = maxD;
  for (const e of G.enemies) {
    if (e.hp <= 0 || e === exclude || (exclude instanceof Set && exclude.has(e))) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
function enemiesNear(x, y, r) { return G.enemies.filter(e => e.hp > 0 && Math.hypot(e.x - x, e.y - y) < r + e.r); }
function aimAngle() { const p = P(); return Math.atan2(mouse.y - p.y, mouse.x - p.x); }
function aimDist(max) { const p = P(); return clamp(Math.hypot(mouse.x - p.x, mouse.y - p.y), 60, max); }

// ---------------- Juice ----------------
function burst(x, y, color, n = 12, spd = 200, life = 0.5, size = 3) {
  if (G.particles.length > 900) n = Math.min(n, 3);
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(spd * 0.3, spd);
    G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(life * 0.5, life), max: life, color, size: rand(size * 0.6, size * 1.4) });
  }
}
function ring(x, y, r, color, dur = 0.35) { G.effects.push({ kind: 'ring', x, y, r, t: dur, dur, color }); }
function bolt(x1, y1, x2, y2, color = '#c8f1ff') { G.effects.push({ kind: 'bolt', x1, y1, x2, y2, t: 0.18, dur: 0.18, color, seed: Math.random() * 1000 }); }
function floatText(x, y, txt, color = '#fff', size = 18) {
  if (G.texts.length > 80) G.texts.shift();
  G.texts.push({ x: x + rand(-8, 8), y, txt, color, size, life: 0.8 });
}
function addShake(v) { G.shake = Math.min(14, G.shake + v); }
function later(t, fn) { G.effects.push({ kind: 'delayed', t, fn }); }

// ---------------- Buffs ----------------
function persistFor(name) {
  if (['feast', 'volRounds', 'cloak'].includes(name) && has('f_linger')) return 1.5;
  if (['blazing', 'mending'].includes(name) && has('f_solace')) return 1.5;
  return 1;
}
function grantBuff(name, dur) {
  const p = P();
  dur *= persistFor(name);
  if (!(p.b[name] > 0)) {
    const label = { feast: 'FEAST', blazing: 'BLAZING', surge: 'SURGE', volRounds: 'VOLATILE ROUNDS', sunfire: 'SUNFIRE', mending: 'MENDING' }[name];
    if (label) floatText(p.x, p.y - 34, label, elLight(p.el), 20);
  }
  p.b[name] = Math.max(p.b[name] || 0, dur);
}
function stackBuff(name, max, dur) { const p = P(); const s = p.st[name] || { n: 0, t: 0 }; if (s.t <= 0) s.n = 0; s.n = Math.min(max, s.n + 1); s.t = dur; p.st[name] = s; }
function stacks(name) { const s = P().st[name]; return s && s.t > 0 ? s.n : 0; }
function grantCloak(dur) {
  const p = P();
  dur *= has('x_veil') ? 2 : 1;
  if (!(p.b.cloak > 0)) { floatText(p.x, p.y - 34, 'INVISIBLE', '#d4b8ff', 20); burst(p.x, p.y, '#d4b8ff', 10, 120, 0.4); }
  p.b.cloak = Math.max(p.b.cloak || 0, dur * persistFor('cloak'));
}
function breakCloak() { const p = P(); if (p.b.cloak > 0) { p.b.cloak = 0; fire('cloakEnd'); } }
function grantOvershield(amt) {
  const p = P();
  p.overshield = Math.min(90, Math.max(p.overshield, amt));
  p.osTime = 8 * (has('f_linger') ? 1.5 : 1);
}
function healPlayer(amt) {
  const p = P(), before = p.hp;
  p.hp = Math.min(p.maxHp, p.hp + amt);
  if (p.hp - before >= 1) floatText(p.x, p.y - 26, `+${Math.round(p.hp - before)}`, '#6fe39b', 17);
}
function healSilent(amt) { const p = P(); p.hp = Math.min(p.maxHp, p.hp + amt); }
function abSlot(slot) { const p = P(); return slot === 'grenade' ? p.grenade : slot === 'melee' ? p.melee : p.clsAb; }
function addProg(slot, amt) {
  const ab = abSlot(slot);
  if (ab.charges >= ab.max) return;
  ab.prog += amt;
  while (ab.prog >= 1 && ab.charges < ab.max) { ab.prog -= 1; ab.charges++; }
  if (ab.charges >= ab.max) ab.prog = 0;
}
function refill(slot) { const ab = abSlot(slot); ab.charges = ab.max; ab.prog = 0; }
function addSuper(n, force) { const p = P(); if (p.mode && !force) return; p.sup.energy = Math.min(100, p.sup.energy + n * p.supRegen); }

// ---------------- Mods (recomputed every frame) ----------------
function computeMods() {
  const p = P();
  const m = { weapon: 1, melee: 1, ability: 1, super: 1, fireRate: 1, reload: 1, speed: 1, dr: 0, regen: { grenade: 1, melee: 1, cls: 1 } };
  if (p.empowered) { m.weapon *= 1.25; m.ability *= 1.25; }
  if (p.b.blazing > 0) m.weapon *= 1.25;
  if (p.b.surge > 0) { m.speed *= 1.25; m.reload *= 2; m.regen.cls *= 1.3; }
  if (p.b.lift > 0) m.speed *= 1.3;
  if (p.b.bulldoze > 0) m.speed *= 1.2;
  if (p.inDome) m.weapon *= has('x_saint') ? 1.55 : 1.25;
  if (p.b.knockout > 0) m.melee *= 1.4;
  if (p.b.heart > 0) { m.ability *= 1.2; m.regen.grenade *= 1.5; m.regen.melee *= 1.5; m.regen.cls *= 1.5; }
  if (p.b.crown > 0) { m.regen.grenade *= 2; m.regen.melee *= 2; m.regen.cls *= 2; }
  if (p.onSunspot) { m.regen.grenade *= 2; m.regen.melee *= 2; m.regen.cls *= 2; }
  if (p.b.feast > 0) m.dr = Math.max(m.dr, 0.1);
  m.melee *= 1 + 0.2 * stacks('combo');
  m.weapon *= 1 + 0.12 * stacks('frenzy');
  if (p.mode) { m.dr = Math.max(m.dr, p.mode.dr || 0); m.speed *= p.mode.speed || 1; }
  m.super *= 1 + p.overcharge;
  fire('mods', m);
  p.m = m;
  return m;
}

// ---------------- Status effects ----------------
function applyStatus(e, st) {
  if (!st || e.hp <= 0) return;
  if (st.weaken) e.weaken = Math.max(e.weaken, st.weaken);
  if (st.volatile) e.volatile = Math.max(e.volatile, st.volatile);
  if (st.daze) e.daze = Math.max(e.daze, e.boss ? st.daze * 0.3 : st.daze);
  if (st.slow) e.slow = Math.max(e.slow, st.slow);
  if (st.shock) { e.shock = 6; e.wasShocked = 1; }
  if (st.burn) {
    e.burn += st.burn * (has('f_ash') ? 1.5 : 1);
    e.burnDecay = 3; e.wasBurning = 1;
    if (e.burn >= 10) ignite(e);
  }
}
function ignite(e) {
  e.burn = 0;
  const x = e.x, y = e.y;
  later(0.04, () => {
    explode(x, y, 95, 90, 'ignite', { color: '#ffb14a' });
    if (Math.random() < 0.5) spawnPickup('ember', x, y);
  });
  fire('ignite', e);
  floatText(x, y - 30, 'IGNITE', '#ffb14a', 20);
}

// ---------------- Damage ----------------
function srcMult(src) {
  const m = P().m;
  if (src === 'weapon') return m.weapon;
  if (src === 'melee') return m.melee * m.ability;
  if (src === 'super') return m.ability * m.super;
  return m.ability;
}
function damageEnemy(e, amt, src, opts = {}) {
  if (e.hp <= 0) return false;
  const p = P();
  let dmg = amt * power() * srcMult(src);
  if (e.weaken > 0) dmg *= 1.15;
  e.hp -= dmg;
  e.flash = 0.08;
  if (opts.st) applyStatus(e, opts.st);
  if (src === 'grenade') {
    if (has('f_erosion')) applyStatus(e, { weaken: 6 });
    if (has('f_shock')) applyStatus(e, { shock: 1 });
    if (has('x_reclaimer')) addProg('grenade', dmg * 0.0007);
    if (has('x_starforge')) addProg('cls', dmg * 0.0006);
  }
  fire('hit', e, src);
  if (opts.kb) {
    const a = Math.atan2(e.y - opts.kb.y, e.x - opts.kb.x), f = e.boss ? opts.kb.f * 0.15 : opts.kb.f;
    e.kx += Math.cos(a) * f; e.ky += Math.sin(a) * f;
  }
  if (!opts.silent) floatText(e.x, e.y - e.r - 6, Math.round(dmg), src === 'weapon' ? '#ffffff' : elLight(p.el), src === 'weapon' ? 17 : 19);
  addSuper(dmg * (src === 'weapon' ? 0.035 : 0.012));
  if (e.shock > 0 && src !== 'chain' && !(opts.st && opts.st.shock)) {
    e.shock = 0;
    const x = e.x, y = e.y;
    later(0.03, () => chain(x, y, 3, 28, 'chain', {}, e, 200));
  }
  if (e.volatile > 0 && src !== 'volatile' && !(opts.st && opts.st.volatile)) {
    e.volatile = 0;
    const x = e.x, y = e.y;
    later(0.05, () => explode(x, y, 80, 40, 'volatile', { color: '#c58bff' }));
  }
  if (e.hp <= 0) { killEnemy(e, src); return true; }
  return false;
}

function explode(x, y, radius, dmg, src, opts = {}) {
  const col = opts.color || elColor(opts.el || P().el);
  ring(x, y, radius, col);
  burst(x, y, col, Math.min(30, radius / 3), radius * 3, 0.45, 3.5);
  addShake(radius / 30);
  let hits = 0;
  for (const e of G.enemies.slice()) {
    if (e.hp <= 0) continue;
    if (Math.hypot(e.x - x, e.y - y) < radius + e.r) {
      damageEnemy(e, dmg, src, { st: opts.st, kb: opts.kb ? { x, y, f: opts.kb } : null, silent: opts.silent });
      hits++;
    }
  }
  return hits;
}

function chain(x, y, n, dmg, src, st, exclude, range = 220) {
  const hit = new Set();
  if (exclude) hit.add(exclude);
  let cx = x, cy = y;
  for (let i = 0; i < n; i++) {
    const e = nearestEnemy(cx, cy, range, hit);
    if (!e) break;
    hit.add(e);
    bolt(cx, cy, e.x, e.y);
    damageEnemy(e, dmg, src, { st });
    cx = e.x; cy = e.y;
  }
}

function cone(x, y, a, range, arc, dmg, src, st, el, silent) {
  const hits = [];
  for (const e of G.enemies.slice()) {
    if (e.hp <= 0) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d > range + e.r) continue;
    let da = Math.atan2(e.y - y, e.x - x) - a;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) > arc / 2 && d > e.r + 10) continue;
    hits.push(e);
    damageEnemy(e, dmg, src, { st, silent });
  }
  G.effects.push({ kind: 'cone', x, y, a, range, arc, t: 0.18, dur: 0.18, color: elColor(el || P().el) });
  return hits;
}

function killEnemy(e, src) {
  const p = P();
  e.hp = 0;
  G.kills++;
  const glim = Math.round(e.d.glim * (1 + 0.1 * rank('prospector')) * (1 + 0.25 * G.sector));
  G.glimmer += glim;
  burst(e.x, e.y, e.d.color, e.boss ? 60 : 16, e.boss ? 400 : 220, 0.6, 3.5);
  if (e.boss) { addShake(14); ring(e.x, e.y, 200, '#ffd76a', 0.8); }
  floatText(e.x, e.y - 18, `+${glim}`, '#ffd76a', 16);
  if ((isAbility(src) && Math.random() < 0.5) || e.boss) {
    for (let i = 0; i < (e.boss ? 5 : 1); i++) spawnPickup('orb', e.x + rand(-20, 20), e.y + rand(-20, 20));
  }
  if (e.wasShocked && Math.random() < 0.3) spawnPickup('spark', e.x, e.y);
  addSuper(1.2);
  if (p.b.feast > 0) { healPlayer(25); p.b.feast = Math.max(p.b.feast, 4); }
  if (src === 'weapon') {
    p.killSinceReload = true;
    if (has('p_unstable')) { for (const o of enemiesNear(e.x, e.y, 110)) if (o !== e) o.volatile = 8; ring(e.x, e.y, 110, '#c58bff', 0.3); }
    if (has('p_brace') && (e.weaken > 0 || e.volatile > 0)) grantOvershield(25);
    if (has('p_incend')) for (const o of enemiesNear(e.x, e.y, 110)) if (o !== e) applyStatus(o, { burn: 4 });
    if (has('p_frenzy')) stackBuff('frenzy', 3, 4);
  }
  fire('kill', e, src);
  if (e.d.ai === 'burster') { const x = e.x, y = e.y; later(0.05, () => explode(x, y, 70, 30, 'fragment', { color: '#7dff6a' })); }
}

function damagePlayer(amt) {
  const p = P();
  if (p.invuln > 0 || mode !== 'run') return;
  amt *= 1 - (p.m ? p.m.dr : 0);
  if (p.overshield > 0) { const a = Math.min(p.overshield, amt); p.overshield -= a; amt -= a; }
  if (p.shield > 0) { const a = Math.min(p.shield, amt); p.shield -= a; amt -= a; }
  p.hp -= amt;
  p.shieldDelay = p.shieldDelayMax;
  p.hurtFlash = 0.25; p.invuln = 0.12;
  addShake(4);
  burst(p.x, p.y, '#ff6a6a', 6, 160, 0.3, 2.5);
  if (p.hp <= 0) {
    if (rank('ghost') > 0 && !p.revived) {
      p.revived = true; p.hp = p.maxHp * 0.5; p.shield = p.maxShield; p.invuln = 2;
      G.banner = { text: 'Drone revived you', sub: 'Back on your feet', t: 2 };
      explode(p.x, p.y, 160, 60, 'fragment', { kb: 300 });
    } else { p.hp = 0; endRun(false); }
  }
}

// ---------------- Pickups ----------------
function spawnPickup(kind, x, y) {
  if (G.pickups.length > 60) return;
  G.pickups.push({ kind, x: x + rand(-10, 10), y: y + rand(-10, 10), t: kind === 'hammer' ? 10 : 12 });
  if (kind === 'spark' && has('x_twinspark') && !G.twinGuard) { G.twinGuard = true; spawnPickup('spark', x, y); G.twinGuard = false; }
}
function collectPickup(o) {
  const p = P();
  switch (o.kind) {
    case 'orb': addSuper(10, true); addProg('grenade', 0.05); addProg('melee', 0.05); addProg('cls', 0.05); break;
    case 'ember': addProg('grenade', 0.15); break;
    case 'spark': { const k = has('x_twinspark') ? 2 : 1; addProg('grenade', 0.1 * k); addProg('melee', 0.1 * k); addProg('cls', 0.1 * k); grantBuff('surge', 3); break; }
    case 'hammer': refill('melee'); healPlayer(30); break;
  }
  fire('pickup', o.kind);
  burst(p.x, p.y, pickupColor(o.kind), 6, 120, 0.3);
}
function pickupColor(k) { return { orb: '#e6d2ff', ember: '#ffb14a', spark: '#9ae8ff', hammer: '#ffd27a' }[k]; }

// ---------------- Projectile builders ----------------
function fan(n, spread, o) {
  const p = P(), base = aimAngle();
  for (let i = 0; i < n; i++) {
    const a = base + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0);
    G.projs.push(Object.assign({
      kind: 'ab', owner: 'p', x: p.x, y: p.y, speed: 700, r: 6, life: 2, travel: 0, range: 500, src: 'melee', pierce: 0, bounce: 0,
    }, o, {
      vx: Math.cos(a) * (o.speed || 700), vy: Math.sin(a) * (o.speed || 700), r: o.size || 6, hitSet: new Set(), travel: 0,
    }));
  }
}
function seekers(x, y, n, dmg, radius, src, st, el, spreadTargets) {
  const used = new Set();
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    let target = null;
    if (spreadTargets) { target = nearestEnemy(x, y, 700, used); if (target) used.add(target); }
    G.projs.push({ kind: 'ab', owner: 'p', x, y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, speed: 380, r: 5, life: 4, travel: 0, range: 3000,
      src, dmg: 0, radius, radDmg: dmg, st, el, homing: true, target, style: 'orb', hitSet: new Set(), pierce: 0, bounce: 0 });
  }
}
function bomblets(x, y, n, dmg, el) {
  const near = enemiesNear(x, y, 240);
  for (let i = 0; i < n; i++) {
    const tgt = near.length ? near[i % near.length] : null;
    const tx = tgt ? tgt.x + rand(-15, 15) : x + rand(-110, 110), ty = tgt ? tgt.y + rand(-15, 15) : y + rand(-110, 110);
    const a = Math.atan2(ty - y, tx - x);
    G.projs.push({ kind: 'ab', owner: 'p', x, y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, speed: 420, r: 4, life: 1.5, travel: 0,
      range: Math.hypot(tx - x, ty - y) + 5, src: 'grenade', dmg: 0, radius: 45, radDmg: dmg, el, style: 'orb', hitSet: new Set(), pierce: 0, bounce: 0 });
  }
}
function fireLine(x1, y1, x2, y2, m, el, st) {
  const d = Math.hypot(x2 - x1, y2 - y1), n = Math.max(3, Math.round(d / 45));
  for (let i = 1; i <= n; i++) {
    const k = i / n, x = x1 + (x2 - x1) * k, y = y1 + (y2 - y1) * k;
    if (pointBlocked(x, y)) break;
    addZone({ x, y, r: 34 * m, dur: 4 * m, dps: 22 * m, src: 'grenade', st, tickRate: 0.4, color: el });
  }
}
function addZone(z) { G.zones.push(Object.assign({ t: z.dur, tick: 0, tickRate: 0.2, strikeT: 0, seen: new Set() }, z)); }

function summonSpawn(n, life) {
  const p = P();
  for (let i = 0; i < n; i++) G.allies.push({ kind: 'spawn', x: p.x + rand(-20, 20), y: p.y - 20, t: life, target: null, angle: rand(0, 6), tick: 0 });
}
function summonFamiliar(life, pow) {
  const p = P();
  G.allies.push({ kind: 'familiar', x: p.x, y: p.y - 30, t: life, angle: rand(0, 6), tick: 0, power: pow });
}

// ---------------- Movement abilities ----------------
function moveDir() {
  let mx = 0, my = 0;
  if (keys.KeyW || keys.ArrowUp) my -= 1;
  if (keys.KeyS || keys.ArrowDown) my += 1;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  if (!mx && !my) { const a = aimAngle(); return { x: Math.cos(a), y: Math.sin(a) }; }
  const l = Math.hypot(mx, my);
  return { x: mx / l, y: my / l };
}
function dodge() {
  const p = P(), d = moveDir();
  p.dash = { vx: d.x * 1000, vy: d.y * 1000, t: 0.15 };
  p.invuln = Math.max(p.invuln, 0.22);
  p.sinceDodge = 0;
  burst(p.x, p.y, elLight(p.el), 10, 140, 0.35);
  fire('dodge');
}
function strike(o) {
  const p = P(), a = aimAngle();
  const tgt = nearestEnemy(p.x + Math.cos(a) * 60, p.y + Math.sin(a) * 60, o.dist);
  const ang = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : a;
  const travel = tgt ? Math.max(0, Math.min(o.dist, dist(tgt, p) - tgt.r - p.r)) : o.dist * 0.6;
  const t = 0.11;
  const pathHit = new Set();
  p.dash = { vx: Math.cos(ang) * travel / t, vy: Math.sin(ang) * travel / t, t, path: o.path ? { o, hit: pathHit } : null,
    onDone: () => {
      const cx = p.x + Math.cos(ang) * 22, cy = p.y + Math.sin(ang) * 22;
      ring(cx, cy, o.r, elColor(o.el || p.el), 0.25);
      burst(cx, cy, elColor(o.el || p.el), 14, 220, 0.35);
      addShake(3);
      for (const e of enemiesNear(cx, cy, o.r)) {
        if (pathHit.has(e)) continue;
        const killed = damageEnemy(e, o.dmg, o.src || 'melee', { st: o.st, kb: { x: p.x, y: p.y, f: 220 } });
        if (o.onHit) o.onHit(e);
        if (killed && o.onKill) o.onKill(e);
      }
    } };
  p.invuln = Math.max(p.invuln, t + 0.05);
}
function leap(maxD, onLand, big) {
  const p = P(), a = aimAngle(), d = aimDist(maxD);
  const c = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: p.r };
  collideCircle(c);
  p.leap = { sx: p.x, sy: p.y, tx: c.x, ty: c.y, t: 0, dur: big ? 0.55 : 0.35, onLand, big };
  p.invuln = Math.max(p.invuln, p.leap.dur + 0.15);
}
function blink(dd) {
  const p = P(), a = aimAngle();
  burst(p.x, p.y, elColor(p.el), 14, 160, 0.4);
  for (let i = 0; i < 10; i++) {
    const nx = p.x + Math.cos(a) * dd / 10, ny = p.y + Math.sin(a) * dd / 10;
    if (pointBlocked(nx, ny)) break;
    p.x = nx; p.y = ny;
  }
  collideCircle(p);
  p.invuln = Math.max(p.invuln, 0.2);
  burst(p.x, p.y, elLight(p.el), 14, 160, 0.4);
}
function flickerBlink() { const p = P(); if (p.blinkCharges < 1) return; p.blinkCharges--; blink(170); }
function rift(type) {
  const p = P();
  addZone({ x: p.x, y: p.y, r: 100, dur: 7, rift: type, color: type === 'healing' ? 'heal' : 'empower' });
  ring(p.x, p.y, 100, type === 'healing' ? '#7cf5ff' : '#ffd76a', 0.5);
}
function barricade(len, dur, hp, rally) {
  const p = P(), a = aimAngle();
  const cx = p.x + Math.cos(a) * 55, cy = p.y + Math.sin(a) * 55;
  const vertical = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a));
  const w = vertical ? 18 : len, h = vertical ? len : 18;
  G.walls.push({ x: cx - w / 2, y: cy - h / 2, w, h, t: dur, dur, hp, maxHp: hp, rally });
  burst(cx, cy, elColor(p.el), 16, 160, 0.4);
}

// ---------------- Casting ----------------
function grenadePower() { let m = 1; if (has('a_kindling')) m *= 1.35; if (has('a_thunder')) m *= 1.2; return m; }
function pressGrenade() {
  const p = P();
  if (has('a_keg') && p.keg >= 5) { p.keg = 0; throwKeg(); return; }
  if (has('a_overcharge') && (p.grenade.charges > 0 || p.b.sunfire > 0)) { p.gCharge = 0.0001; return; }
  throwGrenade(false);
}
function releaseGrenade() { const p = P(); if (p.gCharge > 0) { const c = p.gCharge >= 0.45; p.gCharge = 0; throwGrenade(c); } }
function throwGrenade(charged) {
  const p = P(), free = p.b.sunfire > 0;
  if (!free && p.grenade.charges < 1) return;
  if (!free) p.grenade.charges--;
  const a = aimAngle();
  G.projs.push({ kind: 'grenade', owner: 'p', x: p.x, y: p.y, vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, r: 7, life: 2, travel: 0,
    range: aimDist(360), gid: p.grenade.id, m: grenadePower() * (charged ? 1.6 : 1), ox: p.x, oy: p.y, el: GRENADES[p.grenade.id].el });
  fire('cast', 'grenade');
}
function throwKeg() {
  const p = P(), a = aimAngle();
  G.projs.push({ kind: 'ab', owner: 'p', x: p.x, y: p.y, vx: Math.cos(a) * 600, vy: Math.sin(a) * 600, speed: 600, r: 10, life: 2, travel: 0, range: aimDist(380),
    src: 'grenade', dmg: 0, radius: 150, radDmg: 220, st: { burn: 10 }, el: 'flare', style: 'keg', hitSet: new Set(), pierce: 0, bounce: 0 });
  floatText(p.x, p.y - 34, 'POWDER KEG', '#ffb14a', 20);
}
function pressMelee() {
  const p = P();
  if (p.mode || p.melee.charges < 1) return;
  if (MELEES[p.melee.id].hold && !has('a_blinkstrike')) { p.meleeCharge = 0.0001; return; }
  doMelee(0);
}
function releaseMelee() { const p = P(); if (p.meleeCharge > 0) { const c = Math.min(1, p.meleeCharge); p.meleeCharge = 0; doMelee(c); } }
function doMelee(c) {
  const p = P();
  if (p.melee.charges < 1) return;
  p.melee.charges--;
  if (has('a_blinkstrike')) {
    const a = aimAngle(), d = aimDist(230);
    burst(p.x, p.y, elColor(p.el), 12, 160, 0.3);
    p.x += Math.cos(a) * d; p.y += Math.sin(a) * d; collideCircle(p); p.invuln = Math.max(p.invuln, 0.3);
    bolt(p.x, p.y - 300, p.x, p.y);
    explode(p.x, p.y, 105, 90, 'melee', { st: { shock: 1 }, el: 'storm' });
  } else MELEES[p.melee.id].cast(c);
  fire('cast', 'melee');
}
function castClass() {
  const p = P();
  if (p.clsAb.charges < 1) return;
  p.clsAb.charges--;
  CLASS_ABILITIES[p.clsAb.id].cast();
  fire('cast', 'cls');
}
function castSuper() {
  const p = P();
  if (p.sup.energy < 100 || p.mode) return;
  p.sup.energy = 0;
  addShake(6);
  const S = SUPERS[p.sup.id];
  G.banner = { text: S.name.toUpperCase(), sub: '', t: 1.4 };
  burst(p.x, p.y, elColor(p.el), 40, 300, 0.6, 4);
  p.casting = 0.6;
  S.cast();
  fire('cast', 'super');
  if (!p.mode) later(1.5, () => { if (G && !P().mode) P().overcharge = 0; });
}
function startMode(id, o) { const p = P(); p.mode = Object.assign({ id, t: o.dur, cd: 0, shots: o.shots || 0, limited: !!o.shots }, o); }
function endMode() { const p = P(); p.mode = null; p.overcharge = 0; p.beam = null; }
function superAlt() { const p = P(); const S = SUPERS[p.mode.id]; if (S.alt && !(p.altCd > 0)) { p.altCd = 0.5; S.alt(); } }
function novaBomb(kind) {
  const p = P(), a = aimAngle();
  G.projs.push({ kind: 'nova', owner: 'p', x: p.x, y: p.y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, r: 22, life: 1.6, nk: kind });
}
function detonateNova(n) {
  const x = n.x, y = n.y;
  addShake(12);
  if (n.nk === 'cascade') {
    explode(x, y, 160, 260, 'super', { kb: 260, el: 'void' });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      G.projs.push({ kind: 'ab', owner: 'p', x, y, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, speed: 380, r: 7, life: 4, travel: 0, range: 3000,
        src: 'super', dmg: 0, radius: 70, radDmg: 110, el: 'void', homing: true, style: 'orb', hitSet: new Set(), pierce: 0, bounce: 0 });
    }
  } else {
    explode(x, y, 140, 190, 'super', { el: 'void' });
    addZone({ x, y, r: 150, dur: 5.5, dps: 75, src: 'super', pull: 110, color: 'void' });
  }
}
function beamTick(dt, len, width, dps, el) {
  const p = P(), a = aimAngle();
  let ex = p.x, ey = p.y;
  for (let i = 0; i < len; i += 10) { const nx = p.x + Math.cos(a) * i, ny = p.y + Math.sin(a) * i; if (pointBlocked(nx, ny)) break; ex = nx; ey = ny; }
  p.beam = { x1: p.x, y1: p.y, x2: ex, y2: ey, el };
  p.beamT = (p.beamT || 0) - dt;
  if (p.beamT > 0) return;
  p.beamT = 0.1;
  const L = Math.hypot(ex - p.x, ey - p.y) || 1;
  for (const e of G.enemies.slice()) {
    if (e.hp <= 0) continue;
    const t = clamp(((e.x - p.x) * (ex - p.x) + (e.y - p.y) * (ey - p.y)) / (L * L), 0, 1);
    const px = p.x + (ex - p.x) * t, py = p.y + (ey - p.y) * t;
    if (Math.hypot(e.x - px, e.y - py) < width + e.r) damageEnemy(e, dps * 0.1, 'super', { st: { shock: 1 }, silent: Math.random() < 0.6 });
  }
}

// ---------------- Weapon ----------------
function startReload() {
  const p = P();
  p.reload = p.reloadTime;
  if (has('p_volt') && p.killSinceReload) p.voltShots = 6;
  p.killSinceReload = false;
}
function fireWeapon() {
  const p = P(), Wp = p.wpn;
  if (p.fireCd > 0 || p.reload > 0) return;
  if (p.mag <= 0) { startReload(); return; }
  p.mag--;
  p.fireCd = p.fireRate / p.m.fireRate;
  const st = {};
  if (p.b.volRounds > 0) st.volatile = 8;
  if (p.b.cloak > 0 && has('a_exec')) st.weaken = 6;
  if (p.b.surge > 0 && has('f_beacon')) st.daze = 1.5;
  if (p.voltShots > 0) { st.shock = 1; p.voltShots--; }
  const base = aimAngle();
  for (let i = 0; i < Wp.pellets; i++) {
    const a = base + (Wp.pellets > 1 ? (i / (Wp.pellets - 1) - 0.5) * Wp.spread + rand(-0.03, 0.03) : rand(-Wp.spread, Wp.spread));
    const sp = Wp.speed * rand(0.92, 1.05);
    G.projs.push({ kind: 'bullet', owner: 'p', x: p.x + Math.cos(a) * 18, y: p.y + Math.sin(a) * 18, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3, life: Wp.life,
      dmg: Wp.dmg * p.wpnMult, st: Object.keys(st).length ? st : null });
  }
  breakCloak();
  if (p.mag <= 0) startReload();
}

// ---------------- Update ----------------
function update(dt) {
  G.time += dt;
  const p = P();
  G.shake = Math.max(0, G.shake - dt * 30);
  if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
  if (G.tip > 0) G.tip -= dt;

  p.fireCd -= dt; p.invuln -= dt; p.hurtFlash -= dt; p.sinceDodge += dt; p.casting -= dt; p.altCd -= dt;
  for (const k in p.b) if (p.b[k] > 0) { p.b[k] -= dt; if (p.b[k] <= 0 && k === 'cloak') fire('cloakEnd'); }
  for (const k in p.st) if (p.st[k].t > 0) p.st[k].t -= dt;
  if (p.osTime > 0) { p.osTime -= dt; if (p.osTime <= 0) p.overshield = 0; }
  if (p.gCharge > 0) p.gCharge += dt;
  if (p.meleeCharge > 0) p.meleeCharge += dt;
  if (p.b.mending > 0) healSilent(10 * dt);
  p.shieldDelay -= dt;
  if (p.shieldDelay <= 0 && p.shield < p.maxShield) p.shield = Math.min(p.maxShield, p.shield + 45 * dt);

  // zones that affect the player
  p.empowered = false; p.inDome = false; p.onSunspot = false;
  for (const z of G.zones) {
    if (Math.hypot(z.x - p.x, z.y - p.y) > z.r) continue;
    if (z.rift === 'healing') { healSilent(22 * dt); p.shield = Math.min(p.maxShield, p.shield + 40 * dt); }
    if (z.rift === 'empowering') p.empowered = true;
    if (z.well) { healSilent(30 * dt); p.empowered = true; p.b.blazing = Math.max(p.b.blazing || 0, 0.5); }
    if (z.dome) { p.inDome = true; if (p.overshield < 50) grantOvershield(50); }
    if (z.cloak) grantCloak(0.3);
    if (z.sunspot) { p.onSunspot = true; healSilent(8 * dt); }
  }
  for (const w of G.walls) if (w.rally && Math.hypot(w.x + w.w / 2 - p.x, w.y + w.h / 2 - p.y) < 130 && p.mag < p.magMax) { p.mag = p.magMax; p.reload = 0; }

  const m = computeMods();
  if (p.reload > 0) { p.reload -= dt * m.reload; if (p.reload <= 0) p.mag = p.magMax; }

  addProg('grenade', dt * m.regen.grenade / (GRENADES[p.grenade.id].cd * p.grenade.cdMult));
  addProg('melee', dt * m.regen.melee / (MELEES[p.melee.id].cd * p.melee.cdMult));
  addProg('cls', dt * m.regen.cls / (CLASS_ABILITIES[p.clsAb.id].cd * p.clsAb.cdMult));
  if (!p.mode) addSuper(dt * 0.9);
  if (has('a_flicker') && p.blinkCharges < 2) { p.blinkProg += dt / 6; if (p.blinkProg >= 1) { p.blinkProg = 0; p.blinkCharges++; } }

  // movement
  if (p.leap) {
    const L = p.leap;
    L.t += dt;
    const k = Math.min(1, L.t / L.dur);
    p.x = L.sx + (L.tx - L.sx) * k; p.y = L.sy + (L.ty - L.sy) * k;
    p.lift = Math.sin(k * Math.PI) * (L.big ? 60 : 30);
    if (k >= 1) { p.leap = null; p.lift = 0; collideCircle(p); addShake(6); L.onLand(); }
  } else if (p.dash) {
    const D = p.dash;
    p.x += D.vx * dt; p.y += D.vy * dt;
    collideCircle(p);
    if (D.path) for (const e of enemiesNear(p.x, p.y, D.path.o.r * 0.6)) if (!D.path.hit.has(e)) {
      D.path.hit.add(e);
      const killed = damageEnemy(e, D.path.o.dmg, D.path.o.src || 'melee', { st: D.path.o.st, kb: { x: p.x, y: p.y, f: 260 } });
      if (killed && D.path.o.onKill) D.path.o.onKill(e);
    }
    D.t -= dt;
    if (D.t <= 0) { p.dash = null; if (D.onDone) D.onDone(); }
  } else {
    let mx = 0, my = 0;
    if (keys.KeyW || keys.ArrowUp) my -= 1;
    if (keys.KeyS || keys.ArrowDown) my += 1;
    if (keys.KeyA || keys.ArrowLeft) mx -= 1;
    if (keys.KeyD || keys.ArrowRight) mx += 1;
    const ml = Math.hypot(mx, my) || 1;
    const spd = p.speed * m.speed * (p.gCharge > 0 || p.meleeCharge > 0 ? 0.75 : 1);
    p.x += mx / ml * spd * dt; p.y += my / ml * spd * dt;
    collideCircle(p);
  }
  p.aim = aimAngle();

  if (p.mode) {
    const S = SUPERS[p.mode.id];
    p.mode.t -= dt; p.mode.cd -= dt;
    if (S.tick) S.tick(dt);
    if (mouse.down && S.fire && p.mode && p.mode.cd <= 0) {
      p.mode.cd = p.mode.rate || 0.3;
      S.fire();
      if (p.mode && p.mode.limited) p.mode.shots--;
    }
    if (p.mode && (p.mode.t <= 0 || (p.mode.limited && p.mode.shots <= 0))) endMode();
  } else if (mouse.down) fireWeapon();

  for (const s of G.spawns) {
    s.t -= dt;
    if (s.t <= 0) { G.enemies.push(makeEnemy(s.type, s.x, s.y)); burst(s.x, s.y, '#ff9a5a', 14, 180, 0.4); }
  }
  G.spawns = G.spawns.filter(s => s.t > 0);

  updateEnemies(dt);
  updateProjectiles(dt);
  updateZones(dt);
  updateEffects(dt);
  updateAllies(dt);
  updatePickups(dt);
  for (const w of G.walls) w.t -= dt;
  G.walls = G.walls.filter(w => w.t > 0 && w.hp > 0);

  for (const q of G.particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; q.life -= dt; }
  G.particles = G.particles.filter(q => q.life > 0);
  for (const t of G.texts) { t.y -= 40 * dt; t.life -= dt; }
  G.texts = G.texts.filter(t => t.life > 0);
  G.enemies = G.enemies.filter(e => e.hp > 0);

  if (mode !== 'run') return;
  if (G.roomState === 'fight') {
    if (G.enemies.length === 0 && G.spawns.length === 0) {
      if (G.wave < G.waves.length) {
        G.waveDelay -= dt;
        if (G.waveDelay <= 0) { spawnWave(G.waves[G.wave]); G.wave++; G.waveDelay = 1.0; }
      } else roomCleared();
    }
  } else if (G.roomState === 'cleared') {
    G.clearTimer -= dt;
    for (const o of G.pickups) o.magnet = true;
    if (G.clearTimer <= 0) showUpgradeChoice();
  }
}

function updateEnemies(dt) {
  const p = P();
  const cloaked = p.b.cloak > 0;
  for (const e of G.enemies) {
    if (e.hp <= 0) continue;
    e.flash -= dt; e.atkCd -= dt; e.wander += dt;
    if (e.weaken > 0) e.weaken -= dt;
    if (e.volatile > 0) e.volatile -= dt;
    if (e.shock > 0) e.shock -= dt;
    if (e.daze > 0) e.daze -= dt;
    if (e.slow > 0) e.slow -= dt;
    if (e.tethered > 0) e.tethered -= dt;
    if (e.burn > 0) {
      e.burnT -= dt;
      if (e.burnT <= 0) { e.burnT = 0.5; damageEnemy(e, 2.2 * e.burn, 'burn', { silent: true }); if (Math.random() < 0.5) burst(e.x, e.y - 6, '#ff9a3c', 2, 60, 0.4, 2); }
      e.burnDecay -= dt;
      if (e.burnDecay <= 0) { e.burn = Math.max(0, e.burn - 1); e.burnDecay = 1; }
    }
    if (e.hp <= 0) continue;
    const canAct = e.daze <= 0;
    const spd = e.speed * (e.slow > 0 ? 0.6 : 1) * (e.daze > 0 ? 0.4 : 1);
    const tx = cloaked ? p.x + Math.cos(e.wander) * 220 : p.x, ty = cloaked ? p.y + Math.sin(e.wander * 0.7) * 220 : p.y;
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;
    const pd = Math.hypot(p.x - e.x, p.y - e.y);
    let vx = 0, vy = 0;
    switch (e.d.ai) {
      case 'melee':
        vx = ux * spd; vy = uy * spd;
        if (canAct && !cloaked && pd < e.r + p.r + 6 && e.atkCd <= 0) { damagePlayer(e.dmg); e.atkCd = 1.0; }
        break;
      case 'ranged':
        if (d > 360) { vx = ux * spd; vy = uy * spd; }
        else if (d < 220) { vx = -ux * spd; vy = -uy * spd; }
        else { vx = -uy * spd * 0.7 * e.strafe; vy = ux * spd * 0.7 * e.strafe; if (Math.random() < 0.005) e.strafe *= -1; }
        if (canAct && !cloaked && e.atkCd <= 0 && pd < 600) {
          e.atkCd = e.d.fireCd * rand(0.85, 1.2);
          enemyShot(e.x, e.y, Math.atan2(p.y - e.y, p.x - e.x), e.d.projSpeed, e.dmg);
        }
        break;
      case 'charger':
        e.stateT -= dt;
        if (!canAct && e.state !== 'move') { e.state = 'move'; e.atkCd = 1; }
        if (e.state === 'move') {
          vx = ux * spd; vy = uy * spd;
          if (canAct && !cloaked && pd < 270 && e.atkCd <= 0) { e.state = 'windup'; e.stateT = 0.55; e.dir = Math.atan2(p.y - e.y, p.x - e.x); }
        } else if (e.state === 'windup') {
          if (!cloaked) e.dir = Math.atan2(p.y - e.y, p.x - e.x);
          if (e.stateT <= 0) { e.state = 'dash'; e.stateT = 0.42; e.hitThisDash = false; }
        } else if (e.state === 'dash') {
          vx = Math.cos(e.dir) * 560; vy = Math.sin(e.dir) * 560;
          if (!e.hitThisDash && pd < e.r + p.r + 4) { damagePlayer(e.dmg); e.hitThisDash = true; }
          if (e.stateT <= 0) { e.state = 'recover'; e.stateT = 0.8; }
        } else if (e.stateT <= 0) { e.state = 'move'; e.atkCd = 1.2; }
        break;
      case 'burster':
        vx = ux * spd; vy = uy * spd;
        if (canAct && pd < e.r + p.r + 8) { damagePlayer(e.dmg); killEnemy(e, 'self'); }
        break;
      case 'brute':
        e.stateT -= dt;
        if (e.state === 'move') {
          vx = ux * spd; vy = uy * spd;
          if (canAct && !cloaked && pd < 120 && e.atkCd <= 0) { e.state = 'windup'; e.stateT = 0.75; }
        } else if (e.state === 'windup' && e.stateT <= 0) {
          ring(e.x, e.y, 120, '#ff7a3d', 0.4); addShake(5);
          if (canAct && pd < 120 + p.r) damagePlayer(e.dmg);
          e.state = 'move'; e.atkCd = 2.2;
        }
        break;
      case 'boss': bossAI(e, dt, pd, (p.x - e.x) / (pd || 1), (p.y - e.y) / (pd || 1), canAct); vx = e.vx || 0; vy = e.vy || 0; break;
      default: break;
    }
    e.x += (vx + e.kx) * dt; e.y += (vy + e.ky) * dt;
    e.kx *= Math.pow(0.02, dt); e.ky *= Math.pow(0.02, dt);
    collideCircle(e, true);
  }
  for (const e of G.enemies) {
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 0.01, mm = e.r + p.r;
    if (d < mm && !p.leap) { e.x = p.x + dx / d * mm; e.y = p.y + dy / d * mm; }
  }
  const es = G.enemies;
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const a = es[i], b = es[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), mm = a.r + b.r;
    if (d > 0 && d < mm) {
      const push = (mm - d) / 2, nx = dx / d, ny = dy / d, wa = a.boss ? 0.1 : 1, wb = b.boss ? 0.1 : 1;
      a.x -= nx * push * wa; a.y -= ny * push * wa; b.x += nx * push * wb; b.y += ny * push * wb;
    }
  }
}

function enemyShot(x, y, a, speed, dmg, r = 6) {
  G.projs.push({ kind: 'ebullet', owner: 'e', x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, life: 4, dmg });
}

function bossAI(e, dt, d, ux, uy, canAct) {
  const enraged = e.hp < e.maxHp * 0.5;
  e.phaseT -= dt * (enraged ? 1.3 : 1);
  e.vx = 0; e.vy = 0;
  const final = e.type === 'hollow';
  if (!canAct) { e.vx = ux * e.speed * 0.3; e.vy = uy * e.speed * 0.3; return; }
  switch (e.phase) {
    case 0:
      e.vx = ux * e.speed; e.vy = uy * e.speed;
      if (e.atkCd <= 0) { e.atkCd = enraged ? 0.55 : 0.8; const a = Math.atan2(uy, ux); for (let i = -1; i <= 1; i++) enemyShot(e.x, e.y, a + i * 0.18, 330, e.dmg * 0.7); }
      break;
    case 1:
      if (e.atkCd <= 0) { e.atkCd = enraged ? 0.6 : 0.85; const n = final ? 22 : 16, off = rand(0, 1); for (let i = 0; i < n; i++) enemyShot(e.x, e.y, (i + off) / n * Math.PI * 2, 230, e.dmg * 0.7, 7); }
      break;
    case 2:
      if (e.state !== 'dash' && e.state !== 'windup') { e.state = 'windup'; e.stateT = 0.7; }
      e.stateT -= dt;
      if (e.state === 'windup') { e.dir = Math.atan2(uy, ux); if (e.stateT <= 0) { e.state = 'dash'; e.stateT = 0.6; e.hitThisDash = false; } }
      else {
        e.vx = Math.cos(e.dir) * 620; e.vy = Math.sin(e.dir) * 620;
        if (!e.hitThisDash && d < e.r + P().r + 4) { damagePlayer(e.dmg * 1.5); e.hitThisDash = true; }
        if (e.stateT <= 0) { e.state = 'windup'; e.stateT = 0.9; }
      }
      break;
    case 3:
      if (e.atkCd <= 0) {
        e.atkCd = 99;
        const pool = SECTOR_POOL[G.sector].filter(t => t !== 'brute');
        const list = []; for (let i = 0; i < (final ? 5 : 3); i++) list.push(pick(pool));
        spawnWave(list); ring(e.x, e.y, 140, '#ff9a5a', 0.6);
      }
      break;
  }
  if (e.phaseT <= 0) { e.phase = (e.phase + 1) % 4; e.phaseT = [4, 3, 2.6, 1.2][e.phase]; e.atkCd = 0.4; e.state = 'move'; }
}

function endProj(b) {
  if (b.dead) return;
  b.dead = true;
  if (b.radius) explode(b.x, b.y, b.radius, b.radDmg || b.dmg, b.src, { st: b.st, el: b.el, kb: b.kb });
  if (b.onEnd) b.onEnd(b);
}

function updateProjectiles(dt) {
  const p = P();
  const blockFront = p.b.bulldoze > 0 || (p.mode && p.mode.block);
  const list = G.projs;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.dead) continue;
    if (b.homing) {
      if (!b.target || b.target.hp <= 0) b.target = nearestEnemy(b.x, b.y, 700);
      if (b.target) {
        const want = Math.atan2(b.target.y - b.y, b.target.x - b.x), cur = Math.atan2(b.vy, b.vx);
        const diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
        const na = cur + clamp(diff, -6 * dt, 6 * dt);
        b.vx = Math.cos(na) * b.speed; b.vy = Math.sin(na) * b.speed;
      }
    }
    const step = Math.hypot(b.vx, b.vy) * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.travel !== undefined) b.travel += step;

    if (b.owner === 'e') {
      const w = wallAt(b.x, b.y);
      if (w) { w.hp -= b.dmg; b.dead = true; burst(b.x, b.y, '#ff9a5a', 3, 80, 0.2, 2); continue; }
      if (G.zones.some(z => z.dome && Math.hypot(z.x - b.x, z.y - b.y) < z.r)) { b.dead = true; burst(b.x, b.y, '#d4b8ff', 3, 80, 0.2, 2); continue; }
      const pd = Math.hypot(b.x - p.x, b.y - p.y);
      if (blockFront && pd < 46) {
        let da = Math.atan2(b.y - p.y, b.x - p.x) - p.aim; da = Math.atan2(Math.sin(da), Math.cos(da));
        if (Math.abs(da) < 1.0) { b.dead = true; burst(b.x, b.y, elLight(p.el), 4, 80, 0.2, 2); continue; }
      }
      if (pd < b.r + p.r && !p.leap) { damagePlayer(b.dmg); b.dead = true; continue; }
      if (pointBlocked(b.x, b.y) || b.life <= 0) { b.dead = true; burst(b.x, b.y, '#ff9a5a', 3, 80, 0.2, 2); }
      continue;
    }

    const blocked = pointBlocked(b.x, b.y);
    let hit = null;
    if (!b.ghost) for (const e of G.enemies) {
      if (e.hp > 0 && !(b.hitSet && b.hitSet.has(e)) && Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r) { hit = e; break; }
    }
    switch (b.kind) {
      case 'bullet':
        if (hit) {
          damageEnemy(hit, b.dmg, 'weapon', { st: b.st, kb: { x: b.x - b.vx, y: b.y - b.vy, f: 40 } });
          b.dead = true; burst(b.x, b.y, '#fff', 3, 100, 0.15, 2);
        } else if (blocked || b.life <= 0) { b.dead = true; burst(b.x, b.y, '#aaa', 2, 60, 0.15, 2); }
        break;
      case 'grenade':
        if (hit || blocked || b.travel >= b.range || b.life <= 0) {
          if (blocked) { b.x -= b.vx * dt; b.y -= b.vy * dt; }
          b.dead = true;
          GRENADES[b.gid].det(b.x, b.y, b.m, { ox: b.ox, oy: b.oy, hit });
        }
        break;
      case 'nova':
        if (Math.random() < 0.6) burst(b.x, b.y, elColor('void'), 2, 60, 0.4, 4);
        if (hit || blocked || b.life <= 0) { b.dead = true; detonateNova(b); }
        break;
      case 'ab':
        if (b.zap) {
          b.zapT = (b.zapT || 0) - dt;
          if (b.zapT <= 0) { b.zapT = b.zap.rate; const e = nearestEnemy(b.x, b.y, b.zap.r); if (e) { bolt(b.x, b.y, e.x, e.y); damageEnemy(e, b.zap.dmg, b.src, { st: { shock: 1 } }); } }
        }
        if (hit) {
          if (b.radius) { b.x = hit.x; b.y = hit.y; if (b.dmg) damageEnemy(hit, b.dmg, b.src, { st: b.st }); endProj(b); break; }
          b.hitSet.add(hit);
          const killed = damageEnemy(hit, b.dmg, b.src, { st: b.st, kb: b.kb ? { x: b.x - b.vx, y: b.y - b.vy, f: b.kb } : null });
          if (b.onHit) b.onHit(b, hit);
          if (killed && b.onKill) b.onKill(b, hit);
          if (b.bounce > 0) {
            b.bounce--;
            const nx = nearestEnemy(b.x, b.y, 320, b.hitSet);
            if (nx) { const a = Math.atan2(nx.y - b.y, nx.x - b.x); b.vx = Math.cos(a) * b.speed; b.vy = Math.sin(a) * b.speed; b.travel = 0; b.range = 400; }
            else endProj(b);
          } else if (b.pierce > 0) b.pierce--;
          else endProj(b);
        } else if (blocked || b.travel >= b.range || b.life <= 0) {
          if (blocked) { b.x -= b.vx * dt; b.y -= b.vy * dt; }
          endProj(b);
        }
        break;
    }
  }
  G.projs = G.projs.filter(b => !b.dead);
}

function updateZones(dt) {
  for (const z of G.zones) {
    z.t -= dt;
    if (z.follow) {
      const e = nearestEnemy(z.x, z.y, 600);
      if (e) { const d = dist(z, e) || 1; z.x += (e.x - z.x) / d * Math.min(d, 110 * dt); z.y += (e.y - z.y) / d * Math.min(d, 110 * dt); }
    }
    if (z.mine) {
      if (enemiesNear(z.x, z.y, z.r).length) { z.t = 0; explode(z.x, z.y, z.mine.r, z.mine.dmg, z.src, { st: z.mine.st, el: 'flare' }); }
      continue;
    }
    if (z.pull || z.tether) for (const e of G.enemies) {
      if (e.hp <= 0 || e.boss) continue;
      const d = Math.hypot(e.x - z.x, e.y - z.y);
      if (d < z.r + e.r && d > 8) { const f = z.pull || 80; e.x += (z.x - e.x) / d * f * dt; e.y += (z.y - e.y) / d * f * dt; }
    }
    if (z.tether) for (const e of enemiesNear(z.x, z.y, z.r)) {
      e.weaken = Math.max(e.weaken, 1); if (!e.boss) e.daze = Math.max(e.daze, 0.5); e.tethered = 0.5;
      if (has('x_tether') && !z.seen.has(e)) { z.seen.add(e); addSuper(4, true); }
    }
    z.tick -= dt;
    if (z.tick <= 0 && (z.dps || z.st)) {
      z.tick = z.tickRate;
      for (const e of enemiesNear(z.x, z.y, z.r)) damageEnemy(e, (z.dps || 0) * z.tickRate, z.src || 'zone', { st: z.st, silent: Math.random() < 0.6 });
    }
    if (z.strike) {
      z.strikeT -= dt;
      if (z.strikeT <= 0) {
        z.strikeT = z.strike.rate;
        const near = enemiesNear(z.x, z.y, z.r);
        if (near.length) { const e = pick(near); bolt(e.x + rand(-20, 20), e.y - 260, e.x, e.y); damageEnemy(e, z.strike.dmg, z.src, { st: z.strike.st }); }
      }
    }
    if (z.color === 'void' && z.pull && Math.random() < 0.7) {
      const a = rand(0, Math.PI * 2), r = z.r * rand(0.6, 1);
      G.particles.push({ x: z.x + Math.cos(a) * r, y: z.y + Math.sin(a) * r, vx: -Math.cos(a) * r * 1.5 - Math.sin(a) * 80, vy: -Math.sin(a) * r * 1.5 + Math.cos(a) * 80, life: 0.5, max: 0.5, color: elColor('void'), size: 3 });
    }
    if (z.color === 'flare' && Math.random() < 0.4) G.particles.push({ x: z.x + rand(-z.r, z.r) * 0.7, y: z.y + rand(-z.r, z.r) * 0.7, vx: 0, vy: -60, life: 0.6, max: 0.6, color: '#ff9a3c', size: 3 });
  }
  G.zones = G.zones.filter(z => z.t > 0);
}

function updateEffects(dt) {
  const list = G.effects;
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    if (f.kind === 'delayed') { f.t -= dt; if (f.t <= 0 && !f.done) { f.done = true; f.fn(); } continue; }
    f.t -= dt;
  }
  G.effects = G.effects.filter(f => (f.kind === 'delayed' ? !f.done : f.t > 0));
}

function updateAllies(dt) {
  const p = P();
  for (const c of G.allies) {
    c.t -= dt; c.angle += dt * 4;
    if (c.kind === 'spawn') {
      if (!c.target || c.target.hp <= 0) c.target = nearestEnemy(c.x, c.y, 420);
      if (c.target) {
        const d = dist(c, c.target);
        if (d > c.target.r + 6) { c.x += (c.target.x - c.x) / d * 300 * dt; c.y += (c.target.y - c.y) / d * 300 * dt; }
        else {
          c.x = c.target.x + Math.cos(c.angle) * (c.target.r + 4); c.y = c.target.y + Math.sin(c.angle) * (c.target.r + 4);
          c.tick -= dt;
          if (c.tick <= 0) { c.tick = 0.25; const k = has('x_thorn') ? 1.5 : 1; damageEnemy(c.target, 4 * k, 'ally', { st: { weaken: 1 }, silent: true }); healSilent(1 * k); }
        }
      } else { c.x += (p.x + Math.cos(c.angle) * 30 - c.x) * 4 * dt; c.y += (p.y + Math.sin(c.angle) * 30 - c.y) * 4 * dt; }
    } else {
      c.x += (p.x + Math.cos(c.angle * 0.5) * 38 - c.x) * 6 * dt; c.y += (p.y - 26 + Math.sin(c.angle * 0.5) * 14 - c.y) * 6 * dt;
      c.tick -= dt;
      if (c.tick <= 0) {
        const e = nearestEnemy(c.x, c.y, 360);
        if (e) {
          c.tick = 0.35;
          const a = Math.atan2(e.y - c.y, e.x - c.x);
          G.projs.push({ kind: 'ab', owner: 'p', x: c.x, y: c.y, vx: Math.cos(a) * 700, vy: Math.sin(a) * 700, speed: 700, r: 4, life: 1, travel: 0, range: 420,
            src: 'ally', dmg: 18 * c.power, st: Math.random() < 0.35 ? { shock: 1 } : null, el: 'storm', style: 'bolt', hitSet: new Set(), pierce: 0, bounce: 0 });
        }
      }
    }
  }
  G.allies = G.allies.filter(c => c.t > 0);
}

function updatePickups(dt) {
  const p = P();
  for (const o of G.pickups) {
    o.t -= dt;
    const d = dist(o, p) || 1;
    if (d < (o.kind === 'hammer' ? 40 : 130) || o.magnet) { o.x += (p.x - o.x) / d * 420 * dt; o.y += (p.y - o.y) / d * 420 * dt; }
    if (d < p.r + 10) { o.t = 0; collectPickup(o); }
  }
  G.pickups = G.pickups.filter(o => o.t > 0);
}

// ---------------- Room flow / rewards ----------------
function roomCleared() {
  G.roomState = 'cleared';
  G.clearTimer = 1.4;
  G.projs = G.projs.filter(b => b.owner === 'p');
  const bonus = Math.round((20 + 10 * G.sector) * (isBossRoom() ? 3 : 1) * (1 + 0.1 * rank('prospector')));
  G.glimmer += bonus;
  healPlayer(P().maxHp * 0.2);
  G.banner = { text: isBossRoom() ? 'Boss defeated' : 'Encounter complete', sub: `+${bonus} Glint`, t: 1.4 };
  if (isBossRoom()) { save.bestSector = Math.max(save.bestSector, G.sector + 1); writeSave(); }
}

function weightedPick(pool, weightFn) {
  const total = pool.reduce((s, u) => s + weightFn(u), 0);
  let r = Math.random() * total;
  for (const u of pool) { r -= weightFn(u); if (r <= 0) return u; }
  return pool[pool.length - 1];
}

function swapOffers() {
  const p = P(), K = KITS[kitKey()], C = CLASSES[p.cls], out = [];
  for (const id of K.grenades) if (id !== p.grenade.id) out.push({ id: 'sw_g_' + id, cat: 'ability', rarity: 'uncommon', name: GRENADES[id].name, desc: 'Swap your grenade. ' + GRENADES[id].desc, max: 99, apply: q => { q.grenade.id = id; } });
  for (const id of K.melees) if (id !== p.melee.id) out.push({ id: 'sw_m_' + id, cat: 'ability', rarity: 'uncommon', name: MELEES[id].name, desc: 'Swap your melee. ' + MELEES[id].desc, max: 99, apply: q => { q.melee.id = id; } });
  for (const id of K.supers) if (id !== p.sup.id) out.push({ id: 'sw_s_' + id, cat: 'ability', rarity: 'rare', name: SUPERS[id].name, desc: 'Swap your Super. ' + SUPERS[id].desc, max: 99, apply: q => { q.sup.id = id; } });
  for (const id of C.abilities) if (id !== p.clsAb.id) out.push({ id: 'sw_c_' + id, cat: 'ability', rarity: 'uncommon', name: CLASS_ABILITIES[id].name, desc: 'Swap your class ability. ' + CLASS_ABILITIES[id].desc, max: 99, apply: q => { q.clsAb.id = id; } });
  return out;
}

function eligible(u) {
  const p = P();
  if ((G.taken[u.id] || 0) >= (u.max || 1)) return false;
  if (u.kit && u.kit !== kitKey()) return false;
  if (u.el && u.el !== p.el) return false;
  if (u.cat === 'aspect' && aspectCount() >= 2) return false;
  if (u.cat === 'fragment' && fragCount() >= fragSlots()) return false;
  if (u.cat === 'exotic' && exoticId()) return false;
  return true;
}

function buildOffer() {
  let kind = 'normal';
  if (G.sector === 0 && G.room === 0) kind = 'aspect';
  else if (isBossRoom()) kind = exoticId() ? 'aspect' : 'exotic';
  const all = UPGRADES.concat(swapOffers());
  const pool = all.filter(u => eligible(u) && RARITY_WEIGHT[u.rarity] > 0);
  const out = [], used = new Set();
  if (kind !== 'normal') {
    const primary = all.filter(u => u.cat === kind && eligible(u)).sort(() => Math.random() - 0.5);
    for (const u of primary.slice(0, 3)) { out.push(u); used.add(u.id); }
  }
  if (kind === 'normal' && fragCount() < fragSlots() && Math.random() < 0.6) {
    const fr = pool.filter(u => u.cat === 'fragment');
    if (fr.length) { const f = pick(fr); out.push(f); used.add(f.id); }
  }
  while (out.length < 3) {
    const rem = pool.filter(u => !used.has(u.id));
    if (!rem.length) break;
    const u = weightedPick(rem, x => RARITY_WEIGHT[x.rarity] || 2);
    out.push(u); used.add(u.id);
  }
  G.offerKind = kind;
  return out;
}

function showUpgradeChoice() { mode = 'choose'; mouse.down = false; G.offer = buildOffer(); renderChoice(); }
function catLabel(u) { return { aspect: 'Aspect', fragment: 'Fragment', exotic: 'Exotic Armor', ability: 'Ability', perk: 'Weapon Perk', stat: 'Stat' }[u.cat]; }

function renderChoice() {
  const title = { aspect: 'Choose an Aspect', exotic: 'Exotic Cache', normal: 'Choose a reward' }[G.offerKind];
  const nextLabel = isBossRoom() ? (G.sector + 1 >= SECTORS.length ? 'Final reward' : `Next: ${SECTORS[G.sector + 1].name}`) : '';
  const cards = G.offer.map((u, i) => {
    const n = G.taken[u.id] || 0;
    const st = (u.max && u.max > 1 && u.max < 99) ? ` (${n}/${u.max})` : '';
    return `<div class="card r-${u.rarity}" data-i="${i}"><span class="key">${i + 1}</span>
      <div class="cat">${catLabel(u)}</div><div class="name">${u.name}${st}</div><div class="desc">${u.desc}</div></div>`;
  }).join('');
  overlay.innerHTML = `<div class="panel"><h2>${title}</h2>
    <div class="sub">${KITS[kitKey()].name} · Fragments ${fragCount()}/${fragSlots()} · Aspects ${aspectCount()}/2 · <span class="glim">${G.glimmer} Glint</span> ${nextLabel ? '· ' + nextLabel : ''}</div>
    <div class="row">${cards || '<div class="sub">Nothing left to offer. You are fully powered.</div>'}</div>
    <div class="row"><button id="reroll" class="ghost" ${G.rerolls > 0 && cards ? '' : 'disabled'}>Reroll (${G.rerolls})</button>
    ${cards ? '' : '<button id="skip">Continue</button>'}</div></div>`;
  showOverlay();
  overlay.querySelectorAll('.card').forEach(el => el.addEventListener('click', () => chooseUpgrade(+el.dataset.i)));
  const rr = document.getElementById('reroll');
  if (rr) rr.addEventListener('click', () => { if (G.rerolls > 0) { G.rerolls--; G.offer = buildOffer(); renderChoice(); } });
  const sk = document.getElementById('skip');
  if (sk) sk.addEventListener('click', () => advanceRoom());
}

function chooseUpgrade(i) {
  const u = G.offer[i];
  if (!u) return;
  if (u.cat !== 'ability' || UPG_BY_ID[u.id]) G.taken[u.id] = (G.taken[u.id] || 0) + 1;
  if (u.apply) u.apply(P());
  advanceRoom();
}

function advanceRoom() {
  hideOverlay();
  if (isBossRoom()) {
    if (G.sector + 1 >= SECTORS.length) { endRun(true); return; }
    G.sector++; G.room = 0;
    P().hp = P().maxHp;
  } else G.room++;
  mode = 'run';
  startRoom();
}

function endRun(won) {
  mode = 'over';
  mouse.down = false;
  const earned = G.glimmer;
  save.glimmer += earned;
  if (won) save.wins++;
  writeSave();
  const where = won ? 'All sectors cleared' : `Fell in ${SECTORS[G.sector].name}, ${isBossRoom() ? 'boss fight' : 'encounter ' + (G.room + 1)}`;
  overlay.innerHTML = `<div class="panel"><h1>${won ? 'VICTORY' : 'DOWN'}</h1>
    <div class="sub">${CLASSES[P().cls].name} · ${KITS[kitKey()].name} · ${where}</div>
    <div class="stats">Kills: ${G.kills} · Time: ${fmtTime(G.time)}<br>Glint banked: <span class="glim">+${earned}</span> (total ${save.glimmer})</div>
    ${buildList()}<div class="row"><button id="tower">Return to the Spire</button></div></div>`;
  showOverlay();
  document.getElementById('tower').addEventListener('click', showHub);
}

function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; }

function buildList() {
  const p = P();
  const items = takenList().map(u => `<li><b>${u.name}</b>${G.taken[u.id] > 1 ? ' x' + G.taken[u.id] : ''} <span style="opacity:.6">(${catLabel(u)})</span></li>`).join('');
  return `<div class="build"><h2>Build</h2>
    <div>Grenade: <b>${GRENADES[p.grenade.id].name}</b> · Melee: <b>${MELEES[p.melee.id].name}</b> · ${CLASSES[p.cls].clsLabel}: <b>${CLASS_ABILITIES[p.clsAb.id].name}</b> · Super: <b>${SUPERS[p.sup.id].name}</b></div>
    <ul>${items || '<li>No upgrades yet</li>'}</ul></div>`;
}

function openPause() {
  if (mode !== 'run') return;
  mode = 'pause'; mouse.down = false;
  overlay.innerHTML = `<div class="panel"><h1>PAUSED</h1>
    <div class="sub">${SECTORS[G.sector].name} · ${isBossRoom() ? 'Boss' : 'Encounter ' + (G.room + 1)} · <span class="glim">${G.glimmer} Glint</span></div>
    ${buildList()}<div class="controls" style="margin-top:12px">${controlsHtml()}</div>
    <div class="row"><button id="resume">Resume</button><button id="abandon" class="ghost">Abandon run (keep Glint)</button></div></div>`;
  showOverlay();
  document.getElementById('resume').addEventListener('click', closePause);
  document.getElementById('abandon').addEventListener('click', () => { mode = 'run'; endRun(false); });
}
function closePause() { if (mode !== 'pause') return; mode = 'run'; hideOverlay(); }

function controlsHtml() {
  return `<kbd>WASD</kbd> move · <kbd>Mouse</kbd> aim · <kbd>Left click</kbd> shoot · <kbd>R</kbd> reload<br>
  <kbd>Q</kbd> grenade · <kbd>E</kbd> / <kbd>Right click</kbd> melee · <kbd>Shift</kbd> class ability · <kbd>F</kbd> Super · <kbd>Space</kbd> Super move · <kbd>Esc</kbd> pause`;
}

// ---------------- Hub (the Spire) ----------------
function showHub() {
  mode = 'hub';
  G = null;
  const cls = save.cls, el = save.el, K = KITS[`${cls}.${el}`];
  const classCards = Object.keys(CLASSES).map(c => `<div class="class pickable ${c === cls ? 'active' : ''}" data-cls="${c}">
      <img class="spr" src="${spriteDataURL(c + '_' + el)}" alt=""><br><b>${CLASSES[c].name}</b><br><small>${CLASSES[c].role}</small></div>`).join('');
  const elBtns = Object.keys(ELEMENTS).map(e => `<button class="elbtn ${e === el ? 'on' : ''}" data-el="${e}" style="--ec:${ELEMENTS[e].color}">${ELEMENTS[e].name}</button>`).join('');
  const metaHtml = META.map(m => {
    const r = rank(m.id), maxed = r >= m.max, cost = metaCost(m, r);
    return `<div class="m"><div class="t">${m.name}<span class="pips">${'●'.repeat(r)}${'○'.repeat(m.max - r)}</span></div>
      <div class="d">${m.desc}</div><button data-id="${m.id}" ${maxed || save.glimmer < cost ? 'disabled' : ''}>${maxed ? 'Maxed' : `Buy · ${cost} Glint`}</button></div>`;
  }).join('');
  overlay.innerHTML = `<div class="panel">
    <h1>VOID DESCENT</h1>
    <div class="sub">A space-magic roguelite demo · Runs: ${save.runs} · Wins: ${save.wins}</div>
    <div class="classes">${classCards}</div>
    <div class="row">${elBtns}</div>
    <div class="kit" style="--ec:${ELEMENTS[el].color}"><b>${K.name}</b> · ${K.blurb}<br>
      <small>Starts with ${GRENADES[K.grenades[0]].name}, ${MELEES[K.melees[0]].name}, ${CLASS_ABILITIES[CLASSES[cls].abilities[0]].name} and ${SUPERS[K.supers[0]].name}. ${ELEMENTS[el].blurb}</small></div>
    <button id="start">Begin Run</button>
    <div class="codex">${Object.keys(ENEMIES).map(k => `<div><img class="spr sm" src="${spriteDataURL(k, 4)}" alt=""><br>${ENEMIES[k].name}</div>`).join('')}</div>
    <h2 style="margin-top:22px">The Spire · <span class="glim">${save.glimmer} Glint</span></h2>
    <div class="meta">${metaHtml}</div>
    <div class="controls">${controlsHtml()}</div></div>`;
  showOverlay();
  document.getElementById('start').addEventListener('click', startRun);
  overlay.querySelectorAll('.pickable').forEach(b => b.addEventListener('click', () => { save.cls = b.dataset.cls; writeSave(); showHub(); }));
  overlay.querySelectorAll('.elbtn').forEach(b => b.addEventListener('click', () => { save.el = b.dataset.el; writeSave(); showHub(); }));
  overlay.querySelectorAll('.meta button').forEach(b => b.addEventListener('click', () => {
    const m = META.find(x => x.id === b.dataset.id), r = rank(m.id), cost = metaCost(m, r);
    if (r < m.max && save.glimmer >= cost) { save.glimmer -= cost; save.ranks[m.id] = r + 1; writeSave(); showHub(); }
  }));
}
function showOverlay() { overlay.classList.remove('hidden'); }
function hideOverlay() { overlay.classList.add('hidden'); overlay.innerHTML = ''; }

// ---------------- Rendering ----------------
function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#07060d';
  ctx.fillRect(0, 0, W, H);
  if (!G) { drawIdle(); return; }
  const s = sectorData();
  const sx = G.shake > 0 ? rand(-G.shake, G.shake) : 0, sy = G.shake > 0 ? rand(-G.shake, G.shake) : 0;
  ctx.setTransform(1, 0, 0, 1, sx, sy);

  if (!s.pattern) s.pattern = buildFloorPattern(ctx, s.floor, s.grid);
  ctx.fillStyle = s.pattern;
  ctx.fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
  ctx.fillStyle = s.wall;
  ctx.fillRect(ARENA.x - 8, ARENA.y - 8, ARENA.w + 16, 8); ctx.fillRect(ARENA.x - 8, ARENA.y + ARENA.h, ARENA.w + 16, 8);
  ctx.fillRect(ARENA.x - 8, ARENA.y, 8, ARENA.h); ctx.fillRect(ARENA.x + ARENA.w, ARENA.y, 8, ARENA.h);
  for (const o of G.obstacles) drawBlock(o, s);
  for (const z of G.zones) drawZone(z);
  for (const w of G.walls) drawWall(w);
  for (const sp of G.spawns) {
    ctx.strokeStyle = `rgba(255,140,80,${0.4 + 0.4 * Math.sin(G.time * 20)})`; ctx.lineWidth = 2;
    circle(sp.x, sp.y, ENEMIES[sp.type].r + 8 + sp.t * 20);
  }
  for (const o of G.pickups) drawPickup(o);
  for (const e of G.enemies) drawEnemy(e);
  drawPlayer();
  for (const c of G.allies) drawAlly(c);
  for (const b of G.projs) drawProj(b);
  if (P().beam) drawBeam(P().beam);

  ctx.globalCompositeOperation = 'lighter';
  for (const q of G.particles) { ctx.globalAlpha = clamp(q.life / q.max, 0, 1); ctx.fillStyle = q.color; ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size); }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  for (const f of G.effects) {
    if (f.kind === 'ring') {
      const k = 1 - f.t / f.dur;
      ctx.strokeStyle = f.color; ctx.globalAlpha = Math.max(0, 1 - k); ctx.lineWidth = 4 * (1 - k) + 1;
      circle(f.x, f.y, f.r * (0.4 + 0.6 * k)); ctx.globalAlpha = 1;
    } else if (f.kind === 'bolt') drawBolt(f);
    else if (f.kind === 'cone') {
      ctx.globalAlpha = Math.max(0, f.t / f.dur * 0.5); ctx.fillStyle = f.color;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.arc(f.x, f.y, f.range, f.a - f.arc / 2, f.a + f.arc / 2); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
    }
  }
  ctx.textAlign = 'center';
  for (const t of G.texts) {
    ctx.globalAlpha = clamp(t.life / 0.5, 0, 1);
    ctx.font = FONT(t.size);
    ctx.fillStyle = '#000'; ctx.fillText(t.txt, t.x + 1, t.y + 1);
    ctx.fillStyle = t.color; ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawHUD();
}

function circle(x, y, r, fill = false) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); fill ? ctx.fill() : ctx.stroke(); }
function drawBlock(o, s) {
  ctx.fillStyle = '#1a1024'; ctx.fillRect(o.x - 3, o.y - 3, o.w + 6, o.h + 6);
  ctx.fillStyle = s.wall; ctx.fillRect(o.x, o.y, o.w, o.h);
  ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(o.x, o.y, o.w, 8);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(o.x, o.y + o.h - 8, o.w, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let x = o.x + 10; x < o.x + o.w - 6; x += 24) { ctx.fillRect(x, o.y + 14, 4, 4); ctx.fillRect(x, o.y + o.h - 18, 4, 4); }
}
function drawWall(w) {
  ctx.globalAlpha = Math.min(1, w.t / 0.5);
  ctx.fillStyle = '#1a1024'; ctx.fillRect(w.x - 3, w.y - 3, w.w + 6, w.h + 6);
  ctx.fillStyle = elColor(P().el); ctx.fillRect(w.x, w.y, w.w, w.h);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 4; i < Math.max(w.w, w.h) - 4; i += 12) { if (w.w > w.h) ctx.fillRect(w.x + i, w.y + 4, 6, 4); else ctx.fillRect(w.x + 4, w.y + i, 4, 6); }
  ctx.globalAlpha = 1;
}
function zoneRGB(c) { return { void: '160,107,255', flare: '255,154,60', storm: '90,209,255', heal: '124,245,255', empower: '255,215,106' }[c] || '160,107,255'; }
function drawZone(z) {
  const col = zoneRGB(z.color), a = Math.min(1, z.t / 0.5);
  if (z.mine) {
    ctx.fillStyle = '#1a1024'; ctx.fillRect(z.x - 7, z.y - 7, 14, 14);
    ctx.fillStyle = Math.sin(G.time * 10) > 0 ? '#ff9a3c' : '#ffe08a'; ctx.fillRect(z.x - 4, z.y - 4, 8, 8);
    ctx.strokeStyle = `rgba(${col},0.25)`; ctx.lineWidth = 1; circle(z.x, z.y, z.r);
    return;
  }
  if (z.pull && z.color === 'void') {
    const g = ctx.createRadialGradient(z.x, z.y, 0, z.x, z.y, z.r);
    g.addColorStop(0, `rgba(20,0,40,${0.9 * a})`); g.addColorStop(0.6, `rgba(110,50,220,${0.35 * a})`); g.addColorStop(1, 'rgba(110,50,220,0)');
    ctx.fillStyle = g; circle(z.x, z.y, z.r, true);
    ctx.strokeStyle = `rgba(200,160,255,${0.5 * a})`; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(z.x, z.y, z.r * (0.3 + i * 0.25), G.time * (3 + i), G.time * (3 + i) + 2); ctx.stroke(); }
    return;
  }
  if (z.strike) {
    ctx.fillStyle = `rgba(20,40,70,${0.55 * a})`; circle(z.x, z.y - (z.follow ? 30 : 0), z.follow ? 30 : z.r, true);
    ctx.strokeStyle = `rgba(${col},${0.4 * a})`; ctx.lineWidth = 2; circle(z.x, z.y, z.r);
    return;
  }
  ctx.fillStyle = `rgba(${col},${(z.cloak ? 0.28 : z.dome ? 0.12 : 0.14) * a})`; circle(z.x, z.y, z.r, true);
  ctx.strokeStyle = `rgba(${col},${(0.4 + 0.2 * Math.sin(G.time * 6)) * a})`; ctx.lineWidth = z.dome ? 4 : 2; circle(z.x, z.y, z.r);
  if (z.rift || z.well) { ctx.strokeStyle = `rgba(${col},0.25)`; circle(z.x, z.y, z.r * (1 - (z.t % 1))); }
  if (z.tether) for (const e of enemiesNear(z.x, z.y, z.r)) { ctx.strokeStyle = `rgba(${col},0.6)`; ctx.beginPath(); ctx.moveTo(z.x, z.y); ctx.lineTo(e.x, e.y); ctx.stroke(); }
}
function drawBolt(f) {
  ctx.strokeStyle = f.color; ctx.lineWidth = 3; ctx.globalAlpha = Math.max(0, f.t / f.dur);
  ctx.beginPath(); ctx.moveTo(f.x1, f.y1);
  const nx = -(f.y2 - f.y1), ny = f.x2 - f.x1, l = Math.hypot(nx, ny) || 1;
  for (let i = 1; i < 6; i++) {
    const k = i / 6, j = Math.sin(f.seed + i * 12.9) * 14;
    ctx.lineTo(f.x1 + (f.x2 - f.x1) * k + nx / l * j, f.y1 + (f.y2 - f.y1) * k + ny / l * j);
  }
  ctx.lineTo(f.x2, f.y2); ctx.stroke(); ctx.globalAlpha = 1;
}
function drawBeam(b) {
  ctx.strokeStyle = 'rgba(90,209,255,0.45)'; ctx.lineWidth = 34; ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
  ctx.strokeStyle = '#e0f8ff'; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
  drawBolt({ x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, t: 1, dur: 1, color: '#ffffff', seed: G.time * 30 });
}
function drawPickup(o) {
  const ox = Math.round(o.x), oy = Math.round(o.y + Math.sin(G.time * 5 + o.x) * 2);
  if (o.kind === 'hammer') {
    ctx.fillStyle = '#1a1024'; ctx.fillRect(ox - 10, oy - 6, 20, 12);
    ctx.fillStyle = '#ffd27a'; ctx.fillRect(ox - 8, oy - 4, 10, 8); ctx.fillStyle = '#a8461a'; ctx.fillRect(ox + 2, oy - 2, 8, 4);
    return;
  }
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(ox - 9, oy - 9, 18, 18);
  ctx.fillStyle = pickupColor(o.kind); ctx.fillRect(ox - 6, oy - 6, 12, 12);
  ctx.fillStyle = '#fff'; ctx.fillRect(ox - 3, oy - 3, 6, 6);
}
function drawAlly(c) {
  const cx = Math.round(c.x), cy = Math.round(c.y);
  if (c.kind === 'spawn') {
    ctx.fillStyle = '#4b2299'; ctx.fillRect(cx - 7, cy - 7, 14, 14);
    ctx.fillStyle = '#a06bff'; ctx.fillRect(cx - 5, cy - 5, 10, 10);
    ctx.fillStyle = '#fff'; ctx.fillRect(cx - 3, cy - 2, 2, 2); ctx.fillRect(cx + 1, cy - 2, 2, 2);
  } else {
    ctx.fillStyle = '#1c5a8a'; ctx.fillRect(cx - 8, cy - 8, 16, 16);
    ctx.fillStyle = c.power > 1 ? '#ffffff' : '#5ad1ff'; ctx.fillRect(cx - 5, cy - 5, 10, 10);
    ctx.fillStyle = '#1a1024'; ctx.fillRect(cx - 2, cy - 2, 4, 4);
  }
}

function drawEnemy(e) {
  const p = P();
  const rot = Math.atan2(p.y - e.y, p.x - e.x);
  const size = Math.round(e.r * 3.2 / 4) * 4;
  const white = e.flash > 0 || (e.state === 'windup' && Math.sin(G.time * 40) > 0);
  const bob = e.daze > 0 ? 0 : Math.abs(Math.sin(G.time * 10 + e.x * 0.05)) * 3;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(e.x, e.y + size * 0.42, size * 0.3, size * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  drawSprite(ctx, e.type, e.x, e.y - bob, size, Math.cos(rot) < 0, white);
  if (e.d.ai === 'brute' && e.state === 'windup') { ctx.strokeStyle = 'rgba(255,120,60,0.5)'; ctx.lineWidth = 2; circle(e.x, e.y, 120); }
  if (e.state === 'windup' && (e.d.ai === 'charger' || (e.boss && e.phase === 2))) {
    ctx.strokeStyle = 'rgba(255,77,109,0.4)'; ctx.lineWidth = e.r * (e.boss ? 1.6 : 1.2);
    ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(e.dir) * (e.boss ? 380 : 240), e.y + Math.sin(e.dir) * (e.boss ? 380 : 240)); ctx.stroke();
  }
  const top = Math.round(e.y - size / 2 - 8);
  let ix = e.x - 14;
  const icon = c => { ctx.fillStyle = '#1a1024'; ctx.fillRect(ix - 1, top - 13, 8, 8); ctx.fillStyle = c; ctx.fillRect(ix, top - 12, 6, 6); ix += 9; };
  if (e.burn > 0) icon('#ff9a3c');
  if (e.shock > 0) icon('#5ad1ff');
  if (e.daze > 0) icon('#ffffff');
  if (e.weaken > 0) icon('#a06bff');
  if (e.volatile > 0) { ctx.strokeStyle = `rgba(197,139,255,${0.6 + 0.4 * Math.sin(G.time * 14)})`; ctx.lineWidth = 3; circle(e.x, e.y, e.r + 6); }
  if (e.burn > 0) { ctx.fillStyle = '#ffb14a'; ctx.font = FONT(14); ctx.textAlign = 'center'; ctx.fillText(Math.floor(e.burn), e.x + 22, top - 5); }
  if (!e.boss && e.hp < e.maxHp) {
    const w = Math.round(e.r * 2.2);
    ctx.fillStyle = '#1a1024'; ctx.fillRect(Math.round(e.x - w / 2) - 2, top - 2, w + 4, 8);
    ctx.fillStyle = '#ff6a4a'; ctx.fillRect(Math.round(e.x - w / 2), top, Math.round(w * (e.hp / e.maxHp)), 4);
  }
}

function drawPlayer() {
  const p = P();
  const col = elColor(p.el), light = elLight(p.el);
  if (p.b.feast > 0 || p.mode || p.b.blazing > 0 || p.b.surge > 0) {
    const g = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 36);
    g.addColorStop(0, `rgba(${zoneRGB(p.el)},0.45)`); g.addColorStop(1, `rgba(${zoneRGB(p.el)},0)`);
    ctx.fillStyle = g; circle(p.x, p.y, 36, true);
  }
  const charge = p.gCharge > 0 ? Math.min(1, p.gCharge / 0.45) : p.meleeCharge > 0 ? Math.min(1, p.meleeCharge) : 0;
  if (charge > 0) { ctx.strokeStyle = charge >= 1 ? light : col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, 26, -Math.PI / 2, -Math.PI / 2 + charge * Math.PI * 2); ctx.stroke(); }
  const moving = keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD || keys.ArrowUp || keys.ArrowDown || keys.ArrowLeft || keys.ArrowRight;
  const bob = (moving ? Math.abs(Math.sin(G.time * 14)) * 4 : Math.sin(G.time * 3) * 1.5) + (p.lift || 0);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 20, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
  if (p.b.cloak > 0) ctx.globalAlpha = 0.35 + 0.1 * Math.sin(G.time * 12);
  drawSprite(ctx, p.cls + '_' + p.el, p.x, p.y - 4 - bob, 48, Math.cos(p.aim) < 0, p.hurtFlash > 0 || (p.mode && Math.sin(G.time * 20) > 0.7));
  const hx = Math.round(p.x + Math.cos(p.aim) * 26), hy = Math.round(p.y - 2 - bob + Math.sin(p.aim) * 26);
  ctx.fillStyle = col; ctx.fillRect(hx - 4, hy - 4, 8, 8);
  ctx.fillStyle = light; ctx.fillRect(hx - 2, hy - 2, 4, 4);
  ctx.globalAlpha = 1;
  if (p.overshield > 0) { ctx.strokeStyle = 'rgba(214,184,255,0.9)'; ctx.lineWidth = 3; circle(p.x, p.y - 4, 28); }
  else if (p.shield > 0) { ctx.strokeStyle = `rgba(124,200,255,${0.1 + 0.25 * p.shield / p.maxShield})`; ctx.lineWidth = 2; circle(p.x, p.y - 4, 27); }
  if (p.b.bulldoze > 0 || (p.mode && p.mode.block)) { ctx.strokeStyle = light; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(p.x, p.y, 40, p.aim - 1, p.aim + 1); ctx.stroke(); }
  if (p.gCharge > 0 || keys.KeyQ) {
    const rr = aimDist(360);
    ctx.strokeStyle = `rgba(${zoneRGB(p.el)},0.5)`; ctx.lineWidth = 1.5;
    circle(p.x + Math.cos(p.aim) * rr, p.y + Math.sin(p.aim) * rr, 20);
  }
}

function drawProj(b) {
  const col = elColor(b.el || P().el), light = elLight(b.el || P().el);
  const x = Math.round(b.x), y = Math.round(b.y);
  switch (b.kind) {
    case 'bullet':
      ctx.strokeStyle = b.st ? light : '#fff6d0'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.015, b.y - b.vy * 0.015); ctx.stroke();
      break;
    case 'ebullet': {
      const r = Math.round(b.r);
      ctx.fillStyle = '#ff8a4a'; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = '#ffe0c0'; ctx.fillRect(x - r / 2, y - r / 2, r, r);
      break;
    }
    case 'grenade':
      ctx.fillStyle = '#1a1024'; ctx.fillRect(x - 9, y - 9, 18, 18);
      ctx.fillStyle = col; ctx.fillRect(x - 7, y - 7, 14, 14);
      ctx.fillStyle = light; ctx.fillRect(x - 3, y - 3, 6, 6);
      break;
    case 'nova': {
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 2);
      g.addColorStop(0, '#120020'); g.addColorStop(0.5, elColor('void')); g.addColorStop(1, 'rgba(160,107,255,0)');
      ctx.fillStyle = g; circle(b.x, b.y, b.r * 2, true);
      break;
    }
    case 'ab': {
      const s = b.r, a = Math.atan2(b.vy, b.vx);
      ctx.save(); ctx.translate(x, y);
      if (b.style === 'knife' || b.style === 'sword' || b.style === 'bolt') {
        ctx.rotate(a);
        const L = b.style === 'sword' ? s * 4 : b.style === 'bolt' ? s * 3 : s * 2.4;
        ctx.fillStyle = '#1a1024'; ctx.fillRect(-L - 2, -s / 2 - 2, L * 2 + 4, s + 4);
        ctx.fillStyle = col; ctx.fillRect(-L, -s / 2, L * 2, s);
        ctx.fillStyle = light; ctx.fillRect(0, -s / 4, L, s / 2);
      } else if (b.style === 'hammer' || b.style === 'axe' || b.style === 'shield') {
        ctx.rotate(G.time * 18);
        ctx.fillStyle = '#1a1024'; ctx.fillRect(-s - 4, -s - 4, s * 2 + 8, s * 2 + 8);
        ctx.fillStyle = col; ctx.fillRect(-s - 2, -s - 2, s * 2 + 4, s * 2 + 4);
        ctx.fillStyle = light; ctx.fillRect(-s / 2, -s / 2, s, s);
      } else if (b.style === 'wave') {
        ctx.rotate(a);
        ctx.fillStyle = 'rgba(255,154,60,0.6)'; ctx.fillRect(-6, -s * 2, 12, s * 4);
        ctx.fillStyle = '#ffe08a'; ctx.fillRect(-2, -s * 2, 4, s * 4);
      } else if (b.style === 'keg') {
        ctx.fillStyle = '#1a1024'; ctx.fillRect(-12, -12, 24, 24); ctx.fillStyle = '#a8461a'; ctx.fillRect(-10, -10, 20, 20); ctx.fillStyle = '#ffd27a'; ctx.fillRect(-10, -2, 20, 4);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(-s - 2, -s - 2, s * 2 + 4, s * 2 + 4);
        ctx.fillStyle = col; ctx.fillRect(-s, -s, s * 2, s * 2);
        ctx.fillStyle = light; ctx.fillRect(-s / 2, -s / 2, s, s);
      }
      ctx.restore();
      break;
    }
  }
}

function drawHUD() {
  const p = P();
  const bx = 24, by = H - 64, bw = 300;
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(bx - 6, by - 26, bw + 12, 60);
  ctx.fillStyle = '#2a2240'; ctx.fillRect(bx, by, bw, 8);
  ctx.fillStyle = '#7cc8ff'; ctx.fillRect(bx, by, bw * (p.shield / p.maxShield), 8);
  if (p.overshield > 0) { ctx.fillStyle = '#d6b8ff'; ctx.fillRect(bx, by - 6, bw * Math.min(1, p.overshield / 90), 4); }
  ctx.fillStyle = '#2a2240'; ctx.fillRect(bx, by + 12, bw, 14);
  ctx.fillStyle = p.hp / p.maxHp < 0.3 ? '#ff5a5a' : '#e9e4ff'; ctx.fillRect(bx, by + 12, bw * (p.hp / p.maxHp), 14);
  ctx.fillStyle = '#1a1024'; ctx.font = FONT(17); ctx.textAlign = 'left';
  ctx.fillText(`${Math.ceil(p.hp)} / ${p.maxHp}`, bx + 6, by + 24);
  ctx.fillStyle = elLight(p.el);
  ctx.fillText(`${CLASSES[p.cls].name} · ${KITS[kitKey()].name} · Power ${Math.round(power() * 100)}`, bx, by - 10);

  ctx.textAlign = 'right'; ctx.font = FONT(32); ctx.fillStyle = '#fff';
  ctx.fillText(p.mode ? (p.mode.limited ? `${p.mode.shots} left` : `${Math.ceil(p.mode.t)}s`) : p.reload > 0 ? 'RELOADING' : `${p.mag}/${p.magMax}`, W - 28, H - 28);
  ctx.font = FONT(17); ctx.fillStyle = '#b9b0dd';
  ctx.fillText(p.mode ? SUPERS[p.mode.id].name : p.wpn.name + (p.voltShots > 0 ? ` · shock x${p.voltShots}` : ''), W - 28, H - 56);

  const abil = [
    { key: 'Q', name: GRENADES[p.grenade.id].name, ab: p.grenade },
    { key: 'E', name: MELEES[p.melee.id].name, ab: p.melee },
    { key: 'Shift', name: CLASS_ABILITIES[p.clsAb.id].name, ab: p.clsAb },
  ];
  let ax = W / 2 - 190;
  for (const a of abil) { drawAbility(ax, H - 46, a); ax += 105; }
  const sx = W / 2 + 135, sy = H - 46, ready = p.sup.energy >= 100;
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = ready ? elLight(p.el) : elColor(p.el); ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(sx, sy, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (p.sup.energy / 100)); ctx.stroke();
  if (ready) { ctx.strokeStyle = `rgba(255,255,255,${0.3 + 0.3 * Math.sin(G.time * 8)})`; ctx.lineWidth = 2; circle(sx, sy, 34); }
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = FONT(20);
  ctx.fillText(ready ? 'F' : Math.floor(p.sup.energy) + '%', sx, sy + 6);
  ctx.font = FONT(15); ctx.fillStyle = '#b9b0dd'; ctx.fillText(SUPERS[p.sup.id].name, sx, sy - 37);

  const buffs = [];
  const names = { feast: 'Feast', blazing: 'Blazing', mending: 'Mending', surge: 'Surge', cloak: 'Invisible', volRounds: 'Volatile Rounds', sunfire: 'Sunfire',
    lift: 'Thermal Lift', crown: 'Storm Crown', sinner: "Sinner's Crown", heart: 'Heartlight', knockout: 'Knockout', bulldoze: 'Bulldozer' };
  for (const k in names) if (p.b[k] > 0) buffs.push([names[k], p.b[k]]);
  if (p.overshield > 0) buffs.push(['Overshield', p.osTime]);
  const stNames = { combo: 'Combo', ready: 'Ready', roar: 'Roar', worm: 'Wormscale', frenzy: 'Frenzy' };
  for (const k in p.st) if (p.st[k].t > 0) buffs.push([`${stNames[k] || k} x${p.st[k].n}`, p.st[k].t]);
  if (p.empowered) buffs.push(['Empowered', 0]);
  if (p.onSunspot) buffs.push(['Sunspot', 0]);
  if (has('a_keg')) buffs.push([p.keg >= 5 ? 'Keg READY (Q)' : `Keg ${p.keg}/5`, 0]);
  if (has('a_flicker')) buffs.push([`Blink x${p.blinkCharges} (Space)`, 0]);
  ctx.textAlign = 'left'; ctx.font = FONT(18);
  buffs.forEach((b, i) => {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(24, H - 130 - i * 22, 190, 19);
    ctx.fillStyle = elLight(p.el); ctx.fillText(b[0] + (b[1] > 0 ? ` ${b[1].toFixed(1)}s` : ''), 30, H - 115 - i * 22);
  });

  ctx.textAlign = 'left'; ctx.font = FONT(20); ctx.fillStyle = '#d9c8ff';
  const roomTxt = isBossRoom() ? 'Boss' : `Encounter ${G.room + 1}/${ROOMS_PER_SECTOR} · Wave ${Math.max(1, G.wave)}/${G.waves.length}`;
  ctx.fillText(`Sector ${G.sector + 1}: ${sectorData().name} · ${roomTxt}`, 40, 22);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffd76a'; ctx.fillText(`${G.glimmer} Glint`, W - 40, 22);

  const boss = G.enemies.find(e => e.boss);
  if (boss) {
    const w = 560, x = W / 2 - w / 2, y = 50;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 4, y - 20, w + 8, 34);
    ctx.fillStyle = '#3a1a1a'; ctx.fillRect(x, y, w, 10);
    ctx.fillStyle = '#ff7a3d'; ctx.fillRect(x, y, w * (boss.hp / boss.maxHp), 10);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffd0b0'; ctx.font = FONT(19);
    ctx.fillText(boss.d.name.toUpperCase(), W / 2, y - 6);
  }
  if (G.banner) {
    ctx.globalAlpha = clamp(G.banner.t, 0, 1); ctx.textAlign = 'center';
    ctx.font = PIXFONT(24);
    ctx.fillStyle = '#1a1024'; ctx.fillText(G.banner.text, W / 2 + 3, H / 2 - 117);
    ctx.fillStyle = '#e9dcff'; ctx.fillText(G.banner.text, W / 2, H / 2 - 120);
    ctx.font = FONT(23); ctx.fillStyle = '#b9a6ef'; ctx.fillText(G.banner.sub, W / 2, H / 2 - 86);
    ctx.globalAlpha = 1;
  }
  if (G.tip > 0 && G.sector === 0 && G.room === 0) {
    ctx.globalAlpha = clamp(G.tip, 0, 1); ctx.textAlign = 'center'; ctx.font = FONT(20); ctx.fillStyle = '#cfc6ee';
    ctx.fillText('WASD move · Click shoot · Q grenade · E melee · Shift class ability · F super · Esc pause', W / 2, H - 100);
    ctx.globalAlpha = 1;
  }
}

function drawAbility(x, y, a) {
  const { ab } = a, ready = ab.charges > 0;
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(x, y, 24, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = ready ? elLight(P().el) : '#4b3d7a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(x, y, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (ready && ab.charges >= ab.max ? 1 : ab.prog)); ctx.stroke();
  ctx.fillStyle = ready ? '#fff' : '#8a84a3'; ctx.textAlign = 'center'; ctx.font = FONT(19);
  ctx.fillText(a.key, x, y + 6);
  if (ab.max > 1) { ctx.font = FONT(16); ctx.fillStyle = elLight(P().el); ctx.fillText(`x${ab.charges}`, x + 20, y - 16); }
  ctx.font = FONT(15); ctx.fillStyle = '#b9b0dd'; ctx.fillText(a.name, x, y - 30);
}

function drawIdle() {
  const t = performance.now() / 1000;
  for (let i = 0; i < 6; i++) {
    const g = ctx.createRadialGradient(W / 2 + Math.cos(t * 0.3 + i) * 300, H / 2 + Math.sin(t * 0.4 + i * 2) * 180, 0, W / 2, H / 2, 500);
    g.addColorStop(0, 'rgba(110,50,220,0.08)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}

// ---------------- Main loop ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  if (mode === 'run' && G) { try { update(dt); } catch (err) { console.error(err); } }
  try { draw(); } catch (err) { console.error(err); }
  requestAnimationFrame(frame);
}
showHub();
requestAnimationFrame(frame);

window.__game = { get G() { return G; }, get mode() { return mode; }, startRun, chooseUpgrade, save: () => save };
