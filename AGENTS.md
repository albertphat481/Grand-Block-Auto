# AGENTS.md — Grand Block Auto

Guide for AI agents and contributors. Read before editing; keep updated when
architecture, commands, or asset conventions change. For controls, the
in-game help dialog in `index.html` is the source of truth — do not duplicate
it here.

## Project

Browser-based GTA-style open-world driving/shooter. Vanilla JavaScript
(ES modules, no TypeScript/framework); `three` for rendering, `cannon-es`
for physics, `vite` for dev/build.

- **Cities:** Liberty City (GTA III assets parsed at runtime,
  `src/world/Gta3MapLoader.js`) and Block City (procedural,
  `src/world/CityBuilder.js`, **solo only**; switching city reloads).
- **Modes:** Solo (offline, missions) and Online free roam (no missions).
  Online implies Liberty City. There is **no server/backend in this repo**.
- **UI:** hand-written DOM in `index.html` + global `src/style.css`, wired
  in `src/main.js`. Default language Vietnamese; 8 languages total.

## Commands

```bash
npm install
npm run dev      # vite, http://127.0.0.1:5173
npm run build    # -> dist/
npm run preview
node --test test/*.test.js   # no test/lint/typecheck script in package.json
```

Before declaring done: run build + tests, and smoke-test manually with
`npm run dev`. A passing build does **not** prove the game loads — assets
are fetched at runtime from `/game/...`; check the console for 404s.

## Layout

```text
index.html            All DOM: lobby, HUD, minimap, mobile buttons,
                      settings/controls dialogs, inline SVG icons.
                      IDs are load-bearing (queried from src/main.js).
src/main.js           Entry point / god file (~3.6k lines): scene, physics
                      world, lobby/settings, HUD, input, weapons, missions,
                      police, online, loop. Search here first for existing
                      state/handlers before adding new ones.
src/style.css         Global stylesheet for all DOM UI (no CSS framework).
src/i18n.js           8-language dictionaries, t(), setLanguage().
src/audio/            SoundEngine.js — WebAudio SFX/music.
src/net/              OnlineManager.js — online sync (see below).
src/player/           PlayerController.js — on-foot movement/camera/weapons.
src/vehicles/         Car.js (160 km/h hard cap), AICar.js, CarModels.js.
src/world/            Gta3MapLoader.js, CityBuilder.js, NPC.js,
                      PoliceOfficer.js, HumanModel.js, MissionDirector.js,
                      CutsceneDirector.js, StreetServices.js,
                      ParticleFX.js, RainSystem.js.
src/rw/               RenderWare parsers: binaryReader, dffParser,
                      txdParser, colParser, imgArchive, mapParser,
                      assetManager, meshEnhancer, modelRedesigner.
src/ui/               Minimap.js, MobileControls.js.
public/game/          Vendored GTA III assets (DATA, col, models, audio).
public/audio/         Fallback radio loops.
test/                 node:test suites.
```

## Assets & coordinates

- Runtime fetches use absolute paths (`/game/DATA/gta3.dat`,
  `/game/models/...`, `/game/col/...`, `/game/audio/...`). Check both the
  dev plugin and static production serving in `vite.config.js` before
  changing how assets are served or addressed; dev may resolve an
  external game root, builds serve `public/game/` statically.
- New loose models: keep `.dff`/`.txd` basename pairs under
  `public/game/models/loose/` and refresh `loose_manifest.json`.
- Liberty City placements/routes must go through `mapWorldPosition()` /
  `mapWorldRoute()` in `src/main.js` (`MAP_WORLD_SCALE = 1.12` in
  `Gta3MapLoader.js`) — never raw IDE/IPL coordinates. Block City uses its
  own grid (`CITY_GRID_STEP` in `CityBuilder.js`); don't mix the systems.

## Cross-cutting rules

### UI / HUD changes touch everything

`index.html` (element + `data-i18n`) + `src/style.css` + `src/main.js`
(wiring) + `src/i18n.js` (all dictionaries) + `src/ui/MobileControls.js`
if it's an action. Renaming an `index.html` ID without updating
`src/main.js` breaks silently.

### i18n

Languages `vi` (default), `en`, `zh`, `ja`, `ru`, `es`, `fr`, `de`.
**Add every key to all 8 dictionaries** (check for later `Object.assign`
patches at the bottom of `src/i18n.js` before duplicating). Markup uses
`data-i18n`; JS-built strings must use `t(key, {placeholder})`. Prefer
`t()` over new hardcoded strings.

### Controls & weapons

Keep PC input, mobile touch buttons (`btn-*` in `index.html`), help
dialog, and i18n in sync — any new PC action needs a mobile equivalent or
an explicit reason. Weapons are defined in `WEAPONS` (`src/main.js`,
keys `1`–`9`) with icons `icon-*` in `index.html`.

### Online (`src/net/OnlineManager.js`)

No backend: sync over public MQTT-over-WebSocket brokers plus
`BroadcastChannel` for same-device/multi-tab play. Packets (`state`,
`chat`, `fire`, `leave`, room listings) can arrive via both transports —
preserve deduplication by `mid` in `_handleMessage`. Public-broker
failures are environmental; multi-tab BroadcastChannel is the reliable
local test.

### Audio (`src/audio/SoundEngine.js`)

Radio tries `/game/audio/<NAME>.wav`, falling back to `/audio/` preview
loops; GTA SFX come from `sfx.SDT` + ranged `sfx.RAW`; engine/horn/siren
etc. are synthesized. Browsers block audio before a user gesture — the
lobby start click unlocks it.

### Settings

Persisted settings use `gba-`-prefixed `localStorage` keys — search
`localStorage` in `src/main.js` before adding one. "Ray tracing" in UI
copy is enhanced shadows/lighting only; don't promise real RT.

## Code conventions

- Match surrounding style: single quotes, semicolons, 2-space indent,
  `camelCase` functions/vars, `PascalCase` classes/files, named exports.
- Classes for systems (`PlayerController`, `Car`, ...), plain functions
  for parsers. Constructors often take `(scene, cannonWorld,
  worldMaterial, ...)`; Three objects and CANNON bodies are paired —
  update both sides.
- Keep `src/rw/*` parsers free of DOM/Three-scene coupling so they stay
  unit-testable under `node --test`.
- Performance (mobile/browser): reuse geometries/materials like
  neighbouring code, avoid per-frame allocations in update loops, respect
  quality settings (auto/high/medium/low) for new effects.
- Culling: Three.js provides per-object frustum and backface culling via
  material `side`. Keep static merges spatially chunked — GTA III regions use
  `mergeStaticMeshes(root, { chunkSize: 320 })` so merged volumes stay local
  and remain cullable. Do not re-merge a whole stream into one bounding
  volume. `OcclusionCuller` (src/world/OcclusionCuller.js) is a conservative
  CPU AABB culler for dynamic cars/pedestrians and GTA III chunks; register
  new cullable roots with `addEntry(object, localBox)` and expose occluder
  volumes when adding static geometry. `?no-occlusion` disables the CPU pass.
- Large single files (`src/main.js`, `src/style.css`) — use search, don't
  guess line numbers.

## Working on features

1. Find the owning system in Layout; grep `src/main.js` for existing
   state/handlers first.
2. UI change: see cross-cutting checklist above.
3. Map change: decide city first, then use its coordinate system.
4. Assets: correct `public/game/...` subtree, keep pairs + manifest.
5. Add/extend a `test/` suite when logic is Node-testable (parsers, car
   physics, online packets, pure loader helpers).

## Testing

```bash
node --test test/*.test.js
```

Tests import `three`/`cannon-es` headlessly with minimal fixtures (see
`test/Car.test.js`) — don't boot `main.js` (needs DOM/WebGL). No E2E;
verify gameplay manually on both maps, and both PC/mobile when input is
touched, watching for `/game/...` 404s in the console.

## Git

- Check current branch (`git branch --show-current`, `git status`)
  before committing/pushing; work on the branch you're asked to.
- Short descriptive imperative subjects ("Add multi-language HUD").
- Don't commit ignored/generated paths (`node_modules/`, `dist/`, logs,
  editor config). `public/game/` asset commits are large/binary — include
  only when genuinely adding assets, with manifest updates.
