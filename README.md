# Void Descent

A top-down space-magic roguelite with chibi pixel art. Original characters, enemies and ability names.

## Play

Open `index.html` in a browser. No build step or server needed.

**Controls:** WASD move · mouse aim · left click shoot · R reload · Q grenade · E or right click melee · Shift class ability · F Super · Space Super move (blink, dodge or dash during some Supers) · Esc pause and view build.

## What's in the demo

- **3 classes:** Stalker (fast, Dodge, Revolver), Arcanist (caster, Rift, Sidearm), Bulwark (tank, Barricade, Scattergun).
- **3 elements each:** Flare (Burn, Ignite, Blazing, Mending, Embers), Storm (Shock, Daze, Surge, Sparks), Void (Weaken, Volatile, Feast, Overshield, Invisibility). That makes 9 kits, each with its own grenades, melees, Supers, 3 aspects and 3 exotics.
- **Run structure:** 3 sectors, each with 4 encounters and a boss. After each room you pick 1 of 3 rewards: aspects, element fragments, weapon perks, stats or ability swaps. Bosses drop an exotic choice.
- **Meta progression:** Glint is kept on death and spent at the Spire on permanent upgrades. Saved in the browser's localStorage.

## Code

- `js/data.js`: sectors, enemies, meta upgrades.
- `js/kits.js`: elements, weapons, classes, class abilities, grenades, melees, Supers, the 9 kits and every upgrade (with hooks).
- `js/sprites.js`: 16x16 pixel sprites, tinted per element.
- `js/game.js`: engine (combat, statuses, zones, Supers, rewards, UI, rendering).
