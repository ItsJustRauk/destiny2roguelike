# Void Descent

A top-down roguelite inspired by Destiny 2. Prototype: one class (Warlock), one subclass (Void).

## Play

Open `index.html` in a browser. No build step or server needed.

**Controls:** WASD move · mouse aim · left click shoot · R reload · Q grenade (hold to overcharge with Chaos Accelerant) · E or right click Pocket Singularity · Shift Rift · F Super · Esc pause and view build.

## What's in the prototype

- **Run structure:** 3 sectors, each with 4 encounters (2 to 3 waves) and a boss. Power rises each sector.
- **Void Warlock kit:** Vortex / Scatter / Axion Bolt / Magnetic grenades, Pocket Singularity melee, Healing or Empowering Rift, and Nova Bomb Cataclysm, Nova Bomb Vortex or Nova Warp.
- **Void verbs:** Devour, Volatile, Weaken, Overshield, Orbs of Power.
- **In-run rewards:** choose 1 of 3 after each room. Aspects (Feed the Void, Chaos Accelerant, Child of the Old Gods), Fragments (Echoes), weapon perks, stats and ability swaps. Each boss drops an Exotic choice (Contraverse Hold, Nezarec's Sin, Briarbinds, Skull of Dire Ahamkara, Nothing Manacles, Ophidian Aspect).
- **Meta progression:** Glimmer earned in runs is kept on death and spent at the Tower on permanent upgrades. Saved in the browser's localStorage.

## Code

- `js/data.js`: sectors, enemies, grenades, supers, upgrades, meta upgrades. Most balancing lives here.
- `js/game.js`: game loop, combat, abilities, rewards, UI and rendering.
