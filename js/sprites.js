'use strict';
// ============================================================
// Chibi pixel-art sprites. Each sprite is a 16x16 grid of palette keys.
// '.' is transparent. Sprites face right; the renderer flips them.
// ============================================================

const PAL = {
  k: '#1a1024', w: '#f2ecff', p: '#5a2f9e', P: '#9b6bff', v: '#d4b8ff', y: '#ffd76a', o: '#e08a2a', O: '#a85a1a',
  s: '#6fae4a', S: '#3f7a2e', m: '#9aa0b4', M: '#5a6074', r: '#ff4040', b: '#4ad0ff', c: '#b5552b', C: '#7a3218',
  h: '#d8d0b4', H: '#8f8872', d: '#2b2a24', e: '#7dff6a', a: '#b06a2c', A: '#6e3e18', G: '#3a3a48',
};

const IRONHIDE = [
  '....kkkkkkkk....',
  '...kaaaaaaaak...',
  '..kaAaaaaaaAak..',
  '..kaakkkkkkaak..',
  '..kaakrrrrkaak..',
  'kkkaakkkkkkaakkk',
  'kaakaaaaaaaakaak',
  'kaaAkaAAAAakAaak',
  'kaaakaaaaaaakaak',
  'kAakkaaMMaakkaAk',
  'kmmk.kaMMak.kmmk',
  'kmmk.kaaaak.kmmk',
  '.kk.kAAkkAAk.kk.',
  '....kaak.kaak...',
  '...kMMMk.kMMMk..',
  '...kkkkk.kkkkk..',
];

const SPRITE_DEFS = {
  arcanist: { rows: [
    '.....kkkkkk.....',
    '....kPPPPPPk....',
    '...kPppppppPk...',
    '..kPppppppppPk..',
    '..kpkkkkkkkkpk..',
    '..kpkvvvvvvkpk..',
    '..kpkvwvvwvkpk..',
    '..kpkkkkkkkkpk..',
    '...kPppppppPk...',
    '..kykkppppkkyk..',
    '.kwkpppyypppkwk.',
    '.kkkpppyypppkkk.',
    '...kpPpyypPpk...',
    '..kpPppyyppPpk..',
    '..kkkpkkkkpkkk..',
    '....kk....kk....',
  ] },
  scrapper: { rows: [
    '.....kkkkkk.....',
    '....kmmmmmmk....',
    '...kmMmmmmMmk...',
    '..kmmmmmmmmmmk..',
    '..kkkkkkkkkkkk..',
    '..kssrrkkrrssk..',
    '..ksSrrkkrrSsk..',
    '..kssssssssssk..',
    '...ksskkkkssk...',
    '..kccksssskcck..',
    '.ksckcccccckcsk.',
    '.kskcccCCccckskk',
    '..kkcCcccccCkmk.',
    '...kcccccccckmk.',
    '...kSSk..kSSk...',
    '...kkkk..kkkk...',
  ] },
  gunner: { rows: [
    '.....kkkkkk.....',
    '....kmmmmmmk....',
    '...kmMmmmmMmk...',
    '..kmmmmmmmmmmk..',
    '..kkkkkkkkkkkk..',
    '..kssbbkkbbssk..',
    '..ksSbbkkbbSsk..',
    '..kssssssssssk..',
    '...ksskkkkssk...',
    '..kyyksssskyyk..',
    '.ksykyyyyyykkkkk',
    '.kskyyyOyyykGGGk',
    '..kkyOyyyyykkkkk',
    '...kyyyyyyyyk...',
    '...kSSk..kSSk...',
    '...kkkk..kkkk...',
  ] },
  lurcher: { rows: [
    '................',
    '......kkkk......',
    '.....khhhhk.....',
    '....khhhhhhk....',
    '....khdeedhk....',
    '....khhddhhk....',
    '...kkhkhhkhkk...',
    '..khhkhhhhkhhk..',
    '.khHkhhhhhhkHhk.',
    '.kHk.khHHhk.kHk.',
    '.kk..khhhhk..kk.',
    '.k...kHhhHk...k.',
    '.....khHHhk.....',
    '....khk..khk....',
    '....kHk..kHk....',
    '...kkk....kkk...',
  ] },
  burster: { rows: [
    '................',
    '................',
    '......k..k......',
    '.....k....k.....',
    '......kkkk......',
    '....kkmmmmkk....',
    '...kmmMmmMmmk...',
    '..kmmeeeeeemmk..',
    '..kMeeyyyyeeMk..',
    '..kMeeyyyyeeMk..',
    '..kmmeeeeeemmk..',
    '...kmmmmmmmmk...',
    '..k.kkkkkkkk.k..',
    '.k..k..kk..k..k.',
    '....k......k....',
    '................',
  ] },
  brute: { rows: IRONHIDE },
  warden: { rows: IRONHIDE, pal: { a: '#e0b040', A: '#8a6018', r: '#ff8a2a', M: '#3a2a10', m: '#c08a30' } },
  hollow: { rows: [
    '...k.k.kk.k.k...',
    '...kykykkykyk...',
    '...kyyyyyyyyk...',
    '....khhhhhhk....',
    '....khdeedhk....',
    '....khhddhhk....',
    '...kkhkhhkhkk...',
    '..kccchhhhccck..',
    '.kcCckcccckcCck.',
    '.kcCkcccccckCck.',
    '.khkkcCccCckkhk.',
    '.kk.kcccccck.kk.',
    '....kcCccCck....',
    '...kcccccccck...',
    '..kcCccccccCck..',
    '..kkkkkkkkkkkk..',
  ], pal: { c: '#3a1a5a', C: '#6a3fae', h: '#b8b0d0', H: '#6a6488' } },
};

function buildSprite(def, white) {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const x = c.getContext('2d');
  def.rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '.') continue;
      x.fillStyle = white ? (ch === 'k' ? '#c9b8ff' : '#ffffff') : ((def.pal && def.pal[ch]) || PAL[ch] || '#f0f');
      x.fillRect(i, j, 1, 1);
    }
  });
  return c;
}

SPRITE_DEFS.stalker = { rows: [
  '......kkkk......',
  '....kkPPPPkk....',
  '...kPppppppPk...',
  '..kPpkkkkkkpk...',
  '..kppkvvvvkpk...',
  '..kppkkkkkkpk...',
  '...kPPPPPPPPkk..',
  '..kPPPPPPPPPPPk.',
  '..kGkGGGGGGkPk..',
  '.kmkGGGmmGGGkk..',
  '.kmkGGGGGGGGkmk.',
  '.kkkGGGkkGGGkkk.',
  '...kGGk..kGGk...',
  '...kGGk..kGGk...',
  '...kMMk..kMMk...',
  '...kkkk..kkkk...',
] };
SPRITE_DEFS.bulwark = { rows: [
  '....kkkkkkkk....',
  '...kmmmmmmmmk...',
  '..kmMmmmmmmMmk..',
  '..kmkkkkkkkkmk..',
  '..kmkvvvvvvkmk..',
  '..kmkkkkkkkkmk..',
  'kkkkmmmmmmmmkkkk',
  'kPPPkppppppkPPPk',
  'kPppkpPPPPpkppPk',
  'kkkkkpppppppkkkk',
  '.kmmkpvvvvpkmmk.',
  '.kmmkppppppkmmk.',
  '..kkkpkkkkpkkk..',
  '...kMMk..kMMk...',
  '..kMMMk..kMMMk..',
  '..kkkkk..kkkkk..',
] };
// class sprites tinted per element
for (const cls of ['stalker', 'arcanist', 'bulwark']) {
  for (const el of ['flare', 'storm', 'void']) {
    SPRITE_DEFS[cls + '_' + el] = { rows: SPRITE_DEFS[cls].rows, pal: ELEMENTS[el].pal };
  }
}
const SPR = {};
for (const k in SPRITE_DEFS) SPR[k] = { n: buildSprite(SPRITE_DEFS[k], false), w: buildSprite(SPRITE_DEFS[k], true) };

// draw sprite centred on (x, y) with its feet near y + size/2
function drawSprite(ctx, name, x, y, size, flip, white) {
  const s = SPR[name];
  if (!s) return;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(white ? s.w : s.n, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function spriteDataURL(name, scale = 6) {
  const c = document.createElement('canvas');
  c.width = 16 * scale; c.height = 16 * scale;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.drawImage(SPR[name].n, 0, 0, c.width, c.height);
  return c.toDataURL();
}

// pixel floor tile per sector
function buildFloorPattern(ctx, base, grid) {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 32, 32);
  for (let i = 0; i < 14; i++) {
    x.fillStyle = Math.random() < 0.5 ? grid : 'rgba(255,255,255,0.03)';
    x.fillRect(Math.floor(Math.random() * 16) * 2, Math.floor(Math.random() * 16) * 2, 2, 2);
  }
  x.fillStyle = grid;
  x.fillRect(0, 0, 32, 2); x.fillRect(0, 0, 2, 32);
  return ctx.createPattern(c, 'repeat');
}
