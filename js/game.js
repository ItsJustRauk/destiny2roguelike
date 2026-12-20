'use strict';
// ============================================================
// Void Descent: top-down Guardian roguelite (Void Warlock prototype)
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
const VOID = '#a06bff', VOID_LIGHT = '#d4b8ff', VOID_DARK = '#4b2299';

// ---------------- Save ----------------
const SAVE_KEY = 'voidDescent.save.v1';
function loadSave() {
  const def = { glimmer: 0, ranks: {}, runs: 0, wins: 0, bestSector: 0 };
  try { return Object.assign(def, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); }
  catch (e) { return def; }
}
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
let save = loadSave();
const rank = id => save.ranks[id] || 0;

// ---------------- Input ----------------
const keys = {};
const mouse = { x: W / 2, y: H / 2, down: false };
let mode = 'hub'; // hub | run | choose | pause | over
let G = null;

function toCanvas(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}
window.addEventListener('mousemove', e => { const c = toCanvas(e); mouse.x = c.x; mouse.y = c.y; });
canvas.addEventListener('mousedown', e => {
  if (mode !== 'run') return;
  if (e.button === 0) { mouse.down = true; if (G.p.inSuper > 0 && G.p.sup.type === 'novawarp') warpBurst(); }
  if (e.button === 2) { if (G.p.inSuper > 0 && G.p.sup.type === 'novawarp') warpBlink(); else castMelee(); }
});
window.addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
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
  const p = G.p;
  if (e.code === 'KeyQ') {
    if (has('chaos') && p.grenade.charges > 0) p.chargingG = 0.0001; else throwGrenade(false);
  }
  if (e.code === 'KeyE') { if (p.inSuper > 0 && p.sup.type === 'novawarp') warpBlink(); else castMelee(); }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') castRift();
  if (e.code === 'KeyF') castSuper();
  if (e.code === 'Space' && p.inSuper > 0 && p.sup.type === 'novawarp') warpBlink();
  if (e.code === 'KeyR' && p.mag < p.magMax && p.reload <= 0) p.reload = p.reloadTime;
});
window.addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'KeyQ' && mode === 'run' && G.p.chargingG > 0) {
    const charged = G.p.chargingG >= 0.45;
    G.p.chargingG = 0;
    throwGrenade(charged);
  }
});

// ---------------- Run setup ----------------
function has(id) { return G && (G.taken[id] || 0) > 0; }
function aspectCount() { return UPGRADES.filter(u => u.cat === 'aspect' && has(u.id)).length; }
function fragCount() { return UPGRADES.filter(u => u.cat === 'fragment' && has(u.id)).length; }
function fragSlots() { return 2 + aspectCount(); }
function exoticId() { const u = UPGRADES.find(u => u.cat === 'exotic' && has(u.id)); return u ? u.id : null; }

function makeAbility(max) { return { charges: max, max, prog: 0, cdMult: 1 }; }
function makePlayer() {
  const maxHp = 100 + 10 * rank('vitality');
  const p = {
    x: W / 2, y: H / 2, r: 14, aim: 0,
    hp: maxHp, maxHp,
    maxShield: 50 + 10 * rank('resil'), shield: 0, shieldDelay: 0, shieldDelayMax: 3.2,
    overshield: 0, osTime: 0,
    speed: 235, wpnMult: 1 + 0.06 * rank('weapons'),
    fireRate: 0.17, fireCd: 0, mag: 14, magMax: 14, reload: 0, reloadTime: 1.25,
    grenade: Object.assign(makeAbility(1), { type: 'vortex' }),
    melee: makeAbility(1), meleeRadius: 65,
    rift: Object.assign(makeAbility(1), { type: 'healing' }),
    sup: { type: 'cataclysm', energy: Math.min(100, 12 * rank('intellect')) }, supRegen: 1,
    devour: 0, volRounds: 0, rampage: 0, rampageT: 0, nezarec: 0, invuln: 0,
    chargingG: 0, inSuper: 0, warpCd: 0, blinkCd: 0, empowered: false, hurtFlash: 0, revived: false,
  };
  p.shield = p.maxShield;
  p.grenade.cdMult = 1 - 0.06 * rank('discipline');
  p.melee.cdMult = 1 - 0.06 * rank('strength');
  return p;
}

function startRun() {
  G = {
    p: makePlayer(), enemies: [], projs: [], effects: [], particles: [], texts: [], orbs: [], children: [], spawns: [],
    obstacles: [], sector: 0, room: 0, waves: [], wave: 0, waveDelay: 0, glimmer: 0, kills: 0, time: 0, shake: 0,
    taken: {}, rerolls: rank('reroll'), roomState: 'fight', clearTimer: 0, offer: [], offerKind: 'normal',
    banner: null, tip: 6,
  };
  save.runs++; writeSave();
  mode = 'run';
  hideOverlay();
  startRoom();
}

function power() { return 1 + 0.15 * G.sector; }
function sectorData() { return SECTORS[G.sector]; }
function isBossRoom() { return G.room >= ROOMS_PER_SECTOR; }

function startRoom() {
  const p = G.p;
  G.enemies = []; G.projs = []; G.effects = []; G.orbs = []; G.spawns = []; G.children = [];
  p.x = W / 2; p.y = H / 2;
  // obstacles
  G.obstacles = [];
  const n = isBossRoom() ? 2 : randi(3, 6);
  let guard = 0;
  while (G.obstacles.length < n && guard++ < 200) {
    const w = randi(50, 150), h = randi(40, 120);
    const o = { x: randi(ARENA.x + 60, ARENA.x + ARENA.w - w - 60), y: randi(ARENA.y + 60, ARENA.y + ARENA.h - h - 60), w, h };
    const cx = o.x + w / 2, cy = o.y + h / 2;
    if (Math.hypot(cx - W / 2, cy - H / 2) < 200) continue;
    if (G.obstacles.some(q => o.x < q.x + q.w + 60 && o.x + o.w + 60 > q.x && o.y < q.y + q.h + 60 && o.y + o.h + 60 > q.y)) continue;
    G.obstacles.push(o);
  }
  // waves
  G.waves = [];
  if (isBossRoom()) {
    G.waves.push([SECTOR_BOSS[G.sector]]);
    G.banner = { text: ENEMIES[SECTOR_BOSS[G.sector]].name, sub: 'Boss', t: 3 };
  } else {
    const numWaves = 2 + (G.room >= 1 ? 1 : 0);
    for (let w = 0; w < numWaves; w++) {
      let budget = 6 + G.sector * 4 + G.room * 2 + w * 2;
      const list = [];
      const pool = SECTOR_POOL[G.sector];
      let tries = 0;
      while (budget > 0.9 && tries++ < 50) {
        const t = pick(pool);
        if (ENEMIES[t].cost <= budget + 0.5) { list.push(t); budget -= ENEMIES[t].cost; }
      }
      G.waves.push(list);
    }
    G.banner = { text: `${sectorData().name}`, sub: `Sector ${G.sector + 1} · Encounter ${G.room + 1}/${ROOMS_PER_SECTOR}`, t: 2.5 };
  }
  G.wave = 0;
  G.waveDelay = 1.2;
  G.roomState = 'fight';
}

function spawnWave(list) {
  for (const type of list) {
    let pos = null;
    for (let i = 0; i < 40; i++) {
      const c = { x: rand(ARENA.x + 40, ARENA.x + ARENA.w - 40), y: rand(ARENA.y + 40, ARENA.y + ARENA.h - 40) };
      if (dist(c, G.p) < 260) continue;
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
    volatile: 0, weaken: 0, strafe: Math.random() < 0.5 ? 1 : -1, phase: 0, phaseT: 3, hitThisDash: false, boss: !!d.boss,
  };
}

// ---------------- Collision helpers ----------------
function collideCircle(c) {
  c.x = clamp(c.x, ARENA.x + c.r, ARENA.x + ARENA.w - c.r);
  c.y = clamp(c.y, ARENA.y + c.r, ARENA.y + ARENA.h - c.r);
  for (const o of G.obstacles) {
    const nx = clamp(c.x, o.x, o.x + o.w), ny = clamp(c.y, o.y, o.y + o.h);
    let dx = c.x - nx, dy = c.y - ny;
    const d2 = dx * dx + dy * dy;
    if (d2 < c.r * c.r) {
      if (d2 === 0) { // center inside rect: push out along smallest axis
        const l = c.x - o.x, r = o.x + o.w - c.x, t = c.y - o.y, b = o.y + o.h - c.y;
        const m = Math.min(l, r, t, b);
        if (m === l) c.x = o.x - c.r; else if (m === r) c.x = o.x + o.w + c.r; else if (m === t) c.y = o.y - c.r; else c.y = o.y + o.h + c.r;
      } else {
        const d = Math.sqrt(d2);
        c.x = nx + dx / d * c.r; c.y = ny + dy / d * c.r;
      }
    }
  }
}
function pointBlocked(x, y) {
  if (x < ARENA.x || x > ARENA.x + ARENA.w || y < ARENA.y || y > ARENA.y + ARENA.h) return true;
  return G.obstacles.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h);
}
function nearestEnemy(x, y, maxD = 1e9, exclude = null) {
  let best = null, bd = maxD;
  for (const e of G.enemies) {
    if (e === exclude || e.hp <= 0) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

// ---------------- Effects / juice ----------------
function burst(x, y, color, n = 12, spd = 200, life = 0.5, size = 3) {
  if (G.particles.length > 900) n = Math.min(n, 3);
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(spd * 0.3, spd);
    G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(life * 0.5, life), max: life, color, size: rand(size * 0.6, size * 1.4) });
  }
}
function ring(x, y, r, color = VOID, dur = 0.35) { G.effects.push({ kind: 'ring', x, y, r, t: dur, dur, color }); }
function floatText(x, y, txt, color = '#fff', size = 14) {
  if (G.texts.length > 80) G.texts.shift();
  G.texts.push({ x: x + rand(-8, 8), y, txt, color, size, life: 0.8 });
}
function addShake(v) { G.shake = Math.min(14, G.shake + v); }

// ---------------- Damage ----------------
const ABILITY_SRC = new Set(['grenade', 'melee', 'super', 'class', 'child', 'fragment', 'volatile']);

function damageEnemy(e, amt, src, opts = {}) {
  if (e.hp <= 0) return;
  const p = G.p;
  let dmg = amt * power();
  if (p.empowered) dmg *= 1.25;
  if (e.weaken > 0) dmg *= 1.15;
  e.hp -= dmg;
  e.flash = 0.08;
  if (opts.weaken) e.weaken = Math.max(e.weaken, opts.weaken);
  if (opts.volatile) e.volatile = Math.max(e.volatile, opts.volatile);
  if (opts.kb) {
    const a = Math.atan2(e.y - opts.kb.y, e.x - opts.kb.x);
    const f = e.boss ? opts.kb.f * 0.15 : opts.kb.f;
    e.kx += Math.cos(a) * f; e.ky += Math.sin(a) * f;
  }
  if (!opts.silent) floatText(e.x, e.y - e.r, Math.round(dmg), src === 'weapon' ? '#fff' : VOID_LIGHT, src === 'weapon' ? 13 : 15);
  // super energy from damage
  if (p.inSuper <= 0) p.sup.energy = Math.min(100, p.sup.energy + dmg * (src === 'weapon' ? 0.035 : 0.012) * p.supRegen);
  // Contraverse Hold: grenade damage refunds grenade energy
  if (src === 'grenade' && has('contraverse')) addAbilityProg(p.grenade, dmg * 0.0007);
  // Volatile detonation
  if (e.volatile > 0 && src !== 'volatile' && !opts.volatile) {
    e.volatile = 0;
    const ex = e.x, ey = e.y;
    G.effects.push({ kind: 'delayed', t: 0.05, fn: () => explode(ex, ey, 80, 40, 'volatile', { color: '#c58bff' }) });
  }
  if (e.hp <= 0) killEnemy(e, src);
}

function explode(x, y, radius, dmg, src, opts = {}) {
  ring(x, y, radius, opts.color || VOID);
  burst(x, y, opts.color || VOID, Math.min(30, radius / 3), radius * 3, 0.45, 3.5);
  addShake(radius / 30);
  let hits = 0;
  for (const e of G.enemies.slice()) {
    if (e.hp <= 0) continue;
    if (Math.hypot(e.x - x, e.y - y) < radius + e.r) {
      damageEnemy(e, dmg, src, { weaken: opts.weaken, volatile: opts.volatile, kb: opts.kb ? { x, y, f: opts.kb } : null });
      hits++;
    }
  }
  return hits;
}

function killEnemy(e, src) {
  const p = G.p;
  e.hp = 0;
  G.kills++;
  const glim = Math.round(e.d.glim * (1 + 0.1 * rank('prospector')) * (1 + 0.25 * G.sector));
  G.glimmer += glim;
  burst(e.x, e.y, e.d.color, e.boss ? 60 : 16, e.boss ? 400 : 220, 0.6, 3.5);
  if (e.boss) { addShake(14); ring(e.x, e.y, 200, '#ffd76a', 0.8); }
  floatText(e.x, e.y - 18, `+${glim}`, '#ffd76a', 12);

  const isAbility = ABILITY_SRC.has(src);
  // Orbs of Power
  if ((isAbility && Math.random() < 0.55) || e.boss) {
    const n = e.boss ? 5 : 1;
    for (let i = 0; i < n; i++) G.orbs.push({ x: e.x + rand(-20, 20), y: e.y + rand(-20, 20), t: 12 });
  }
  p.sup.energy = Math.min(100, p.sup.energy + 1.2 * p.supRegen);

  // Devour
  if (p.devour > 0) {
    healPlayer(25);
    p.devour = Math.max(p.devour, devourDur() * 0.6);
    if (has('feed')) addAbilityProg(p.grenade, 0.15);
  }
  if (src === 'grenade' && has('feed')) grantDevour();
  if (src === 'grenade' && has('instability')) { p.volRounds = 10 * persistMult(); }
  if (src === 'melee') {
    if (has('leeching')) { healPlayer(30); grantDevour(); }
    if (has('exchange')) addAbilityProg(p.grenade, 0.4);
  }
  if (isAbility && src !== 'fragment' && src !== 'volatile' && has('expulsion')) {
    const ex = e.x, ey = e.y;
    G.effects.push({ kind: 'delayed', t: 0.08, fn: () => explode(ex, ey, 70, 35, 'fragment') });
  }
  if (has('vigilance') && p.shield <= 0) grantOvershield(40);
  if (has('reprisal') && p.overshield > 0) p.sup.energy = Math.min(100, p.sup.energy + 6);
  if (has('nezarec')) p.nezarec = 5;
  if (src === 'super' && has('skull')) p.sup.energy = Math.min(100, p.sup.energy + 4);

  if (src === 'weapon') {
    if (has('p_destab')) {
      for (const o of G.enemies) if (o !== e && o.hp > 0 && dist(o, e) < 110) o.volatile = 8;
      ring(e.x, e.y, 110, '#c58bff', 0.3);
    }
    if (has('p_repulsor') && (e.weaken > 0 || e.volatile > 0 || e.wasDebuffed)) grantOvershield(25);
    if (has('p_rampage')) { p.rampage = Math.min(3, p.rampage + 1); p.rampageT = 4; }
  }
  // Burster blows up on death and hurts other enemies
  if (e.d.ai === 'burster') {
    const ex = e.x, ey = e.y;
    G.effects.push({ kind: 'delayed', t: 0.05, fn: () => explode(ex, ey, 70, 30, 'fragment', { color: '#7dff6a' }) });
  }
}

function persistMult() { return has('persistence') ? 1.5 : 1; }
function devourDur() { return 7 * persistMult(); }
function grantDevour() {
  const p = G.p;
  if (p.devour <= 0) floatText(p.x, p.y - 30, 'DEVOUR', VOID_LIGHT, 16);
  p.devour = devourDur();
}
function grantOvershield(amt) {
  const p = G.p;
  p.overshield = Math.min(80, Math.max(p.overshield, amt));
  p.osTime = 8 * persistMult();
}
function healPlayer(amt) {
  const p = G.p;
  const before = p.hp;
  p.hp = Math.min(p.maxHp, p.hp + amt);
  if (p.hp - before >= 1) floatText(p.x, p.y - 24, `+${Math.round(p.hp - before)}`, '#6fe39b', 12);
}

function damagePlayer(amt, srcX, srcY) {
  const p = G.p;
  if (p.invuln > 0 || mode !== 'run') return;
  let dr = 0;
  if (p.inSuper > 0) dr = Math.max(dr, p.sup.type === 'novawarp' ? 0.4 : 0.2);
  if (p.inSuper > 0 && has('skull')) dr = Math.max(dr, 0.5);
  if (p.chargingG > 0 && has('contraverse')) dr = Math.max(dr, 0.25);
  if (p.devour > 0) dr = Math.max(dr, 0.1);
  amt *= 1 - dr;
  if (p.overshield > 0) { const a = Math.min(p.overshield, amt); p.overshield -= a; amt -= a; }
  if (p.shield > 0) { const a = Math.min(p.shield, amt); p.shield -= a; amt -= a; }
  p.hp -= amt;
  p.shieldDelay = p.shieldDelayMax;
  p.hurtFlash = 0.25;
  p.invuln = 0.12;
  addShake(4);
  burst(p.x, p.y, '#ff6a6a', 6, 160, 0.3, 2.5);
  if (p.hp <= 0) {
    if (rank('ghost') > 0 && !p.revived) {
      p.revived = true; p.hp = p.maxHp * 0.5; p.shield = p.maxShield; p.invuln = 2;
      G.banner = { text: 'Ghost revived you', sub: 'Eyes up, Guardian', t: 2 };
      explode(p.x, p.y, 160, 60, 'fragment', { kb: 300 });
    } else {
      p.hp = 0; endRun(false);
    }
  }
}

function addAbilityProg(ab, amt) {
  if (ab.charges >= ab.max) return;
  ab.prog += amt;
  while (ab.prog >= 1 && ab.charges < ab.max) { ab.prog -= 1; ab.charges++; }
  if (ab.charges >= ab.max) ab.prog = 0;
}

// ---------------- Abilities ----------------
function aimAngle() { const p = G.p; return Math.atan2(mouse.y - p.y, mouse.x - p.x); }

function fireWeapon() {
  const p = G.p;
  if (p.fireCd > 0 || p.reload > 0) return;
  if (p.mag <= 0) { p.reload = p.reloadTime; return; }
  p.mag--;
  p.fireCd = p.fireRate;
  const a = aimAngle() + rand(-0.03, 0.03);
  const sp = 900;
  G.projs.push({ kind: 'bullet', owner: 'p', x: p.x + Math.cos(a) * 18, y: p.y + Math.sin(a) * 18, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3, life: 0.8,
    dmg: 22 * p.wpnMult * (1 + 0.12 * p.rampage), volatileRounds: p.volRounds > 0 });
  if (p.mag <= 0) p.reload = p.reloadTime;
}

function throwGrenade(charged) {
  const p = G.p;
  if (p.grenade.charges < 1) return;
  p.grenade.charges--;
  const a = aimAngle();
  const range = Math.min(360, Math.hypot(mouse.x - p.x, mouse.y - p.y));
  G.projs.push({ kind: 'grenade', owner: 'p', x: p.x, y: p.y, vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, r: 7, life: 2,
    travel: 0, range: Math.max(60, range), gtype: p.grenade.type, charged });
}

function detonateGrenade(g) {
  const m = g.charged ? 1.6 : 1;
  const weaken = has('undermining') ? 6 : 0;
  const x = g.x, y = g.y;
  switch (g.gtype) {
    case 'vortex':
      explode(x, y, 60 * m, 25 * m, 'grenade', { weaken });
      G.effects.push({ kind: 'vortex', x, y, r: 90 * m, t: 3.6 * m, dur: 3.6 * m, dps: 34 * m, tick: 0, pull: 70, src: 'grenade', weaken });
      break;
    case 'scatter': {
      explode(x, y, 50, 20, 'grenade', { weaken });
      const n = (has('manacles') ? 9 : 6) + (g.charged ? 3 : 0);
      const near = G.enemies.filter(e => e.hp > 0 && Math.hypot(e.x - x, e.y - y) < 240);
      for (let i = 0; i < n; i++) {
        const tgt = near.length ? near[i % near.length] : null;
        const tx = tgt ? tgt.x + rand(-15, 15) : x + rand(-110, 110), ty = tgt ? tgt.y + rand(-15, 15) : y + rand(-110, 110);
        const a = Math.atan2(ty - y, tx - x), d = Math.hypot(tx - x, ty - y);
        G.projs.push({ kind: 'bomblet', owner: 'p', x, y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, r: 4, life: 1.5, travel: 0, range: d + rand(-5, 5), dmg: 32 * (g.charged ? 1.3 : 1), weaken });
      }
      break;
    }
    case 'axion': {
      explode(x, y, 45, 25, 'grenade', { weaken });
      const n = 2 + (has('manacles') ? 1 : 0) + (g.charged ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2);
        G.projs.push({ kind: 'seeker', owner: 'p', x, y, vx: Math.cos(a) * 250, vy: Math.sin(a) * 250, r: 5, life: 4, dmg: 60 * m, radius: 50, src: 'grenade', weaken, speed: 360 });
      }
      break;
    }
    case 'magnetic':
      explode(x, y, 85 * m, 55 * m, 'grenade', { weaken });
      G.effects.push({ kind: 'delayed', t: 0.4, fn: () => explode(x, y, 85 * m, 55 * m, 'grenade', { weaken }) });
      break;
  }
}

function castMelee() {
  const p = G.p;
  if (p.melee.charges < 1 || p.inSuper > 0) return;
  p.melee.charges--;
  const a = aimAngle();
  G.projs.push({ kind: 'sing', owner: 'p', x: p.x, y: p.y, vx: Math.cos(a) * 700, vy: Math.sin(a) * 700, r: 9, life: 1, travel: 0, range: 380 });
}

function castRift() {
  const p = G.p;
  if (p.rift.charges < 1) return;
  p.rift.charges--;
  G.effects.push({ kind: 'rift', x: p.x, y: p.y, r: 100, t: 7, dur: 7, type: p.rift.type });
  ring(p.x, p.y, 100, p.rift.type === 'healing' ? '#7cf5ff' : '#ffd76a', 0.5);
  if (has('child') || has('briarbinds')) {
    const n = has('briarbinds') ? 2 : 1;
    const life = has('briarbinds') ? 16 : 9;
    for (let i = 0; i < n; i++) G.children.push({ x: p.x + rand(-20, 20), y: p.y - 20, t: life, target: null, angle: rand(0, 6) });
  }
}

function castSuper() {
  const p = G.p;
  if (p.sup.energy < 100 || p.inSuper > 0) return;
  p.sup.energy = 0;
  const a = aimAngle();
  addShake(6);
  if (p.sup.type === 'novawarp') {
    p.inSuper = 8;
    G.banner = { text: 'NOVA WARP', sub: 'Click: burst · Space/RMB: blink', t: 1.6 };
    burst(p.x, p.y, VOID, 40, 300, 0.6, 4);
    return;
  }
  p.inSuper = 0.5; // brief cast window with damage resistance
  G.projs.push({ kind: 'nova', owner: 'p', x: p.x, y: p.y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, r: 22, life: 1.6, stype: p.sup.type });
  G.banner = { text: p.sup.type === 'cataclysm' ? 'NOVA BOMB: CATACLYSM' : 'NOVA BOMB: VORTEX', sub: '', t: 1.2 };
}

function detonateNova(n) {
  const x = n.x, y = n.y;
  addShake(12);
  if (n.stype === 'cataclysm') {
    explode(x, y, 160, 260, 'super', { kb: 260 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      G.projs.push({ kind: 'seeker', owner: 'p', x, y, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, r: 7, life: 4, dmg: 110, radius: 70, src: 'super', speed: 380 });
    }
  } else {
    explode(x, y, 140, 190, 'super');
    G.effects.push({ kind: 'vortex', x, y, r: 150, t: 5.5, dur: 5.5, dps: 75, tick: 0, pull: 110, src: 'super', weaken: 0, big: true });
  }
}

function warpBurst() {
  const p = G.p;
  if (p.warpCd > 0) return;
  p.warpCd = 0.45;
  explode(p.x, p.y, 135, 105, 'super', { kb: 200 });
}
function warpBlink() {
  const p = G.p;
  if (p.blinkCd > 0) return;
  p.blinkCd = 0.55;
  const a = aimAngle();
  burst(p.x, p.y, VOID, 14, 160, 0.4);
  const steps = 10;
  for (let i = 0; i < steps; i++) {
    const nx = p.x + Math.cos(a) * 18, ny = p.y + Math.sin(a) * 18;
    if (pointBlocked(nx, ny)) break;
    p.x = nx; p.y = ny;
  }
  collideCircle(p);
  p.invuln = 0.2;
  burst(p.x, p.y, VOID_LIGHT, 14, 160, 0.4);
}

// ---------------- Update ----------------
function update(dt) {
  G.time += dt;
  const p = G.p;
  G.shake = Math.max(0, G.shake - dt * 30);
  if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
  if (G.tip > 0) G.tip -= dt;

  // --- timers
  p.fireCd -= dt; p.invuln -= dt; p.hurtFlash -= dt; p.warpCd -= dt; p.blinkCd -= dt;
  if (p.reload > 0) { p.reload -= dt * (has('ophidian') ? 1.5 : 1); if (p.reload <= 0) p.mag = p.magMax; }
  if (p.devour > 0) p.devour -= dt;
  if (p.volRounds > 0) p.volRounds -= dt;
  if (p.nezarec > 0) p.nezarec -= dt;
  if (p.rampageT > 0) { p.rampageT -= dt; if (p.rampageT <= 0) p.rampage = 0; }
  if (p.osTime > 0) { p.osTime -= dt; if (p.osTime <= 0) p.overshield = 0; }
  if (p.chargingG > 0) p.chargingG += dt;
  if (p.inSuper > 0) p.inSuper -= dt;
  p.shieldDelay -= dt;
  if (p.shieldDelay <= 0 && p.shield < p.maxShield) p.shield = Math.min(p.maxShield, p.shield + 45 * dt);

  // --- ability regen
  const regen = p.nezarec > 0 ? 1.6 : 1;
  addAbilityProg(p.grenade, dt * regen / (GRENADES[p.grenade.type].cd * p.grenade.cdMult));
  addAbilityProg(p.melee, dt * regen / (11 * p.melee.cdMult * (has('ophidian') ? 0.6 : 1)));
  addAbilityProg(p.rift, dt * regen / (28 * p.rift.cdMult));
  if (has('manacles') && p.grenade.max < 2) p.grenade.max = 2;
  if (has('ophidian') && !p.ophApplied) { p.ophApplied = true; p.melee.max += 1; }
  if (p.inSuper <= 0) p.sup.energy = Math.min(100, p.sup.energy + dt * 0.9 * p.supRegen);

  // --- movement
  let mx = 0, my = 0;
  if (keys.KeyW || keys.ArrowUp) my -= 1;
  if (keys.KeyS || keys.ArrowDown) my += 1;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  const ml = Math.hypot(mx, my) || 1;
  let spd = p.speed * (p.inSuper > 0 && p.sup.type === 'novawarp' ? 1.15 : 1) * (p.chargingG > 0 ? 0.75 : 1);
  p.x += mx / ml * spd * dt; p.y += my / ml * spd * dt;
  collideCircle(p);
  p.aim = aimAngle();

  // --- firing
  const warping = p.inSuper > 0 && p.sup.type === 'novawarp';
  if (mouse.down && !warping) fireWeapon();
  if (mouse.down && warping) warpBurst();

  // --- rifts and zones
  p.empowered = false;
  for (const f of G.effects) {
    if (f.kind === 'rift' && dist(f, p) < f.r) {
      if (f.type === 'healing') { healPlayerSilent(22 * dt); p.shield = Math.min(p.maxShield, p.shield + 40 * dt); }
      else p.empowered = true;
    }
  }

  // --- spawns
  for (const s of G.spawns) {
    s.t -= dt;
    if (s.t <= 0) { G.enemies.push(makeEnemy(s.type, s.x, s.y)); burst(s.x, s.y, '#ff9a5a', 14, 180, 0.4); }
  }
  G.spawns = G.spawns.filter(s => s.t > 0);

  updateEnemies(dt);
  updateProjectiles(dt);
  updateEffects(dt);
  updateChildren(dt);
  updateOrbs(dt);

  // particles & texts
  for (const q of G.particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; q.life -= dt; }
  G.particles = G.particles.filter(q => q.life > 0);
  for (const t of G.texts) { t.y -= 40 * dt; t.life -= dt; }
  G.texts = G.texts.filter(t => t.life > 0);

  G.enemies = G.enemies.filter(e => e.hp > 0);

  // --- room flow
  if (G.roomState === 'fight') {
    if (G.enemies.length === 0 && G.spawns.length === 0) {
      if (G.wave < G.waves.length) {
        G.waveDelay -= dt;
        if (G.waveDelay <= 0) { spawnWave(G.waves[G.wave]); G.wave++; G.waveDelay = 1.0; }
      } else {
        roomCleared();
      }
    }
  } else if (G.roomState === 'cleared') {
    G.clearTimer -= dt;
    for (const o of G.orbs) { o.magnet = true; }
    if (G.clearTimer <= 0) showUpgradeChoice();
  }
}
function healPlayerSilent(amt) { const p = G.p; p.hp = Math.min(p.maxHp, p.hp + amt); }

function updateEnemies(dt) {
  const p = G.p;
  for (const e of G.enemies) {
    if (e.hp <= 0) continue;
    e.flash -= dt; e.atkCd -= dt;
    if (e.weaken > 0) { e.weaken -= dt; e.wasDebuffed = 1; }
    if (e.volatile > 0) { e.volatile -= dt; e.wasDebuffed = 1; }
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;
    let vx = 0, vy = 0;
    switch (e.d.ai) {
      case 'melee':
        vx = ux * e.speed; vy = uy * e.speed;
        if (d < e.r + p.r + 6 && e.atkCd <= 0) { damagePlayer(e.dmg); e.atkCd = 1.0; }
        break;
      case 'ranged':
        if (d > 360) { vx = ux * e.speed; vy = uy * e.speed; }
        else if (d < 220) { vx = -ux * e.speed; vy = -uy * e.speed; }
        else { vx = -uy * e.speed * 0.7 * e.strafe; vy = ux * e.speed * 0.7 * e.strafe; if (Math.random() < 0.005) e.strafe *= -1; }
        if (e.atkCd <= 0 && d < 600) {
          e.atkCd = e.d.fireCd * rand(0.85, 1.2);
          const a = Math.atan2(dy, dx);
          enemyShot(e.x, e.y, a, e.d.projSpeed, e.dmg);
        }
        break;
      case 'charger':
        e.stateT -= dt;
        if (e.state === 'move') {
          vx = ux * e.speed; vy = uy * e.speed;
          if (d < 270 && e.atkCd <= 0) { e.state = 'windup'; e.stateT = 0.55; e.dir = Math.atan2(dy, dx); }
        } else if (e.state === 'windup') {
          e.dir = Math.atan2(dy, dx);
          if (e.stateT <= 0) { e.state = 'dash'; e.stateT = 0.42; e.hitThisDash = false; }
        } else if (e.state === 'dash') {
          vx = Math.cos(e.dir) * 560; vy = Math.sin(e.dir) * 560;
          if (!e.hitThisDash && d < e.r + p.r + 4) { damagePlayer(e.dmg); e.hitThisDash = true; }
          if (e.stateT <= 0) { e.state = 'recover'; e.stateT = 0.8; }
        } else if (e.state === 'recover') {
          if (e.stateT <= 0) { e.state = 'move'; e.atkCd = 1.2; }
        }
        break;
      case 'burster':
        vx = ux * e.speed; vy = uy * e.speed;
        if (d < e.r + p.r + 8) {
          damagePlayer(e.dmg);
          killEnemy(e, 'self');
        }
        break;
      case 'brute':
        e.stateT -= dt;
        if (e.state === 'move') {
          vx = ux * e.speed; vy = uy * e.speed;
          if (d < 120 && e.atkCd <= 0) { e.state = 'windup'; e.stateT = 0.75; }
        } else if (e.state === 'windup') {
          if (e.stateT <= 0) {
            ring(e.x, e.y, 120, '#ff7a3d', 0.4); addShake(5);
            if (dist(e, p) < 120 + p.r) damagePlayer(e.dmg);
            e.state = 'move'; e.atkCd = 2.2;
          }
        }
        break;
      case 'boss': bossAI(e, dt, d, ux, uy); vx = e.vx || 0; vy = e.vy || 0; break;
    }
    // vortex pull handled in effects; knockback
    e.x += (vx + e.kx) * dt; e.y += (vy + e.ky) * dt;
    e.kx *= Math.pow(0.02, dt); e.ky *= Math.pow(0.02, dt);
    collideCircle(e);
  }
  // keep enemies from overlapping the player
  for (const e of G.enemies) {
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 0.01, m = e.r + p.r;
    if (d < m) { e.x = p.x + dx / d * m; e.y = p.y + dy / d * m; }
  }
  // simple separation
  const es = G.enemies;
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const a = es[i], b = es[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
    if (d > 0 && d < m) {
      const push = (m - d) / 2, nx = dx / d, ny = dy / d;
      const wa = a.boss ? 0.1 : 1, wb = b.boss ? 0.1 : 1;
      a.x -= nx * push * wa; a.y -= ny * push * wa; b.x += nx * push * wb; b.y += ny * push * wb;
    }
  }
}

function enemyShot(x, y, a, speed, dmg, r = 6) {
  G.projs.push({ kind: 'ebullet', owner: 'e', x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, life: 4, dmg });
}

function bossAI(e, dt, d, ux, uy) {
  const enraged = e.hp < e.maxHp * 0.5;
  const speedMul = enraged ? 1.3 : 1;
  e.phaseT -= dt * speedMul;
  e.vx = 0; e.vy = 0;
  const final = e.type === 'hollow';
  switch (e.phase) {
    case 0: // stalk + aimed shots
      e.vx = ux * e.speed; e.vy = uy * e.speed;
      if (e.atkCd <= 0) {
        e.atkCd = enraged ? 0.55 : 0.8;
        const a = Math.atan2(uy, ux);
        for (let i = -1; i <= 1; i++) enemyShot(e.x, e.y, a + i * 0.18, 330, e.dmg * 0.7);
      }
      break;
    case 1: // ring bursts
      if (e.atkCd <= 0) {
        e.atkCd = enraged ? 0.6 : 0.85;
        const n = final ? 22 : 16, off = rand(0, 1);
        for (let i = 0; i < n; i++) enemyShot(e.x, e.y, (i + off) / n * Math.PI * 2, 230, e.dmg * 0.7, 7);
      }
      break;
    case 2: // charge
      if (e.state !== 'dash' && e.state !== 'windup') { e.state = 'windup'; e.stateT = 0.7; }
      e.stateT -= dt;
      if (e.state === 'windup') { e.dir = Math.atan2(uy, ux); if (e.stateT <= 0) { e.state = 'dash'; e.stateT = 0.6; e.hitThisDash = false; } }
      else if (e.state === 'dash') {
        e.vx = Math.cos(e.dir) * 620; e.vy = Math.sin(e.dir) * 620;
        if (!e.hitThisDash && d < e.r + G.p.r + 4) { damagePlayer(e.dmg * 1.5); e.hitThisDash = true; }
        if (e.stateT <= 0) { e.state = 'windup'; e.stateT = 0.9; }
      }
      break;
    case 3: // summon adds
      if (e.atkCd <= 0) {
        e.atkCd = 99;
        const pool = SECTOR_POOL[G.sector];
        const n = final ? 5 : 3;
        const list = []; for (let i = 0; i < n; i++) list.push(pick(pool.filter(t => t !== 'brute')));
        spawnWave(list);
        ring(e.x, e.y, 140, '#ff9a5a', 0.6);
      }
      break;
  }
  if (e.phaseT <= 0) {
    e.phase = (e.phase + 1) % 4;
    e.phaseT = [4, 3, 2.6, 1.2][e.phase];
    e.atkCd = 0.4; e.state = 'move';
  }
}

function updateProjectiles(dt) {
  const p = G.p;
  for (const b of G.projs) {
    if (b.dead) continue;
    // homing
    if (b.kind === 'seeker') {
      if (!b.target || b.target.hp <= 0) b.target = nearestEnemy(b.x, b.y, 700);
      if (b.target) {
        const want = Math.atan2(b.target.y - b.y, b.target.x - b.x);
        const cur = Math.atan2(b.vy, b.vx);
        let diff = ((want - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        const na = cur + clamp(diff, -6 * dt, 6 * dt);
        b.vx = Math.cos(na) * b.speed; b.vy = Math.sin(na) * b.speed;
      }
    }
    const step = Math.hypot(b.vx, b.vy) * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.travel !== undefined) b.travel += step;

    if (b.owner === 'e') {
      if (Math.hypot(b.x - p.x, b.y - p.y) < b.r + p.r) { damagePlayer(b.dmg); b.dead = true; continue; }
      if (pointBlocked(b.x, b.y) || b.life <= 0) { b.dead = true; burst(b.x, b.y, '#ff9a5a', 3, 80, 0.2, 2); }
      // super novawarp bursts erase bullets nearby? (keep simple)
      continue;
    }

    const blocked = pointBlocked(b.x, b.y);
    let hit = null;
    for (const e of G.enemies) {
      if (e.hp > 0 && Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r) { hit = e; break; }
    }
    switch (b.kind) {
      case 'bullet':
        if (hit) {
          damageEnemy(hit, b.dmg, 'weapon', { volatile: b.volatileRounds ? 8 : 0, kb: { x: b.x - b.vx, y: b.y - b.vy, f: 40 } });
          b.dead = true; burst(b.x, b.y, '#fff', 3, 100, 0.15, 2);
        } else if (blocked || b.life <= 0) { b.dead = true; burst(b.x, b.y, '#aaa', 2, 60, 0.15, 2); }
        break;
      case 'grenade':
        if (hit || blocked || b.travel >= b.range || b.life <= 0) {
          if (blocked) { b.x -= b.vx * dt; b.y -= b.vy * dt; }
          b.dead = true; detonateGrenade(b);
        }
        break;
      case 'bomblet':
        if (hit || blocked || b.travel >= b.range || b.life <= 0) {
          b.dead = true; explode(b.x, b.y, 45, b.dmg, 'grenade', { weaken: b.weaken });
        }
        break;
      case 'seeker':
        if (hit || b.life <= 0 || (blocked && !b.target)) {
          b.dead = true; explode(b.x, b.y, b.radius, b.dmg, b.src, { weaken: b.weaken });
        } else if (blocked) { b.vx *= -1; b.vy *= -1; }
        break;
      case 'sing':
        if (hit || blocked || b.travel >= b.range || b.life <= 0) {
          b.dead = true;
          explode(b.x, b.y, G.p.meleeRadius, 70, 'melee', { volatile: 8, kb: 320 });
        }
        break;
      case 'nova':
        if (Math.random() < 0.6) burst(b.x, b.y, VOID, 2, 60, 0.4, 4);
        if (hit || blocked || b.life <= 0) { b.dead = true; detonateNova(b); }
        break;
    }
  }
  G.projs = G.projs.filter(b => !b.dead);
}

function updateEffects(dt) {
  const list = G.effects;
  for (const f of list) {
    if (f.kind === 'delayed') { f.t -= dt; if (f.t <= 0 && !f.done) { f.done = true; f.fn(); } continue; }
    f.t -= dt;
    if (f.kind === 'vortex') {
      f.tick -= dt;
      for (const e of G.enemies) {
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.x - f.x, e.y - f.y);
        if (d < f.r + e.r) {
          if (!e.boss && d > 8) { e.x += (f.x - e.x) / d * f.pull * dt; e.y += (f.y - e.y) / d * f.pull * dt; }
        }
      }
      if (f.tick <= 0) {
        f.tick = 0.2;
        for (const e of G.enemies.slice()) {
          if (e.hp > 0 && Math.hypot(e.x - f.x, e.y - f.y) < f.r + e.r) damageEnemy(e, f.dps * 0.2, f.src, { weaken: f.weaken, silent: Math.random() < 0.5 });
        }
      }
      if (Math.random() < 0.7) {
        const a = rand(0, Math.PI * 2), r = f.r * rand(0.6, 1);
        G.particles.push({ x: f.x + Math.cos(a) * r, y: f.y + Math.sin(a) * r, vx: -Math.cos(a) * r * 1.5 - Math.sin(a) * 80, vy: -Math.sin(a) * r * 1.5 + Math.cos(a) * 80, life: 0.5, max: 0.5, color: VOID, size: 3 });
      }
    }
  }
  G.effects = list.filter(f => (f.kind === 'delayed' ? !f.done : f.t > 0));
}

function updateChildren(dt) {
  const p = G.p;
  const dmgMul = has('briarbinds') ? 1.5 : 1;
  for (const c of G.children) {
    c.t -= dt;
    c.angle += dt * 4;
    if (!c.target || c.target.hp <= 0) c.target = nearestEnemy(c.x, c.y, 420);
    if (c.target) {
      const d = dist(c, c.target);
      if (d > c.target.r + 6) {
        c.x += (c.target.x - c.x) / d * 300 * dt; c.y += (c.target.y - c.y) / d * 300 * dt;
      } else {
        c.x = c.target.x + Math.cos(c.angle) * (c.target.r + 4); c.y = c.target.y + Math.sin(c.angle) * (c.target.r + 4);
        c.tick = (c.tick || 0) - dt;
        if (c.tick <= 0) {
          c.tick = 0.25;
          damageEnemy(c.target, 16 * 0.25 * dmgMul, 'child', { weaken: 1, silent: true });
          healPlayerSilent(4 * 0.25 * dmgMul);
        }
      }
    } else {
      // orbit the player
      const tx = p.x + Math.cos(c.angle) * 30, ty = p.y + Math.sin(c.angle) * 30;
      c.x += (tx - c.x) * 4 * dt; c.y += (ty - c.y) * 4 * dt;
    }
  }
  G.children = G.children.filter(c => c.t > 0);
}

function updateOrbs(dt) {
  const p = G.p;
  for (const o of G.orbs) {
    o.t -= dt;
    const d = dist(o, p);
    if (d < 130 || o.magnet) { o.x += (p.x - o.x) / d * 420 * dt; o.y += (p.y - o.y) / d * 420 * dt; }
    if (d < p.r + 8) {
      o.t = 0;
      p.sup.energy = Math.min(100, p.sup.energy + 10 * p.supRegen);
      addAbilityProg(p.grenade, 0.05); addAbilityProg(p.melee, 0.05); addAbilityProg(p.rift, 0.05);
      if (has('starvation')) grantDevour();
      burst(p.x, p.y, '#e6d2ff', 6, 120, 0.3);
    }
  }
  G.orbs = G.orbs.filter(o => o.t > 0);
}

// ---------------- Room flow / rewards ----------------
function roomCleared() {
  G.roomState = 'cleared';
  G.clearTimer = 1.4;
  G.projs = G.projs.filter(b => b.owner === 'p');
  const bonus = Math.round((20 + 10 * G.sector) * (isBossRoom() ? 3 : 1) * (1 + 0.1 * rank('prospector')));
  G.glimmer += bonus;
  healPlayer(G.p.maxHp * 0.2);
  G.banner = { text: isBossRoom() ? 'Boss defeated' : 'Encounter complete', sub: `+${bonus} Glimmer`, t: 1.4 };
  if (isBossRoom()) {
    save.bestSector = Math.max(save.bestSector, G.sector + 1);
    writeSave();
  }
}

function weightedPick(pool, weightFn) {
  const total = pool.reduce((s, u) => s + weightFn(u), 0);
  let r = Math.random() * total;
  for (const u of pool) { r -= weightFn(u); if (r <= 0) return u; }
  return pool[pool.length - 1];
}

function eligible(u) {
  const p = G.p;
  const stacks = G.taken[u.id] || 0;
  if (stacks >= (u.max || 1)) return false;
  if (u.can && !u.can(p)) return false;
  if (u.cat === 'aspect' && aspectCount() >= 2) return false;
  if (u.cat === 'fragment' && fragCount() >= fragSlots()) return false;
  if (u.cat === 'exotic' && exoticId()) return false;
  return true;
}

function buildOffer() {
  let kind = 'normal';
  if (G.sector === 0 && G.room === 0) kind = 'aspect';
  else if (isBossRoom()) kind = exoticId() ? 'aspect' : 'exotic';
  let pool;
  if (kind === 'aspect') pool = UPGRADES.filter(u => u.cat === 'aspect' && eligible(u));
  else if (kind === 'exotic') pool = UPGRADES.filter(u => u.cat === 'exotic' && eligible(u));
  else pool = UPGRADES.filter(u => eligible(u) && RARITY_WEIGHT[u.rarity] > 0);
  if (pool.length < 3) {
    const extra = UPGRADES.filter(u => eligible(u) && !pool.includes(u) && (u.cat !== 'exotic' || kind === 'exotic'));
    pool = pool.concat(extra);
  }
  const out = [];
  const used = new Set();
  // guarantee a fragment in normal offers when slots are open, since they define the build
  if (kind === 'normal' && fragCount() < fragSlots() && Math.random() < 0.6) {
    const fr = pool.filter(u => u.cat === 'fragment');
    if (fr.length) { const f = pick(fr); out.push(f); used.add(f.id); }
  }
  // special rewards: show the special pool first, then fill
  if (kind !== 'normal') {
    const primary = pool.filter(u => u.cat === kind).sort(() => Math.random() - 0.5);
    for (const u of primary.slice(0, 3)) { out.push(u); used.add(u.id); }
  }
  while (out.length < 3) {
    const rem = pool.filter(u => !used.has(u.id));
    if (!rem.length) break;
    const u = kind === 'normal' ? weightedPick(rem, x => RARITY_WEIGHT[x.rarity] || 2) : pick(rem);
    out.push(u); used.add(u.id);
  }
  G.offerKind = kind;
  return out;
}

function showUpgradeChoice() {
  mode = 'choose';
  mouse.down = false;
  G.offer = buildOffer();
  renderChoice();
}

function catLabel(u) {
  return { aspect: 'Aspect', fragment: 'Fragment', exotic: 'Exotic Armor', ability: 'Ability', perk: 'Weapon Perk', stat: 'Stat' }[u.cat];
}

function renderChoice() {
  const title = { aspect: 'Choose an Aspect', exotic: 'Exotic Engram', normal: 'Choose a reward' }[G.offerKind];
  const nextLabel = isBossRoom() ? (G.sector + 1 >= SECTORS.length ? 'Final reward' : `Next: ${SECTORS[G.sector + 1].name}`) : '';
  const cards = G.offer.map((u, i) => {
    const stacks = G.taken[u.id] || 0;
    const st = (u.max && u.max > 1 && u.max < 99) ? ` (${stacks}/${u.max})` : '';
    return `<div class="card r-${u.rarity}" data-i="${i}">
      <span class="key">${i + 1}</span>
      <div class="cat">${catLabel(u)}</div>
      <div class="name">${u.name}${st}</div>
      <div class="desc">${u.desc}</div></div>`;
  }).join('');
  overlay.innerHTML = `<div class="panel">
    <h2>${title}</h2>
    <div class="sub">Fragments ${fragCount()}/${fragSlots()} · Aspects ${aspectCount()}/2 · <span class="glim">${G.glimmer} Glimmer</span> this run ${nextLabel ? '· ' + nextLabel : ''}</div>
    <div class="row">${cards || '<div class="sub">Nothing left to offer. You are fully powered.</div>'}</div>
    <div class="row">
      <button id="reroll" class="ghost" ${G.rerolls > 0 && cards ? '' : 'disabled'}>Reroll (${G.rerolls})</button>
      ${cards ? '' : '<button id="skip">Continue</button>'}
    </div></div>`;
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
  G.taken[u.id] = (G.taken[u.id] || 0) + 1;
  if (u.apply) u.apply(G.p);
  if (u.id === 'manacles') { G.p.grenade.max = 2; }
  advanceRoom();
}

function advanceRoom() {
  hideOverlay();
  if (isBossRoom()) {
    if (G.sector + 1 >= SECTORS.length) { endRun(true); return; }
    G.sector++;
    G.room = 0;
    G.p.hp = G.p.maxHp; // full heal between sectors
  } else {
    G.room++;
  }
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
  overlay.innerHTML = `<div class="panel">
    <h1>${won ? 'VICTORY' : 'GUARDIAN DOWN'}</h1>
    <div class="sub">${where}</div>
    <div class="stats">Kills: ${G.kills} · Time: ${fmtTime(G.time)}<br>
    Glimmer banked: <span class="glim">+${earned}</span> (total ${save.glimmer})</div>
    ${buildList()}
    <div class="row"><button id="tower">Return to the Tower</button></div></div>`;
  showOverlay();
  document.getElementById('tower').addEventListener('click', showHub);
}

function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; }

function buildList() {
  const p = G.p;
  const items = Object.keys(G.taken).filter(id => G.taken[id] > 0).map(id => {
    const u = UPG_BY_ID[id];
    if (u.cat === 'ability') return null;
    return `<li><b>${u.name}</b>${G.taken[id] > 1 ? ' x' + G.taken[id] : ''} <span style="opacity:.6">(${catLabel(u)})</span></li>`;
  }).filter(Boolean).join('');
  return `<div class="build"><h2>Build</h2>
    <div>Grenade: <b>${GRENADES[p.grenade.type].name}</b> · Melee: <b>Pocket Singularity</b> · Rift: <b>${p.rift.type === 'healing' ? 'Healing' : 'Empowering'} Rift</b> · Super: <b>${SUPERS[p.sup.type].name}</b></div>
    <ul>${items || '<li>No upgrades yet</li>'}</ul></div>`;
}

function openPause() {
  if (mode !== 'run') return;
  mode = 'pause';
  mouse.down = false;
  overlay.innerHTML = `<div class="panel"><h1>PAUSED</h1>
    <div class="sub">${SECTORS[G.sector].name} · ${isBossRoom() ? 'Boss' : 'Encounter ' + (G.room + 1)} · <span class="glim">${G.glimmer} Glimmer</span></div>
    ${buildList()}
    <div class="controls" style="margin-top:12px">${controlsHtml()}</div>
    <div class="row"><button id="resume">Resume</button><button id="abandon" class="ghost">Abandon run (keep Glimmer)</button></div></div>`;
  showOverlay();
  document.getElementById('resume').addEventListener('click', closePause);
  document.getElementById('abandon').addEventListener('click', () => { mode = 'run'; endRun(false); });
}
function closePause() { if (mode !== 'pause') return; mode = 'run'; hideOverlay(); }

function controlsHtml() {
  return `<kbd>WASD</kbd> move · <kbd>Mouse</kbd> aim · <kbd>Left click</kbd> shoot · <kbd>R</kbd> reload<br>
  <kbd>Q</kbd> grenade (hold with Chaos Accelerant) · <kbd>E</kbd> / <kbd>Right click</kbd> Pocket Singularity · <kbd>Shift</kbd> Rift · <kbd>F</kbd> Super · <kbd>Esc</kbd> pause`;
}

// ---------------- Hub (the Tower) ----------------
function showHub() {
  mode = 'hub';
  G = null;
  const metaHtml = META.map(m => {
    const r = rank(m.id);
    const maxed = r >= m.max;
    const cost = metaCost(m, r);
    const pips = '●'.repeat(r) + '○'.repeat(m.max - r);
    return `<div class="m"><div class="t">${m.name}<span class="pips">${pips}</span></div>
      <div class="d">${m.desc}</div>
      <button data-id="${m.id}" ${maxed || save.glimmer < cost ? 'disabled' : ''}>${maxed ? 'Maxed' : `Buy · ${cost} Glimmer`}</button></div>`;
  }).join('');
  overlay.innerHTML = `<div class="panel">
    <h1>VOID DESCENT</h1>
    <div class="sub">A Guardian roguelite prototype · Runs: ${save.runs} · Wins: ${save.wins}</div>
    <div class="classes">
      <div class="class active"><img class="spr" src="${spriteDataURL('warlock')}" alt="Warlock"><br><b>Warlock</b><br><span style="color:${VOID_LIGHT}">Voidwalker</span><br><small>Vortex grenades, Devour, Nova Bomb</small></div>
      <div class="class locked"><b>Hunter</b><br>Coming soon</div>
      <div class="class locked"><b>Titan</b><br>Coming soon</div>
    </div>
    <button id="start">Begin Run</button>
    <div class="codex">${Object.keys(ENEMIES).map(k => `<div><img class="spr sm" src="${spriteDataURL(k, 4)}" alt=""><br>${ENEMIES[k].name}</div>`).join('')}</div>
    <h2 style="margin-top:22px">The Tower · <span class="glim">${save.glimmer} Glimmer</span></h2>
    <div class="meta">${metaHtml}</div>
    <div class="controls">${controlsHtml()}</div>
  </div>`;
  showOverlay();
  document.getElementById('start').addEventListener('click', startRun);
  overlay.querySelectorAll('.meta button').forEach(b => b.addEventListener('click', () => {
    const m = META.find(x => x.id === b.dataset.id);
    const r = rank(m.id), cost = metaCost(m, r);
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

  // floor
  if (!s.pattern) s.pattern = buildFloorPattern(ctx, s.floor, s.grid);
  ctx.fillStyle = s.pattern;
  ctx.fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
  ctx.fillStyle = s.wall;
  ctx.fillRect(ARENA.x - 8, ARENA.y - 8, ARENA.w + 16, 8); ctx.fillRect(ARENA.x - 8, ARENA.y + ARENA.h, ARENA.w + 16, 8);
  ctx.fillRect(ARENA.x - 8, ARENA.y, 8, ARENA.h); ctx.fillRect(ARENA.x + ARENA.w, ARENA.y, 8, ARENA.h);
  for (const o of G.obstacles) drawBlock(o, s);

  // zones
  for (const f of G.effects) {
    if (f.kind === 'rift') {
      const col = f.type === 'healing' ? '124,245,255' : '255,215,106';
      ctx.fillStyle = `rgba(${col},0.10)`; circle(f.x, f.y, f.r, true);
      ctx.strokeStyle = `rgba(${col},${0.4 + 0.2 * Math.sin(G.time * 6)})`; ctx.lineWidth = 2; circle(f.x, f.y, f.r);
      ctx.strokeStyle = `rgba(${col},0.25)`; circle(f.x, f.y, f.r * (1 - (f.t % 1)));
    } else if (f.kind === 'vortex') {
      const a = Math.min(1, f.t / 0.5);
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      g.addColorStop(0, `rgba(20,0,40,${0.9 * a})`); g.addColorStop(0.6, `rgba(110,50,220,${0.35 * a})`); g.addColorStop(1, 'rgba(110,50,220,0)');
      ctx.fillStyle = g; circle(f.x, f.y, f.r, true);
      ctx.strokeStyle = `rgba(200,160,255,${0.5 * a})`; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.3 + i * 0.25), G.time * (3 + i) , G.time * (3 + i) + 2); ctx.stroke(); }
    }
  }

  // spawn telegraphs
  for (const sp of G.spawns) {
    ctx.strokeStyle = `rgba(255,140,80,${0.4 + 0.4 * Math.sin(G.time * 20)})`; ctx.lineWidth = 2;
    circle(sp.x, sp.y, ENEMIES[sp.type].r + 8 + sp.t * 20);
  }

  // orbs
  for (const o of G.orbs) {
    const ox = Math.round(o.x), oy = Math.round(o.y + Math.sin(G.time * 5 + o.x) * 2);
    ctx.fillStyle = 'rgba(160,107,255,0.35)'; ctx.fillRect(ox - 9, oy - 9, 18, 18);
    ctx.fillStyle = '#d6b8ff'; ctx.fillRect(ox - 6, oy - 6, 12, 12);
    ctx.fillStyle = '#fff'; ctx.fillRect(ox - 3, oy - 3, 6, 6);
  }

  // enemies
  for (const e of G.enemies) drawEnemy(e);

  // player
  drawPlayer();

  // children
  for (const c of G.children) {
    const cx = Math.round(c.x), cy = Math.round(c.y);
    ctx.fillStyle = VOID_DARK; ctx.fillRect(cx - 7, cy - 7, 14, 14);
    ctx.fillStyle = VOID; ctx.fillRect(cx - 5, cy - 5, 10, 10);
    ctx.fillStyle = '#fff'; ctx.fillRect(cx - 3, cy - 2, 2, 2); ctx.fillRect(cx + 1, cy - 2, 2, 2);
    if (c.target && dist(c, c.target) < c.target.r + 10) {
      ctx.strokeStyle = 'rgba(111,227,155,0.35)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(G.p.x, G.p.y); ctx.stroke();
    }
  }

  // projectiles
  for (const b of G.projs) drawProj(b);

  // particles
  ctx.globalCompositeOperation = 'lighter';
  for (const q of G.particles) {
    ctx.globalAlpha = clamp(q.life / q.max, 0, 1);
    ctx.fillStyle = q.color;
    ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  // rings
  for (const f of G.effects) {
    if (f.kind !== 'ring') continue;
    const k = 1 - f.t / f.dur;
    ctx.strokeStyle = f.color; ctx.globalAlpha = 1 - k; ctx.lineWidth = 4 * (1 - k) + 1;
    circle(f.x, f.y, f.r * (0.4 + 0.6 * k));
    ctx.globalAlpha = 1;
  }

  // texts
  ctx.textAlign = 'center';
  for (const t of G.texts) {
    ctx.globalAlpha = clamp(t.life / 0.5, 0, 1);
    ctx.font = `${Math.round(t.size * 1.45)}px VT323, monospace`;
    ctx.fillStyle = '#000'; ctx.fillText(t.txt, t.x + 1, t.y + 1);
    ctx.fillStyle = t.color; ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha = 1;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawHUD();
}

function drawBlock(o, s) {
  ctx.fillStyle = '#1a1024'; ctx.fillRect(o.x - 3, o.y - 3, o.w + 6, o.h + 6);
  ctx.fillStyle = s.wall; ctx.fillRect(o.x, o.y, o.w, o.h);
  ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(o.x, o.y, o.w, 8);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(o.x, o.y + o.h - 8, o.w, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let x = o.x + 10; x < o.x + o.w - 6; x += 24) { ctx.fillRect(x, o.y + 14, 4, 4); ctx.fillRect(x, o.y + o.h - 18, 4, 4); }
}

function circle(x, y, r, fill = false) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); fill ? ctx.fill() : ctx.stroke(); }

function shapePath(shape, x, y, r, rot) {
  ctx.beginPath();
  const poly = (n, off = 0, inner = null) => {
    for (let i = 0; i < n * (inner ? 2 : 1); i++) {
      const a = rot + off + (i / (n * (inner ? 2 : 1))) * Math.PI * 2;
      const rr = inner && i % 2 ? r * inner : r;
      i ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
  };
  switch (shape) {
    case 'tri': poly(3); break;
    case 'square': poly(4, Math.PI / 4); break;
    case 'diamond': poly(4); break;
    case 'hex': poly(6); break;
    case 'star': poly(6, 0, 0.6); break;
    default: ctx.arc(x, y, r, 0, Math.PI * 2);
  }
}

function drawEnemy(e) {
  const p = G.p;
  const rot = Math.atan2(p.y - e.y, p.x - e.x);
  const size = Math.round(e.r * 3.2 / 4) * 4;
  const white = e.flash > 0 || (e.state === 'windup' && Math.sin(G.time * 40) > 0);
  const bob = Math.abs(Math.sin(G.time * 10 + e.x * 0.05)) * 3;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(e.x, e.y + size * 0.42, size * 0.3, size * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  drawSprite(ctx, e.type, e.x, e.y - bob, size, Math.cos(rot) < 0, white);
  if (e.d.ai === 'brute' && e.state === 'windup') { ctx.strokeStyle = 'rgba(255,120,60,0.5)'; ctx.lineWidth = 2; circle(e.x, e.y, 120); }
  if (e.d.ai === 'charger' && e.state === 'windup') {
    ctx.strokeStyle = 'rgba(255,77,109,0.5)'; ctx.lineWidth = e.r * 1.2;
    ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(e.dir) * 240, e.y + Math.sin(e.dir) * 240); ctx.stroke();
  }
  if (e.boss && e.state === 'windup' && e.phase === 2) {
    ctx.strokeStyle = 'rgba(255,60,60,0.35)'; ctx.lineWidth = e.r * 1.6;
    ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(e.dir) * 380, e.y + Math.sin(e.dir) * 380); ctx.stroke();
  }
  // debuffs
  if (e.volatile > 0) {
    ctx.strokeStyle = `rgba(197,139,255,${0.6 + 0.4 * Math.sin(G.time * 14)})`; ctx.lineWidth = 3;
    circle(e.x, e.y, e.r + 6);
  }
  if (e.weaken > 0) {
    ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(160,107,255,0.9)'; ctx.lineWidth = 2;
    circle(e.x, e.y, e.r + 10); ctx.setLineDash([]);
  }
  // hp bar
  if (!e.boss && e.hp < e.maxHp) {
    const w = Math.round(e.r * 2.2), top = Math.round(e.y - size / 2 - 8);
    ctx.fillStyle = '#1a1024'; ctx.fillRect(Math.round(e.x - w / 2) - 2, top - 2, w + 4, 8);
    ctx.fillStyle = '#ff6a4a'; ctx.fillRect(Math.round(e.x - w / 2), top, Math.round(w * (e.hp / e.maxHp)), 4);
  }
}

function drawPlayer() {
  const p = G.p;
  const warping = p.inSuper > 0 && p.sup.type === 'novawarp';
  // aura
  if (p.devour > 0 || warping) {
    const g = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 34);
    g.addColorStop(0, 'rgba(160,107,255,0.5)'); g.addColorStop(1, 'rgba(160,107,255,0)');
    ctx.fillStyle = g; circle(p.x, p.y, 34, true);
  }
  if (p.chargingG > 0) {
    const k = Math.min(1, p.chargingG / 0.45);
    ctx.strokeStyle = k >= 1 ? VOID_LIGHT : VOID; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, 24, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
  }
  // body (chibi sprite)
  const moving = keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD || keys.ArrowUp || keys.ArrowDown || keys.ArrowLeft || keys.ArrowRight;
  const bob = moving ? Math.abs(Math.sin(G.time * 14)) * 4 : Math.sin(G.time * 3) * 1.5;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 20, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
  drawSprite(ctx, 'warlock', p.x, p.y - 4 - bob, 48, Math.cos(p.aim) < 0, p.hurtFlash > 0 || (warping && Math.sin(G.time * 20) > 0.6));
  // void orb in hand, pointing where you aim
  const hx = Math.round(p.x + Math.cos(p.aim) * 26), hy = Math.round(p.y - 2 + Math.sin(p.aim) * 26);
  ctx.fillStyle = VOID; ctx.fillRect(hx - 4, hy - 4, 8, 8);
  ctx.fillStyle = VOID_LIGHT; ctx.fillRect(hx - 2, hy - 2, 4, 4);
  if (p.overshield > 0) { ctx.strokeStyle = 'rgba(214,184,255,0.9)'; ctx.lineWidth = 3; circle(p.x, p.y - 4, 28); }
  else if (p.shield > 0) { ctx.strokeStyle = `rgba(124,200,255,${0.1 + 0.25 * p.shield / p.maxShield})`; ctx.lineWidth = 2; circle(p.x, p.y - 4, 27); }
  // grenade aim marker
  if (p.chargingG > 0 || keys.KeyQ) {
    const a = p.aim, rr = Math.min(360, Math.hypot(mouse.x - p.x, mouse.y - p.y));
    ctx.strokeStyle = 'rgba(160,107,255,0.5)'; ctx.lineWidth = 1.5;
    circle(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, 20);
  }
}

function drawProj(b) {
  switch (b.kind) {
    case 'bullet':
      ctx.strokeStyle = b.volatileRounds ? '#d4b8ff' : '#fff6d0'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.015, b.y - b.vy * 0.015); ctx.stroke();
      break;
    case 'ebullet': {
      const r = Math.round(b.r);
      ctx.fillStyle = '#ff8a4a'; ctx.fillRect(Math.round(b.x) - r, Math.round(b.y) - r, r * 2, r * 2);
      ctx.fillStyle = '#ffe0c0'; ctx.fillRect(Math.round(b.x) - r / 2, Math.round(b.y) - r / 2, r, r);
      break;
    }
    case 'grenade': case 'bomblet': {
      const r = Math.round(b.r);
      ctx.fillStyle = '#1a1024'; ctx.fillRect(Math.round(b.x) - r - 2, Math.round(b.y) - r - 2, r * 2 + 4, r * 2 + 4);
      ctx.fillStyle = VOID; ctx.fillRect(Math.round(b.x) - r, Math.round(b.y) - r, r * 2, r * 2);
      ctx.fillStyle = VOID_LIGHT; ctx.fillRect(Math.round(b.x) - r / 2, Math.round(b.y) - r / 2, r, r);
      break;
    }
    case 'seeker':
      ctx.fillStyle = '#e6d2ff'; ctx.fillRect(Math.round(b.x) - b.r, Math.round(b.y) - b.r, b.r * 2, b.r * 2);
      ctx.strokeStyle = 'rgba(160,107,255,0.6)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.04, b.y - b.vy * 0.04); ctx.stroke();
      break;
    case 'sing': {
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 2);
      g.addColorStop(0, '#fff'); g.addColorStop(0.4, VOID); g.addColorStop(1, 'rgba(160,107,255,0)');
      ctx.fillStyle = g; circle(b.x, b.y, b.r * 2, true);
      break;
    }
    case 'nova': {
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 2);
      g.addColorStop(0, '#120020'); g.addColorStop(0.5, VOID); g.addColorStop(1, 'rgba(160,107,255,0)');
      ctx.fillStyle = g; circle(b.x, b.y, b.r * 2, true);
      ctx.strokeStyle = VOID_LIGHT; ctx.lineWidth = 2; circle(b.x, b.y, b.r + Math.sin(G.time * 20) * 3);
      break;
    }
  }
}

function drawHUD() {
  const p = G.p;
  // health / shield
  const bx = 24, by = H - 64, bw = 300;
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(bx - 6, by - 26, bw + 12, 60);
  ctx.fillStyle = '#2a2240'; ctx.fillRect(bx, by, bw, 8);
  ctx.fillStyle = '#7cc8ff'; ctx.fillRect(bx, by, bw * (p.shield / p.maxShield), 8);
  if (p.overshield > 0) { ctx.fillStyle = '#d6b8ff'; ctx.fillRect(bx, by - 6, bw * Math.min(1, p.overshield / 80), 4); }
  ctx.fillStyle = '#2a2240'; ctx.fillRect(bx, by + 12, bw, 14);
  ctx.fillStyle = p.hp / p.maxHp < 0.3 ? '#ff5a5a' : '#e9e4ff'; ctx.fillRect(bx, by + 12, bw * (p.hp / p.maxHp), 14);
  ctx.fillStyle = '#fff'; ctx.font = '17px VT323, monospace'; ctx.textAlign = 'left';
  ctx.fillText(`${Math.ceil(p.hp)} / ${p.maxHp}`, bx + 6, by + 23);
  ctx.fillStyle = '#b9b0dd';
  ctx.fillText(`Warlock · Voidwalker · Power ${Math.round(power() * 100)}`, bx, by - 10);

  // ammo
  ctx.textAlign = 'right'; ctx.font = '32px VT323, monospace'; ctx.fillStyle = '#fff';
  ctx.fillText(p.reload > 0 ? 'RELOADING' : `${p.mag}/${p.magMax}`, W - 28, H - 30);
  ctx.font = '17px VT323, monospace'; ctx.fillStyle = '#b9b0dd';
  ctx.fillText('Void sidearm', W - 28, H - 54);

  // abilities
  const abil = [
    { key: 'Q', name: GRENADES[p.grenade.type].name.replace(' Grenade', ''), ab: p.grenade },
    { key: 'E', name: 'Singularity', ab: p.melee },
    { key: 'Shift', name: p.rift.type === 'healing' ? 'Healing Rift' : 'Empower Rift', ab: p.rift },
  ];
  let ax = W / 2 - 170;
  for (const a of abil) { drawAbility(ax, H - 46, a); ax += 95; }
  // super
  const sx = W / 2 + 125, sy = H - 46, ready = p.sup.energy >= 100;
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = ready ? VOID_LIGHT : VOID; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(sx, sy, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (p.sup.energy / 100)); ctx.stroke();
  if (ready) { ctx.strokeStyle = `rgba(212,184,255,${0.3 + 0.3 * Math.sin(G.time * 8)})`; ctx.lineWidth = 2; circle(sx, sy, 34); }
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '20px VT323, monospace';
  ctx.fillText(p.inSuper > 0 && p.sup.type === 'novawarp' ? Math.ceil(p.inSuper) + 's' : (ready ? 'F' : Math.floor(p.sup.energy) + '%'), sx, sy + 5);
  ctx.font = '14px VT323, monospace'; ctx.fillStyle = '#b9b0dd';
  ctx.fillText(SUPERS[p.sup.type].name.replace('Nova Bomb: ', 'Nova '), sx, sy - 36);

  // buffs
  const buffs = [];
  if (p.devour > 0) buffs.push(['Devour', p.devour]);
  if (p.volRounds > 0) buffs.push(['Volatile Rounds', p.volRounds]);
  if (p.overshield > 0) buffs.push(['Overshield', p.osTime]);
  if (p.rampage > 0) buffs.push([`Rampage x${p.rampage}`, p.rampageT]);
  if (p.nezarec > 0) buffs.push(["Nezarec's Sin", p.nezarec]);
  if (p.empowered) buffs.push(['Empowered', 0]);
  ctx.textAlign = 'left'; ctx.font = '19px VT323, monospace';
  buffs.forEach((b, i) => {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(24, H - 130 - i * 22, 170, 19);
    ctx.fillStyle = VOID_LIGHT; ctx.fillText(b[0] + (b[1] > 0 ? ` ${b[1].toFixed(1)}s` : ''), 30, H - 116 - i * 22);
  });

  // top: room info / glimmer
  ctx.textAlign = 'left'; ctx.font = '20px VT323, monospace'; ctx.fillStyle = '#d9c8ff';
  const roomTxt = isBossRoom() ? 'Boss' : `Encounter ${G.room + 1}/${ROOMS_PER_SECTOR} · Wave ${Math.max(1, G.wave)}/${G.waves.length}`;
  ctx.fillText(`Sector ${G.sector + 1}: ${sectorData().name} · ${roomTxt}`, 40, 22);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffd76a';
  ctx.fillText(`${G.glimmer} Glimmer`, W - 40, 22);

  // boss bar
  const boss = G.enemies.find(e => e.boss);
  if (boss) {
    const w = 560, x = W / 2 - w / 2, y = 50;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 4, y - 20, w + 8, 34);
    ctx.fillStyle = '#3a1a1a'; ctx.fillRect(x, y, w, 10);
    ctx.fillStyle = '#ff7a3d'; ctx.fillRect(x, y, w * (boss.hp / boss.maxHp), 10);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffd0b0'; ctx.font = '19px VT323, monospace';
    ctx.fillText(boss.d.name.toUpperCase(), W / 2, y - 6);
  }

  // banner
  if (G.banner) {
    const a = clamp(G.banner.t, 0, 1);
    ctx.globalAlpha = a; ctx.textAlign = 'center';
    ctx.font = '26px "Press Start 2P", monospace'; ctx.fillStyle = '#e9dcff';
    ctx.fillStyle = '#1a1024'; ctx.fillText(G.banner.text, W / 2 + 3, H / 2 - 117); ctx.fillStyle = '#e9dcff'; ctx.fillText(G.banner.text, W / 2, H / 2 - 120);
    ctx.font = '23px VT323, monospace'; ctx.fillStyle = '#b9a6ef';
    ctx.fillText(G.banner.sub, W / 2, H / 2 - 86);
    ctx.globalAlpha = 1;
  }
  if (G.tip > 0 && G.sector === 0 && G.room === 0) {
    ctx.globalAlpha = clamp(G.tip, 0, 1);
    ctx.textAlign = 'center'; ctx.font = '20px VT323, monospace'; ctx.fillStyle = '#cfc6ee';
    ctx.fillText('WASD move · Click shoot · Q grenade · E melee · Shift rift · F super · Esc pause', W / 2, H - 100);
    ctx.globalAlpha = 1;
  }
}

function drawAbility(x, y, a) {
  const { ab } = a;
  const ready = ab.charges > 0;
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(x, y, 24, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = ready ? VOID_LIGHT : '#4b3d7a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(x, y, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (ready && ab.charges >= ab.max ? 1 : ab.prog)); ctx.stroke();
  ctx.fillStyle = ready ? '#fff' : '#8a84a3'; ctx.textAlign = 'center'; ctx.font = '19px VT323, monospace';
  ctx.fillText(a.key, x, y + 5);
  if (ab.max > 1) { ctx.font = '16px VT323, monospace'; ctx.fillStyle = VOID_LIGHT; ctx.fillText(`x${ab.charges}`, x + 20, y - 16); }
  ctx.font = '14px VT323, monospace'; ctx.fillStyle = '#b9b0dd';
  ctx.fillText(a.name, x, y - 30);
}

function drawIdle() {
  // animated void backdrop behind the hub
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
  if (mode === 'run' && G) {
    try { update(dt); } catch (err) { console.error(err); }
  }
  draw();
  requestAnimationFrame(frame);
}
showHub();
requestAnimationFrame(frame);

// expose for debugging / automated tests
window.__game = { get G() { return G; }, get mode() { return mode; }, startRun, chooseUpgrade, save: () => save };
