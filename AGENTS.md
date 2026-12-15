# AGENTS.md — Grand Block Auto

Guide for AI agents and contributors working in this repository. Read this
before editing code. Keep it updated when architecture, commands, or assets
conventions change.

## First check: branch

```bash
git branch --show-current   # expected: lovuong
git status --short --branch # lovuong...origin/lovuong
```

- Work on **`lovuong`** (tracks `origin/lovuong`). `main` also exists —
  do not work on it unless explicitly asked.
- Remote: `https://github.com/albertphat481/Grand-Block-Auto`
- Verify the branch before committing/pushing. If not on `lovuong`, stop
  and ask / switch (`git switch lovuong`) instead of assuming.

## What this project is

**Grand Block Auto** — a browser-based, GTA-style open-world driving/shooter
game ("Grand Block Auto by Andrew Studio", see `index.html` title).

- Vanilla JavaScript (ES modules, **no TypeScript, no framework**).
- Rendering/physics stack: `three` (^0.170) + `cannon-es` (^0.20) + `vite` (^6).
- Two selectable cities:
  - **Liberty City (GTA III)** — real GTA III map assets parsed at runtime
    (`src/world/Gta3MapLoader.js`).
  - **Block City** — procedural block-style city (`src/world/CityBuilder.js`),
    **single-player only**. Switching city reloads the game.
- Modes: **Solo** (offline, missions possible) and **Online free roam**
  (no missions; drive/explore/fight/chat). Online has **no server code in
  this repo** — see `src/net/OnlineManager.js` below.
- UI/HUD, lobby, settings, mobile controls are hand-written DOM in
  `index.html` + `src/style.css`, wired up in `src/main.js`.
- Default UI language is Vietnamese (`<html lang="vi">`); 8 languages total.

## Commands (from `package.json`)

```bash
npm install
npm run dev      # vite --host 127.0.0.1 --port 5173
npm run build    # vite build  -> dist/
npm run preview  # vite preview
```

There is **no** lint/typecheck/format script. Tests use Node's built-in
runner directly (no test script is defined):

```bash
node --test test/*.test.js
```

Run `npm run build` and `node --test test/*.test.js` before declaring a
change done. Also smoke-test manually with `npm run dev` — a passing build
does not prove the game loads (assets are fetched at runtime from `/game/`).

## Repository layout

```
index.html                  All DOM: lobby/overlay, HUD, minimap, mobile
                            buttons, settings & controls dialogs, inline
                            SVG weapon icons. IDs here are load-bearing —
                            src/main.js queries them by getElementById.
vite.config.js              Vite config + custom `gta3GameServerPlugin`
                            (dev-only middleware serving /game assets).
package.json                Scripts above; deps: three, cannon-es, vite.
public/
  game-logo.png             Browser tab / apple-touch icon.
  audio/*.wav               Fallback radio loops + miscom.wav.
  game/                     Vendored GTA III assets (~2,280 files):
    DATA/gta3.dat, default.ide, DATA/MAPS/**/*.ipl
    col/*.col               Collision files
    models/gta3.img (if present), models/districts/** (staunton, ...),
    models/loose/*.dff|*.txd, models/loose_manifest.json
src/
  main.js                   Entry point / god file (~3,600 lines). Wires
                            Three scene, CANNON world, lobby/settings UI,
                            HUD, input, weapons, missions, police, online,
                            rain/particles, game loop. Search here first;
                            expect existing handlers/state before adding new.
  i18n.js                   8-language dictionaries + t()/setLanguage().
  style.css                 Global stylesheet (~2,300 lines) for all DOM UI.
  audio/SoundEngine.js      WebAudio SFX/music engine (see below).
  net/OnlineManager.js      Online free-roam sync (MQTT + BroadcastChannel).
  player/PlayerController.js On-foot player: move, camera, weapons, health.
  vehicles/
    Car.js                  Player/AI vehicle physics (CANNON body).
                            MAX_VEHICLE_SPEED_KMH = 160 hard cap.
    AICar.js                Traffic AI; createRoadLoop() rectangular routes.
    CarModels.js            Procedural high-poly car meshes
                            (buildHighPolyCarMesh).
  world/
    Gta3MapLoader.js        Loads Liberty City: fetches .dat/.ide/.ipl,
                            builds meshes + collision. MAP_WORLD_SCALE=1.12.
    CityBuilder.js          Builds procedural Block City. Exports
                            CITY_BLOCK_SIZE=32, CITY_ROAD_WIDTH=18,
                            CITY_GRID_STEP.
    NPC.js                  Pedestrians incl. road-crossing / flee logic.
    PoliceOfficer.js        Police NPCs + wanted-star behaviour.
    HumanModel.js           Procedural humanoid meshes
                            (buildHighPolyHumanoid).
    MissionDirector.js      Solo missions, markers, timers, rewards.
    CutsceneDirector.js     Intro/mission camera cutscenes.
    StreetServices.js       Pickups/services: hospital, Pay 'n' Spray,
                            Ammu-Nation, safehouses, taxi points.
    ParticleFX.js           Muzzle/smoke/explosion particles.
    RainSystem.js           Rain weather FX.
  rw/                       GTA RenderWare asset parsers (pure, DOM-free
                            where possible — keep them testable):
    binaryReader.js         BinaryReader + RW_CHUNK chunk ids.
    dffParser.js            parseDff() — models.
    txdParser.js            parseTxd() — textures.
    colParser.js            parseCol() — collision.
    imgArchive.js           ImgArchive — reads GTA .img archives.
    mapParser.js            parseGtaDat(), parseIde(), parseIpl(), fetchText().
    assetManager.js         AssetManager — resolves/loads DFF+TXD by name.
    meshEnhancer.js         Geometry subdivision + normal-map generation.
    modelRedesigner.js      redesignModel(group, options) mesh restyling.
  ui/
    Minimap.js              Canvas minimap + full-map/GPS overlay logic.
    MobileControls.js       Touch joystick/buttons (DOM ids btn-* in index.html).
test/                       node:test suites (see Testing).
```

`.gitignore`: `node_modules/`, `dist/`, `*.log`, `.vscode/`, `Original file/`.

## How game assets are served (`vite.config.js`) — important

The dev server plugin decides the game root at startup, in this order:

1. `GTA3_LOCAL_GAME_ROOT` env var (must be an existing directory, else Vite throws),
2. `./Original file/` if it contains `models/gta3.img` (git-ignored local override),
3. `./public/game/` (the vendored copy).

Behaviour to know before touching asset loading:

- The plugin hooks `configureServer` only (dev). In production builds,
  `public/game/` is served statically by Vite — an external
  `GTA3_LOCAL_GAME_ROOT` is **not** picked up by `vite preview`/`dist`.
- `GET /game/models/loose_manifest.json` is generated on the fly from the
  resolved root when no such file exists there (cached per server). A
  checked-in manifest also lives at `public/game/models/loose_manifest.json`.
  If you add/rename loose `.dff`/`.txd` files, regenerate/refresh the
  manifest or lookups by basename will miss them.
- Requests support `Range` (206 responses); path traversal outside the
  game root is rejected (403); methods other than GET/HEAD are 405 when
  an external root is configured.
- Runtime fetches use absolute paths like `/game/DATA/gta3.dat`,
  `/game/models/...`, `/game/col/...`, `/game/audio/HEAD.wav`. Don't make
  them relative without checking the dev plugin + static serving.

### Coordinate gotcha

GTA III world coords are transformed before placement. In `src/main.js`:

```js
mapWorldPosition(x, y, z) // -> (x * MAP_WORLD_SCALE, y, 20 + (z - 20) * MAP_WORLD_SCALE)
```

with `MAP_WORLD_SCALE = 1.12` from `src/world/Gta3MapLoader.js`. Any new
Liberty City placement/route must go through this transform (and
`mapWorldRoute` for waypoint lists), not raw IDE/IPL coordinates.
Block City uses its own grid (`CITY_GRID_STEP`) — don't mix the two systems.

## Online multiplayer (`src/net/OnlineManager.js`)

No backend in this repo. `OnlineManager` syncs room players over two transports:

- **MQTT over public brokers** via WebSocket (`wss://broker.emqx.io:8084/mqtt`,
  `wss://broker.hivemq.com:8884/mqtt`), and
- **`BroadcastChannel`** (`gba_online_<room>`, lobby channel
  `gba_online_lobby`) for same-device/multi-tab play.

Packets include `state`, `chat`, `fire`, `leave`, lobby room listings.
Events are deduplicated by `mid` because the same packet can arrive over
both transports — preserve that dedup when editing `_handleMessage`.
Online is free-roam only: no missions, and Block City is solo-only, so
online implies the Liberty City map. Room codes default to `LIBERTY-1`
(`gba-room` localStorage key).

## Audio (`src/audio/SoundEngine.js`)

- Radio stations try `/game/audio/<NAME>.wav` first, falling back to
  `/audio/<name>.wav` preview loops in `public/audio/`.
- GTA SFX are read from `/game/audio/sfx.SDT` + ranged `/game/audio/sfx.RAW`.
- Engine, horn, siren and many effects are synthesized with WebAudio
  oscillators — no samples needed. Audio requires a user gesture; the
  lobby "start" click is what unlocks it.

## Controls & weapons (keep PC, mobile, help dialog, and i18n in sync)

Defined in `index.html` controls dialog + handled in `src/main.js` /
`src/player/PlayerController.js` / `src/ui/MobileControls.js`:

| PC | Action |
|---|---|
| `W A S D` / arrows | Move / drive |
| `Shift` | Sprint / accelerate |
| `Space` | Jump / handbrake-drift |
| `F` | Enter/exit vehicle |
| `E` | Interact (missions, shops, safehouse) |
| `R` / `H` / `V` / `N` | Radio / horn / camera / unstuck |
| `M` | Map (click/tap sets GPS) |
| `1`–`9` | Weapons (see below) |
| `T` | Chat (online) |
| `Tab` or click online badge | Player roster (online) |
| Mouse | Look, aim (right-click hold), fire |

Weapons (`WEAPONS` in `src/main.js`, icons `icon-*` in `index.html`):
`fist, pistol, uzi, shotgun, ak47, sniper, rpg, m16, minigun` — keys `1`–`9`.
Losing health to "WASTED" confiscates weapons back to fist (GTA III rule).

Mobile: joystick + `btn-*` touch buttons in `index.html` (gas/brake/drift/
steer/fire/aim/interact/radio/horn/unstuck/chat/roster/map/weapon buttons).
Any new PC action needs a mobile equivalent or an explicit reason not to.

## i18n (`src/i18n.js`) — 8 languages, all keys everywhere

Languages: `vi` (default), `en`, `zh`, `ja`, `ru`, `es`, `fr`, `de`.

- `t(key, {placeholder})` does `{name}` substitution; falls back
  `current -> en -> key`. `setLanguage()` persists to `gba-language`.
- Markup uses `data-i18n="key"` attributes; JS-built strings must use `t()`.
- **When adding a key, add it to all 8 dictionaries.** Note the file also
  applies later `Object.assign(dictionaries.xx, {...})` patches at the
  bottom (e.g. `gameModes`, `gpsSet`) — check there before duplicating keys.
- Hardcoded Vietnamese strings still exist in parts of `index.html`/
  `src/main.js`; prefer `t()` for anything new.

## Settings & localStorage keys

All prefixed `gba-` (search `localStorage` in `src/main.js` before adding):

`gba-language`, `gba-platform` (pc/mobile), `gba-quality`
(auto/high/medium/low), `gba-map-mode` (`gta3`/`block`), `gba-nickname`,
`gba-room`, `gba-raytracing`, `gba-audio-enabled`, `gba-sfx-volume`,
`gba-camera-sensitivity`. "Ray tracing" is enhanced shadows/lighting only —
WebGL has no hardware ray tracing; don't promise real RT in UI copy.

## Code conventions

- Plain ES modules (`"type": "module"`), named exports; classes for systems
  (`PlayerController`, `Car`, `NPC`, ...), plain functions for parsers.
- Match the surrounding file: single quotes, semicolons, 2-space indent,
  `camelCase` functions/variables, `PascalCase` classes/files.
- Constructors commonly receive `(scene, cannonWorld, worldMaterial, ...)`.
  Three.js objects and CANNON bodies are paired — update both sides.
- `src/rw/*` parsers should stay free of DOM/Three scene coupling so they
  remain unit-testable under `node --test` (current tests import them,
  `three`, and `cannon-es` directly in Node).
- No build-time codegen, no CSS framework: `src/style.css` is global.
  Scope new CSS under existing component ids/classes; IDs in `index.html`
  are referenced from `src/main.js` — renaming one without the other breaks
  the game silently (null lookups guarded in places, not everywhere).
- Performance matters (mobile/browser): reuse geometries/materials where
  the neighbouring code does (`HumanModel.getHumanoidGeometries`,
  `CarModels`), avoid per-frame allocations in update loops, and respect
  the quality settings (auto/high/medium/low) when adding effects.

## Working on features

1. Identify the owning system from the layout above; grep `src/main.js`
   for existing state/handlers for that feature first (it is large and
   holds lobby, HUD, input, loop, and mission wiring).
2. HUD/UI change = touch all of: `index.html` (element + `data-i18n`),
   `src/style.css`, `src/main.js` (wiring), `src/i18n.js` (8 dictionaries),
   and `MobileControls` if it's an action.
3. Map/world change = decide which city it belongs to (Liberty vs Block)
   and use that coordinate system (see gotcha above).
4. New asset = put it under the right `public/game/...` subtree, keep
   `.dff`/`.txd` basename pairing, refresh `loose_manifest.json` if loose.
   Don't commit `Original file/` contents or `node_modules/`/`dist/`.
5. Add/extend a test in `test/` if the logic is Node-testable (parsers,
   car physics caps, online packet handling, map-loader pure helpers).

## Testing

```bash
node --test test/*.test.js
```

Existing suites:

- `test/Car.test.js` — 160 km/h cap, collision speed cap, crash-damage rules.
- `test/ColParser.test.js` — `.col` parsing (+ `mapParser` helpers).
- `test/Gta3MapLoader.test.js` — loader helpers/constants.
- `test/OnlineManager.test.js` — chat/fire dedup by `mid`, remote
  player/car state sync, leave handling (via `_handleMessage` directly).

Tests import `three`/`cannon-es` headlessly — construct minimal
`THREE.Scene`/`CANNON.World` fixtures like `Car.test.js` does rather than
booting `main.js` (which needs DOM/WebGL). There is no E2E/browser test;
verify gameplay manually via `npm run dev`, checking the browser console
for `/game/...` 404s and lost asset loads, on both maps and both
platforms (PC + mobile controls) when input is touched.

## Git conventions

- Branch: `lovuong` (see top). Commit subjects in history are short
  imperative summaries ("Add multilingual game interface",
  "Polish game mode selection menu") — write descriptive subjects like
  those, not one-word messages.
- Don't commit `node_modules/`, `dist/`, `Original file/`, logs, or `.vscode/`.
- Asset commits under `public/game/` are large/binary — only include them
  when the change genuinely adds assets, and update the loose manifest.

## Known sharp edges

- `src/main.js` and `src/style.css` are very large single files; use search
  (`grep -n`) instead of guessing line numbers.
- `index.html` weapon/HUD icons are long inline SVGs keyed by `icon-*` ids.
- Playing audio before the start-button gesture will be blocked by browsers.
- Online depends on third-party public MQTT brokers and BroadcastChannel;
  failures there are environmental, not necessarily regressions — same-tab
  BroadcastChannel play is the reliable local test.
- Building does not validate runtime `/game/` asset fetches (see Commands).
