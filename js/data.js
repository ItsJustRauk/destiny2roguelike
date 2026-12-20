'use strict';
// ============================================================
// Data: enemies, upgrades, meta progression.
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

// ---------- Meta progression (bought at the Spire with Glint) ----------
const META = [
  { id: 'vitality', name: 'Vitality', desc: '+10 max health per rank.', max: 5, base: 40 },
  { id: 'resil', name: 'Hardened Shield', desc: '+10 shield per rank.', max: 5, base: 40 },
  { id: 'discipline', name: 'Discipline Training', desc: 'Grenade recharges 6% faster per rank.', max: 5, base: 50 },
  { id: 'strength', name: 'Strength Training', desc: 'Melee recharges 6% faster per rank.', max: 5, base: 50 },
  { id: 'intellect', name: 'Intellect Training', desc: 'Start each run with +12% Super energy per rank.', max: 5, base: 60 },
  { id: 'weapons', name: 'Weapons Mastery', desc: '+6% weapon damage per rank.', max: 5, base: 60 },
  { id: 'prospector', name: 'Prospector', desc: '+10% Glint earned per rank.', max: 5, base: 45 },
  { id: 'reroll', name: 'Cache Decoding', desc: '+1 reward reroll per run per rank.', max: 3, base: 80 },
  { id: 'ghost', name: 'Drone Revive', desc: 'Your companion drone revives you once per run at 50% health.', max: 1, base: 400 },
];
function metaCost(m, rank) { return Math.round(m.base * Math.pow(rank + 1, 1.6)); }
