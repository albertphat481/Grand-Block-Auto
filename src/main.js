import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { CityBuilder, CITY_GRID_STEP } from './world/CityBuilder.js';
import { PlayerController } from './player/PlayerController.js';
import { Car, MAX_VEHICLE_SPEED_KMH } from './vehicles/Car.js';
import { AICar, createRoadLoop } from './vehicles/AICar.js';
import { NPC } from './world/NPC.js';
import { PoliceOfficer } from './world/PoliceOfficer.js';
import { StreetServices } from './world/StreetServices.js';
import { MissionDirector } from './world/MissionDirector.js';
import { RainSystem } from './world/RainSystem.js';
import { ParticleFX } from './world/ParticleFX.js';
import { shotRaycast } from './world/shotRaycast.js';
import { Gta3MapLoader, MAP_WORLD_SCALE } from './world/Gta3MapLoader.js';
import { Minimap } from './ui/Minimap.js';
import { FrameProfiler } from './ui/FrameProfiler.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { OnlineManager } from './net/OnlineManager.js';
import { t, setLanguage, getSavedLanguage } from './i18n.js';
import { keymap, bindKeymapPanel } from './input/KeymapManager.js';
import { ActivityDirector } from './world/ActivityDirector.js';
import { OcclusionCuller } from './world/OcclusionCuller.js';

function mapWorldPosition(x, y, z) {
  return new THREE.Vector3(
    x * MAP_WORLD_SCALE,
    y,
    20 + (z - 20) * MAP_WORLD_SCALE
  );
}

function mapWorldRoute(points) {
  return points.map((point) => {
    const position = mapWorldPosition(point.x, 0, point.y);
    return new THREE.Vector2(position.x, position.z);
  });
}

const container = document.getElementById('game-container');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('start-btn');
const startStatus = document.getElementById('start-status');
const gameMenuToggle = document.getElementById('game-menu-toggle');
const activityHud = document.getElementById('activity-hud');
const activityTitle = document.getElementById('activity-title');
const activityStatus = document.getElementById('activity-status');
const activityRanking = document.getElementById('activity-ranking');
const activityToggle = document.getElementById('activity-toggle');
const activityNext = document.getElementById('activity-next');
const activityClose = document.getElementById('activity-close');
let gameReady = false;
const lastSafePositions = new WeakMap();
let monitoredBody = null;
let unsupportedDuration = 0;
const interactPrompt = document.getElementById('interact-prompt');
const hudClock = document.getElementById('hud-clock');
const hudMoney = document.getElementById('hud-money');
const radioHud = document.getElementById('radio-hud');
const vehicleNameHud = document.getElementById('vehicle-name-hud');
const speedometerHud = document.getElementById('speedometer-hud');
const missionHud = document.getElementById('mission-hud');
const missionText = document.getElementById('mission-text');
const missionTimerEl = document.getElementById('mission-timer');
const centerBanner = document.getElementById('center-banner');
const bannerTitle = document.getElementById('banner-title');
const bannerSub = document.getElementById('banner-sub');
const wastedOverlay = document.getElementById('wasted-overlay');
const healthFillEl = document.querySelector('.health-fill');
const healthValEl = document.querySelector('.gta-bar-wrap[title="Máu"] .bar-val');
const iconFist = document.getElementById('icon-fist');
const iconPistol = document.getElementById('icon-pistol');
const iconUzi = document.getElementById('icon-uzi');
const iconShotgun = document.getElementById('icon-shotgun');
const iconAk47 = document.getElementById('icon-ak47');
const iconSniper = document.getElementById('icon-sniper');
const iconRpg = document.getElementById('icon-rpg');
const iconM16 = document.getElementById('icon-m16');
const iconMinigun = document.getElementById('icon-minigun');
const weaponAmmoEl = document.getElementById('weapon-ammo');
const crosshair = document.getElementById('crosshair');
const helpToggle = document.getElementById('help-toggle');
const controlsDialog = document.getElementById('controls-dialog');
const controlsClose = document.getElementById('controls-close');
const controlsPcTab = document.getElementById('controls-pc-tab');
const controlsMobileTab = document.getElementById('controls-mobile-tab');
const controlsKeymapTab = document.getElementById('controls-keymap-tab');
const controlsPcPanel = document.getElementById('controls-pc-panel');
const controlsMobilePanel = document.getElementById('controls-mobile-panel');
const controlsKeymapPanel = document.getElementById('controls-keymap-panel');
bindKeymapPanel(document.getElementById('keymap-bindings'), document.getElementById('keymap-reset'));
const lobbyControlsBtn = document.getElementById('lobby-controls-btn');
let controlsOpener = null;
const wantedStarEls = Array.from(document.querySelectorAll('#wanted-stars .star'));
const minimap = new Minimap(document.getElementById('minimap-canvas'));
const worldMapCanvas = document.getElementById('world-map-canvas');
const worldMap = new Minimap(worldMapCanvas);
const worldMapTitle = document.getElementById('world-map-title');
const mapToggle = document.getElementById('map-toggle');
const mapDialog = document.getElementById('world-map-dialog');
const mapClose = document.getElementById('map-close');
const mapZoomInBtn = document.getElementById('map-zoom-in');
const mapZoomOutBtn = document.getElementById('map-zoom-out');
const mapCenterBtn = document.getElementById('map-center-player');
const mapClearGpsBtn = document.getElementById('map-clear-gps');
const mapGpsStatus = document.getElementById('map-gps-status');
const soundEngine = new SoundEngine();
let worldMapOpen = false;
let nextWorldMapRender = 0;
let gpsWaypoint = null;

// Lobby & Online UI elements
const modeSoloBtn = document.getElementById('mode-solo-btn');
const modeOnlineBtn = document.getElementById('mode-online-btn');
const lobbyOnlinePanel = document.getElementById('lobby-online-panel');
const lobbyNicknameInput = document.getElementById('lobby-nickname');
const lobbyRoomInput = document.getElementById('lobby-room');
const lobbyRandomRoomBtn = document.getElementById('lobby-random-room');
const lobbyCopyLinkBtn = document.getElementById('lobby-copy-link');
const lobbyPlatformSelect = document.getElementById('lobby-platform');
const lobbyQualitySelect = document.getElementById('lobby-quality');
const lobbyMapSelect = document.getElementById('lobby-map-select');
const languageSelect = document.getElementById('language-select');
const pcProfileSummary = document.getElementById('pc-profile-summary');
const pcProfileCpu = document.getElementById('pc-profile-cpu');
const pcProfileMemory = document.getElementById('pc-profile-memory');
const pcProfileGpu = document.getElementById('pc-profile-gpu');
const pcProfileGrade = document.getElementById('pc-profile-grade');
const pcProfileRecommendation = document.getElementById('pc-profile-recommendation');
const fpsCounter = document.getElementById('fps-counter');
const fpsValue = document.getElementById('fps-value');
const rayTracingToggle = document.getElementById('setting-raytracing');
const audioToggle = document.getElementById('setting-audio');
const sfxVolumeInput = document.getElementById('setting-sfx-volume');
const sfxVolumeValue = document.getElementById('sfx-volume-value');
const sensitivityInput = document.getElementById('setting-camera-sensitivity');
const sensitivityValue = document.getElementById('camera-sensitivity-value');
const calibrateControlsBtn = document.getElementById('calibrate-controls');
const fpsLimitSelect = document.getElementById('setting-fps-limit');
let fpsLimit = localStorage.getItem('gba-fps-limit') || '0';
if (fpsLimitSelect) fpsLimitSelect.value = ['0', '60', '120', 'unlimited'].includes(fpsLimit) ? fpsLimit : '0';
else fpsLimit = '0';
let lastRenderedAt = 0;
fpsLimitSelect?.addEventListener('change', () => {
  fpsLimit = fpsLimitSelect.value;
  localStorage.setItem('gba-fps-limit', fpsLimit);
  lastRenderedAt = 0;
});
let fpsFrameCount = 0;
let fpsSampleStart = performance.now();
const mobileControlsEl = document.getElementById('mobile-controls');
const mobileFootLeft = document.getElementById('mobile-foot-left');
const mobileFootRight = document.getElementById('mobile-foot-right');
const mobileDriveLeft = document.getElementById('mobile-drive-left');
const mobileDriveRight = document.getElementById('mobile-drive-right');
const mobileMoreToggle = document.getElementById('mobile-more-toggle');
const mobileUtilityPanel = document.getElementById('mobile-utility-panel');
const touchJoystickEl = document.getElementById('touch-joystick');
const joystickKnobEl = document.getElementById('joystick-knob');
const lobbyRoomsList = document.getElementById('lobby-rooms-list');
const lobbyRoomsCount = document.getElementById('lobby-rooms-count');
const onlineBadge = document.getElementById('online-badge');
const onlineStatusText = document.getElementById('online-status-text');
const onlineChatPanel = document.getElementById('online-chat-panel');
const onlineChatLog = document.getElementById('online-chat-log');
const onlineChatInput = document.getElementById('online-chat-input');
const onlineRoster = document.getElementById('online-roster');
const rosterRoomTitle = document.getElementById('roster-room-title');
const rosterList = document.getElementById('roster-list');
let rosterOpen = false;
let nextRosterRefresh = 0;

let lobbyMode = 'solo'; // 'solo' | 'online'
if (languageSelect) languageSelect.value = getSavedLanguage();
setLanguage(getSavedLanguage());
languageSelect?.addEventListener('change', (event) => {
  setLanguage(event.target.value);
  updateMapSelectionStatus();
  renderLobbyRooms(latestLobbyRooms);
  if (pcProfileRecommendation) {
    pcProfileRecommendation.textContent = t(graphicsQuality === 'high' ? 'recommendHigh' : graphicsQuality === 'medium' ? 'recommendMedium' : 'recommendLow');
  }
  if (worldMapOpen) updateMapGpsUi();
});
const defaultPlatform =
  window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 900
    ? 'mobile'
    : 'pc';
let controlMode = localStorage.getItem('gba-platform') || defaultPlatform;
let graphicsPreference = localStorage.getItem('gba-quality') || 'auto';
if (!['auto', 'high', 'medium', 'low'].includes(graphicsPreference)) graphicsPreference = 'auto';
let graphicsQuality = graphicsPreference === 'auto' ? 'medium' : graphicsPreference;
let selectedMapMode = localStorage.getItem('gba-map-mode') === 'block' ? 'block' : 'gta3';
const bootMapMode = selectedMapMode;
let activeVehicle = null;
if (lobbyNicknameInput) {
  lobbyNicknameInput.value = localStorage.getItem('gba-nickname') || 'Claude';
}
if (lobbyRoomInput) {
  lobbyRoomInput.value = localStorage.getItem('gba-room') || 'LIBERTY-1';
}
if (lobbyPlatformSelect) {
  lobbyPlatformSelect.value = controlMode;
}
if (lobbyQualitySelect) {
  lobbyQualitySelect.value = graphicsPreference;
}
if (lobbyMapSelect) {
  lobbyMapSelect.value = selectedMapMode;
}

function updateMapSelectionStatus() {
  if (!gameReady || !startBtn) return;
  const needsReload = selectedMapMode !== bootMapMode;
  if (needsReload) {
    const mapName = selectedMapMode === 'block' ? 'BLOCK CITY' : 'LIBERTY CITY';
    startBtn.textContent = t('loadMap', { map: mapName });
    if (startStatus) startStatus.textContent = t('willLoadMap', { map: mapName });
    return;
  }
  startBtn.textContent = t(lobbyMode === 'online' ? 'joinOnline' : 'start');
  if (startStatus && gameReady) startStatus.textContent = t(bootMapMode === 'block' ? 'readyBlock' : 'readyLiberty');
}

lobbyMapSelect?.addEventListener('change', (event) => {
  selectedMapMode = event.target.value === 'block' ? 'block' : 'gta3';
  localStorage.setItem('gba-map-mode', selectedMapMode);
  updateMapSelectionStatus();
});

function applyControlMode(mode) {
  controlMode = mode === 'mobile' ? 'mobile' : 'pc';
  localStorage.setItem('gba-platform', controlMode);
  if (mobileControlsEl) {
    mobileControlsEl.classList.toggle('hidden', controlMode !== 'mobile');
  }
  if (controlMode === 'mobile') {
    document.exitPointerLock?.();
    const inCar = Boolean(activeVehicle);
    mobileFootLeft?.classList.toggle('hidden', inCar);
    mobileFootRight?.classList.toggle('hidden', inCar);
    mobileDriveLeft?.classList.toggle('hidden', !inCar);
    mobileDriveRight?.classList.toggle('hidden', !inCar);
  } else {
    mobileUtilityPanel?.classList.add('hidden');
    mobileMoreToggle?.setAttribute('aria-expanded', 'false');
  }
}
applyControlMode(controlMode);
lobbyPlatformSelect?.addEventListener('change', (e) => {
  applyControlMode(e.target.value);
  applyQualityPreset(graphicsQuality);
});

let latestLobbyRooms = [];
function renderLobbyRooms(rooms) {
  if (!lobbyRoomsList) return;
  latestLobbyRooms = rooms;
  if (lobbyRoomsCount) {
    lobbyRoomsCount.textContent = t('roomCount', { count: rooms.length });
  }
  lobbyRoomsList.textContent = '';
  if (!rooms.length) {
    const empty = document.createElement('div');
    empty.className = 'lobby-rooms-empty';
    empty.textContent = t('noRooms');
    lobbyRoomsList.appendChild(empty);
    return;
  }
  for (const r of rooms) {
    const row = document.createElement('div');
    row.className = 'lobby-room-item';

    const meta = document.createElement('div');
    meta.className = 'lobby-room-meta';
    const nameEl = document.createElement('span');
    nameEl.className = 'lobby-room-name';
    nameEl.textContent = r.room;
    const subEl = document.createElement('span');
    subEl.className = 'lobby-room-sub';
    subEl.textContent = t('roomHost', { host: r.host, count: r.players });
    meta.append(nameEl, subEl);

    const joinBtn = document.createElement('button');
    joinBtn.type = 'button';
    joinBtn.className = 'lobby-room-join';
    joinBtn.textContent = t('join');
    joinBtn.addEventListener('click', () => {
      if (lobbyRoomInput) lobbyRoomInput.value = r.room;
      setLobbyMode('online');
      if (gameReady) requestLock();
    });

    row.append(meta, joinBtn);
    lobbyRoomsList.appendChild(row);
  }
}

function setLobbyMode(mode) {
  lobbyMode = mode;
  modeSoloBtn?.classList.toggle('active', mode === 'solo');
  modeSoloBtn?.setAttribute('aria-selected', String(mode === 'solo'));
  modeOnlineBtn?.classList.toggle('active', mode === 'online');
  modeOnlineBtn?.setAttribute('aria-selected', String(mode === 'online'));
  lobbyOnlinePanel?.classList.toggle('hidden', mode !== 'online');
  if (mode === 'online' && !overlay.classList.contains('hidden')) {
    onlineManager?.startLobbyDiscovery(renderLobbyRooms);
  } else {
    onlineManager?.stopLobbyDiscovery();
  }
  if (gameReady) {
    updateMapSelectionStatus();
  }
}

modeSoloBtn?.addEventListener('click', () => setLobbyMode('solo'));
modeOnlineBtn?.addEventListener('click', () => setLobbyMode('online'));
lobbyRandomRoomBtn?.addEventListener('click', () => {
  if (lobbyRoomInput) {
    lobbyRoomInput.value = `LIBERTY-${Math.floor(100 + Math.random() * 900)}`;
  }
});
lobbyCopyLinkBtn?.addEventListener('click', async () => {
  const room = (lobbyRoomInput?.value || 'LIBERTY-1').trim().toUpperCase();
  const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(room)}`;
  try {
    await navigator.clipboard?.writeText(url);
    lobbyCopyLinkBtn.textContent = t('copied');
    setTimeout(() => {
      lobbyCopyLinkBtn.textContent = t('invite');
    }, 1800);
  } catch {
    if (startStatus) startStatus.textContent = `LINK PHÒNG: ${url}`;
  }
});

const urlRoomParam = new URLSearchParams(window.location.search).get('room');
if (urlRoomParam && lobbyRoomInput) {
  lobbyRoomInput.value = urlRoomParam.trim().toUpperCase().slice(0, 20);
}

function appendChatMessage(sender, text) {
  if (!onlineChatLog) return;
  const line = document.createElement('div');
  line.className = 'chat-msg';
  const b = document.createElement('b');
  b.textContent = `${sender}: `;
  line.appendChild(b);
  line.appendChild(document.createTextNode(text));
  onlineChatLog.appendChild(line);
  while (onlineChatLog.children.length > 6) {
    onlineChatLog.removeChild(onlineChatLog.firstChild);
  }
}

function updateMapGpsUi(px = 0, pz = 20) {
  if (!mapGpsStatus) return;
  if (gpsWaypoint) {
    const distM = Math.round(Math.hypot(gpsWaypoint.x - px, gpsWaypoint.z - pz));
    mapGpsStatus.textContent = t('gpsSet', { distance: distM, zoom: worldMap.zoom.toFixed(1) });
    mapClearGpsBtn?.classList.remove('hidden');
  } else {
    const cityName = bootMapMode === 'block' ? 'BLOCK CITY' : 'LIBERTY CITY';
    mapGpsStatus.textContent = t('gpsReady', { city: cityName, zoom: worldMap.zoom.toFixed(1) });
    mapClearGpsBtn?.classList.add('hidden');
  }
}

speedometerHud.title = `Speed limit: ${MAX_VEHICLE_SPEED_KMH} km/h`;
speedometerHud.setAttribute(
  'aria-label',
  `Vehicle speed, maximum ${MAX_VEHICLE_SPEED_KMH} kilometres per hour`
);

function setWorldMapOpen(open) {
  worldMapOpen = open;
  mapDialog.classList.toggle('hidden', !open);
  mapDialog.setAttribute('aria-hidden', String(!open));
  mapToggle.setAttribute('aria-expanded', String(open));
  if (open) {
    nextWorldMapRender = 0;
    // Draw immediately: the animation loop pauses behind the lobby overlay,
    // so opening the map before starting a session would otherwise show a blank canvas.
    if (worldMap.roadBounds) {
      const focus = activeVehicle ? activeVehicle.body.position : player.body.position;
      updateMapGpsUi(focus.x, focus.z);
      worldMap.renderWorldMap(focus.x, focus.z, player.cameraYaw, [], gpsWaypoint);
    }
    mapClose.focus();
  } else {
    mapToggle.blur();
    document.activeElement?.blur();
  }
}

function selectControlsDevice(mode) {
  const mobile = mode === 'mobile';
  const keymaps = mode === 'keymaps';
  controlsMobileTab?.setAttribute('aria-selected', String(mobile));
  controlsKeymapTab?.setAttribute('aria-selected', String(keymaps));
  controlsPcTab?.setAttribute('aria-selected', String(!mobile && !keymaps));
  controlsPcPanel?.classList.toggle('hidden', mobile || keymaps);
  controlsMobilePanel?.classList.toggle('hidden', !mobile);
  controlsKeymapPanel?.classList.toggle('hidden', !keymaps);
}

function setControlsOpen(open) {
  controlsDialog?.classList.toggle('hidden', !open);
  controlsDialog?.setAttribute('aria-hidden', String(!open));
  if (open) {
    controlsOpener = document.activeElement;
    selectControlsDevice(controlMode);
    controlsClose?.focus();
  } else {
    if (controlsOpener instanceof HTMLElement && controlsOpener.isConnected) controlsOpener.focus();
    controlsOpener = null;
  }
}

helpToggle.addEventListener('click', () => setControlsOpen(true));
lobbyControlsBtn?.addEventListener('click', () => setControlsOpen(true));
controlsClose?.addEventListener('click', () => setControlsOpen(false));
controlsPcTab?.addEventListener('click', () => selectControlsDevice('pc'));
controlsMobileTab?.addEventListener('click', () => selectControlsDevice('mobile'));
controlsKeymapTab?.addEventListener('click', () => selectControlsDevice('keymaps'));
controlsDialog?.addEventListener('click', (event) => {
  if (event.target === controlsDialog) setControlsOpen(false);
});
controlsDialog?.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    setControlsOpen(false);
  }
  if (event.key === 'Tab') {
    event.preventDefault();
    controlsClose?.focus();
  }
});
mapToggle.addEventListener('click', () => {
  mapToggle.blur();
  setWorldMapOpen(true);
});
mapClose.addEventListener('click', () => setWorldMapOpen(false));
mapZoomInBtn?.addEventListener('click', () => {
  worldMap.zoomBy(1.35);
  nextWorldMapRender = 0;
});
mapZoomOutBtn?.addEventListener('click', () => {
  worldMap.zoomBy(1 / 1.35);
  nextWorldMapRender = 0;
});
mapCenterBtn?.addEventListener('click', () => {
  const fp = activeVehicle ? activeVehicle.body.position : player.body.position;
  worldMap.centerOn(fp.x, fp.z);
  nextWorldMapRender = 0;
});
mapClearGpsBtn?.addEventListener('click', () => {
  gpsWaypoint = null;
  nextWorldMapRender = 0;
  nextMinimapRender = 0;
});
mapDialog.addEventListener('click', (event) => {
  if (event.target === mapDialog) setWorldMapOpen(false);
});
mapDialog.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return;
  event.preventDefault();
  mapClose.focus();
});

// Interactive World Map pan, wheel-zoom & click-to-set GPS Waypoint
let mapDragging = false;
let mapDragMoved = false;
let mapDragLastX = 0;
let mapDragLastY = 0;
worldMapCanvas?.addEventListener('wheel', (e) => {
  if (!worldMapOpen) return;
  e.preventDefault();
  worldMap.zoomBy(e.deltaY < 0 ? 1.22 : 1 / 1.22);
  nextWorldMapRender = 0;
}, { passive: false });
worldMapCanvas?.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  mapDragging = true;
  mapDragMoved = false;
  mapDragLastX = e.clientX;
  mapDragLastY = e.clientY;
});
window.addEventListener('mousemove', (e) => {
  if (!mapDragging || !worldMapOpen) return;
  const dx = e.clientX - mapDragLastX;
  const dy = e.clientY - mapDragLastY;
  if (Math.hypot(dx, dy) > 3) mapDragMoved = true;
  mapDragLastX = e.clientX;
  mapDragLastY = e.clientY;
  worldMap.panByScreenDelta(dx, dy);
  nextWorldMapRender = 0;
});
window.addEventListener('mouseup', (e) => {
  if (!mapDragging) return;
  mapDragging = false;
  if (!mapDragMoved && worldMapOpen && e.target === worldMapCanvas) {
    const pt = worldMap.screenToWorld(e.clientX, e.clientY);
    if (pt) {
      gpsWaypoint = pt;
      nextWorldMapRender = 0;
      nextMinimapRender = 0;
    }
  }
});

// 1. Scene & Twilight/Dusk GTA III Atmosphere
const FOG_COLOR = 0x7794aa;
const scene = new THREE.Scene();
scene.background = new THREE.Color(FOG_COLOR);
scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0017);

const camera = new THREE.PerspectiveCamera(
  65,
  window.innerWidth / window.innerHeight,
  0.55,
  380
);

// CPU occlusion culling for dynamic vehicles/pedestrians and the merged GTA
// III chunks. Static frustum culling still handles all remaining objects.
const occlusionCuller = new OcclusionCuller({
  // ?no-occlusion is a troubleshooting escape hatch for culling artifacts.
  enabled: !new URLSearchParams(window.location.search).has('no-occlusion'),
});
const CAR_CULL_BOX = new THREE.Box3(
  new THREE.Vector3(-3.2, -1.0, -3.0),
  new THREE.Vector3(3.2, 3.0, 3.0)
);
const NPC_CULL_BOX = new THREE.Box3(
  new THREE.Vector3(-0.6, 0, -0.5),
  new THREE.Vector3(0.6, 2.0, 0.5)
);

// Ocean plane surrounding the 3 islands of Liberty City
const oceanMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(4000, 4000),
  new THREE.MeshStandardMaterial({
    color: '#18384f',
    roughness: 0.85,
    metalness: 0.1,
    envMapIntensity: 0.2,
  })
);
oceanMesh.rotation.x = -Math.PI / 2;
oceanMesh.position.y = -4.5;
oceanMesh.matrixAutoUpdate = false;
oceanMesh.updateMatrix();
scene.add(oceanMesh);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.85));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.useLegacyLights = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
const envSky = new Sky();
envSky.scale.setScalar(100);
const skyUniforms = envSky.material.uniforms;
skyUniforms['turbidity'].value = 8;
skyUniforms['rayleigh'].value = 2.2;
skyUniforms['mieCoefficient'].value = 0.005;
skyUniforms['mieDirectionalG'].value = 0.8;
const sunVec = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(78), THREE.MathUtils.degToRad(140));
skyUniforms['sunPosition'].value.copy(sunVec);
envScene.add(envSky);
scene.environment = pmrem.fromScene(envScene).texture;
pmrem.dispose();

// 2. Lighting (brighter twilight sky + warm sunset orange-purple fill)
const hemiLight = new THREE.HemisphereLight(0xc8e1f5, 0x4b4540, 1.12);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffd09a, 1.65);
dirLight.position.set(48, 65, 38);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
dirLight.shadow.radius = 3;
dirLight.shadow.camera.near = 10;
dirLight.shadow.camera.far = 140;
const shadowExtent = 55;
dirLight.shadow.camera.left = -shadowExtent;
dirLight.shadow.camera.right = shadowExtent;
dirLight.shadow.camera.top = shadowExtent;
dirLight.shadow.camera.bottom = -shadowExtent;
dirLight.shadow.bias = -0.00045;
dirLight.shadow.normalBias = 0.12;
dirLight.target.position.set(0, 0, 0);
scene.add(dirLight);
scene.add(dirLight.target);

// 3. Physics World (Cannon-es)
const world = new CANNON.World({
  gravity: new CANNON.Vec3(0, -20, 0),
});
world.broadphase = new CANNON.SAPBroadphase(world);
world.allowSleep = true;
world.solver.iterations = 5;

const worldMaterial = new CANNON.Material('world');
const playerMaterial = new CANNON.Material('player');
const carMaterial = new CANNON.Material('car');

// Frictionless contact between player/cars and world prevents snagging on walls/curbs
world.addContactMaterial(
  new CANNON.ContactMaterial(playerMaterial, worldMaterial, {
    friction: 0.0,
    restitution: 0.0,
  })
);
world.addContactMaterial(
  new CANNON.ContactMaterial(carMaterial, worldMaterial, {
    friction: 0.0,
    restitution: 0.05,
  })
);

// 4. Build 3x3 City, Street Services, Player & 3 Parked Cars
const city = new CityBuilder(scene, world, worldMaterial);
city.build();

const streetServices = new StreetServices(
  scene,
  world,
  worldMaterial,
  MAP_WORLD_SCALE
);
const rainSystem = new RainSystem(scene);
const fx = new ParticleFX(scene);
const onlineManager = new OnlineManager(scene, {
  onStatus: (label, count) => {
    if (onlineStatusText) {
      onlineStatusText.textContent = `${label} • ${count} NGƯỜI CHƠI`;
    }
  },
  onChat: (sender, text) => appendChatMessage(sender, text),
  onRemoteFire: (ev) => {
    const mPos = new THREE.Vector3(ev.mx, ev.my, ev.mz);
    const hPos = new THREE.Vector3(ev.hx, ev.hy, ev.hz);
    const tracerGeo = new THREE.BufferGeometry().setFromPoints([mPos, hPos]);
    const tracer = new THREE.Line(tracerGeo, tracerMat);
    tracer.userData.isEffect = true;
    scene.add(tracer);
    activeEffects.push({ obj: tracer, ttl: 0.09 });
    if (Math.hypot(mPos.x - player.body.position.x, mPos.z - player.body.position.z) < 48) {
      soundEngine.playGunshot();
    }
    if (ev.isHitOnLocal && !isWasted) {
      fx.spawnBlood(new THREE.Vector3(player.body.position.x, player.body.position.y + 0.4, player.body.position.z));
      damagePlayer(Math.min(40, ev.damage || 18));
    }
  },
});

// Auto-switch to Online Mode & start live room discovery if opened via ?room=INVITE_CODE
if (urlRoomParam) {
  setLobbyMode('online');
}

function renderOnlineRoster() {
  if (!rosterOpen || !onlineRoster || !rosterList || !onlineManager.enabled) return;
  if (rosterRoomTitle) rosterRoomTitle.textContent = `PHÒNG: ${onlineManager.roomId}`;
  const fp = activeVehicle ? activeVehicle.body.position : player.body.position;
  const rows = onlineManager.getPlayersList(fp, {
    inCar: Boolean(activeVehicle),
    carName: activeVehicle?.name || 'TOYOTA CAMRY TRD',
    hp: playerHp,
  });
  rosterList.textContent = '';
  for (const r of rows) {
    const el = document.createElement('div');
    el.className = r.isLocal ? 'roster-row local' : 'roster-row';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = r.name;
    const statusSpan = document.createElement('span');
    statusSpan.textContent = r.status;
    const hpSpan = document.createElement('span');
    hpSpan.className = 'roster-hp';
    hpSpan.textContent = `HP ${r.hp}`;
    const distSpan = document.createElement('span');
    distSpan.className = 'roster-dist';
    distSpan.textContent = r.isLocal ? '★' : `${r.dist}m`;
    el.append(nameSpan, statusSpan, hpSpan, distSpan);
    rosterList.appendChild(el);
  }
}

onlineBadge?.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleOnlineRoster();
});

function toggleOnlineRoster() {
  if (!onlineManager.enabled) {
    showBanner('CHẾ ĐỘ OFFLINE', 'DANH SÁCH NGƯỜI CHƠI CHỈ CÓ TRONG PHÒNG ONLINE', 2.2);
    return;
  }
  rosterOpen = !rosterOpen;
  onlineRoster?.classList.toggle('hidden', !rosterOpen);
  if (rosterOpen) renderOnlineRoster();
}

function openOnlineChat() {
  if (!onlineManager.enabled || !onlineChatInput || !overlay.classList.contains('hidden')) {
    showBanner('CHẾ ĐỘ OFFLINE', 'CHAT CHỈ CÓ TRONG PHÒNG ONLINE', 2.2);
    return;
  }
  document.exitPointerLock?.();
  onlineChatInput.disabled = true;
  onlineChatInput.value = '';
  onlineChatInput.classList.remove('hidden');
  setTimeout(() => {
    onlineChatInput.disabled = false;
    onlineChatInput.value = '';
    onlineChatInput.focus();
  }, 25);
}

function cyclePlayerCamera() {
  const mode = player.cycleCameraMode();
  const labels = ['CAMERA TIÊU CHUẨN', 'CAMERA GẦN', 'CAMERA TOÀN CẢNH'];
  showBanner(labels[mode], 'CHẠM CAM ĐỂ ĐỔI GÓC NHÌN', 1.5);
}

function applyQualityPreset(quality) {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  const autoQuality = controlMode === 'mobile' || cores <= 4 || memory <= 4 ? 'low' : cores <= 8 || memory <= 8 ? 'medium' : 'high';
  graphicsQuality = quality === 'auto' ? autoQuality : quality;
  graphicsPreference = quality;
  localStorage.setItem('gba-quality', quality);
  if (pcProfileSummary) pcProfileSummary.textContent = `${navigator.userAgentData?.platform || navigator.platform || 'Thiết bị'} • ${graphicsQuality.toUpperCase()} GRAPHICS`;
  if (pcProfileCpu) pcProfileCpu.textContent = `CPU • ${navigator.hardwareConcurrency || '—'} lõi`;
  if (pcProfileMemory) pcProfileMemory.textContent = `RAM • ${navigator.deviceMemory ? `${navigator.deviceMemory} GB` : 'không báo cáo'}`;
  if (pcProfileGpu) pcProfileGpu.textContent = `GPU • ${renderer.capabilities.isWebGL2 ? 'WebGL 2' : 'WebGL'}`;
  if (pcProfileGrade) pcProfileGrade.textContent = quality === 'auto' ? 'AUTO' : 'MANUAL';
  if (pcProfileRecommendation) pcProfileRecommendation.textContent = t(graphicsQuality === 'high' ? 'recommendHigh' : graphicsQuality === 'medium' ? 'recommendMedium' : 'recommendLow');
  if (lobbyQualitySelect && lobbyQualitySelect.value !== quality) lobbyQualitySelect.value = quality;
  const mobileRender = controlMode === 'mobile';
  if (graphicsQuality === 'low') {
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    rainSystem.lines.visible = false;
    camera.far = 260;
    scene.fog.density = 0.0028;
  } else if (graphicsQuality === 'medium') {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobileRender ? 1.0 : 1.1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    rainSystem.lines.visible = true;
    camera.far = 320;
    scene.fog.density = 0.0019;
  } else {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobileRender ? 1.3 : 1.85));
    renderer.shadowMap.enabled = true;
    // Re-render the shadow map only when its focus moves (see animate());
    // autoUpdate would re-render every caster every frame.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    dirLight.shadow.mapSize.set(mobileRender ? 1024 : 2048, mobileRender ? 1024 : 2048);
    dirLight.shadow.radius = mobileRender ? 2 : 3;
    rainSystem.lines.visible = true;
    camera.far = mobileRender ? 320 : 380;
    scene.fog.density = mobileRender ? 0.0018 : 0.00125;
  }
  camera.updateProjectionMatrix();
  dirLight.shadow.needsUpdate = true;
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (localStorage.getItem('gba-raytracing') === 'true') {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
  }
}
applyQualityPreset(graphicsPreference);
lobbyQualitySelect?.addEventListener('change', (e) => {
  applyQualityPreset(e.target.value);
});

const savedRayTracing = localStorage.getItem('gba-raytracing') === 'true';
if (rayTracingToggle) rayTracingToggle.checked = savedRayTracing;
rayTracingToggle?.addEventListener('change', () => {
  localStorage.setItem('gba-raytracing', String(rayTracingToggle.checked));
  applyQualityPreset(graphicsPreference);
  if (rayTracingToggle.checked) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
  }
});
if (audioToggle) audioToggle.checked = soundEngine.audioEnabled;
audioToggle?.addEventListener('change', () => soundEngine.setAudioEnabled(audioToggle.checked));
if (sfxVolumeInput) sfxVolumeInput.value = localStorage.getItem('gba-sfx-volume') || '70';
if (sfxVolumeValue) sfxVolumeValue.value = `${sfxVolumeInput?.value || 70}%`;
sfxVolumeInput?.addEventListener('input', () => {
  soundEngine.setSfxVolume(sfxVolumeInput.value);
  if (sfxVolumeValue) sfxVolumeValue.value = `${sfxVolumeInput.value}%`;
});
if (sensitivityInput) sensitivityInput.value = localStorage.getItem('gba-camera-sensitivity') || '100';
if (sensitivityValue) sensitivityValue.value = `${sensitivityInput?.value || 100}%`;
sensitivityInput?.addEventListener('input', () => {
  localStorage.setItem('gba-camera-sensitivity', sensitivityInput.value);
  player.mouseSensitivity = Number(sensitivityInput.value) / 100;
  if (sensitivityValue) sensitivityValue.value = `${sensitivityInput.value}%`;
});
calibrateControlsBtn?.addEventListener('click', () => {
  player.cameraYaw = 0;
  player.cameraPitch = 0.28;
  if (joystickKnobEl) joystickKnobEl.style.transform = 'translate(0, 0)';
  player.keys.forward = player.keys.backward = player.keys.left = player.keys.right = false;
  showBanner('ĐÃ HIỆU CHỈNH', 'GÓC NHÌN VÀ JOYSTICK ĐÃ ĐƯỢC CĂN GIỮA', 1.8);
});

let missionDirector = null;

const player = new PlayerController(
  scene,
  world,
  playerMaterial,
  camera,
  renderer.domElement
);

const cars = [
  new Car(scene, world, carMaterial, {
    color: '#8f2424', // Toyota Camry TRD parked at curb near spawn
    position: mapWorldPosition(-6, 0.65, 15.3),
    yaw: Math.PI / 2,
    name: 'TOYOTA CAMRY TRD',
  }),
  new Car(scene, world, carMaterial, {
    color: '#e85d1a', // Lamborghini Aventador SVJ supercar parked nearby
    position: mapWorldPosition(6, 0.65, 15.3),
    yaw: -Math.PI / 2,
    name: 'LAMBORGHINI AVENTADOR SVJ',
  }),
  new Car(scene, world, carMaterial, {
    color: '#4b593c', // Hummer H1 Alpha 4x4 SUV
    position: mapWorldPosition(-10, 0.65, 28),
    yaw: 0,
    name: 'HUMMER H1 ALPHA',
  }),
  new Car(scene, world, carMaterial, {
    color: '#c49622', // Ford Crown Victoria Taxi parked at northeast curb
    position: mapWorldPosition(15.3, 0.65, -16),
    yaw: 0,
    name: 'FORD CROWN VICTORIA TAXI',
  }),
  new Car(scene, world, carMaterial, {
    color: '#26466b', // Dodge Viper ACR parked at northwest curb
    position: mapWorldPosition(-17.2, 0.65, -24.8),
    yaw: -Math.PI / 2,
    name: 'DODGE VIPER ACR',
  }),
  new Car(scene, world, carMaterial, {
    color: '#edf1f5', // Ford E-450 Ambulance parked near Hospital
    position: mapWorldPosition(-24, 0.65, -18),
    yaw: Math.PI / 2,
    name: 'FORD E-450 AMBULANCE',
  }),
  new Car(scene, world, carMaterial, {
    color: '#474f48', // PANZER 47MM #1 (Pay 'n' Spray grass lot)
    position: mapWorldPosition(36, 0.7, 13),
    yaw: Math.PI / 2,
    name: 'PANZER 47MM',
  }),
  new Car(scene, world, carMaterial, {
    color: '#52584a', // PANZER 47MM #2 (Pay 'n' Spray grass lot)
    position: mapWorldPosition(42, 0.7, 13),
    yaw: Math.PI / 2,
    name: 'PANZER 47MM',
  }),
  new Car(scene, world, carMaterial, {
    color: '#5a5e52', // PANZERKAMPFWAGEN MASCHINENGEWEHR #1 (Pay 'n' Spray grass lot)
    position: mapWorldPosition(36, 0.7, 19),
    yaw: Math.PI / 2,
    name: 'PANZERKAMPFWAGEN MASCHINENGEWEHR',
  }),
  new Car(scene, world, carMaterial, {
    color: '#4f5547', // PANZERKAMPFWAGEN MASCHINENGEWEHR #2 (Pay 'n' Spray grass lot)
    position: mapWorldPosition(42, 0.7, 19),
    yaw: Math.PI / 2,
    name: 'PANZERKAMPFWAGEN MASCHINENGEWEHR',
  }),
  new Car(scene, world, carMaterial, {
    color: '#1b1d24', // Dodge Charger R/T Muscle Car with chrome supercharger blower
    position: mapWorldPosition(-11.5, 0.65, 14),
    yaw: Math.PI / 2,
    name: 'DODGE CHARGER R/T',
  }),
  new Car(scene, world, carMaterial, {
    color: '#9c4c26', // Ford F-150 Raptor Pickup Truck with chrome roll bar
    position: mapWorldPosition(12.5, 0.65, 14),
    yaw: -Math.PI / 2,
    name: 'FORD F-150 RAPTOR',
  }),
  new Car(scene, world, carMaterial, {
    color: '#c81d1d', // Pierce Arrow Firetruck with extension ladder & water cannon
    position: mapWorldPosition(-18, 0.65, 4),
    yaw: 0,
    name: 'PIERCE ARROW FIRETRUCK',
  }),
  new Car(scene, world, carMaterial, {
    color: '#1a222d', // Lenco BearCat SWAT Armored Van (bulletproof hull)
    position: mapWorldPosition(18, 0.65, 4),
    yaw: Math.PI,
    name: 'LENCO BEARCAT SWAT',
  }),
  new Car(scene, world, carMaterial, {
    color: '#d4b817', // Lamborghini Urus Super-SUV (Giallo Auge yellow)
    position: mapWorldPosition(-7.5, 0.65, 22),
    yaw: Math.PI / 2,
    name: 'LAMBORGHINI URUS',
  }),
  new Car(scene, world, carMaterial, {
    color: '#d41717', // Ferrari 430 Supercar (Rosso Corsa red)
    position: mapWorldPosition(7.5, 0.65, 22),
    yaw: -Math.PI / 2,
    name: 'FERRARI 430',
  }),
  new Car(scene, world, carMaterial, {
    color: '#474f48', // PANZER 47MM parked right at spawn
    position: mapWorldPosition(-3.8, 0.7, 27.0),
    yaw: 0,
    name: 'PANZER 47MM',
  }),
  new Car(scene, world, carMaterial, {
    color: '#5a5e52', // PANZERKAMPFWAGEN MASCHINENGEWEHR parked right at spawn
    position: mapWorldPosition(3.8, 0.7, 27.0),
    yaw: 0,
    name: 'PANZERKAMPFWAGEN MASCHINENGEWEHR',
  }),
];

// AI Traffic & Patrol Cars driving along real city roads
const aiCars = [
  new AICar(scene, world, carMaterial, {
    color: '#5a636e',
    name: 'BMW 540I M-SPORT',
    waypoints: mapWorldRoute(createRoadLoop(-CITY_GRID_STEP / 2, CITY_GRID_STEP / 2, -CITY_GRID_STEP / 2, CITY_GRID_STEP / 2)),
    startIndex: 0,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#d4a11e',
    name: 'FORD CROWN VICTORIA TAXI',
    waypoints: mapWorldRoute(createRoadLoop(-CITY_GRID_STEP * 1.5, -CITY_GRID_STEP / 2, -CITY_GRID_STEP / 2, CITY_GRID_STEP / 2)),
    startIndex: 1,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#4e6348',
    name: 'VOLKSWAGEN GOLF GTI',
    waypoints: mapWorldRoute(createRoadLoop(CITY_GRID_STEP / 2, CITY_GRID_STEP * 1.5, -CITY_GRID_STEP * 1.5, CITY_GRID_STEP / 2)),
    startIndex: 2,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#9e2626',
    name: 'FORD MUSTANG GT',
    waypoints: mapWorldRoute(createRoadLoop(-CITY_GRID_STEP / 2, CITY_GRID_STEP * 1.5, CITY_GRID_STEP / 2, CITY_GRID_STEP * 1.5)),
    startIndex: 0,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#1b2636',
    name: 'DODGE CHARGER POLICE',
    waypoints: mapWorldRoute(createRoadLoop(-CITY_GRID_STEP * 1.5, CITY_GRID_STEP / 2, -CITY_GRID_STEP * 1.5, -CITY_GRID_STEP / 2)),
    startIndex: 3,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#e6b800',
    name: 'MCLAREN 720S',
    waypoints: mapWorldRoute(createRoadLoop(-CITY_GRID_STEP / 2, CITY_GRID_STEP * 1.5, -CITY_GRID_STEP / 2, CITY_GRID_STEP / 2)),
    startIndex: 1,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#2d4739',
    name: 'JEEP GRAND CHEROKEE',
    waypoints: mapWorldRoute(createRoadLoop(-CITY_GRID_STEP, CITY_GRID_STEP, -CITY_GRID_STEP, CITY_GRID_STEP)),
    startIndex: 2,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#12151a',
    name: 'MERCEDES-BENZ S600',
    waypoints: mapWorldRoute(createRoadLoop(-CITY_GRID_STEP, CITY_GRID_STEP / 2, -CITY_GRID_STEP / 2, CITY_GRID_STEP)),
    startIndex: 0,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#1a222d',
    name: 'LENCO BEARCAT SWAT',
    waypoints: mapWorldRoute(createRoadLoop(-CITY_GRID_STEP * 1.5, CITY_GRID_STEP * 1.5, -CITY_GRID_STEP * 1.5, CITY_GRID_STEP * 1.5)),
    startIndex: 2,
  }),
];

for (const car of [...cars, ...aiCars.map((ai) => ai.car)]) {
  car.onImpact = (impact, position) => {
    const focus = activeVehicle ? activeVehicle.body.position : player.body.position;
    if (Math.hypot(position.x - focus.x, position.z - focus.z) < 42) {
      soundEngine.playImpact(impact);
    }
  };
  occlusionCuller.addEntry(car.mesh, CAR_CULL_BOX);
}

// Attach visible LCPD/SWAT officers inside AI Police & SWAT vehicles
for (const ai of aiCars) {
  if (ai.car.isPolice || ai.car.isSwat) {
    ai.officer = new PoliceOfficer(scene, ai.car);
  }
}

// GTA III pedestrians are streamed around the player from the original ped IDEs.
const npcs = [];
const pedestrianModelTemplates = new Map();
let pedestrianEntries = [];
let pedestrianModelOrder = [];
let nextPedestrianModel = 0;
let pedestrianSpawnCooldown = 0;
let pedestrianSpawnInProgress = false;

// Cash pickups dropped by knocked-down NPCs
const cashPickups = [];
const cashGeo = new THREE.BoxGeometry(0.46, 0.16, 0.26);
const cashMat = new THREE.MeshStandardMaterial({
  color: '#5ea850',
  emissive: '#2c6622',
  emissiveIntensity: 0.7,
});

const armorFillEl = document.querySelector('.armor-fill');
const armorValEl = document.querySelector('.gta-bar-wrap[title="Giáp"] .bar-val');
let playerArmor = 100;

function setPlayerArmor(armor) {
  playerArmor = Math.max(0, Math.min(100, armor));
  if (armorFillEl) armorFillEl.style.width = `${playerArmor}%`;
  if (armorValEl) armorValEl.textContent = String(Math.round(playerArmor));
}

// Rotating Health (+) & Armor pickups at Hospital & Ammu-Nation
const statPickups = [];
function createStatPickup(type, x, z, colorHex) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.55, 0.2),
    new THREE.MeshBasicMaterial({ color: colorHex })
  );
  mesh.position.copy(mapWorldPosition(x, 0.65, z));
  scene.add(mesh);
  statPickups.push({ type, mesh, cooldown: 0 });
}
createStatPickup('health', -46, -18, '#e04f3d'); // Hospital Health
createStatPickup('armor', -6.5, 13.5, '#3d8ae0'); // Ammu-Nation Armor

function spawnCashPickup(x, z) {
  const mesh = new THREE.Mesh(cashGeo, cashMat);
  mesh.position.set(x, 0.34, z);
  mesh.castShadow = true;
  scene.add(mesh);
  cashPickups.push(mesh);
}

let shakeTimer = 0;
let playerHp = 100;
let isWasted = false;
let wastedTimer = 0;
let spawnGraceTimer = 3.0;
let ramDamageCooldown = 0;
let playerRammingContacts = new Set();
let HOSPITAL_POS = mapWorldPosition(-46, 1.2, -23);

const hudEl = document.getElementById('hud');
function setPlayerHp(hp) {
  playerHp = Math.max(0, Math.min(100, hp));
  if (healthFillEl) healthFillEl.style.width = `${playerHp}%`;
  if (healthValEl) healthValEl.textContent = String(Math.round(playerHp));
  hudEl?.classList.toggle('low-health', playerHp > 0 && playerHp <= 25);
}

function damagePlayer(amount) {
  if (isWasted) return;
  let rem = amount;
  if (playerArmor > 0) {
    const absorbed = Math.min(playerArmor, rem);
    setPlayerArmor(playerArmor - absorbed);
    rem -= absorbed;
  }
  if (rem > 0) {
    setPlayerHp(playerHp - rem);
    if (playerHp <= 0) {
      triggerWasted();
    }
  }
}

function triggerWasted() {
  if (isWasted || spawnGraceTimer > 0) return;
  isWasted = true;
  wastedTimer = 3.8;
  setPlayerHp(0);
  if (activeVehicle) {
    exitVehicle(true);
  }
  player.mesh.rotation.x = -Math.PI / 2;
  wastedOverlay.classList.remove('hidden');
  soundEngine.stopRadio();
  radioHud.classList.add('hidden');
}

function respawnAtHospital() {
  isWasted = false;
  spawnGraceTimer = 3.0;
  wastedOverlay.classList.add('hidden');
  setPlayerHp(100);
  setWantedLevel(0);
  updateMoney(-100);
  selectWeapon('fist'); // GTA III confiscates weapons on WASTED
  player.mesh.rotation.x = 0;

  // Never teleport outside the currently loaded map region (prevents spawning in unloaded ocean)
  let respawnX = HOSPITAL_POS.x;
  let respawnZ = HOSPITAL_POS.z;
  let respawnY = HOSPITAL_POS.y;
  if (gta3Loader.streamCenter) {
    const distToHospital = Math.hypot(
      respawnX - gta3Loader.streamCenter.x,
      respawnZ - gta3Loader.streamCenter.z
    );
    if (distToHospital > gta3Loader.streamRadius * 0.72) {
      respawnX = gta3Loader.streamCenter.x;
      respawnZ = gta3Loader.streamCenter.z;
    }
    respawnY = gta3Loader.getSurfaceY(respawnX, respawnZ, respawnY) + 1.1;
  }

  player.body.position.set(respawnX, respawnY, respawnZ);
  player.body.velocity.set(0, 0, 0);
  player.mesh.visible = true;
  player.mesh.position.set(respawnX, respawnY, respawnZ);
}

function registerCarCallbacks(car) {
  car.onSparks = (pos) => fx.spawnSparks(pos);
  car.onExplode = (explodedCar) => {
    const expPos = explodedCar.mesh.position.clone().add(new THREE.Vector3(0, 0.5, 0));
    fx.spawnExplosion(expPos);
    soundEngine.playExplosion();
    shakeTimer = 0.65;

    const wasInside = activeVehicle === explodedCar;
    const distToPlayer = Math.hypot(
      player.body.position.x - expPos.x,
      player.body.position.z - expPos.z
    );

    if (wasInside) {
      exitVehicle(true);
      player.body.velocity.set(
        (Math.random() - 0.5) * 6,
        7.5,
        (Math.random() - 0.5) * 6
      );
      triggerWasted();
    } else {
      updateMoney(150);
      soundEngine.playPickup();
      if (distToPlayer < 6.5) {
        triggerWasted();
      }
    }
  };
}

for (const c of cars) registerCarCallbacks(c);
for (const ai of aiCars) registerCarCallbacks(ai.car);

// Stream real GTA III Portland map & DFF/TXD vehicles from /game/
const gta3Loader = new Gta3MapLoader(
  scene,
  world,
  worldMaterial,
  MAP_WORLD_SCALE
);
const brandSubEl = document.querySelector('.brand-sub');
const reportMapProgress = (message) => {
  if (brandSubEl) brandSubEl.textContent = message;
  if (startStatus) startStatus.textContent = message;
};
(async () => {
  try {
    if (bootMapMode === 'block') {
      // Let the rest of the module initialize before the shared fallback setup
      // reads game state such as the starting cash value.
      await new Promise((resolve) => setTimeout(resolve, 0));
      throw new Error('BLOCK_CITY_SELECTED');
    }
    await Promise.race([
      gta3Loader.init(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('GTA III map init timeout')), 20000)
      ),
    ]);
    // Player, Vehicles, and Pedestrians now use our redesigned sculpted Three.js models
    // instead of overriding with GTA III .dff/.txd models, while keeping the full Liberty City map.

    await gta3Loader.loadAllMaps(reportMapProgress);
    const atlasData = gta3Loader.getMinimapAtlasData();
    minimap.setAtlasData(atlasData);
    worldMap.shareAtlasFrom(minimap);
    if (worldMapOpen) {
      const focus = activeVehicle ? activeVehicle.body.position : player.body.position;
      worldMap.renderWorldMap(focus.x, focus.z, player.cameraYaw, [], gpsWaypoint);
    }
    const localHospital = gta3Loader.allInstances.find(
      (inst) =>
        inst.modelName.toLowerCase().includes('hosp') &&
        Math.hypot(inst.worldX, inst.worldZ - 20) <= 180
    );
    const localRoads = gta3Loader.allInstances
      .filter(
        (inst) =>
          inst.modelName.toLowerCase().includes('road') &&
          Math.hypot(inst.worldX, inst.worldZ - 20) <= 180
      )
      .sort(
        (a, b) =>
          Math.hypot(a.worldX, a.worldZ - 20) -
          Math.hypot(b.worldX, b.worldZ - 20)
      );
    let hospitalRoad = null;
    if (localHospital && localRoads.length > 0) {
      hospitalRoad = localRoads.reduce((nearest, road) => {
        if (!nearest) return road;
        const d1 = Math.hypot(road.worldX - localHospital.worldX, road.worldZ - localHospital.worldZ);
        const d2 = Math.hypot(nearest.worldX - localHospital.worldX, nearest.worldZ - localHospital.worldZ);
        return d1 < d2 ? road : nearest;
      }, null);
    } else if (localRoads.length > 0) {
      // Pick a solid loaded road ~35-50m from spawn so Safehouse/Hospital is ALWAYS loaded on Portland
      hospitalRoad = localRoads[Math.min(4, localRoads.length - 1)];
    }
    if (hospitalRoad) {
      const hy = gta3Loader.getSurfaceY(
        hospitalRoad.worldX,
        hospitalRoad.worldZ,
        hospitalRoad.pos[2] + gta3Loader.worldRoot.position.y
      );
      HOSPITAL_POS = new THREE.Vector3(
        hospitalRoad.worldX,
        hy + 1.1,
        hospitalRoad.worldZ
      );
    }

    missionDirector = new MissionDirector(
      scene,
      camera,
      player,
      gta3Loader.worldRoot,
      npcs,
      setWantedLevel,
      updateMoney,
      () => {
        setPlayerHp(100);
        setPlayerArmor(100);
      },
      () => {
        showBanner('GAME SAVED', 'SAFEHOUSE SẴN SÀNG', 3.2);
      }
    );
    // Restore saved money from LocalStorage (or give $500 starter pocket money for new game)
    const restoredMoney = missionDirector.moneyAtSave > 0 ? missionDirector.moneyAtSave : 500;
    updateMoney(restoredMoney - money);

    const baseSafehouse = new THREE.Vector3(
      HOSPITAL_POS.x,
      gta3Loader.getSurfaceY(HOSPITAL_POS.x, HOSPITAL_POS.z, 0) + 0.12,
      HOSPITAL_POS.z
    );
    missionDirector.addSafehouse(baseSafehouse, 'Sweeney Safehouse');

    const spawnY = gta3Loader.getSurfaceY(0, 20, 0);
    const missionRoads = gta3Loader.allInstances
      .filter((inst) => inst.modelName.toLowerCase().includes('road'))
      .sort((a, b) => {
        const da = Math.hypot(a.worldX, a.worldZ - 20);
        const db = Math.hypot(b.worldX, b.worldZ - 20);
        return da - db;
      });

    // Snap AI cars onto distinct real Portland roads (>= 18m apart from spawn & each other)
    const localRoadsForAi = missionRoads.filter(
      (r) => Math.hypot(r.worldX, r.worldZ - 20) > 18 && Math.hypot(r.worldX, r.worldZ - 20) <= 150
    );
    aiCars.forEach((ai, i) => {
      if (localRoadsForAi.length >= 4) {
        const step = Math.max(1, Math.floor(localRoadsForAi.length / 4));
        const routePts = [];
        for (let k = 0; k < 4; k++) {
          const r = localRoadsForAi[(i * 3 + k * step) % localRoadsForAi.length];
          routePts.push(new THREE.Vector2(r.worldX, r.worldZ));
        }
        ai.waypoints = routePts;
        ai.targetIndex = 1;
        const startPt = routePts[0];
        const nextPt = routePts[1];
        const ry = gta3Loader.getSurfaceY(startPt.x, startPt.y, spawnY);
        const yaw = Math.atan2(-(nextPt.x - startPt.x), -(nextPt.y - startPt.y));
        ai.car.body.position.set(startPt.x, ry + 0.65, startPt.y);
        ai.car.body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw);
        ai.car.body.velocity.set(0, 0, 0);
        ai.car.body.angularVelocity.set(0, 0, 0);
        ai.car.syncMesh();
      }
    });

    // Snap Taxi Mission rings, Ammu-Nation & Health/Armor pickups onto distinct real road surfaces
    if (missionRoads.length >= 14) {
      const rStart = missionRoads[6];
      const rDest = missionRoads[Math.min(18, missionRoads.length - 1)];
      const rAmmu = missionRoads[3];
      streetServices.repositionMissions(
        new THREE.Vector3(rStart.worldX, gta3Loader.getSurfaceY(rStart.worldX, rStart.worldZ, spawnY) + 0.08, rStart.worldZ),
        new THREE.Vector3(rDest.worldX, gta3Loader.getSurfaceY(rDest.worldX, rDest.worldZ, spawnY) + 0.08, rDest.worldZ),
        new THREE.Vector3(rAmmu.worldX, gta3Loader.getSurfaceY(rAmmu.worldX, rAmmu.worldZ, spawnY) + 0.08, rAmmu.worldZ)
      );
    }
    if (statPickups[0]) {
      const hy = gta3Loader.getSurfaceY(HOSPITAL_POS.x, HOSPITAL_POS.z + 4, spawnY);
      statPickups[0].mesh.position.set(HOSPITAL_POS.x, hy + 0.65, HOSPITAL_POS.z + 4);
    }
    if (statPickups[1] && missionRoads[3]) {
      const ax = missionRoads[3].worldX;
      const az = missionRoads[3].worldZ;
      statPickups[1].mesh.position.set(ax, gta3Loader.getSurfaceY(ax, az, spawnY) + 0.65, az);
    }

    const snapRoadPos = (x, z, fallbackY = spawnY) => {
      const y = gta3Loader.getSurfaceY(x, z, fallbackY);
      return new THREE.Vector3(x, y + 0.12, z);
    };
    const roadElev = (road) => road.pos[2] + gta3Loader.worldRoot.position.y;

    const missionOnePosition = missionRoads.length > 4
      ? snapRoadPos(missionRoads[4].worldX, missionRoads[4].worldZ, roadElev(missionRoads[4]))
      : snapRoadPos(baseSafehouse.x + 18, baseSafehouse.z - 12);
    missionDirector.addMissionGiver(missionOnePosition, {
      id: 'luigi-date-night',
      giverName: 'LUIGI GOTERELL',
      title: 'Date Night',
      reward: 1000,
      completeLine: 'Được. Mang anh ta đến đúng chỗ. Claude còn sống và có thêm việc.',
      lines: [
        { speaker: 'Luigi', text: 'Claude, tớ cần cậu đưa một người khách tới Luigi’s Club.', duration: 4.2, angle: 0.4, distance: 6 },
        { speaker: 'Luigi', text: 'Không đi lan man. Nhiệm vụ bắt đầu khi cậu vào xe và tới vòng vàng.', duration: 4.2, angle: 1.1, distance: 7 },
      ],
      phases: [
        { type: 'drive', label: 'LÊN XE', position: snapRoadPos(missionOnePosition.x + 8, missionOnePosition.z + 8), radius: 3.8, timeLimit: 50, color: '#f2c14e', lines: [] },
        { type: 'drive', label: 'ĐƯA KHÁCH', position: snapRoadPos(baseSafehouse.x - 22, baseSafehouse.z + 18), radius: 4.2, timeLimit: 55, color: '#55b9ff', lines: [
          { speaker: 'Luigi', text: 'Nhanh lên. Luigi không thích chờ.', duration: 3.8, angle: 2.2, distance: 8 },
        ] },
      ],
      repeatable: false,
    });

    const joeyPosition = missionRoads.length > 9
      ? snapRoadPos(missionRoads[9].worldX, missionRoads[9].worldZ)
      : snapRoadPos(missionOnePosition.x + 28, missionOnePosition.z + 18);
    missionDirector.addMissionGiver(joeyPosition, {
      id: 'joey-motor-parts',
      giverName: 'JOEY LEONE',
      title: 'Motor Parts',
      reward: 1500,
      completeLine: 'Xe đã tới. Mang số tiền về cho Joey và chờ tin kế tiếp.',
      lines: [
        { speaker: 'Joey', text: 'Claude, tôi cần một xe nguyên vẹn, không bị rách nát.', duration: 4.4, angle: 0.7, distance: 6.5 },
        { speaker: 'Joey', text: 'Lái xe đến bến kiểm tra ở phía bắc rồi báo đã an toàn.', duration: 4.4, angle: 1.5, distance: 7 },
      ],
      phases: [
        { type: 'drive', label: 'LÁI XE NGUYÊN VẸN', position: snapRoadPos(joeyPosition.x - 2, joeyPosition.z + 22), radius: 4.5, timeLimit: 65, color: '#f2c14e', lines: [] },
        { type: 'drive', label: 'GIAO XE', position: snapRoadPos(joeyPosition.x + 18, joeyPosition.z + 32), radius: 4.5, timeLimit: 60, color: '#55b9ff', lines: [
          { speaker: 'Joey', text: 'Đừng để cảnh sát chặn đường. Hai phút nữa là vụ này bị lộ.', duration: 4.0, angle: 2.4, distance: 8 },
        ] },
      ],
      repeatable: false,
    });

    const eightPosition = missionRoads.length > 14
      ? snapRoadPos(missionRoads[14].worldX, missionRoads[14].worldZ)
      : snapRoadPos(joeyPosition.x - 28, joeyPosition.z - 22);
    missionDirector.addMissionGiver(eightPosition, {
      id: '8ball-car-shop',
      giverName: '8-BALL',
      title: 'Drive to Eight-Ball',
      reward: 2500,
      completeLine: 'Hàng đã qua tay 8-Ball. Garage mới đã mở quyền truy cập.',
      lines: [
        { speaker: '8-Ball', text: 'Nghe kỹ: ta cần chiếc xe tới xưởng rồi không ai đếm ai.', duration: 4.2, angle: 0.4, distance: 7 },
        { speaker: '8-Ball', text: 'Cậu lái; tôi lo cửa. Không gây truy nã.', duration: 4.2, angle: 1.4, distance: 7.5 },
      ],
      phases: [
        { type: 'drive', label: 'TÌM GARAGE', position: snapRoadPos(eightPosition.x + 8, eightPosition.z - 16), radius: 4.5, timeLimit: 70, color: '#f2c14e', lines: [] },
        { type: 'drive', label: 'ĐƯA XE VÀO GARAGE', position: snapRoadPos(eightPosition.x + 20, eightPosition.z - 26), radius: 4.8, timeLimit: 55, color: '#55b9ff', lines: [
          { speaker: '8-Ball', text: 'Nhấn phanh. Đưa xe thẳng vào vòng xanh.', duration: 3.8, angle: 2.4, distance: 8 },
        ] },
      ],
      repeatable: false,
    });
    city.hideFallbackCity();

    // Snap Claude and the 3 starter cars directly onto real GTA III Portland road surfaces
    player.body.position.set(0, spawnY + 1.05, 20);
    player.body.velocity.set(0, 0, 0);
    player.mesh.position.set(0, spawnY + 1.05, 20);

    const pns = streetServices.garagePos;
    const starterRoadOffsets = [
      { x: -4.5, z: 16.5 }, // KURUMA right near spawn
      { x: 5.5, z: 14.5 },  // INFERNUS supercar across street
      missionRoads[2] ? { x: missionRoads[2].worldX, z: missionRoads[2].worldZ } : { x: 12, z: 16 },
      missionRoads[4] ? { x: missionRoads[4].worldX, z: missionRoads[4].worldZ } : { x: -12, z: 26 },
      missionRoads[7] ? { x: missionRoads[7].worldX, z: missionRoads[7].worldZ } : { x: 18, z: 28 },
      { x: HOSPITAL_POS.x + 4.5, z: HOSPITAL_POS.z - 2.5 }, // AMBULANCE at Sweeney Hospital
      { x: pns.x - 4.5, z: pns.z + 7.5 },  // PANZER 47MM #1 on Pay 'n' Spray grass lot
      { x: pns.x + 1.5, z: pns.z + 7.5 },  // PANZER 47MM #2 on Pay 'n' Spray grass lot
      { x: pns.x - 4.5, z: pns.z + 13.5 }, // PANZERKAMPFWAGEN MASCHINENGEWEHR #1 on Pay 'n' Spray grass lot
      { x: pns.x + 1.5, z: pns.z + 13.5 }, // PANZERKAMPFWAGEN MASCHINENGEWEHR #2 on Pay 'n' Spray grass lot
      missionRoads[1] ? { x: missionRoads[1].worldX + 2.5, z: missionRoads[1].worldZ } : { x: -11.5, z: 14 }, // DIABLO Muscle
      missionRoads[2] ? { x: missionRoads[2].worldX - 2.5, z: missionRoads[2].worldZ } : { x: 12.5, z: 14 }, // BOBCAT Pickup
      missionRoads[7] ? { x: missionRoads[7].worldX, z: missionRoads[7].worldZ } : { x: -18, z: 4 }, // FIRETRUCK
      missionRoads[8] ? { x: missionRoads[8].worldX, z: missionRoads[8].worldZ } : { x: 18, z: 4 }, // ENFORCER SWAT
      { x: -6.5, z: 22.0 }, // LAMBORGHINI URUS right near spawn
      { x: 6.5, z: 22.0 },  // FERRARI 430 right near spawn
      { x: -3.8, z: 27.0 }, // PANZER 47MM right at spawn
      { x: 3.8, z: 27.0 },  // PANZERKAMPFWAGEN MASCHINENGEWEHR right at spawn
    ];
    cars.forEach((car, i) => {
      const spot = starterRoadOffsets[i % starterRoadOffsets.length];
      const cy = gta3Loader.getSurfaceY(spot.x, spot.z, spawnY);
      car.body.position.set(spot.x, cy + 0.65, spot.z);
      car.body.velocity.set(0, 0, 0);
      car.syncMesh();
    });

    for (const body of [player.body, ...cars.map((car) => car.body)]) {
      lastSafePositions.set(body, {
        position: body.position.clone(),
        quaternion: body.quaternion.clone(),
      });
    }
    gameReady = true;
    startBtn.disabled = false;
    updateMapSelectionStatus();
    if (startStatus) startStatus.textContent = t('readyLiberty');
    if (brandSubEl) brandSubEl.textContent = 'LIBERTY CITY // GTA III EDITION';
    updateMapSelectionStatus();
  } catch (err) {
    if (bootMapMode === 'block') {
      reportMapProgress('ĐANG DỰNG BLOCK CITY...');
    } else {
      console.warn('GTA III map assets unavailable; falling back to built-in Liberty City:', err);
    }
    // Built-in CityBuilder city is already active in scene & physics world
    const blockCityAtlas = city.getMinimapAtlasData();
    if (bootMapMode === 'block') {
      blockCityAtlas.districts = [
        { name: 'DOWNTOWN', x: 0, z: 0 },
        { name: 'PARKSIDE', x: 0, z: 150 },
        { name: 'INDUSTRIAL', x: -150, z: 150 },
        { name: 'MIDTOWN', x: 150, z: -150 },
        { name: 'OLD TOWN', x: -150, z: -100 },
      ];
      if (worldMapTitle) worldMapTitle.textContent = 'BLOCK CITY ATLAS';
    }
    minimap.setAtlasData(blockCityAtlas);
    worldMap.shareAtlasFrom(minimap);
    if (worldMapOpen) {
      const focus = activeVehicle ? activeVehicle.body.position : player.body.position;
      worldMap.renderWorldMap(focus.x, focus.z, player.cameraYaw, [], gpsWaypoint);
    }
    const fallbackMoney = 500;
    updateMoney(fallbackMoney - money);

    missionDirector = new MissionDirector(
      scene,
      camera,
      player,
      scene,
      npcs,
      setWantedLevel,
      updateMoney,
      () => {
        setPlayerHp(100);
        setPlayerArmor(100);
      },
      () => {
        showBanner('GAME SAVED', 'SAFEHOUSE SẴN SÀNG', 3.2);
      },
      bootMapMode === 'block' ? 'grand-block-auto-missions-block' : 'grand-block-auto-missions'
    );
    missionDirector.addSafehouse(
      new THREE.Vector3(HOSPITAL_POS.x, 0.12, HOSPITAL_POS.z),
      'Sweeney Safehouse'
    );
    missionDirector.addMissionGiver(mapWorldPosition(14, 0.12, 24), {
      id: 'luigi-date-night',
      giverName: 'LUIGI GOTERELL',
      title: 'Date Night',
      reward: 1000,
      completeLine: 'Được. Mang anh ta đến đúng chỗ. Claude còn sống và có thêm việc.',
      lines: [
        { speaker: 'Luigi', text: 'Claude, tớ cần cậu đưa một người khách tới Luigi’s Club.', duration: 4.0, angle: 0.4, distance: 6 },
      ],
      phases: [
        { type: 'drive', label: 'LÊN XE', position: mapWorldPosition(26, 0.12, 28), radius: 4.0, timeLimit: 50, color: '#f2c14e', lines: [] },
        { type: 'drive', label: 'ĐƯA KHÁCH', position: mapWorldPosition(-22, 0.12, 34), radius: 4.5, timeLimit: 55, color: '#55b9ff', lines: [] },
      ],
      repeatable: false,
    });

    const fallbackRoutes = [
      mapWorldRoute(createRoadLoop(-CITY_GRID_STEP / 2, CITY_GRID_STEP / 2, -CITY_GRID_STEP / 2, CITY_GRID_STEP / 2, 7.5)),
      mapWorldRoute(createRoadLoop(-CITY_GRID_STEP * 1.5, -CITY_GRID_STEP / 2, -CITY_GRID_STEP / 2, CITY_GRID_STEP / 2, 7.5)),
      mapWorldRoute(createRoadLoop(CITY_GRID_STEP / 2, CITY_GRID_STEP * 1.5, -CITY_GRID_STEP / 2, CITY_GRID_STEP / 2, 7.5)),
    ];
    const shirtPalette = ['#4b6584', '#778ca3', '#a55eea', '#eb3b5a', '#20bf6b', '#d1d8e0'];
    for (let i = 0; i < 12; i++) {
      const route = fallbackRoutes[i % fallbackRoutes.length];
      npcs.push(
        new NPC(scene, {
          waypoints: route,
          startCorner: i % route.length,
          shirtColor: shirtPalette[i % shirtPalette.length],
          voiceGender: i % 3 === 0 ? 'female' : 'male',
        })
      );
    }
    for (const npc of npcs) occlusionCuller.addEntry(npc.mesh, NPC_CULL_BOX);

    if (bootMapMode === 'block') {
      // Spawn at the open four-way avenue intersection, not beside a block face.
      const spawnX = 25;
      const spawnZ = 25;
      player.body.position.set(spawnX, 1.2, spawnZ);
      player.body.velocity.set(0, 0, 0);
      player.mesh.position.set(spawnX, 1.2, spawnZ);
      const cityCarSpots = [
        { x: 18, z: 21, yaw: Math.PI / 2 }, { x: 32, z: 29, yaw: -Math.PI / 2 },
        { x: 21, z: 72, yaw: 0 }, { x: 29, z: 88, yaw: Math.PI },
        { x: -21, z: 72, yaw: 0 }, { x: -29, z: 88, yaw: Math.PI },
        { x: 72, z: 21, yaw: Math.PI / 2 }, { x: 88, z: 29, yaw: -Math.PI / 2 },
        { x: -72, z: 21, yaw: Math.PI / 2 }, { x: -88, z: 29, yaw: -Math.PI / 2 },
        { x: 121, z: 21, yaw: Math.PI / 2 }, { x: 129, z: 29, yaw: -Math.PI / 2 },
        { x: 21, z: -72, yaw: 0 }, { x: 29, z: -88, yaw: Math.PI },
        { x: -21, z: -72, yaw: 0 }, { x: -29, z: -88, yaw: Math.PI },
        { x: 72, z: 71, yaw: Math.PI / 2 }, { x: -72, z: -71, yaw: Math.PI / 2 },
      ];
      cars.forEach((car, i) => {
        const spot = cityCarSpots[i % cityCarSpots.length];
        car.body.position.set(spot.x, 0.65, spot.z);
        car.body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), spot.yaw);
        car.body.velocity.set(0, 0, 0);
        car.body.angularVelocity.set(0, 0, 0);
        car.syncMesh();
      });
    }

    for (const body of [player.body, ...cars.map((car) => car.body)]) {
      lastSafePositions.set(body, {
        position: body.position.clone(),
        quaternion: body.quaternion.clone(),
      });
    }
    gameReady = true;
    startBtn.disabled = false;
    updateMapSelectionStatus();
    if (startStatus) startStatus.textContent = t(bootMapMode === 'block' ? 'readyBlock' : 'readyLiberty');
    if (brandSubEl) brandSubEl.textContent = bootMapMode === 'block' ? 'BLOCK CITY // PROCEDURAL EDITION' : 'LIBERTY CITY // WEB EDITION';
    updateMapSelectionStatus();
  }
})();

function shufflePedestrianModels() {
  for (let i = pedestrianModelOrder.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pedestrianModelOrder[i], pedestrianModelOrder[j]] = [
      pedestrianModelOrder[j],
      pedestrianModelOrder[i],
    ];
  }
  nextPedestrianModel = 0;
}

function nextPedestrianEntry() {
  if (!pedestrianModelOrder.length) return null;
  if (nextPedestrianModel >= pedestrianModelOrder.length) shufflePedestrianModels();
  return pedestrianModelOrder[nextPedestrianModel++];
}

function getPedestrianModelTemplate(entry) {
  const key = entry.modelName.toLowerCase();
  if (pedestrianModelTemplates.has(key)) {
    const cached = pedestrianModelTemplates.get(key);
    pedestrianModelTemplates.delete(key);
    pedestrianModelTemplates.set(key, cached);
    return cached;
  }

  const record = {
    refCount: 0,
    evicted: false,
    disposed: false,
    template: null,
    promise: null,
  };
  record.promise = gta3Loader.assets
    .buildModel(entry.modelName, entry.txdName, {
      subdivision: 0,
      useNormalMaps: false,
      isVehicle: false,
      castShadow: false,
      receiveShadow: false,
    })
    .then((template) => {
      record.template = template;
      if (record.evicted && record.refCount === 0) {
        disposePedestrianTemplate(record);
      }
      return template;
    })
    .catch((error) => {
      if (pedestrianModelTemplates.get(key) === record) {
        pedestrianModelTemplates.delete(key);
      }
      throw error;
    });
  pedestrianModelTemplates.set(key, record);
  while (pedestrianModelTemplates.size > 24) {
    const oldestKey = pedestrianModelTemplates.keys().next().value;
    const oldest = pedestrianModelTemplates.get(oldestKey);
    pedestrianModelTemplates.delete(oldestKey);
    oldest.evicted = true;
    if (oldest.refCount === 0) disposePedestrianTemplate(oldest);
  }
  return record;
}

function disposePedestrianTemplate(record) {
  if (!record.template || record.disposed) return;
  const geometries = new Set();
  const materials = new Set();
  record.template.traverse((object) => {
    if (!object.isMesh) return;
    if (object.geometry) geometries.add(object.geometry);
    for (const material of Array.isArray(object.material)
      ? object.material
      : [object.material]) {
      if (material) materials.add(material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  record.disposed = true;
}

function releasePedestrianTemplate(record) {
  record.refCount = Math.max(0, record.refCount - 1);
  if (record.evicted && record.refCount === 0) {
    disposePedestrianTemplate(record);
  }
}

function maintainCityPedestrians(dt, focusPosition) {
  if (!gta3Loader.allInstances.length) return;

  for (let i = npcs.length - 1; i >= 0; i--) {
    const npc = npcs[i];
    const distance = Math.hypot(
      npc.mesh.position.x - focusPosition.x,
      npc.mesh.position.z - focusPosition.z
    );
    if (npc.removed || (!npc.isDead && distance > 150)) {
      npc.remove();
      occlusionCuller.removeEntry(npc.mesh);
      npcs.splice(i, 1);
    }
  }

  const nearbyCount = npcs.filter(
    (npc) =>
      !npc.isDead &&
      Math.hypot(
        npc.mesh.position.x - focusPosition.x,
        npc.mesh.position.z - focusPosition.z
      ) < 95
  ).length;
  if (nearbyCount >= 12 || pedestrianSpawnInProgress) return;

  pedestrianSpawnCooldown -= dt;
  if (pedestrianSpawnCooldown > 0) return;
  pedestrianSpawnCooldown = 0.8;
  pedestrianSpawnInProgress = true;

  (async () => {
    try {
      const routes = await gta3Loader.getPedestrianRoutesNear(
        focusPosition.x,
        focusPosition.z,
        72,
        32
      );
      const route = routes.find((waypoints) =>
        waypoints.every((point) =>
          npcs.every(
            (npc) =>
              Math.hypot(npc.mesh.position.x - point.x, npc.mesh.position.z - point.y) > 5
          )
        )
      );
      if (!route) return;

      // Ground every waypoint strictly onto the road/sidewalk surface (never roofs or sky)
      const groundedRoute = route.map((pt) => {
        const grounded = pt.clone();
        const roadBaseY = pt.height ?? focusPosition.y;
        const surfaceY = gta3Loader.getSurfaceY(pt.x, pt.y, roadBaseY);
        grounded.height =
          Math.abs(surfaceY - roadBaseY) <= 2.5 ? surfaceY : roadBaseY;
        return grounded;
      });
      // Reject routes whose elevation is far above/below the player's current street level
      if (Math.abs(groundedRoute[0].height - focusPosition.y) > 5.0) return;

      const shirtPalette = ['#4b5d73', '#7a3b3b', '#3d6347', '#8c6d3f', '#524966', '#2e3844', '#7a5238'];
      const shirtColor = shirtPalette[Math.floor(Math.random() * shirtPalette.length)];
      const voiceGender = Math.random() < 0.35 ? 'female' : 'male';
      const npc = new NPC(scene, {
        waypoints: groundedRoute,
        startCorner: Math.floor(Math.random() * groundedRoute.length),
        shirtColor,
        voiceGender,
        onVoice: (type, position, gender) => {
          if (!overlay.classList.contains('hidden')) return;
          soundEngine.playPedVoice(type, position, player.body.position, gender);
        },
        onFootstep: (position) => {
          if (!overlay.classList.contains('hidden')) return;
          soundEngine.playFootstep(position, player.body.position, 0.72);
        },
      });
      npcs.push(npc);
      occlusionCuller.addEntry(npc.mesh, NPC_CULL_BOX);
    } finally {
      pedestrianSpawnInProgress = false;
    }
  })().catch((error) => {
    console.warn('Could not stream city pedestrians:', error);
  });
}

let wantedLevel = 0;
let wantedDecayTimer = 0;
function setWantedLevel(level) {
  const prev = wantedLevel;
  wantedLevel = Math.max(0, Math.min(5, level));
  if (wantedLevel > 0) wantedDecayTimer = 32;
  wantedStarEls.forEach((el, idx) => {
    el.classList.toggle('active', idx < wantedLevel);
  });
  if (wantedLevel === 3 && prev < 3) {
    showBanner('CẢNH BÁO TRUY NÃ ★3', 'XE BỌC THÉP SWAT ENFORCER ĐÃ VÀO CUỘC', 3.0);
  } else if (wantedLevel === 5 && prev < 5) {
    showBanner('TRUY NÃ TỐI ĐA ★5', 'TOÀN LỰC LƯỢNG LCPD & SWAT ĐANG VÂY BẮT', 3.2);
  }
}

function addWantedStar() {
  setWantedLevel(wantedLevel + 1);
}

let money = 0;
function updateMoney(delta) {
  money = Math.max(0, money + delta);
  hudMoney.textContent = `$${String(money).padStart(6, '0')}`;
}

const activityDirector = new ActivityDirector(scene, {
  onUpdate: (state) => {
    if (!activityHud) return;
    activityHud.classList.toggle('hidden', !state.visible);
    if (state.title) activityTitle.textContent = state.title;
    if (state.status) activityStatus.textContent = state.status;
    if (state.ranking) activityRanking.textContent = state.ranking;
  },
  onComplete: ({ reward }) => {
    if (reward > 0) updateMoney(reward);
  },
});
const beginActivity = () => activityDirector.startNext(activeVehicle);
activityToggle?.addEventListener('click', beginActivity);
activityNext?.addEventListener('click', beginActivity);
activityClose?.addEventListener('click', () => activityDirector.close());

let bannerTimer = 0;
function showBanner(title, sub, duration = 3.5) {
  bannerTitle.textContent = title;
  bannerSub.textContent = sub;
  centerBanner.classList.remove('hidden');
  bannerTimer = duration;
}

const WEAPONS = ['fist', 'pistol', 'uzi', 'shotgun', 'ak47', 'sniper', 'rpg', 'm16', 'minigun'];
const ammo = {
  pistol: 60,
  uzi: 120,
  shotgun: 24,
  ak47: 90,
  sniper: 15,
  rpg: 6,
  m16: 120,
  minigun: 300,
};
let fireCooldown = 0;
let mouseFireHeld = false;

function updateAmmoHud() {
  if (!weaponAmmoEl) return;
  weaponAmmoEl.textContent =
    player.weapon === 'fist' ? '∞' : String(ammo[player.weapon] ?? 0);
}

function selectWeapon(weapon) {
  player.setWeapon(weapon);
  iconFist.classList.toggle('hidden', weapon !== 'fist');
  iconPistol.classList.toggle('hidden', weapon !== 'pistol');
  if (iconUzi) iconUzi.classList.toggle('hidden', weapon !== 'uzi');
  if (iconShotgun) iconShotgun.classList.toggle('hidden', weapon !== 'shotgun');
  if (iconAk47) iconAk47.classList.toggle('hidden', weapon !== 'ak47');
  if (iconSniper) iconSniper.classList.toggle('hidden', weapon !== 'sniper');
  if (iconRpg) iconRpg.classList.toggle('hidden', weapon !== 'rpg');
  if (iconM16) iconM16.classList.toggle('hidden', weapon !== 'm16');
  if (iconMinigun) iconMinigun.classList.toggle('hidden', weapon !== 'minigun');
  mobileUtilityPanel?.querySelectorAll('.mobile-weapon').forEach((button) => {
    const selected = button.dataset.weapon === weapon;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  updateAmmoHud();
}

function tryAmmuNationPurchase() {
  if (activeVehicle || streetServices.ammuCooldown > 0) return false;
  const pp = player.body.position;
  const dist = Math.hypot(pp.x - streetServices.ammuPos.x, pp.z - streetServices.ammuPos.z);
  if (dist > 3.6) return false;
  streetServices.ammuCooldown = 2.0;
  if (money < 150) {
    showBanner('AMMU-NATION', 'CẦN $150 ĐỂ MUA ĐẦY ĐẠN & GIÁP', 2.4);
    return true;
  }
  updateMoney(-150);
  setPlayerArmor(100);
  ammo.pistol = 90;
  ammo.uzi = 180;
  ammo.shotgun = 36;
  ammo.ak47 = 120;
  ammo.sniper = 25;
  ammo.rpg = 10;
  ammo.m16 = 180;
  ammo.minigun = 500;
  updateAmmoHud();
  soundEngine.playPickup();
  showBanner('AMMU-NATION', 'ĐẦY GIÁP & 8 LOẠI SÚNG (-$150)', 3.0);
  return true;
}

// Combat effects (muzzle flash, bullet tracers & flying RPG rockets)
const activeEffects = [];
const activeRockets = [];
const rocketGeo = new THREE.ConeGeometry(0.08, 0.42, 8);
rocketGeo.rotateX(Math.PI / 2);
const rocketMat = new THREE.MeshStandardMaterial({ color: '#d96226', emissive: '#ff6600', emissiveIntensity: 1.2 });

function detonateRocket(pos, is47mm = false, directBody = null, ownerBody = null) {
  fx.spawnExplosion(pos);
  soundEngine.playExplosion();
  shakeTimer = is47mm ? 0.65 : 0.55;
  const npcRadius = is47mm ? 9.5 : 8.5;
  const carRadius = is47mm ? 7.5 : 9.5;
  for (const npc of npcs) {
    if (npc.isDead) continue;
    const d = Math.hypot(npc.mesh.position.x - pos.x, npc.mesh.position.z - pos.z);
    if (d < npcRadius) {
      fx.spawnBlood(new THREE.Vector3(npc.mesh.position.x, npc.mesh.position.y + 1, npc.mesh.position.z));
      if (npc.takeDamage(150, pos)) {
        spawnCashPickup(npc.mesh.position.x, npc.mesh.position.z);
        addWantedStar();
      }
    }
  }
  for (const c of [...cars, ...aiCars.map((a) => a.car)]) {
    if (c.exploded || c.body === ownerBody) continue;
    const d = Math.hypot(c.body.position.x - pos.x, c.body.position.z - pos.z);
    if (c.body === directBody || d < carRadius) {
      // 47mm Leichte Panzerabwehrkanone 1-shot destroys ANY car (100 HP) and ANY other tank (520 HP)
      const dmg = is47mm ? 600 : Math.round(110 * (1 - d / 10.5));
      c.takeDamage(dmg, pos, { armorPiercing: true });
      addWantedStar();
    }
  }
}

const shell47Geo = new THREE.CylinderGeometry(0.055, 0.06, 0.38, 8);
shell47Geo.rotateX(Math.PI / 2);
const shell47Mat = new THREE.MeshBasicMaterial({ color: '#ffdf6b' });

function fireTank47mm(tank) {
  if (!tank || !tank.isTank || tank.exploded || tank.cannonCooldown > 0) return;
  tank.triggerCannonFire();
  soundEngine.playGunshot();
  soundEngine.playExplosion();
  shakeTimer = 0.22;

  const muzzlePos = tank.getCannonMuzzleWorldPosition(new THREE.Vector3());
  const dir = tank.getCannonForwardDirection(new THREE.Vector3());
  // Aim toward camera look direction when inside the tank so shots follow the crosshair
  if (activeVehicle === tank) {
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    camDir.y = Math.max(-0.12, Math.min(0.35, camDir.y + 0.025));
    dir.copy(camDir.normalize());
  }

  // Fiery 47mm muzzle blast
  const flash = new THREE.Mesh(flashGeoShell, muzzleFlashMat);
  flash.position.copy(muzzlePos);
  flash.userData.isEffect = true;
  scene.add(flash);
  activeEffects.push({ obj: flash, ttl: 0.09 });
  fx.spawnSmoke(muzzlePos);

  const shellMesh = new THREE.Mesh(shell47Geo, shell47Mat);
  shellMesh.position.copy(muzzlePos);
  shellMesh.lookAt(muzzlePos.clone().add(dir));
  shellMesh.userData.isEffect = true;
  scene.add(shellMesh);
  activeRockets.push({
    mesh: shellMesh,
    vel: dir.multiplyScalar(82),
    ttl: 2.6,
    is47mm: true,
    ownerBody: tank.body,
  });
}

function fireTankMg(tank) {
  if (!tank || !tank.isMgTank || tank.exploded || tank.cannonCooldown > 0) return;
  tank.triggerCannonFire();
  soundEngine.playGunshot('mg');

  const muzzlePos = tank.getCannonMuzzleWorldPosition(new THREE.Vector3());
  const dir = tank.getCannonForwardDirection(new THREE.Vector3());
  // Aim toward camera look direction when inside the tank so shots follow the crosshair
  if (activeVehicle === tank) {
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    camDir.y = Math.max(-0.12, Math.min(0.35, camDir.y + 0.025));
    dir.copy(camDir.normalize());
  }
  dir.x += (Math.random() - 0.5) * 0.022;
  dir.y += (Math.random() - 0.5) * 0.018;
  dir.z += (Math.random() - 0.5) * 0.022;
  dir.normalize();

  const flash = new THREE.Mesh(flashGeoTankMg, muzzleFlashMat);
  flash.position.copy(muzzlePos);
  flash.userData.isEffect = true;
  scene.add(flash);
  activeEffects.push({ obj: flash, ttl: 0.05 });

  const range = 115;
  // Start past the tank's own hull so the ray cannot hit its own collider;
  // physics raycast + NPC spheres replace the old scene-wide THREE raycast.
  const rayOrigin = muzzlePos.clone().addScaledVector(dir, 1.6);
  const hit = shotRaycast(world, rayOrigin, dir, range, {
    characters: buildShotTargets(false),
  });
  let hitPoint = muzzlePos.clone().addScaledVector(dir, range);

  if (hit) {
    hitPoint = hit.point;
    if (hit.type === 'character' && hit.kind === 'npc') {
      const npc = hit.ref;
      fx.spawnBlood(hit.point);
      const killed = npc.takeDamage(45, tank.body.position);
      if (killed) {
        spawnCashPickup(npc.mesh.position.x, npc.mesh.position.z);
        addWantedStar();
      }
    } else if (hit.type === 'body') {
      const found = findCarByBody(hit.body);
      if (found && found.car !== tank) {
        // Non-AP MG rounds shred normal cars but bounce off 14.5mm bulletproof tank armor
        found.car.takeDamage(20, hit.point);
        if (found.isAi) addWantedStar();
      } else {
        fx.spawnSparks(hit.point);
      }
    } else {
      fx.spawnSparks(hit.point);
    }
  }

  const tracerGeo = new THREE.BufferGeometry().setFromPoints([muzzlePos, hitPoint]);
  const tracer = new THREE.Line(tracerGeo, tracerMat);
  tracer.userData.isEffect = true;
  scene.add(tracer);
  activeEffects.push({ obj: tracer, ttl: 0.06 });
}
const raycaster = new THREE.Raycaster();
// Weapon rays skip collision group 2 (the player body) but hit group 1
// (world statics and cars).
const WEAPON_FILTER_MASK = -3;

function buildShotTargets(includeRemotes) {
  const targets = [];
  for (const npc of npcs) {
    if (npc.isDead || npc.removed) continue;
    targets.push({
      center: { x: npc.mesh.position.x, y: npc.mesh.position.y + 0.95, z: npc.mesh.position.z },
      radius: 0.55,
      kind: 'npc',
      ref: npc,
    });
  }
  for (const ai of aiCars) {
    const officer = ai.officer;
    if (officer && officer.state === 'on_foot' && !officer.isDead) {
      targets.push({
        center: { x: officer.mesh.position.x, y: officer.mesh.position.y + 0.95, z: officer.mesh.position.z },
        radius: 0.55,
        kind: 'officer',
        ref: officer,
      });
    }
  }
  if (includeRemotes && onlineManager.enabled) {
    for (const [id, remote] of onlineManager.remotes) {
      targets.push({
        center: {
          x: remote.root.position.x,
          y: remote.root.position.y + (remote.inCar ? 0.5 : 0.95),
          z: remote.root.position.z,
        },
        radius: remote.inCar ? 1.7 : 0.55,
        kind: 'remote',
        ref: id,
      });
    }
  }
  return targets;
}

function findCarByBody(body) {
  for (const c of cars) if (c.body === body) return { car: c, isAi: false };
  for (const ai of aiCars) if (ai.car.body === body) return { car: ai.car, isAi: true };
  return null;
}
const muzzleFlashMat = new THREE.MeshBasicMaterial({ color: '#ffcf54' });
// Shared muzzle-flash geometries: firing used to allocate a SphereGeometry
// per shot (and dispose it frames later). Cleanup skips disposal for these.
const flashGeoShell = new THREE.SphereGeometry(0.45, 8, 8);
const flashGeoTankMg = new THREE.SphereGeometry(0.18, 6, 6);
const flashGeoBullet = new THREE.SphereGeometry(0.14, 6, 6);
const flashGeoShotgun = new THREE.SphereGeometry(0.22, 6, 6);
const flashGeoOfficer = new THREE.SphereGeometry(0.12, 6, 6);
const sharedFlashGeometries = new Set([
  flashGeoShell, flashGeoTankMg, flashGeoBullet, flashGeoShotgun, flashGeoOfficer,
]);
const tracerMat = new THREE.LineBasicMaterial({ color: '#ffe484' });

let hitmarkerTimer = 0;
function triggerHitmarker() {
  hitmarkerTimer = 0.13;
  crosshair.classList.add('hit');
}

function performMeleePunch() {
  fireCooldown = 0.36;
  player.triggerPunch();
  soundEngine.playMelee();
  const pp = player.body.position;
  const fwdX = Math.sin(player.characterYaw);
  const fwdZ = Math.cos(player.characterYaw);
  for (const npc of npcs) {
    if (npc.isDead) continue;
    const dx = npc.mesh.position.x - pp.x;
    const dz = npc.mesh.position.z - pp.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 2.35) {
      const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, dist);
      if (dot > 0.25 || dist < 1.2) {
        fx.spawnBlood(new THREE.Vector3(npc.mesh.position.x, npc.mesh.position.y + 1.1, npc.mesh.position.z));
        const killed = npc.takeDamage(38, pp);
        if (killed) {
          spawnCashPickup(npc.mesh.position.x, npc.mesh.position.z);
          addWantedStar();
        }
        break;
      }
    }
  }
}

function fireWeapon() {
  if (activeVehicle || isWasted || fireCooldown > 0) return;

  if (player.weapon === 'fist') {
    performMeleePunch();
    return;
  }

  const w = player.weapon;
  if ((ammo[w] ?? 0) <= 0) {
    showBanner('HẾT ĐẠN', 'ĐẾN VÒNG TÍM AMMU-NATION ĐỂ MUA THÊM ĐẠN', 2.2);
    selectWeapon('fist');
    return;
  }

  if (w === 'rpg') {
    ammo.rpg = Math.max(0, ammo.rpg - 1);
    updateAmmoHud();
    fireCooldown = 1.25;
    player.triggerRecoil('rpg');
    soundEngine.playGunshot('rpg');
    const muzzlePos = player.getMuzzleWorldPosition(new THREE.Vector3());
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const dir = raycaster.ray.direction.clone().normalize();
    const mesh = new THREE.Mesh(rocketGeo, rocketMat);
    mesh.position.copy(muzzlePos);
    mesh.lookAt(muzzlePos.clone().add(dir));
    mesh.userData.isEffect = true;
    scene.add(mesh);
    activeRockets.push({ mesh, vel: dir.multiplyScalar(38), ttl: 3.5 });
    return;
  }

  const stats =
    w === 'uzi'
      ? { cooldown: 0.1, pellets: 1, spread: 0.025, npcDmg: 22, carDmg: 11, range: 58 }
      : w === 'shotgun'
        ? { cooldown: 0.78, pellets: 6, spread: 0.068, npcDmg: 26, carDmg: 12, range: 36 }
        : w === 'ak47'
          ? { cooldown: 0.13, pellets: 1, spread: 0.014, npcDmg: 34, carDmg: 16, range: 95 }
          : w === 'sniper'
            ? { cooldown: 1.05, pellets: 1, spread: 0.001, npcDmg: 100, carDmg: 45, range: 180 }
            : w === 'm16'
              ? { cooldown: 0.095, pellets: 1, spread: 0.009, npcDmg: 38, carDmg: 18, range: 115 }
              : w === 'minigun'
                ? { cooldown: 0.055, pellets: 1, spread: 0.026, npcDmg: 30, carDmg: 16, range: 105 }
                : { cooldown: 0.26, pellets: 1, spread: 0.008, npcDmg: 42, carDmg: 18, range: 68 };

  ammo[w] = Math.max(0, ammo[w] - 1);
  updateAmmoHud();
  fireCooldown = stats.cooldown;
  player.triggerRecoil(w);
  soundEngine.playGunshot(w);

  const muzzlePos = player.getMuzzleWorldPosition(new THREE.Vector3());

  // Muzzle flash sphere
  const flash = new THREE.Mesh(
    w === 'shotgun' ? flashGeoShotgun : flashGeoBullet,
    muzzleFlashMat
  );
  flash.position.copy(muzzlePos);
  flash.userData.isEffect = true;
  scene.add(flash);
  activeEffects.push({ obj: flash, ttl: 0.07 });

  const spreadNdc = new THREE.Vector2();
  const shotSpread = stats.spread * player.getWeaponSpreadMultiplier();
  const shotTargets = buildShotTargets(true);
  for (let p = 0; p < stats.pellets; p++) {
    spreadNdc.set(
      (Math.random() - 0.5) * shotSpread * 2,
      (Math.random() - 0.5) * shotSpread * 2
    );
    raycaster.setFromCamera(spreadNdc, camera);
    const dir = raycaster.ray.direction;
    const hit = shotRaycast(world, raycaster.ray.origin, dir, stats.range, {
      characters: shotTargets,
      filterMask: WEAPON_FILTER_MASK,
    });

    let hitPoint = raycaster.ray.origin.clone().addScaledVector(dir, stats.range);

    if (hit) {
      hitPoint = hit.point;

      let hitRemoteId = null;
      if (hit.type === 'character') {
        if (hit.kind === 'remote') {
          hitRemoteId = hit.ref;
          fx.spawnBlood(hit.point);
          triggerHitmarker();
        } else if (hit.kind === 'officer') {
          const cop = hit.ref;
          fx.spawnBlood(hit.point);
          triggerHitmarker();
          if (cop.takeDamage(stats.npcDmg)) {
            spawnCashPickup(cop.mesh.position.x, cop.mesh.position.z);
            addWantedStar();
          }
        } else if (hit.kind === 'npc') {
          const npc = hit.ref;
          fx.spawnBlood(hit.point);
          triggerHitmarker();
          const killed = npc.takeDamage(stats.npcDmg, player.body.position);
          if (killed) {
            spawnCashPickup(npc.mesh.position.x, npc.mesh.position.z);
            addWantedStar();
          }
        }
      } else {
        const found = findCarByBody(hit.body);
        if (found) {
          found.car.takeDamage(stats.carDmg, hit.point);
          triggerHitmarker();
          if (found.isAi) addWantedStar();
        }
      }
      if (onlineManager.enabled) {
        onlineManager.sendFire(muzzlePos, hitPoint, w, hitRemoteId, stats.npcDmg);
      }
    }

    const tracerGeo = new THREE.BufferGeometry().setFromPoints([
      muzzlePos,
      hitPoint,
    ]);
    const tracer = new THREE.Line(tracerGeo, tracerMat);
    tracer.userData.isEffect = true;
    scene.add(tracer);
    activeEffects.push({ obj: tracer, ttl: 0.09 });
  }
  if (onlineManager.enabled && stats.pellets > 1) {
    onlineManager.sendFire(muzzlePos, raycaster.ray.origin.clone().add(raycaster.ray.direction.clone().multiplyScalar(stats.range)), w, null, 0);
  }
}

const ENTER_RADIUS = 3.2;
const EXIT_MAX_SPEED = 12.0;

soundEngine.onRadioError = (stationName) => {
  if (activeVehicle) {
    radioHud.textContent = `${stationName} — KHÔNG THỂ PHÁT`;
  }
};
soundEngine.onRadioChange = (stationName) => {
  if (activeVehicle) {
    radioHud.textContent = stationName;
  }
};

function findNearestCar() {
  let nearest = null;
  let minDist = Infinity;
  const p = player.body.position;
  const all = [...cars, ...aiCars.map((a) => a.car)];
  for (const car of all) {
    if (car.exploded) continue;
    const c = car.body.position;
    const dist = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
    if (dist <= ENTER_RADIUS && dist < minDist) {
      minDist = dist;
      nearest = car;
    }
  }
  return nearest;
}

let vehicleNameTimer = 0;

function enterVehicle(car) {
  // If hijacking an AI patrol car, convert it to a player-drivable car
  const aiIdx = aiCars.findIndex((a) => a.car === car);
  if (aiIdx !== -1) {
    const hijackedAi = aiCars[aiIdx];
    if (hijackedAi.officer) {
      hijackedAi.officer.seatedMesh.visible = false;
      hijackedAi.officer.mesh.visible = false;
      hijackedAi.officer.isDead = true;
    }
    aiCars.splice(aiIdx, 1);
    cars.push(car);
  }
  activeVehicle = car;
  const ground = gta3Loader.getGroundHeightAt(
    car.body.position.x,
    car.body.position.z,
    48
  );
  if (ground) {
    lastSafePositions.set(car.body, {
      position: car.body.position.clone(),
      quaternion: car.body.quaternion.clone(),
    });
  }
  player.mesh.visible = false;
  if (car.headlightBeam && !car.exploded) car.headlightBeam.intensity = 14;
  world.removeBody(player.body);
  interactPrompt.classList.add('hidden');
  radioHud.textContent = soundEngine.getRadioStationName();
  radioHud.classList.remove('hidden');
  vehicleNameHud.textContent = car.name || 'TOYOTA CAMRY TRD';
  vehicleNameHud.classList.remove('hidden');
  vehicleNameTimer = 2.8;
  if (car.isMgTank) {
    showBanner(
      'PANZERKAMPFWAGEN MASCHINENGEWEHR',
      'GIÁP 14.5MM CHỐNG ĐẠN • GIỮ CHUỘT TRÁI: SÚNG MÁY • TỐI ĐA 58 KM/H',
      3.5
    );
  } else if (car.isTank) {
    showBanner('PANZER 47MM', 'CHUỘT TRÁI: BẮN PHÁO CHỐNG TĂNG 47MM (1 PHÁT NỔ XE)', 3.2);
  }
  if (controlMode === 'mobile') {
    mobileFootLeft?.classList.add('hidden');
    mobileFootRight?.classList.add('hidden');
    mobileDriveLeft?.classList.remove('hidden');
    mobileDriveRight?.classList.remove('hidden');
  }
  soundEngine.startRadio();
}

function exitVehicle(force = false) {
  if (!activeVehicle) return;
  const car = activeVehicle;
  const bailingOut = !force && car.speed >= EXIT_MAX_SPEED;
  const carVelX = car.body.velocity.x;
  const carVelZ = car.body.velocity.z;
  const leftVec = new CANNON.Vec3(-1, 0, 0);
  car.body.quaternion.vmult(leftVec, leftVec);

  // Try left door first, fall back to right door if blocked by a building
  const candidates = [2.1, -2.1];
  let exitX = car.body.position.x + leftVec.x * 2.1;
  let exitZ = car.body.position.z + leftVec.z * 2.1;

  for (const side of candidates) {
    const tx = car.body.position.x + leftVec.x * side;
    const tz = car.body.position.z + leftVec.z * side;
    const rayResult = new CANNON.RaycastResult();
    world.raycastClosest(
      new CANNON.Vec3(car.body.position.x, car.body.position.y + 0.3, car.body.position.z),
      new CANNON.Vec3(tx, car.body.position.y + 0.3, tz),
      { skipBackfaces: true },
      rayResult
    );
    if (!rayResult.hasHit || rayResult.body === car.body) {
      exitX = tx;
      exitZ = tz;
      break;
    }
  }

  player.body.position.set(exitX, car.body.position.y + 0.65, exitZ);
  if (bailingOut) {
    // High-speed bail-out: inherit partial vehicle momentum + hop + proportional damage
    player.body.velocity.set(carVelX * 0.55 + leftVec.x * 2.2, 2.8, carVelZ * 0.55 + leftVec.z * 2.2);
    const bailDmg = Math.min(35, Math.max(5, Math.round((car.speed - EXIT_MAX_SPEED) * 1.6)));
    player.health = Math.max(1, player.health - bailDmg);
    fx.spawnSmoke(new THREE.Vector3(exitX, car.body.position.y + 0.4, exitZ));
    showBanner('NHẢY KHỎI XE!', `-${bailDmg} MÁU`, 1.4);
  } else {
    player.body.velocity.set(0, 0, 0);
  }
  world.addBody(player.body);
  player.mesh.visible = true;
  player.mesh.position.set(
    player.body.position.x,
    player.body.position.y,
    player.body.position.z
  );

  if (car.headlightBeam) car.headlightBeam.intensity = 0;
  activeVehicle = null;
  if (Math.abs(camera.fov - 65) > 0.1) {
    camera.fov = 65;
    camera.updateProjectionMatrix();
  }
  radioHud.classList.add('hidden');
  soundEngine.stopRadio();
  if (controlMode === 'mobile') {
    mobileFootLeft?.classList.remove('hidden');
    mobileFootRight?.classList.remove('hidden');
    mobileDriveLeft?.classList.add('hidden');
    mobileDriveRight?.classList.add('hidden');
  }
}

function hasVerticalSupport(body) {
  return world.contacts.some((contact) => {
    if (contact.bi === body) return -contact.ni.y > 0.45;
    if (contact.bj === body) return contact.ni.y > 0.45;
    return false;
  });
}

function maintainPlayableSurface(dt) {
  if (!gameReady) return;

  const body = activeVehicle ? activeVehicle.body : player.body;
  if (monitoredBody !== body) {
    monitoredBody = body;
    unsupportedDuration = 0;
  }

  const ground = gta3Loader.getGroundHeightAt(body.position.x, body.position.z, 72);
  const supported = body === player.body ? player.isGrounded : hasVerticalSupport(body);
  if (
    supported &&
    ground &&
    body.position.y >= ground.height - 4.0 &&
    body.position.y <= ground.height + 24
  ) {
    let safe = lastSafePositions.get(body);
    if (!safe) {
      safe = { position: new CANNON.Vec3(), quaternion: new CANNON.Quaternion() };
      lastSafePositions.set(body, safe);
    }
    safe.position.copy(body.position);
    safe.quaternion.copy(body.quaternion);
    unsupportedDuration = 0;
    return;
  }

  if (supported) unsupportedDuration = 0;
  else unsupportedDuration += dt;

  // Only rescue when actually falling below the map/ocean surface, never block driving on roads/bridges
  const fellBelowMap = body.position.y <= oceanMesh.position.y + 0.5;
  if (!fellBelowMap) return;

  const safePosition = lastSafePositions.get(body);
  if (!safePosition) return;

  body.position.copy(safePosition.position);
  body.quaternion.copy(safePosition.quaternion);
  body.velocity.set(0, 0, 0);
  body.angularVelocity.set(0, 0, 0);
  body.force.set(0, 0, 0);
  body.torque.set(0, 0, 0);
  body.previousPosition.copy(safePosition.position);
  body.interpolatedPosition.copy(safePosition.position);
  body.aabbNeedsUpdate = true;
  body.updateAABB();
  body.wakeUp();
  unsupportedDuration = 0;
  if (activeVehicle) activeVehicle.speed = 0;
  showBanner('QUAY LẠI ĐƯỜNG', 'KHU VỰC NÀY CHƯA THỂ DI CHUYỂN', 2);
}

let hornPressed = false;
onlineChatInput?.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.code === 'Enter') {
    e.preventDefault();
    onlineManager.sendChat(onlineChatInput.value);
    onlineChatInput.value = '';
    onlineChatInput.classList.add('hidden');
    onlineChatInput.blur();
  } else if (e.code === 'Escape') {
    e.preventDefault();
    onlineChatInput.value = '';
    onlineChatInput.classList.add('hidden');
    onlineChatInput.blur();
  }
});

window.addEventListener('keydown', (e) => {
  if (
    e.target &&
    (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')
  ) {
    return;
  }
  soundEngine.unlock();
  const action = keymap.actionFor(e.code);
  if (e.code === 'Escape' && worldMapOpen) {
    e.preventDefault();
    setWorldMapOpen(false);
    return;
  }
  if (action === 'map' && !e.repeat) {
    e.preventDefault();
    setWorldMapOpen(!worldMapOpen);
    return;
  }
  if (action === 'roster' && !e.repeat && onlineManager.enabled && overlay.classList.contains('hidden')) {
    e.preventDefault();
    toggleOnlineRoster();
    return;
  }
  if (action === 'chat' && !e.repeat && onlineManager.enabled && overlay.classList.contains('hidden')) {
    e.preventDefault();
    openOnlineChat();
    return;
  }
  if (action === 'horn') hornPressed = true;
  if (e.code === 'Digit1') selectWeapon('fist');
  if (e.code === 'Digit2') selectWeapon('pistol');
  if (e.code === 'Digit3') selectWeapon('uzi');
  if (e.code === 'Digit4') selectWeapon('shotgun');
  if (e.code === 'Digit5') selectWeapon('ak47');
  if (e.code === 'Digit6') selectWeapon('sniper');
  if (e.code === 'Digit7') selectWeapon('rpg');
  if (e.code === 'Digit8') selectWeapon('m16');
  if (e.code === 'Digit9') selectWeapon('minigun');
  if (action === 'camera' && !e.repeat) {
    cyclePlayerCamera();
  }
  if (action === 'unstuck' && !e.repeat && activeVehicle && !isWasted) {
    activeVehicle.unstuck();
    showBanner('ĐÃ GỠ KẸT XE', 'XE ĐÃ ĐƯỢC CÂN BẰNG TRỞ LẠI', 1.8);
  }
  if (action === 'radio' && !e.repeat && activeVehicle) {
    const station = soundEngine.cycleRadio();
    radioHud.textContent = station;
    showBanner(station, 'NHẤN R ĐỂ ĐỔI ĐÀI RADIO', 1.5);
  }
  if (action === 'interact' && !e.repeat && !isWasted) {
    if (!tryAmmuNationPurchase() && missionDirector) {
      missionDirector.interact(money);
    }
  }
  if (action === 'enterExit' && !e.repeat && !isWasted) {
    if (activeVehicle) {
      exitVehicle();
    } else {
      const car = findNearestCar();
      if (car) enterVehicle(car);
    }
  }
  if (action === 'miniGame' && !e.repeat && !isWasted) beginActivity();
});
window.addEventListener('keyup', (e) => {
  if (keymap.actionFor(e.code) === 'horn') hornPressed = false;
});
window.addEventListener('wheel', (e) => {
  if (activeVehicle || worldMapOpen || !overlay.classList.contains('hidden')) return;
  const idx = WEAPONS.indexOf(player.weapon);
  const nextIdx = (idx + (e.deltaY > 0 ? 1 : WEAPONS.length - 1)) % WEAPONS.length;
  selectWeapon(WEAPONS[nextIdx]);
}, { passive: true });

window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousedown', (e) => {
  soundEngine.unlock();
  if (!overlay.classList.contains('hidden')) return;
  if (worldMapOpen || !controlsDialog?.classList.contains('hidden')) return;
  if (e.target !== renderer.domElement) return;
  if (e.button === 2 && !activeVehicle && player.weapon !== 'fist') {
    player.isAiming = true;
  } else if (e.button === 0 && activeVehicle && !isWasted) {
    mouseFireHeld = true;
    if (activeVehicle.isTank) {
      if (activeVehicle.isMgTank) {
        fireTankMg(activeVehicle);
      } else {
        fireTank47mm(activeVehicle);
      }
    } else if (player.weapon !== 'fist') {
      fireWeapon();
    }
  } else if (e.button === 0 && !activeVehicle) {
    mouseFireHeld = true;
    fireWeapon();
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 2) {
    player.isAiming = false;
  } else if (e.button === 0) {
    mouseFireHeld = false;
  }
});

function updateVehicleCamera(car, dt) {
  // Smoothly auto-align camera behind the car with subtle speed-based FOV & spring lag
  if (
    car.speed > 1.0 &&
    performance.now() - player.lastMouseMoveTime > 750
  ) {
    const fwd = new CANNON.Vec3(0, 0, -1);
    car.body.quaternion.vmult(fwd, fwd);
    const carYaw = Math.atan2(-fwd.x, -fwd.z);
    let diff = carYaw - player.cameraYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const alignRate = 1 - Math.exp(-5.2 * dt);
    player.cameraYaw += diff * alignRate;
  }

  // Dynamic FOV widens gently with speed (65 -> 73 deg) for strong sense of weight & momentum
  const targetFov = 65 + Math.min(1, car.speed / 44) * 8;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-4.5 * dt));
    camera.updateProjectionMatrix();
  }

  const targetX = car.body.interpolatedPosition.x;
  const targetY = car.body.interpolatedPosition.y + 1.38;
  const targetZ = car.body.interpolatedPosition.z;

  const dist = player.cameraMode === 1 ? 5.2 : player.cameraMode === 2 ? 9.6 : 7.0;
  const horizDist = dist * Math.cos(player.cameraPitch);
  const vertDist = dist * Math.sin(player.cameraPitch);

  const desiredX = targetX + Math.sin(player.cameraYaw) * horizDist;
  const desiredY = Math.max(0.6, targetY + vertDist);
  const desiredZ = targetZ + Math.cos(player.cameraYaw) * horizDist;

  const from = new CANNON.Vec3(targetX, targetY, targetZ);
  const to = new CANNON.Vec3(desiredX, desiredY, desiredZ);
  const result = new CANNON.RaycastResult();
  world.raycastClosest(from, to, { skipBackfaces: true }, result);

  let camX = desiredX;
  let camY = desiredY;
  let camZ = desiredZ;
  if (result.hasHit && result.body !== car.body) {
    const safeDist = Math.max(1.4, result.distance - 0.35);
    const t = safeDist / from.distanceTo(to);
    camX = targetX + (desiredX - targetX) * t;
    camY = Math.max(0.6, targetY + (desiredY - targetY) * t);
    camZ = targetZ + (desiredZ - targetZ) * t;
  }

  const camLerp = 1 - Math.exp(-16.0 * dt);
  camera.position.x += (camX - camera.position.x) * camLerp;
  camera.position.y += (camY - camera.position.y) * camLerp;
  camera.position.z += (camZ - camera.position.z) * camLerp;

  camera.lookAt(targetX, targetY - 0.2, targetZ);
}

// 5. Pointer Lock UI
async function requestLock() {
  if (!gameReady) return;
  if (lobbyMode === 'online' && bootMapMode === 'block') {
    if (startStatus) startStatus.textContent = t('mapBlockSolo');
    return;
  }
  soundEngine.unlock();
  startBtn.blur();
  const isFromLobby = !overlay.classList.contains('hidden');
  overlay.classList.add('hidden');
  if (isFromLobby) soundEngine.resumeGameplayAudio();

  if (isFromLobby) {
    const nick = lobbyNicknameInput?.value?.trim() || 'Claude';
    const room = lobbyRoomInput?.value?.trim().toUpperCase() || 'LIBERTY-1';
    localStorage.setItem('gba-nickname', nick);
    localStorage.setItem('gba-room', room);
    if (lobbyQualitySelect) applyQualityPreset(lobbyQualitySelect.value);
    if (lobbyPlatformSelect) applyControlMode(lobbyPlatformSelect.value);

    if (lobbyMode === 'online') {
      onlineManager.connect(nick, room);
      onlineBadge?.classList.remove('hidden');
      onlineChatPanel?.classList.remove('hidden');
      appendChatMessage('Hệ thống', `Đã tham gia phòng ${room} với tên ${nick}`);
      missionDirector?.setEnabled(false);
      streetServices.setMissionsEnabled(false);
      missionHud?.classList.add('hidden');
      document.body.classList.add('online-free-roam');
    } else {
      onlineManager.disconnect();
      onlineBadge?.classList.add('hidden');
      onlineChatPanel?.classList.add('hidden');
      missionDirector?.setEnabled(true);
      streetServices.setMissionsEnabled(true);
      document.body.classList.remove('online-free-roam');
    }
  }
  if (controlMode === 'mobile') return;
  try {
    const maybePromise = renderer.domElement.requestPointerLock?.();
    if (maybePromise && typeof maybePromise.catch === 'function') {
      await maybePromise;
    }
  } catch {
    // Pointer lock may be unavailable in embedded webviews; drag-to-look remains active
  }
}

startBtn.addEventListener('click', () => {
  if (selectedMapMode !== bootMapMode) {
    if (lobbyMode === 'online' && selectedMapMode === 'block') {
      if (startStatus) startStatus.textContent = t('mapBlockSolo');
      return;
    }
    window.location.reload();
    return;
  }
  requestLock();
});
gameMenuToggle?.addEventListener('click', () => {
  if (!gameReady) return;
  soundEngine.pauseGameplayAudio();
  if (startStatus) startStatus.textContent = t('paused');
  if (startBtn) startBtn.textContent = selectedMapMode === bootMapMode ? t('continue') : t('loadSelectedCity');
  overlay.classList.remove('hidden');
});
renderer.domElement.addEventListener('click', () => {
  if (controlMode !== 'mobile' && document.pointerLockElement !== renderer.domElement) {
    requestLock();
  }
});

// Mobile Virtual Joystick, Action Buttons & Touch-Drag Camera
(() => {
  const mobileReleaseHandlers = new Set();
  const releaseMobileInputs = () => {
    for (const release of mobileReleaseHandlers) release();
    player.keys.forward = false;
    player.keys.backward = false;
    player.keys.left = false;
    player.keys.right = false;
    player.keys.sprint = false;
    player.keys.jump = false;
    player.jumpQueued = false;
    player.isAiming = false;
    hornPressed = false;
    mouseFireHeld = false;
  };
  window.addEventListener('blur', releaseMobileInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseMobileInputs();
  });

  if (touchJoystickEl && joystickKnobEl) {
    let joyPointerId = null;
    const maxRadius = 38;
    const updateJoystick = (clientX, clientY) => {
      const rect = touchJoystickEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      joystickKnobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      const deadzone = 12;
      player.keys.forward = dy < -deadzone;
      player.keys.backward = dy > deadzone;
      player.keys.left = dx < -deadzone;
      player.keys.right = dx > deadzone;
    };
    const resetJoystick = () => {
      joyPointerId = null;
      joystickKnobEl.style.transform = 'translate(-50%, -50%)';
      player.keys.forward = false;
      player.keys.backward = false;
      player.keys.left = false;
      player.keys.right = false;
    };
    mobileReleaseHandlers.add(resetJoystick);
    touchJoystickEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      joyPointerId = e.pointerId;
      touchJoystickEl.setPointerCapture?.(e.pointerId);
      updateJoystick(e.clientX, e.clientY);
    });
    touchJoystickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.preventDefault();
      updateJoystick(e.clientX, e.clientY);
    });
    touchJoystickEl.addEventListener('pointerup', (e) => {
      if (e.pointerId === joyPointerId) resetJoystick();
    });
    touchJoystickEl.addEventListener('pointercancel', (e) => {
      if (e.pointerId === joyPointerId) resetJoystick();
    });
    touchJoystickEl.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId === joyPointerId) resetJoystick();
    });
  }

  const bindHoldButton = (id, onDown, onUp) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    const activeIds = new Set();
    const releaseAll = () => {
      if (activeIds.size === 0) return;
      activeIds.clear();
      onUp?.();
    };
    const release = (e) => {
      if (!activeIds.delete(e.pointerId)) return;
      if (activeIds.size === 0) onUp?.();
    };
    mobileReleaseHandlers.add(releaseAll);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      soundEngine.unlock();
      if (activeIds.has(e.pointerId)) return;
      const wasIdle = activeIds.size === 0;
      activeIds.add(e.pointerId);
      btn.setPointerCapture?.(e.pointerId);
      if (wasIdle) onDown();
    });
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
  };

  const bindTapButton = (id, onTap) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      soundEngine.unlock();
      onTap();
    });
  };

  const closeMobileUtilities = () => {
    mobileUtilityPanel?.classList.add('hidden');
    mobileMoreToggle?.setAttribute('aria-expanded', 'false');
  };

  bindTapButton('mobile-more-toggle', () => {
    const open = mobileUtilityPanel?.classList.contains('hidden');
    mobileUtilityPanel?.classList.toggle('hidden', !open);
    mobileMoreToggle?.setAttribute('aria-expanded', String(Boolean(open)));
  });
  bindTapButton('btn-mobile-camera', () => {
    cyclePlayerCamera();
    closeMobileUtilities();
  });
  bindTapButton('btn-mobile-unstuck', () => {
    if (activeVehicle && !isWasted) {
      activeVehicle.unstuck();
      showBanner('ĐÃ GỠ KẸT XE', 'XE ĐÃ ĐƯỢC CÂN BẰNG TRỞ LẠI', 1.8);
    } else {
      showBanner('GỠ KẸT XE', 'HÃY LÊN XE ĐỂ DÙNG CHỨC NĂNG NÀY', 1.8);
    }
    closeMobileUtilities();
  });
  bindTapButton('btn-mobile-chat', () => {
    openOnlineChat();
    closeMobileUtilities();
  });
  bindTapButton('btn-mobile-roster', () => {
    toggleOnlineRoster();
    closeMobileUtilities();
  });
  mobileUtilityPanel?.querySelectorAll('.mobile-weapon').forEach((button) => {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      soundEngine.unlock();
      if (!activeVehicle) selectWeapon(button.dataset.weapon);
      closeMobileUtilities();
    });
    button.addEventListener('click', (e) => e.preventDefault());
  });

  // On-foot mobile buttons
  bindHoldButton('btn-sprint', () => { player.keys.sprint = true; }, () => { player.keys.sprint = false; });
  bindHoldButton('btn-jump', () => { player.jumpQueued = true; player.keys.jump = true; }, () => { player.keys.jump = false; });
  bindTapButton('btn-aim', () => {
    if (!activeVehicle && player.weapon !== 'fist') player.isAiming = !player.isAiming;
  });
  bindHoldButton('btn-fire', () => {
    if (!activeVehicle && !isWasted) {
      mouseFireHeld = true;
      fireWeapon();
    }
  }, () => { mouseFireHeld = false; });
  bindTapButton('btn-enter-car', () => {
    if (!activeVehicle && !isWasted) {
      const car = findNearestCar();
      if (car) enterVehicle(car);
    }
  });
  bindTapButton('btn-interact', () => {
    if (!isWasted && !tryAmmuNationPurchase() && missionDirector) {
      missionDirector.interact(money);
    }
  });
  bindTapButton('btn-weapon-swap', () => {
    if (activeVehicle) return;
    const idx = WEAPONS.indexOf(player.weapon);
    selectWeapon(WEAPONS[(idx + 1) % WEAPONS.length]);
  });

  // Driving mobile buttons
  bindHoldButton('btn-steer-left', () => { player.keys.left = true; }, () => { player.keys.left = false; });
  bindHoldButton('btn-steer-right', () => { player.keys.right = true; }, () => { player.keys.right = false; });
  bindHoldButton('btn-gas', () => { player.keys.forward = true; }, () => { player.keys.forward = false; });
  bindHoldButton('btn-brake', () => { player.keys.backward = true; }, () => { player.keys.backward = false; });
  bindHoldButton('btn-drift', () => { player.keys.jump = true; }, () => { player.keys.jump = false; });
  bindHoldButton('btn-horn', () => { hornPressed = true; }, () => { hornPressed = false; });
  bindTapButton('btn-radio', () => {
    if (activeVehicle) radioHud.textContent = soundEngine.cycleRadio();
  });
  bindTapButton('btn-exit-car', () => {
    if (activeVehicle && !isWasted) exitVehicle();
  });
  bindHoldButton('btn-drive-fire', () => {
    if (activeVehicle && !isWasted) {
      mouseFireHeld = true;
      if (activeVehicle.isTank) {
        if (activeVehicle.isMgTank) fireTankMg(activeVehicle);
        else fireTank47mm(activeVehicle);
      } else if (player.weapon !== 'fist') {
        fireWeapon();
      }
    }
  }, () => { mouseFireHeld = false; });

  // Touch-drag on canvas to look around in Mobile mode
  let camTouchId = null;
  let camLastX = 0;
  let camLastY = 0;
  mobileReleaseHandlers.add(() => { camTouchId = null; });
  renderer.domElement.addEventListener('touchstart', (e) => {
    if (controlMode !== 'mobile' || !overlay.classList.contains('hidden')) return;
    if (camTouchId === null && e.changedTouches.length > 0) {
      const t = e.changedTouches[0];
      camTouchId = t.identifier;
      camLastX = t.clientX;
      camLastY = t.clientY;
    }
  }, { passive: true });
  renderer.domElement.addEventListener('touchmove', (e) => {
    if (controlMode !== 'mobile' || camTouchId === null) return;
    for (const t of e.changedTouches) {
      if (t.identifier === camTouchId) {
        const dx = t.clientX - camLastX;
        const dy = t.clientY - camLastY;
        camLastX = t.clientX;
        camLastY = t.clientY;
        player.lastMouseMoveTime = performance.now();
        player.cameraYaw -= dx * 0.0045 * player.mouseSensitivity;
        player.cameraPitch = Math.max(-0.18, Math.min(1.15, player.cameraPitch + dy * 0.0045 * player.mouseSensitivity));
        break;
      }
    }
  }, { passive: true });
  const endCamTouch = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === camTouchId) {
        camTouchId = null;
        break;
      }
    }
  };
  renderer.domElement.addEventListener('touchend', endCamTouch, { passive: true });
  renderer.domElement.addEventListener('touchcancel', endCamTouch, { passive: true });
})();

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  if (locked) {
    overlay.classList.add('hidden');
  }
});

// 6. Resize Handler
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  // Reapply the selected preset after rotation/resizing so mobile keeps its
  // device-specific pixel-ratio and shadow budget.
  applyQualityPreset(graphicsPreference);
});

// 7. Game Loop
const clock = new THREE.Clock();
const FIXED_TIME_STEP = 1 / 60;
let gameMinutes = 18 * 60 + 10; // Begin in clear golden-hour light
let smokeEmitAccum = 0;
let nextMinimapRender = 0;
let lastClockText = '';
let lastSpeedText = '';
let lastCrosshairAiming = null;
// Reused rocket-trail raycast temps (per rocket per frame).
const _rocketPrevPos = new THREE.Vector3();
const _rocketFrom = new CANNON.Vec3();
const _rocketTo = new CANNON.Vec3();
const _rocketHitRay = new CANNON.RaycastResult();
const _rocketImpact = new THREE.Vector3();
let lastShadowX = Infinity;
let lastShadowRefresh = -1;
let lastShadowZ = Infinity;
const _allCarsBuf = [];
const _npcThreatsBuf = [];

// Dynamic 24-hour Day/Night sky, fog & light interpolation (zero per-frame GC)
const _skyNight = new THREE.Color(0x28364a);
const _skyDawn = new THREE.Color(0xc98b6b);
const _skyDay = new THREE.Color(0x7fb4dc);
const _skyDusk = new THREE.Color(0x7794aa);
const _sunNight = new THREE.Color(0x7aa4d6);
const _sunDay = new THREE.Color(0xfff1d6);
const _sunDusk = new THREE.Color(0xffb87a);
const _curSky = new THREE.Color();
const _curSun = new THREE.Color();
let nextSkyUpdate = 0;

function updateDayNightCycle(minutes) {
  const hour = minutes / 60;
  let dirInt = 1.45;
  let hemiInt = 1.0;
  if (hour >= 5.5 && hour < 8.5) {
    const t = (hour - 5.5) / 3.0;
    _curSky.copy(_skyNight).lerp(_skyDawn, Math.min(1, t * 1.4));
    if (t > 0.5) _curSky.lerp(_skyDay, (t - 0.5) * 2);
    _curSun.copy(_sunNight).lerp(_sunDay, t);
    dirInt = 0.85 + t * 0.95;
    hemiInt = 0.72 + t * 0.42;
  } else if (hour >= 8.5 && hour < 17.0) {
    _curSky.copy(_skyDay);
    _curSun.copy(_sunDay);
    dirInt = 1.8;
    hemiInt = 1.08;
  } else if (hour >= 17.0 && hour < 20.5) {
    const t = (hour - 17.0) / 3.5;
    _curSky.copy(_skyDay).lerp(_skyDusk, t);
    _curSun.copy(_sunDay).lerp(_sunDusk, t);
    dirInt = 1.8 - t * 0.45;
    hemiInt = 1.08 - t * 0.22;
  } else {
    const isLateEvening = hour >= 20.5 && hour < 23.0;
    const t = isLateEvening ? (hour - 20.5) / 2.5 : 1.0;
    _curSky.copy(_skyDusk).lerp(_skyNight, t);
    _curSun.copy(_sunDusk).lerp(_sunNight, t);
    dirInt = 1.35 - t * 0.5;
    hemiInt = 0.88 - t * 0.2;
  }
  scene.background.copy(_curSky);
  scene.fog.color.copy(_curSky);
  dirLight.color.copy(_curSun);
  dirLight.intensity = dirInt;
  hemiLight.intensity = hemiInt;
}

function renderCapped(now) {
  const cap = Number(fpsLimit);
  if (cap > 0 && now - lastRenderedAt < 1000 / cap) return false;
  lastRenderedAt = now;
  renderer.render(scene, camera);
  fpsFrameCount++;
  return true;
}

let lastCullMapVersion = -1;
let lastCullOccluderSignature = '';

function updateCullingState() {
  const mapVersion = gta3Loader.occluderVersion;
  if (mapVersion !== lastCullMapVersion) {
    // New streamed region: swap chunk culling volumes (old ones are removed
    // with the old root) and refresh occluders.
    occlusionCuller.setChunks(gta3Loader.getChunkEntries());
    lastCullMapVersion = mapVersion;
  }
  const signature = `${mapVersion}:${city.occluderVersion}`;
  if (signature !== lastCullOccluderSignature) {
    const gtaBoxes = gta3Loader.getOccluders();
    // The GTA III region replaces the procedural city, so prefer its
    // building boxes when available; otherwise fall back to the fallback city.
    occlusionCuller.setOccluders(
      gtaBoxes.length > 0 ? gtaBoxes : city.getOccluders()
    );
    lastCullOccluderSignature = signature;
  }
}

// Opt-in frame section profiler (?prof in URL): logs average ms per
// section plus renderer draw calls/triangles every 120 frames to console.
const frameProfiler = new FrameProfiler(
  new URLSearchParams(window.location.search).has('prof')
);
let profFrameCount = 0;

function animate() {
  requestAnimationFrame(animate);
  let profLast = frameProfiler.enabled ? performance.now() : 0;
  const profMark = (name) => {
    if (!frameProfiler.enabled) return;
    const now = performance.now();
    frameProfiler.mark(name, now - profLast);
    profLast = now;
  };
  const fpsNow = performance.now();
  if (fpsNow - fpsSampleStart >= 500) {
    if (fpsValue) fpsValue.textContent = `${Math.round(fpsFrameCount * 1000 / (fpsNow - fpsSampleStart))} FPS`;
    fpsFrameCount = 0;
    fpsSampleStart = fpsNow;
  }

  const rawDt = Math.min(clock.getDelta(), 0.05);
  if (!overlay.classList.contains('hidden')) {
    if (graphicsQuality === 'medium' && Math.floor(clock.elapsedTime * 30) !== Math.floor((clock.elapsedTime - rawDt) * 30)) {
    renderer.shadowMap.needsUpdate = true;
  }
  updateCullingState();
  occlusionCuller.setActiveVehicle(activeVehicle);
  occlusionCuller.setPaused(true);
  renderCapped(fpsNow);
    return;
  }

  const dt = isWasted ? rawDt * 0.35 : rawDt; // Classic GTA III slow-motion on WASTED

  const shadowFocus = activeVehicle ? activeVehicle.body.position : player.body.position;
  if (
    Math.abs(shadowFocus.x - lastShadowX) > 2.0 ||
    Math.abs(shadowFocus.z - lastShadowZ) > 2.0
  ) {
    lastShadowX = shadowFocus.x;
    lastShadowZ = shadowFocus.z;
    dirLight.target.position.set(shadowFocus.x, 0, shadowFocus.z);
    dirLight.position.set(
      shadowFocus.x + 36,
      54,
      shadowFocus.z + 28
    );
    // Shadow camera moved: refresh the map on this frame's render.
    renderer.shadowMap.needsUpdate = true;
    lastShadowRefresh = clock.elapsedTime;
  } else if (
    renderer.shadowMap.enabled &&
    !renderer.shadowMap.autoUpdate &&
    clock.elapsedTime - lastShadowRefresh > 0.15
  ) {
    // Focus is stationary but traffic inside the shadow frustum is moving:
    // refresh at ~7Hz so their shadows track without a per-frame pass.
    let anyMovingNear = false;
    for (const car of cars) {
      if (car.speed > 1 && Math.hypot(car.body.position.x - shadowFocus.x, car.body.position.z - shadowFocus.z) < 60) { anyMovingNear = true; break; }
    }
    if (!anyMovingNear) {
      for (const ai of aiCars) {
        if (ai.car.speed > 1 && Math.hypot(ai.car.body.position.x - shadowFocus.x, ai.car.body.position.z - shadowFocus.z) < 60) { anyMovingNear = true; break; }
      }
    }
    if (anyMovingNear) {
      renderer.shadowMap.needsUpdate = true;
      lastShadowRefresh = clock.elapsedTime;
    }
  }
  // Pre-step controls: write velocities BEFORE integration so this frame's
  // step integrates current input (previously applied one frame late).
  if (!activeVehicle && !isWasted) player.applyMovement(dt);
  for (const car of cars) {
    const isPlayerCar = car === activeVehicle;
    const hasEmergencyLights = car.isEmergency;
    car.sirenActive = isPlayerCar && hasEmergencyLights && (wantedLevel >= 1 || hornPressed);
    car.applyPhysics(dt, isPlayerCar
      ? {
          forward: player.keys.forward,
          backward: player.keys.backward,
          left: player.keys.left,
          right: player.keys.right,
          handbrake: player.keys.jump,
          boost: player.keys.sprint,
          turretWorldYaw: car.isTank ? player.cameraYaw : undefined,
        }
      : null);
  }

  for (const ai of aiCars) {
    const cp = ai.car.body.position;
    // Keep every AI car cleanly grounded on visible road surfaces — never allow ghost/underground cars
    if (gameReady && !gta3Loader.loadingRegion) {
      const aiGround = gta3Loader.getGroundHeightAt(cp.x, cp.z, 48);
      const fellUnder =
        cp.y < oceanMesh.position.y + 1.0 ||
        (aiGround && cp.y < aiGround.height - 2.5);
      if (fellUnder) {
        const focusP = activeVehicle ? activeVehicle.body.position : player.body.position;
        const nearRoad = gta3Loader.findRoadNear(focusP.x, focusP.z, 32, 90,
          (inst) =>
            inst.modelName.toLowerCase().includes('road') &&
            cars.every((c) => Math.hypot(c.body.position.x - inst.worldX, c.body.position.z - inst.worldZ) > 10)
        );
        if (nearRoad) {
          const ry = gta3Loader.getSurfaceY(nearRoad.worldX, nearRoad.worldZ, focusP.y);
          cp.set(nearRoad.worldX, ry + 0.7, nearRoad.worldZ);
          ai.car.body.velocity.set(0, 0, 0);
          ai.car.body.angularVelocity.set(0, 0, 0);
          ai.car.syncMesh();
        }
      }
    }

    const isChasingCop =
      !ai.car.exploded &&
      !isWasted &&
      ((wantedLevel >= 1 && ai.car.isPolice) ||
        (wantedLevel >= 3 && ai.car.isSwat));
    ai.car.sirenActive = isChasingCop;
    const targetPos = activeVehicle ? activeVehicle.body.position : player.body.position;
    const targetSpeed = activeVehicle
      ? activeVehicle.speed
      : Math.hypot(player.body.velocity.x, player.body.velocity.z);
    let officerHoldsCar = false;
    if (ai.officer) {
      officerHoldsCar = ai.officer.update(dt, {
        wantedLevel,
        targetPos,
        targetSpeed,
        playerInCar: Boolean(activeVehicle),
        isWasted,
        world,
        getSurfaceY: (x, z, fallback) => gta3Loader.getSurfaceY(x, z, fallback),
        onShoot: (muzzleOrigin, target) => {
          soundEngine.playGunshot('pistol');
          const aimTarget = new THREE.Vector3(
            target.x + (Math.random() - 0.5) * 0.65,
            target.y + 0.9,
            target.z + (Math.random() - 0.5) * 0.65
          );
          const flash = new THREE.Mesh(flashGeoOfficer, muzzleFlashMat);
          flash.position.copy(muzzleOrigin);
          flash.userData.isEffect = true;
          scene.add(flash);
          activeEffects.push({ obj: flash, ttl: 0.06 });

          const tracerGeo = new THREE.BufferGeometry().setFromPoints([muzzleOrigin, aimTarget]);
          const tracer = new THREE.Line(tracerGeo, tracerMat);
          tracer.userData.isEffect = true;
          scene.add(tracer);
          activeEffects.push({ obj: tracer, ttl: 0.08 });

          if (!activeVehicle && !isWasted) {
            fx.spawnBlood(new THREE.Vector3(target.x, target.y + 0.9, target.z));
            damagePlayer(8);
          } else if (activeVehicle && !activeVehicle.exploded) {
            activeVehicle.takeDamage(8, aimTarget);
          }
        },
      });
    }

    if (officerHoldsCar) {
      ai.car.applyPhysics(dt, { forward: false, backward: false, left: false, right: false, handbrake: true });
    } else if (isChasingCop) {
      // Police cruiser actively chases the player on the same road plane when Wanted >= 1
      const dx = targetPos.x - cp.x;
      const dz = targetPos.z - cp.z;
      const dist = Math.hypot(dx, dz);
      const dy = Math.abs(targetPos.y - cp.y);

      // If police cruiser is out of visible range or on a different elevation, bring it onto a visible nearby road
      if ((dist > 110 || dy > 6.5) && gameReady && !gta3Loader.loadingRegion) {
        const interceptRoad = gta3Loader.findRoadNear(targetPos.x, targetPos.z, 36, 70,
          (inst) => inst.modelName.toLowerCase().includes('road')
        );
        if (interceptRoad) {
          const ry = gta3Loader.getSurfaceY(interceptRoad.worldX, interceptRoad.worldZ, targetPos.y);
          const yaw = Math.atan2(-(targetPos.x - interceptRoad.worldX), -(targetPos.z - interceptRoad.worldZ));
          cp.set(interceptRoad.worldX, ry + 0.7, interceptRoad.worldZ);
          ai.car.body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw);
          ai.car.body.velocity.set(0, 0, 0);
          ai.car.body.angularVelocity.set(0, 0, 0);
          ai.car.syncMesh();
        }
      }

      const pursuitSpeed = dist <= 4.8 ? 0 : Math.min(17.5, 8.5 + dist * 0.09);
      ai.car.applyPhysics(dt, ai.computeDriveInput(targetPos.x, targetPos.z, dt, pursuitSpeed));
    } else {
      ai.car.applyPhysics(dt, ai.computeUpdateInput(dt));
    }
  }

  profMark('controls');
  world.step(FIXED_TIME_STEP, dt, 2);
  profMark('physicsStep');
  for (const ai of aiCars) ai.car.syncVisuals(dt);
  profMark('carsAi');
  fx.update(dt);
  smokeEmitAccum += dt;
  const emitSmokeNow = smokeEmitAccum >= 0.08;
  if (emitSmokeNow) smokeEmitAccum = 0;

  // Update in-game clock (1 game minute per real second) — only touch DOM on minute change
  gameMinutes = (gameMinutes + dt) % (24 * 60);
  const hh = String(Math.floor(gameMinutes / 60)).padStart(2, '0');
  const mm = String(Math.floor(gameMinutes % 60)).padStart(2, '0');
  const nextClockText = `${hh}:${mm}`;
  if (nextClockText !== lastClockText) {
    lastClockText = nextClockText;
    hudClock.textContent = nextClockText;
  }
  if (clock.elapsedTime >= nextSkyUpdate) {
    updateDayNightCycle(gameMinutes);
    nextSkyUpdate = clock.elapsedTime + 0.25;
  }

  // Automatic weapon fire cooldown & continuous Uzi / AK-47 fire while holding Left Click
  if (fireCooldown > 0) fireCooldown = Math.max(0, fireCooldown - dt);
  if (
    mouseFireHeld &&
    !activeVehicle &&
    (player.weapon === 'uzi' ||
      player.weapon === 'ak47' ||
      player.weapon === 'm16' ||
      player.weapon === 'minigun') &&
    fireCooldown <= 0
  ) {
    fireWeapon();
  } else if (
    mouseFireHeld &&
    activeVehicle &&
    activeVehicle.isMgTank &&
    !isWasted &&
    activeVehicle.cannonCooldown <= 0
  ) {
    fireTankMg(activeVehicle);
  }

  // Smooth Sniper scope FOV zoom (65° -> 24°) when aiming Sniper Rifle on foot
  if (!activeVehicle && !isWasted) {
    const targetFov = player.weapon === 'sniper' && player.isAiming ? 24 : 65;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-10 * dt));
      camera.updateProjectionMatrix();
    }
  }

  // Update flying RPG rockets & detonate on impact
  for (let i = activeRockets.length - 1; i >= 0; i--) {
    const r = activeRockets[i];
    r.ttl -= dt;
    _rocketPrevPos.copy(r.mesh.position);
    r.mesh.position.addScaledVector(r.vel, dt);
    if (emitSmokeNow) fx.spawnSmoke(r.mesh.position);
    _rocketHitRay.reset();
    _rocketFrom.set(_rocketPrevPos.x, _rocketPrevPos.y, _rocketPrevPos.z);
    _rocketTo.set(r.mesh.position.x, r.mesh.position.y, r.mesh.position.z);
    world.raycastClosest(
      _rocketFrom,
      _rocketTo,
      { skipBackfaces: true },
      _rocketHitRay
    );
    const hitRay = _rocketHitRay;
    const hitSomething =
      hitRay.hasHit &&
      hitRay.body !== player.body &&
      hitRay.body !== r.ownerBody;
    if (hitSomething || r.ttl <= 0) {
      const impactPos = hitSomething
        ? _rocketImpact.set(hitRay.hitPointWorld.x, hitRay.hitPointWorld.y, hitRay.hitPointWorld.z)
        : _rocketImpact.copy(r.mesh.position);
      scene.remove(r.mesh);
      activeRockets.splice(i, 1);
      detonateRocket(impactPos, Boolean(r.is47mm), hitSomething ? hitRay.body : null, r.ownerBody || null);
    }
  }

  // Natural Wanted Level decay when staying out of sight of police
  if (wantedLevel >= 1 && !isWasted) {
    const focusP = activeVehicle ? activeVehicle.body.position : player.body.position;
    let policeNear = false;
    for (const ai of aiCars) {
      if (ai.car.isPolice && !ai.car.exploded) {
        if (Math.hypot(ai.car.body.position.x - focusP.x, ai.car.body.position.z - focusP.z) < 28) {
          policeNear = true;
          break;
        }
      }
    }
    if (!policeNear) {
      wantedDecayTimer -= dt;
      if (wantedDecayTimer <= 0) {
        setWantedLevel(wantedLevel - 1);
      }
    }
  }

  for (const car of cars) {
    const isPlayerCar = car === activeVehicle;
    car.syncVisuals(dt);

    // Drift tire smoke, skid marks & Shift Turbo exhaust flames for player's active vehicle
    if (isPlayerCar && !car.exploded && !car.isTank && emitSmokeNow) {
      const fwd = new CANNON.Vec3(0, 0, -1);
      const rgt = new CANNON.Vec3(1, 0, 0);
      car.body.quaternion.vmult(fwd, fwd);
      car.body.quaternion.vmult(rgt, rgt);
      const cp = car.body.position;
      const carYaw = Math.atan2(-fwd.x, -fwd.z);

      if (player.keys.sprint && car.speed > 7.5) {
        for (const side of [-0.52, 0.52]) {
          fx.spawnTurboFlame(
            new THREE.Vector3(
              cp.x - fwd.x * 2.15 + rgt.x * side,
              cp.y - 0.16,
              cp.z - fwd.z * 2.15 + rgt.z * side
            ),
            new THREE.Vector3(-fwd.x, 0, -fwd.z)
          );
        }
      }
      if ((player.keys.jump || Math.abs(car.smoothedSteer) > 0.72) && car.speed > 9.5) {
        for (const side of [-0.84, 0.84]) {
          const rx = cp.x - fwd.x * 1.28 + rgt.x * side;
          const rz = cp.z - fwd.z * 1.28 + rgt.z * side;
          fx.spawnTireSmoke(new THREE.Vector3(rx, cp.y - 0.42, rz));
          fx.spawnSkidMark(rx, cp.y - 0.52, rz, carYaw);
        }
      }
    }
  }

  _allCarsBuf.length = 0;
  for (let i = 0; i < cars.length; i++) _allCarsBuf.push(cars[i]);
  for (let i = 0; i < aiCars.length; i++) _allCarsBuf.push(aiCars[i].car);

  _npcThreatsBuf.length = 0;
  if (activeVehicle && activeVehicle.speed > 1.5) {
    _npcThreatsBuf.push(activeVehicle.body.position);
  } else if (player.isAiming || Math.hypot(player.body.velocity.x, player.body.velocity.z) > 4.2) {
    _npcThreatsBuf.push(player.body.position);
  }
  for (let i = 0; i < _allCarsBuf.length; i++) {
    const car = _allCarsBuf[i];
    if (car.speed > 1.5) _npcThreatsBuf.push(car.body.position);
  }
  for (let i = npcs.length - 1; i >= 0; i--) {
    const npc = npcs[i];
    npc.update(dt, _npcThreatsBuf, player.body.position, npcs, world);
    if (npc.removed) {
      occlusionCuller.removeEntry(npc.mesh);
      npcs.splice(i, 1);
    }
  }

  // Car smoke/fire & high-speed car-vs-NPC ramming
  const allCars = _allCarsBuf;
  for (const c of allCars) {
    if (!c.exploded && emitSmokeNow) {
      if (c.health < 40) fx.spawnSmoke(c.getHoodWorldPosition());
      if (c.health < 20) fx.spawnFire(c.getHoodWorldPosition());
    }
    if (c.mesh.visible && !c.exploded && c.speed > 5.0) {
      const cp = c.body.position;
      for (const npc of npcs) {
        if (npc.isDead) continue;
        const np = npc.mesh.position;
        if (
          Math.abs(cp.y - np.y) < 1.8 &&
          Math.hypot(cp.x - np.x, cp.z - np.z) < 2.1
        ) {
          fx.spawnBlood(new THREE.Vector3(np.x, 0.9, np.z));
          const killed = npc.takeDamage(100, cp);
          if (killed) {
            spawnCashPickup(np.x, np.z);
            addWantedStar();
          }
        }
      }
    }
  }

  // Cash pickup collection (on foot)
  for (let i = cashPickups.length - 1; i >= 0; i--) {
    const cash = cashPickups[i];
    cash.rotation.y += dt * 2.5;
    if (!activeVehicle) {
      const pp = player.body.position;
      if (Math.hypot(pp.x - cash.position.x, pp.z - cash.position.z) < 2.0) {
        scene.remove(cash);
        cashPickups.splice(i, 1);
        updateMoney(50);
        soundEngine.playPickup();
      }
    }
  }

  if (missionDirector) {
    missionDirector.update(dt, player.body.position, activeVehicle, money);
  }

  streetServices.update(dt, activeVehicle, {
    onMissionStart: () => {
      missionText.textContent = 'Đưa khách đến điểm màu vàng trong 40 giây';
      missionHud.classList.remove('hidden');
    },
    onMissionPass: () => {
      missionHud.classList.add('hidden');
      updateMoney(500);
      soundEngine.playMissionPassed();
      showBanner('MISSION PASSED!', '+$500', 3.5);
    },
    onMissionFail: () => {
      missionHud.classList.add('hidden');
      showBanner('MISSION FAILED!', 'HẾT THỜI GIAN', 2.5);
    },
    onRespray: () => {
      setWantedLevel(0);
      updateMoney(-200);
      showBanner("PAY 'N' SPRAY!", 'XE ĐÃ SỬA & SƠN MỚI (-$200)', 3.0);
    },
  });
  activityDirector.update(dt, activeVehicle);

  if (streetServices.missionActive) {
    missionTimerEl.textContent = `${Math.max(0, Math.ceil(streetServices.missionTimer))}s`;
  }

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) {
      centerBanner.classList.add('hidden');
    }
  }

  if (vehicleNameTimer > 0) {
    vehicleNameTimer -= dt;
    if (vehicleNameTimer <= 0) {
      vehicleNameHud.classList.add('hidden');
    }
  }

  if (spawnGraceTimer > 0) {
    spawnGraceTimer -= rawDt;
  }
  if (ramDamageCooldown > 0) {
    ramDamageCooldown = Math.max(0, ramDamageCooldown - dt);
  }

  // Recover from a missed collision surface on any GTA III island, not just
  // the original Portland-sized fallback-city bounds.
  if (!isWasted && !activeVehicle) {
    const pp = player.body.position;
    const ground = gta3Loader.getGroundHeightAt(pp.x, pp.z);
    if (ground && pp.y < ground.height - 2) {
      pp.y = ground.height + 1.2;
      player.body.velocity.y = 0;
    } else if (
      !ground &&
      !gta3Loader.loadingRegion &&
      pp.y < -3.0
    ) {
      triggerWasted();
    }
  }

  // Car-vs-Player ramming damage on foot:
  // ONLY apply damage on ACTUAL physical contact in Cannon-es world.contacts
  // with a visible car moving directly toward the player (eliminates all phantom hits).
  if (!isWasted && !activeVehicle) {
    const pp = player.body.position;
    const currentContacts = new Set();
    for (const c of allCars) {
      if (!c.mesh.visible || c.exploded || c.speed <= 9.0) continue;
      const cp = c.body.position;
      if (Math.abs(pp.y - cp.y) > 1.35) continue;
      const dx = pp.x - cp.x;
      const dz = pp.z - cp.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.4) continue;

      // Must have real physical contact between this car body and the player body
      const hasPhysicalContact = world.contacts.some(
        (ct) =>
          (ct.bi === c.body && ct.bj === player.body) ||
          (ct.bi === player.body && ct.bj === c.body)
      );
      if (!hasPhysicalContact) continue;

      // Car must actually be moving toward the player
      const cv = c.body.velocity;
      const approach = (cv.x * dx + cv.z * dz) / Math.max(0.01, dist);
      if (approach < 3.5) continue;

      currentContacts.add(c);
      if (!playerRammingContacts.has(c) && ramDamageCooldown <= 0) {
        ramDamageCooldown = 1.25;
        fx.spawnBlood(new THREE.Vector3(pp.x, pp.y + 0.4, pp.z));
        damagePlayer(Math.round(Math.min(35, c.speed * 1.9)));
        player.body.velocity.y = 4.2;
      }
    }
    playerRammingContacts = currentContacts;
  } else {
    playerRammingContacts.clear();
  }

  if (isWasted) {
    wastedTimer -= rawDt;
    // Classic GTA III rising & orbiting death camera
    const pp = player.body.position;
    const elapsed = 3.8 - wastedTimer;
    camera.position.set(
      pp.x + Math.sin(elapsed * 0.6) * (4.5 + elapsed * 1.4),
      pp.y + 2.2 + elapsed * 1.5,
      pp.z + Math.cos(elapsed * 0.6) * (4.5 + elapsed * 1.4)
    );
    camera.lookAt(pp.x, pp.y, pp.z);
    if (wastedTimer <= 0) {
      respawnAtHospital();
    }
  }

  for (let i = activeEffects.length - 1; i >= 0; i--) {
    activeEffects[i].ttl -= dt;
    if (activeEffects[i].ttl <= 0) {
      scene.remove(activeEffects[i].obj);
      const effectGeo = activeEffects[i].obj.geometry;
      if (effectGeo && !sharedFlashGeometries.has(effectGeo)) effectGeo.dispose();
      activeEffects.splice(i, 1);
    }
  }

  if (hitmarkerTimer > 0) {
    hitmarkerTimer -= dt;
    if (hitmarkerTimer <= 0) crosshair.classList.remove('hit');
  }
  const crosshairAiming = !activeVehicle && player.weapon !== 'fist' && player.isAiming;
  if (crosshairAiming !== lastCrosshairAiming) {
    lastCrosshairAiming = crosshairAiming;
    crosshair.classList.toggle('aiming', crosshairAiming);
  }

  // Synthesized audio (engine, H horn, police siren on wanted or emergency vehicle horn)
  soundEngine.updateEngine(
    Boolean(activeVehicle),
    activeVehicle ? activeVehicle.speed : 0
  );
  soundEngine.updateAmbience(Boolean(activeVehicle), rainSystem.lines.visible);
  const footSpeed = Math.hypot(player.body.velocity.x, player.body.velocity.z);
  soundEngine.updateFootsteps(!activeVehicle && !isWasted && footSpeed > 1.15, footSpeed);
  if (
    activeVehicle && !activeVehicle.exploded && activeVehicle.speed > 9 &&
    (player.keys.jump || Math.abs(activeVehicle.smoothedSteer) > 0.72)
  ) {
    soundEngine.playTireScreech(activeVehicle.speed * 0.045);
  }
  const inEmergencyVehicle = Boolean(activeVehicle && activeVehicle.isEmergency);
  soundEngine.setHorn(Boolean(activeVehicle) && hornPressed && !inEmergencyVehicle);
  soundEngine.updateSiren(wantedLevel >= 1 || (inEmergencyVehicle && hornPressed), clock.elapsedTime);

  // Stat pickups (Health / Armor)
  for (const sp of statPickups) {
    sp.mesh.rotation.y += dt * 2.2;
    if (sp.cooldown > 0) {
      sp.cooldown -= dt;
      sp.mesh.visible = sp.cooldown <= 0;
      continue;
    }
    if (!activeVehicle) {
      const pp = player.body.position;
      if (Math.hypot(pp.x - sp.mesh.position.x, pp.z - sp.mesh.position.z) < 2.0) {
        if (sp.type === 'health') setPlayerHp(100);
        else setPlayerArmor(100);
        soundEngine.playPickup();
        sp.cooldown = 15;
        sp.mesh.visible = false;
      }
    }
  }

  if (isWasted) {
    // Death camera handled above
  } else if (activeVehicle) {
    updateVehicleCamera(activeVehicle, dt);
    interactPrompt.classList.add('hidden');
    const nextSpeed = `${Math.round(activeVehicle.speed * 3.6)} KM/H`;
    if (nextSpeed !== lastSpeedText) {
      lastSpeedText = nextSpeed;
      speedometerHud.textContent = nextSpeed;
    }
    speedometerHud.classList.toggle('turbo', Boolean(player.keys.sprint && activeVehicle.speed > 7.5 && !activeVehicle.isTank));
    speedometerHud.classList.remove('hidden');
  } else {
    player.syncVisual(dt);
    const nearbyCar = findNearestCar();
    interactPrompt.classList.toggle('hidden', !nearbyCar);
    speedometerHud.classList.add('hidden');
  }

  maintainPlayableSurface(dt);

  // Render rotating circular mini-map (throttled to 20 FPS for smooth zero-jank UI)
  const focusPos = activeVehicle
    ? activeVehicle.body.position
    : player.body.position;
  maintainCityPedestrians(dt, focusPos);
  gta3Loader.updateStreaming(focusPos.x, focusPos.z, reportMapProgress);
  if (rainSystem.lines.visible) {
    rainSystem.update(dt, focusPos.x, focusPos.z);
  }
  if (onlineManager.enabled) {
    let yaw = player.characterYaw;
    if (activeVehicle) {
      const fwd = new CANNON.Vec3(0, 0, -1);
      activeVehicle.body.quaternion.vmult(fwd, fwd);
      yaw = Math.atan2(-fwd.x, -fwd.z);
    }
    onlineManager.update(dt, {
      x: focusPos.x,
      y: focusPos.y,
      z: focusPos.z,
      yaw,
      speed: activeVehicle
        ? activeVehicle.speed
        : Math.hypot(player.body.velocity.x, player.body.velocity.z),
      inCar: Boolean(activeVehicle),
      carName: activeVehicle?.name || 'TOYOTA CAMRY TRD',
      carColor: activeVehicle?.color || '#8f2424',
      weapon: player.weapon,
      isAiming: player.isAiming,
      hp: playerHp,
    });
    if (rosterOpen && clock.elapsedTime >= nextRosterRefresh) {
      renderOnlineRoster();
      nextRosterRefresh = clock.elapsedTime + 0.5;
    }
  }
  // Clear GPS Waypoint automatically upon arrival
  if (gpsWaypoint && Math.hypot(focusPos.x - gpsWaypoint.x, focusPos.z - gpsWaypoint.z) < 12) {
    gpsWaypoint = null;
    soundEngine.playPickup();
    showBanner('ĐÃ ĐẾN ĐIỂM GPS!', 'ĐÃ HOÀN THÀNH LỘ TRÌNH', 2.4);
  }

  const nowSec = clock.elapsedTime;
  if (nowSec >= nextMinimapRender || (worldMapOpen && nowSec >= nextWorldMapRender)) {
    const blips = [
      ...cars.map((c) => ({
        x: c.body.position.x,
        z: c.body.position.z,
        color: c === activeVehicle ? '#f0b949' : '#d9534f',
      })),
      ...aiCars.map((ai) => ({
        x: ai.car.body.position.x,
        z: ai.car.body.position.z,
        color:
          ai.car.isPolice && wantedLevel >= 1
            ? (Math.floor(nowSec * 6) % 2 === 0 ? '#ff3b3b' : '#3b9eff')
            : '#5aa9e6',
      })),
      {
        x: streetServices.garagePos.x,
        z: streetServices.garagePos.z,
        color: '#34d399',
        icon: 'P', // Pay 'n' Spray
      },
      {
        x: streetServices.ammuPos.x,
        z: streetServices.ammuPos.z,
        color: '#d968ff',
        icon: 'A', // Ammu-Nation
      },
      {
        x: HOSPITAL_POS.x,
        z: HOSPITAL_POS.z,
        color: '#ff5252',
        icon: 'H', // Sweeney General Hospital
      },
      ...(missionDirector && !onlineManager.enabled
        ? [
            ...missionDirector.markers.map((m) => ({
              x: m.position.x,
              z: m.position.z,
              color: '#7fe2a7',
              icon: 'S', // Safehouse
            })),
            ...missionDirector.givers.map((m) => ({
              x: m.position.x,
              z: m.position.z,
              color: '#f2c14e',
              icon: 'M', // Story Mission
            })),
            ...missionDirector.targets.map((m) => ({
              x: m.position.x,
              z: m.position.z,
              color: '#ffe047',
              icon: '★', // Active Mission Target
            })),
          ]
        : []),
      ...(!onlineManager.enabled
        ? [streetServices.missionActive
            ? {
                x: streetServices.destPos.x,
                z: streetServices.destPos.z,
                color: '#f0b949',
                icon: '★', // Taxi destination
              }
            : {
                x: streetServices.startPos.x,
                z: streetServices.startPos.z,
                color: '#4da3ff',
                icon: 'T', // Taxi mission start
              }]
        : []),
      ...onlineManager.getRemoteBlips(),
    ];
    if (nowSec >= nextMinimapRender) {
      minimap.render(focusPos.x, focusPos.z, player.cameraYaw, blips, gpsWaypoint);
      nextMinimapRender = nowSec + 0.05;
    }
    if (worldMapOpen && nowSec >= nextWorldMapRender) {
      updateMapGpsUi(focusPos.x, focusPos.z);
      worldMap.renderWorldMap(
        focusPos.x,
        focusPos.z,
        player.cameraYaw,
        blips,
        gpsWaypoint
      );
      nextWorldMapRender = nowSec + 0.1;
    }
  }

  // Explosion screen shake
  if (shakeTimer > 0) {
    shakeTimer -= dt;
    const mag = 0.35 * (shakeTimer / 0.65);
    camera.position.x += (Math.random() - 0.5) * mag;
    camera.position.y += (Math.random() - 0.5) * mag;
    camera.position.z += (Math.random() - 0.5) * mag;
  }

  if (graphicsQuality === 'medium' && Math.floor(clock.elapsedTime * 30) !== Math.floor((clock.elapsedTime - rawDt) * 30)) {
    renderer.shadowMap.needsUpdate = true;
  }
  updateCullingState();
  occlusionCuller.setActiveVehicle(activeVehicle);
  occlusionCuller.setPaused(false);
  occlusionCuller.update(camera, rawDt);
  profMark('gameplayUi');
  const rendered = renderCapped(fpsNow);
  if (rendered) {
    profMark('render');
    if (frameProfiler.enabled && ++profFrameCount >= 120) {
      profFrameCount = 0;
      const averages = frameProfiler.snapshot();
      for (const name of Object.keys(averages)) averages[name] = +averages[name].toFixed(2);
      console.table({
        ...averages,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
      });
      frameProfiler.reset();
    }
  }
}

animate();
