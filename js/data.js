'use strict';
// ============================================================
// Data: enemies, upgrades, meta progression.
// Abilities are modelled on popular Destiny 2 Void Warlock builds.
// ============================================================

const SECTORS = [
  { name: 'Rusted Fields', floor: '#120f1c', grid: '#1c1830', wall: '#2a2340', hpMult: 1.0, dmgMult: 1.0 },
  { name: 'Shattered Moon', floor: '#0f1219', grid: '#1a2130', wall: '#26324a', hpMult: 1.7, dmgMult: 1.35 },
  { name: 'Throne of Night', floor: '#140b12', grid: '#24121f', wall: '#3a1a30', hpMult: 2.6, dmgMult: 1.7 },
];
const ROOMS_PER_SECTOR = 4; // then a boss room

const ENEMIES = {
  scrapper: { name: 'Scav Raider', hp: 45, speed: 125, r: 12, dmg: 12, color: '#ff7a3d', shape: 'tri', ai: 'melee', cost: 1, glim: 3 },
  gunner:   { name: 'Scav Gunner', hp: 38, speed: 95, r: 12, dmg: 10, color: '#ffb43d', shape: 'square', ai: 'ranged', cost: 2, glim: 4, fireCd: 1.6, projSpeed: 330 },
  lurcher:  { name: 'Husk', hp: 34, speed: 140, r: 11, dmg: 18, color: '#ff4d6d', shape: 'diamond', ai: 'charger', cost: 2, glim: 4 },
  burster:  { name: 'Spark Mite', hp: 22, speed: 175, r: 10, dmg: 28, color: '#7dff6a', shape: 'circle', ai: 'burster', cost: 1.5, glim: 3 },
  brute:    { name: 'Ironhide', hp: 240, speed: 70, r: 22, dmg: 26, color: '#ff5a2a', shape: 'hex', ai: 'brute', cost: 5, glim: 12 },
  warden:   { name: 'Ironhide Warlord', hp: 1700, speed: 85, r: 36, dmg: 20, color: '#ff8a2a', shape: 'hex', ai: 'boss', cost: 0, glim: 120, boss: true },
  hollow:   { name: 'The Hollow King', hp: 3400, speed: 95, r: 42, dmg: 24, color: '#ff2a6a', shape: 'star', ai: 'boss', cost: 0, glim: 250, boss: true },
};
// which enemies can show up in each sector
const SECTOR_POOL = [
  ['scrapper', 'scrapper', 'gunner', 'burster'],
  ['scrapper', 'gunner', 'lurcher', 'burster', 'brute'],
  ['scrapper', 'gunner', 'gunner', 'lurcher', 'burster', 'brute'],
];
const SECTOR_BOSS = ['warden', 'warden', 'hollow'];

const GRENADES = {
  vortex:   { name: 'Vortex Grenade', cd: 17, desc: 'Creates a vortex that pulls in and damages enemies.' },
  scatter:  { name: 'Scatter Grenade', cd: 19, desc: 'Splits into bomblets that hunt nearby enemies.' },
  axion:    { name: 'Axion Bolt', cd: 15, desc: 'Releases seeker bolts that track enemies.' },
  magnetic: { name: 'Magnetic Grenade', cd: 17, desc: 'Explodes twice with heavy damage.' },
};
const SUPERS = {
  cataclysm: { name: 'Nova Bomb: Cataclysm', desc: 'Slow bomb that bursts into seeking fragments.' },
  novavortex: { name: 'Nova Bomb: Vortex', desc: 'Bomb that leaves a huge damaging vortex.' },
  novawarp: { name: 'Nova Warp', desc: '8s: click to release Void bursts, Space to blink. Heavy damage resistance.' },
};

// rarity weights for normal rewards
const RARITY_WEIGHT = { common: 10, uncommon: 6, rare: 3, aspect: 0, exotic: 0 };

// cat: aspect | fragment | exotic | ability | perk | stat
const UPGRADES = [
  // ---------- Aspects (max 2, each adds a fragment slot) ----------
  { id: 'feed', cat: 'aspect', rarity: 'aspect', name: 'Feed the Void',
    desc: 'Grenade kills grant <b>Devour</b>. While Devour is active, kills also restore 15% grenade energy.' },
  { id: 'chaos', cat: 'aspect', rarity: 'aspect', name: 'Chaos Accelerant',
    desc: '<b>Hold Q</b> to overcharge your grenade: +60% size, duration and damage.' },
  { id: 'child', cat: 'aspect', rarity: 'aspect', name: 'Child of the Old Gods',
    desc: 'Casting your Rift summons a Child that latches onto enemies, <b>weakening</b> and draining them to heal you.' },

  // ---------- Fragments (limited by slots) ----------
  { id: 'expulsion', cat: 'fragment', rarity: 'uncommon', name: 'Echo of Expulsion',
    desc: 'Ability kills cause a Void explosion.' },
  { id: 'instability', cat: 'fragment', rarity: 'uncommon', name: 'Echo of Instability',
    desc: 'Grenade kills grant <b>Volatile Rounds</b> for 10s: your bullets make enemies volatile.' },
  { id: 'undermining', cat: 'fragment', rarity: 'uncommon', name: 'Echo of Undermining',
    desc: 'Your grenades <b>weaken</b> enemies (they take 15% more damage).' },
  { id: 'persistence', cat: 'fragment', rarity: 'uncommon', name: 'Echo of Persistence',
    desc: 'Devour, Volatile Rounds and Overshield last 50% longer.' },
  { id: 'starvation', cat: 'fragment', rarity: 'uncommon', name: 'Echo of Starvation',
    desc: 'Picking up an Orb of Power grants <b>Devour</b>.' },
  { id: 'leeching', cat: 'fragment', rarity: 'uncommon', name: 'Echo of Leeching',
    desc: 'Melee kills heal you for 30 and grant Devour.' },
  { id: 'vigilance', cat: 'fragment', rarity: 'uncommon', name: 'Echo of Vigilance',
    desc: 'Kills while your shield is broken grant an <b>Overshield</b>.' },
  { id: 'exchange', cat: 'fragment', rarity: 'uncommon', name: 'Echo of Exchange',
    desc: 'Melee kills restore 40% grenade energy.' },
  { id: 'reprisal', cat: 'fragment', rarity: 'uncommon', name: 'Echo of Reprisal',
    desc: 'Kills while you have an Overshield grant 6% Super energy.' },

  // ---------- Exotics (one at a time, offered after bosses) ----------
  { id: 'contraverse', cat: 'exotic', rarity: 'exotic', name: 'Contraverse Hold',
    desc: 'Grenade damage refunds grenade energy. Take 25% less damage while charging a grenade.' },
  { id: 'nezarec', cat: 'exotic', rarity: 'exotic', name: "Nezarec's Sin",
    desc: 'Kills make all abilities recharge 60% faster for 5s.' },
  { id: 'briarbinds', cat: 'exotic', rarity: 'exotic', name: 'Briarbinds',
    desc: 'Your Rift summons two Children (even without the aspect). Children last twice as long.' },
  { id: 'skull', cat: 'exotic', rarity: 'exotic', name: 'Skull of Dire Ahamkara',
    desc: '50% damage resistance during your Super. Super kills refund Super energy.' },
  { id: 'manacles', cat: 'exotic', rarity: 'exotic', name: 'Nothing Manacles',
    desc: '+1 grenade charge. Scatter makes more bomblets, Axion Bolts make an extra seeker.' },
  { id: 'ophidian', cat: 'exotic', rarity: 'exotic', name: 'Ophidian Aspect',
    desc: 'Melee recharges 40% faster and has +1 charge. Reload 50% faster.' },

  // ---------- Ability swaps ----------
  { id: 'g_vortex', cat: 'ability', rarity: 'uncommon', name: 'Vortex Grenade', max: 99,
    desc: 'Swap your grenade. ' + GRENADES.vortex.desc, can: p => p.grenade.type !== 'vortex', apply: p => { p.grenade.type = 'vortex'; } },
  { id: 'g_scatter', cat: 'ability', rarity: 'uncommon', name: 'Scatter Grenade', max: 99,
    desc: 'Swap your grenade. ' + GRENADES.scatter.desc, can: p => p.grenade.type !== 'scatter', apply: p => { p.grenade.type = 'scatter'; } },
  { id: 'g_axion', cat: 'ability', rarity: 'uncommon', name: 'Axion Bolt', max: 99,
    desc: 'Swap your grenade. ' + GRENADES.axion.desc, can: p => p.grenade.type !== 'axion', apply: p => { p.grenade.type = 'axion'; } },
  { id: 'g_magnetic', cat: 'ability', rarity: 'uncommon', name: 'Magnetic Grenade', max: 99,
    desc: 'Swap your grenade. ' + GRENADES.magnetic.desc, can: p => p.grenade.type !== 'magnetic', apply: p => { p.grenade.type = 'magnetic'; } },
  { id: 's_cataclysm', cat: 'ability', rarity: 'rare', name: 'Nova Bomb: Cataclysm', max: 99,
    desc: 'Swap your Super. ' + SUPERS.cataclysm.desc, can: p => p.sup.type !== 'cataclysm', apply: p => { p.sup.type = 'cataclysm'; } },
  { id: 's_novavortex', cat: 'ability', rarity: 'rare', name: 'Nova Bomb: Vortex', max: 99,
    desc: 'Swap your Super. ' + SUPERS.novavortex.desc, can: p => p.sup.type !== 'novavortex', apply: p => { p.sup.type = 'novavortex'; } },
  { id: 's_novawarp', cat: 'ability', rarity: 'rare', name: 'Nova Warp', max: 99,
    desc: 'Swap your Super. ' + SUPERS.novawarp.desc, can: p => p.sup.type !== 'novawarp', apply: p => { p.sup.type = 'novawarp'; } },
  { id: 'r_empower', cat: 'ability', rarity: 'uncommon', name: 'Empowering Rift', max: 99,
    desc: 'Swap your Rift: standing in it gives +25% damage.', can: p => p.rift.type !== 'empowering', apply: p => { p.rift.type = 'empowering'; } },
  { id: 'r_heal', cat: 'ability', rarity: 'uncommon', name: 'Healing Rift', max: 99,
    desc: 'Swap your Rift: standing in it restores health and shield.', can: p => p.rift.type !== 'healing', apply: p => { p.rift.type = 'healing'; } },
  { id: 'm_overload', cat: 'ability', rarity: 'rare', name: 'Overloaded Singularity',
    desc: 'Pocket Singularity has +1 charge and a 50% bigger blast.', apply: p => { p.melee.max += 1; p.meleeRadius *= 1.5; } },

  // ---------- Weapon perks ----------
  { id: 'p_destab', cat: 'perk', rarity: 'uncommon', name: 'Destabilizing Rounds',
    desc: 'Weapon kills make nearby enemies volatile.' },
  { id: 'p_repulsor', cat: 'perk', rarity: 'uncommon', name: 'Repulsor Brace',
    desc: 'Killing a weakened or volatile enemy with your weapon grants an Overshield.' },
  { id: 'p_rampage', cat: 'perk', rarity: 'uncommon', name: 'Rampage',
    desc: 'Weapon kills grant +12% weapon damage for 4s, stacking 3 times.' },
  { id: 'p_rapid', cat: 'perk', rarity: 'common', name: 'Lightweight Frame', max: 3,
    desc: 'Fire 13% faster.', apply: p => { p.fireRate *= 0.87; } },
  { id: 'p_caliber', cat: 'perk', rarity: 'common', name: 'High-Caliber Rounds', max: 3,
    desc: '+15% weapon damage.', apply: p => { p.wpnMult *= 1.15; } },
  { id: 'p_mag', cat: 'perk', rarity: 'common', name: 'Extended Mag', max: 2,
    desc: '+6 magazine size.', apply: p => { p.magMax += 6; p.mag = p.magMax; } },

  // ---------- Stats ----------
  { id: 'st_disc', cat: 'stat', rarity: 'common', name: 'Discipline', max: 4,
    desc: 'Grenade recharges 12% faster.', apply: p => { p.grenade.cdMult *= 0.88; } },
  { id: 'st_str', cat: 'stat', rarity: 'common', name: 'Strength', max: 4,
    desc: 'Melee recharges 12% faster.', apply: p => { p.melee.cdMult *= 0.88; } },
  { id: 'st_rec', cat: 'stat', rarity: 'common', name: 'Recovery', max: 4,
    desc: 'Rift recharges 12% faster and shields start regenerating sooner.', apply: p => { p.rift.cdMult *= 0.88; p.shieldDelayMax *= 0.88; } },
  { id: 'st_res', cat: 'stat', rarity: 'common', name: 'Resilience', max: 4,
    desc: '+15 max health and heal 15.', apply: p => { p.maxHp += 15; p.hp += 15; } },
  { id: 'st_int', cat: 'stat', rarity: 'common', name: 'Intellect', max: 4,
    desc: 'Super charges 20% faster.', apply: p => { p.supRegen *= 1.2; } },
  { id: 'st_mob', cat: 'stat', rarity: 'common', name: 'Mobility', max: 3,
    desc: 'Move 8% faster.', apply: p => { p.speed *= 1.08; } },
];
const UPG_BY_ID = Object.fromEntries(UPGRADES.map(u => [u.id, u]));

// ---------- Meta progression (bought at the Tower with Glimmer) ----------
const META = [
  { id: 'vitality', name: 'Vitality', desc: '+10 max health per rank.', max: 5, base: 40 },
  { id: 'resil', name: 'Hardened Shield', desc: '+10 shield per rank.', max: 5, base: 40 },
  { id: 'discipline', name: 'Discipline Training', desc: 'Grenade recharges 6% faster per rank.', max: 5, base: 50 },
  { id: 'strength', name: 'Strength Training', desc: 'Melee recharges 6% faster per rank.', max: 5, base: 50 },
  { id: 'intellect', name: 'Intellect Training', desc: 'Start each run with +12% Super energy per rank.', max: 5, base: 60 },
  { id: 'weapons', name: 'Weapons Mastery', desc: '+6% weapon damage per rank.', max: 5, base: 60 },
  { id: 'prospector', name: 'Prospector', desc: '+10% Glimmer earned per rank.', max: 5, base: 45 },
  { id: 'reroll', name: 'Engram Decoding', desc: '+1 reward reroll per run per rank.', max: 3, base: 80 },
  { id: 'ghost', name: 'Ghost Revive', desc: 'Your Ghost revives you once per run at 50% health.', max: 1, base: 400 },
];
function metaCost(m, rank) { return Math.round(m.base * Math.pow(rank + 1, 1.6)); }
