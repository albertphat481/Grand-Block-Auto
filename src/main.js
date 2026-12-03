import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { CityBuilder, CITY_GRID_STEP } from './world/CityBuilder.js';
import { PlayerController } from './player/PlayerController.js';
import { Car, MAX_VEHICLE_SPEED_KMH } from './vehicles/Car.js';
import { AICar, createRoadLoop } from './vehicles/AICar.js';
import { NPC } from './world/NPC.js';
import { StreetServices } from './world/StreetServices.js';
import { MissionDirector } from './world/MissionDirector.js';
import { RainSystem } from './world/RainSystem.js';
import { ParticleFX } from './world/ParticleFX.js';
import { Gta3MapLoader, MAP_WORLD_SCALE } from './world/Gta3MapLoader.js';
import { Minimap } from './ui/Minimap.js';
import { SoundEngine } from './audio/SoundEngine.js';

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
const crosshair = document.getElementById('crosshair');
const helpToggle = document.getElementById('help-toggle');
const helpPopover = document.getElementById('help-popover');
const wantedStarEls = Array.from(document.querySelectorAll('#wanted-stars .star'));
const minimap = new Minimap(document.getElementById('minimap-canvas'));
const worldMap = new Minimap(document.getElementById('world-map-canvas'));
const mapToggle = document.getElementById('map-toggle');
const mapDialog = document.getElementById('world-map-dialog');
const mapClose = document.getElementById('map-close');
const soundEngine = new SoundEngine();
let worldMapOpen = false;
let nextWorldMapRender = 0;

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
  if (open) mapClose.focus();
  else document.activeElement?.blur();
}

helpToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  helpPopover.classList.toggle('hidden');
  helpToggle.blur();
});
mapToggle.addEventListener('click', () => setWorldMapOpen(true));
mapClose.addEventListener('click', () => setWorldMapOpen(false));
mapDialog.addEventListener('click', (event) => {
  if (event.target === mapDialog) setWorldMapOpen(false);
});
mapDialog.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return;
  event.preventDefault();
  mapClose.focus();
});

// 1. Scene & Twilight/Dusk GTA III Atmosphere
const FOG_COLOR = 0x5d7188;
const scene = new THREE.Scene();
scene.background = new THREE.Color(FOG_COLOR);
scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0019);

const camera = new THREE.PerspectiveCamera(
  65,
  window.innerWidth / window.innerHeight,
  0.55,
  1400
);

// Ocean plane surrounding the 3 islands of Liberty City
const oceanMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(4000, 4000),
  new THREE.MeshStandardMaterial({
    color: '#18384f',
    roughness: 0.8,
    metalness: 0.15,
    envMapIntensity: 0.25,
  })
);
oceanMesh.rotation.x = -Math.PI / 2;
oceanMesh.position.y = -4.5;
scene.add(oceanMesh);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// Post-Processing: moderate bloom and filmic display transforms.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.055,
  0.42,
  0.88
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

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
const hemiLight = new THREE.HemisphereLight(0xbad1ec, 0x343b48, 1.35);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffb87a, 1.45);
dirLight.position.set(48, 65, 38);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 2048;
dirLight.shadow.mapSize.height = 2048;
dirLight.shadow.camera.near = 10;
dirLight.shadow.camera.far = 190;
const shadowExtent = 95;
dirLight.shadow.camera.left = -shadowExtent;
dirLight.shadow.camera.right = shadowExtent;
dirLight.shadow.camera.top = shadowExtent;
dirLight.shadow.camera.bottom = -shadowExtent;
dirLight.shadow.bias = -0.0008;
dirLight.shadow.normalBias = 0.035;
dirLight.target.position.set(0, 0, 0);
scene.add(dirLight);
scene.add(dirLight.target);

// 3. Physics World (Cannon-es)
const world = new CANNON.World({
  gravity: new CANNON.Vec3(0, -20, 0),
});
world.broadphase = new CANNON.SAPBroadphase(world);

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
    color: '#8f2424', // Classic GTA III crimson Kuruma parked at curb near spawn
    position: mapWorldPosition(-6, 0.65, 15.3),
    yaw: Math.PI / 2,
    name: 'KURUMA',
  }),
  new Car(scene, world, carMaterial, {
    color: '#c49622', // Liberty taxi parked at northeast curb
    position: mapWorldPosition(15.3, 0.65, -16),
    yaw: 0,
    name: 'TAXI',
  }),
  new Car(scene, world, carMaterial, {
    color: '#26466b', // Midnight blue Banshee parked at northwest curb
    position: mapWorldPosition(-17.2, 0.65, -24.8),
    yaw: -Math.PI / 2,
    name: 'BANSHEE',
  }),
];

// 5 AI Patrol Cars driving along fixed right-hand lanes of the 7x7 grid
const aiCars = [
  new AICar(scene, world, carMaterial, {
    color: '#5a636e',
    waypoints: mapWorldRoute(
      createRoadLoop(
        -CITY_GRID_STEP / 2,
        CITY_GRID_STEP / 2,
        -CITY_GRID_STEP / 2,
        CITY_GRID_STEP / 2
      )
    ),
    startIndex: 0,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#c49622',
    waypoints: mapWorldRoute(
      createRoadLoop(
        -CITY_GRID_STEP * 1.5,
        -CITY_GRID_STEP / 2,
        -CITY_GRID_STEP / 2,
        CITY_GRID_STEP / 2
      )
    ),
    startIndex: 1,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#4e6348',
    waypoints: mapWorldRoute(
      createRoadLoop(
        CITY_GRID_STEP / 2,
        CITY_GRID_STEP * 1.5,
        -CITY_GRID_STEP * 1.5,
        CITY_GRID_STEP / 2
      )
    ),
    startIndex: 2,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#733838',
    waypoints: mapWorldRoute(
      createRoadLoop(
        -CITY_GRID_STEP / 2,
        CITY_GRID_STEP * 1.5,
        CITY_GRID_STEP / 2,
        CITY_GRID_STEP * 1.5
      )
    ),
    startIndex: 0,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#2c3d52',
    waypoints: mapWorldRoute(
      createRoadLoop(
        -CITY_GRID_STEP * 1.5,
        CITY_GRID_STEP / 2,
        -CITY_GRID_STEP * 1.5,
        -CITY_GRID_STEP / 2
      )
    ),
    startIndex: 3,
  }),
];
const aiNames = ['SENTINEL', 'CABBIE', 'MANANA', 'STALLION', 'POLICE'];
aiCars.forEach((ai, i) => {
  ai.car.name = aiNames[i % aiNames.length];
});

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
let playerRammingContacts = new Set();
let HOSPITAL_POS = mapWorldPosition(-46, 1.2, -23);

function setPlayerHp(hp) {
  playerHp = Math.max(0, Math.min(100, hp));
  if (healthFillEl) healthFillEl.style.width = `${playerHp}%`;
  if (healthValEl) healthValEl.textContent = String(Math.round(playerHp));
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
  player.body.position.set(HOSPITAL_POS.x, HOSPITAL_POS.y, HOSPITAL_POS.z);
  player.body.velocity.set(0, 0, 0);
  player.mesh.visible = true;
  player.mesh.position.copy(HOSPITAL_POS);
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
    } else if (distToPlayer < 6.5) {
      triggerWasted();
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
    await gta3Loader.init();
    const vehicleModelMap = {
      KURUMA: 'kuruma',
      TAXI: 'taxi',
      BANSHEE: 'banshee',
    };
    const vehicleEntries = [...gta3Loader.modelDb.values()].filter(
      (entry) =>
        entry.kind === 'car' &&
        gta3Loader.assets.gta3Img.has(`${entry.modelName}.dff`)
    );
    pedestrianEntries = gta3Loader.pedModels.filter(
      (entry) =>
        entry.modelName.toLowerCase() !== 'null' &&
        gta3Loader.assets.gta3Img.has(`${entry.modelName}.dff`)
    );
    pedestrianModelOrder = [...pedestrianEntries];
    shufflePedestrianModels();
    const policeEntry = vehicleEntries.find(
      (entry) => entry.modelName.toLowerCase() === 'police'
    );
    const aiVehicleEntries = aiCars.map((ai, index) => {
      if (ai.car.name === 'POLICE' && policeEntry) return policeEntry;
      const entry = vehicleEntries[(index * 13) % vehicleEntries.length];
      if (entry) ai.car.name = entry.modelName.toUpperCase();
      return entry;
    });

    await Promise.all([
      player.attachGtaModel(gta3Loader.assets),
      ...cars.map((car) => {
        const preferred = vehicleModelMap[car.name] || 'kuruma';
        const entry = gta3Loader.modelDb.get(preferred);
        return car.attachGtaModel(
          gta3Loader.assets,
          entry?.modelName || preferred,
          entry?.txdName || preferred
        );
      }),
      ...aiCars.map((ai, index) => {
        const entry = aiVehicleEntries[index];
        const fallback = ai.car.name.toLowerCase();
        return ai.car.attachGtaModel(
          gta3Loader.assets,
          entry?.modelName || fallback,
          entry?.txdName || fallback
        );
      }),
    ]);

    await gta3Loader.loadAllMaps(reportMapProgress);
    const mapRoads = gta3Loader.getMinimapRoads();
    minimap.setRoads(mapRoads);
    worldMap.setRoads(mapRoads);
    const hospital = gta3Loader.allInstances.find(
      (inst) => inst.modelName.toLowerCase() === 'com_hospital'
    );
    if (hospital) {
      const hospitalRoad = gta3Loader.allInstances
        .filter((inst) => inst.modelName.toLowerCase().includes('road'))
        .reduce((nearest, road) => {
          if (!nearest) return road;
          const distance = Math.hypot(
            road.pos[0] - hospital.pos[0],
            road.pos[1] - hospital.pos[1]
          );
          const nearestDistance = Math.hypot(
            nearest.pos[0] - hospital.pos[0],
            nearest.pos[1] - hospital.pos[1]
          );
          return distance < nearestDistance ? road : nearest;
        }, null);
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

    // Snap AI cars onto real Portland roads instead of the old fake 7x7 grid
    aiCars.forEach((ai, i) => {
      const road = missionRoads[(i * 3 + 5) % Math.max(1, missionRoads.length)];
      if (road) {
        const ry = gta3Loader.getSurfaceY(road.worldX, road.worldZ, spawnY);
        ai.car.body.position.set(road.worldX, ry + 0.65, road.worldZ);
        ai.car.body.velocity.set(0, 0, 0);
        ai.car.syncMesh();
      }
    });

    // Snap Taxi Mission rings & Health/Armor pickups onto distinct real road surfaces
    if (missionRoads.length >= 14) {
      const rStart = missionRoads[6];
      const rDest = missionRoads[Math.min(18, missionRoads.length - 1)];
      streetServices.repositionMissions(
        new THREE.Vector3(rStart.worldX, gta3Loader.getSurfaceY(rStart.worldX, rStart.worldZ, spawnY) + 0.08, rStart.worldZ),
        new THREE.Vector3(rDest.worldX, gta3Loader.getSurfaceY(rDest.worldX, rDest.worldZ, spawnY) + 0.08, rDest.worldZ)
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

    const snapRoadPos = (x, z, fallbackY = spawnY) =>
      new THREE.Vector3(x, gta3Loader.getSurfaceY(x, z, fallbackY) + 0.12, z);

    const missionOnePosition = missionRoads.length > 4
      ? snapRoadPos(missionRoads[4].worldX, missionRoads[4].worldZ)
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

    const starterRoadOffsets = [
      { x: -4.5, z: 16.5 },
      missionRoads[2] ? { x: missionRoads[2].worldX, z: missionRoads[2].worldZ } : { x: 12, z: 16 },
      missionRoads[4] ? { x: missionRoads[4].worldX, z: missionRoads[4].worldZ } : { x: -12, z: 26 },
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
    startBtn.textContent = 'BẮT ĐẦU CHƠI';
    if (startStatus) startStatus.textContent = 'BẢN ĐỒ LIBERTY CITY ĐÃ SẴN SÀNG';
    if (brandSubEl) brandSubEl.textContent = 'LIBERTY CITY // GTA III EDITION';
  } catch (err) {
    console.error('GTA III map failed to load; gameplay start is disabled:', err);
    if (startStatus) {
      startStatus.textContent = 'KHÔNG TẢI ĐƯỢC BẢN ĐỒ. HÃY TẢI LẠI TRANG.';
    }
    if (brandSubEl) brandSubEl.textContent = 'LỖI TẢI BẢN ĐỒ GTA III';
    startBtn.textContent = 'BẢN ĐỒ CHƯA SẴN SÀNG';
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
  if (!pedestrianEntries.length || !gta3Loader.allInstances.length) return;

  for (let i = npcs.length - 1; i >= 0; i--) {
    const npc = npcs[i];
    const distance = Math.hypot(
      npc.mesh.position.x - focusPosition.x,
      npc.mesh.position.z - focusPosition.z
    );
    if (npc.removed || (!npc.isDead && distance > 150)) {
      npc.remove();
      npcs.splice(i, 1);
    }
  }

  const nearbyCount = npcs.filter(
    (npc) =>
      !npc.isDead &&
      Math.hypot(
        npc.mesh.position.x - focusPosition.x,
        npc.mesh.position.z - focusPosition.z
      ) < 105
  ).length;
  if (nearbyCount >= 18 || pedestrianSpawnInProgress) return;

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
      const entry = nextPedestrianEntry();
      if (!route || !entry) return;

      const modelName = entry.modelName.toLowerCase();
      const voiceGender = /female|wom|girl|prostitut/.test(modelName) ? 'female' : 'male';
      const npc = new NPC(scene, {
        waypoints: route,
        startCorner: Math.floor(Math.random() * route.length),
        shirtColor: `#${Math.floor(Math.random() * 0xffffff)
          .toString(16)
          .padStart(6, '0')}`,
        voiceGender,
        onVoice: (type, position, gender) => {
          if (!overlay.classList.contains('hidden')) return;
          soundEngine.playPedVoice(type, position, player.body.position, gender);
        },
      });
      npcs.push(npc);

      const templateRecord = getPedestrianModelTemplate(entry);
      templateRecord.refCount++;
      let templateReleased = false;
      const releaseTemplate = () => {
        if (templateReleased) return;
        templateReleased = true;
        releasePedestrianTemplate(templateRecord);
      };
      templateRecord.promise
        .then(async (template) => {
          if (template && !npc.removed) {
            const attached = await npc.attachGtaModel(
              gta3Loader.assets,
              entry.modelName,
              template
            );
            if (attached) {
              npc.setModelReleaseCallback(releaseTemplate);
              return;
            }
            releaseTemplate();
            npc.remove();
            return;
          }
          console.warn(`GTA III pedestrian model is unavailable: ${entry.modelName}`);
          releaseTemplate();
          npc.remove();
        })
        .catch((error) => {
          console.warn(`Could not load GTA III pedestrian model ${entry.modelName}:`, error);
          releaseTemplate();
          npc.remove();
        });
    } finally {
      pedestrianSpawnInProgress = false;
    }
  })().catch((error) => {
    console.warn('Could not stream GTA III pedestrians:', error);
  });
}

let wantedLevel = 0;
function setWantedLevel(level) {
  wantedLevel = Math.max(0, Math.min(5, level));
  wantedStarEls.forEach((el, idx) => {
    el.classList.toggle('active', idx < wantedLevel);
  });
}

function addWantedStar() {
  setWantedLevel(wantedLevel + 1);
}

let money = 0;
function updateMoney(delta) {
  money = Math.max(0, money + delta);
  hudMoney.textContent = `$${String(money).padStart(6, '0')}`;
}

let bannerTimer = 0;
function showBanner(title, sub, duration = 3.5) {
  bannerTitle.textContent = title;
  bannerSub.textContent = sub;
  centerBanner.classList.remove('hidden');
  bannerTimer = duration;
}

function selectWeapon(weapon) {
  player.setWeapon(weapon);
  iconFist.classList.toggle('hidden', weapon !== 'fist');
  iconPistol.classList.toggle('hidden', weapon !== 'pistol');
}

// Combat effects (muzzle flash & bullet tracers)
const activeEffects = [];
const raycaster = new THREE.Raycaster();
const muzzleFlashMat = new THREE.MeshBasicMaterial({ color: '#ffcf54' });
const tracerMat = new THREE.LineBasicMaterial({ color: '#ffe484' });

function firePistol() {
  if (activeVehicle || player.weapon !== 'pistol') return;

  soundEngine.playGunshot();

  // Compute muzzle origin
  const muzzlePos = player.getMuzzleWorldPosition(new THREE.Vector3());

  // Raycast from camera center crosshair
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = raycaster.intersectObjects(scene.children, true);

  let hitPoint = raycaster.ray.origin
    .clone()
    .add(raycaster.ray.direction.clone().multiplyScalar(65));

  for (const hit of hits) {
    // Ignore player's own mesh or temporary tracer/flash effects
    let isSelf = false;
    let cur = hit.object;
    while (cur) {
      if (cur === player.mesh || cur.userData.isEffect) {
        isSelf = true;
        break;
      }
      cur = cur.parent;
    }
    if (isSelf) continue;

    hitPoint = hit.point;

    // Check if hit an NPC
    if (hit.object.userData.npc) {
      const npc = hit.object.userData.npc;
      fx.spawnBlood(hit.point);
      const killed = npc.takeDamage(40, player.body.position);
      if (killed) {
        spawnCashPickup(npc.mesh.position.x, npc.mesh.position.z);
        addWantedStar();
      }
    } else {
      // Check if hit any car (AI or parked)
      let rootObj = hit.object;
      while (rootObj.parent && rootObj.parent !== scene) {
        rootObj = rootObj.parent;
      }
      const hitAi = aiCars.find((ai) => ai.car.mesh === rootObj);
      const hitParked = cars.find((c) => c.mesh === rootObj);
      const targetCar = hitAi ? hitAi.car : hitParked;
      if (targetCar) {
        targetCar.takeDamage(18, hit.point);
        if (hitAi) addWantedStar();
      }
    }
    break;
  }

  // Muzzle flash sphere + light
  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 6, 6),
    muzzleFlashMat
  );
  flash.position.copy(muzzlePos);
  flash.userData.isEffect = true;
  scene.add(flash);
  activeEffects.push({ obj: flash, ttl: 0.07 });

  // Bullet tracer line
  const tracerGeo = new THREE.BufferGeometry().setFromPoints([
    muzzlePos,
    hitPoint,
  ]);
  const tracer = new THREE.Line(tracerGeo, tracerMat);
  tracer.userData.isEffect = true;
  scene.add(tracer);
  activeEffects.push({ obj: tracer, ttl: 0.1 });
}

let activeVehicle = null;
const ENTER_RADIUS = 3.0;
const EXIT_MAX_SPEED = 4.0;

soundEngine.onRadioError = (stationName) => {
  if (activeVehicle) {
    radioHud.textContent = `${stationName} — KHÔNG THỂ PHÁT`;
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
  vehicleNameHud.textContent = car.name || 'KURUMA';
  vehicleNameHud.classList.remove('hidden');
  vehicleNameTimer = 2.8;
  soundEngine.startRadio();
}

function exitVehicle(force = false) {
  if (!activeVehicle) return;
  if (!force && activeVehicle.speed >= EXIT_MAX_SPEED) return;

  const car = activeVehicle;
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
  player.body.velocity.set(0, 0, 0);
  world.addBody(player.body);
  player.mesh.visible = true;
  player.mesh.position.set(
    player.body.position.x,
    player.body.position.y,
    player.body.position.z
  );

  if (car.headlightBeam) car.headlightBeam.intensity = 0;
  activeVehicle = null;
  radioHud.classList.add('hidden');
  soundEngine.stopRadio();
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
    lastSafePositions.set(body, {
      position: body.position.clone(),
      quaternion: body.quaternion.clone(),
    });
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
window.addEventListener('keydown', (e) => {
  soundEngine.unlock();
  if (e.code === 'Escape' && worldMapOpen) {
    e.preventDefault();
    setWorldMapOpen(false);
    return;
  }
  if (e.code === 'KeyM' && !e.repeat) {
    e.preventDefault();
    setWorldMapOpen(!worldMapOpen);
    return;
  }
  if (e.code === 'KeyH') hornPressed = true;
  if (e.code === 'Digit1') selectWeapon('fist');
  if (e.code === 'Digit2') selectWeapon('pistol');
  if (e.code === 'KeyR' && !e.repeat && activeVehicle) {
    radioHud.textContent = soundEngine.cycleRadio();
  }
  if (e.code === 'KeyE' && !e.repeat && !isWasted) {
    if (missionDirector) missionDirector.interact(money);
  }
  if (e.code === 'KeyF' && !e.repeat && !isWasted) {
    if (activeVehicle) {
      exitVehicle();
    } else {
      const car = findNearestCar();
      if (car) enterVehicle(car);
    }
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyH') hornPressed = false;
});

window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousedown', (e) => {
  soundEngine.unlock();
  if (!overlay.classList.contains('hidden')) return;
  if (e.button === 2 && !activeVehicle && player.weapon === 'pistol') {
    player.isAiming = true;
  } else if (e.button === 0 && !activeVehicle && player.weapon === 'pistol') {
    firePistol();
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 2) {
    player.isAiming = false;
  }
});

function updateVehicleCamera(car, dt) {
  // Auto-align camera behind the car when driving and mouse isn't actively moving
  if (
    car.speed > 1.0 &&
    performance.now() - player.lastMouseMoveTime > 900
  ) {
    const fwd = new CANNON.Vec3(0, 0, -1);
    car.body.quaternion.vmult(fwd, fwd);
    const carYaw = Math.atan2(-fwd.x, -fwd.z);
    let diff = carYaw - player.cameraYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    player.cameraYaw += diff * Math.min(1, dt * 3.8);
  }

  const targetX = car.body.position.x;
  const targetY = car.body.position.y + 1.4;
  const targetZ = car.body.position.z;

  const dist = 7.2;
  const horizDist = dist * Math.cos(player.cameraPitch);
  const vertDist = dist * Math.sin(player.cameraPitch);

  const desiredX = targetX + Math.sin(player.cameraYaw) * horizDist;
  const desiredY = Math.max(0.6, targetY + vertDist);
  const desiredZ = targetZ + Math.cos(player.cameraYaw) * horizDist;

  const from = new CANNON.Vec3(targetX, targetY, targetZ);
  const to = new CANNON.Vec3(desiredX, desiredY, desiredZ);
  const result = new CANNON.RaycastResult();
  world.raycastClosest(from, to, { skipBackfaces: true }, result);

  if (result.hasHit && result.body !== car.body) {
    const safeDist = Math.max(1.4, result.distance - 0.35);
    const t = safeDist / from.distanceTo(to);
    camera.position.set(
      targetX + (desiredX - targetX) * t,
      Math.max(0.6, targetY + (desiredY - targetY) * t),
      targetZ + (desiredZ - targetZ) * t
    );
  } else {
    camera.position.set(desiredX, desiredY, desiredZ);
  }

  camera.lookAt(targetX, targetY - 0.2, targetZ);
}

// 5. Pointer Lock UI
async function requestLock() {
  if (!gameReady) return;
  soundEngine.unlock();
  startBtn.blur();
  overlay.classList.add('hidden');
  try {
    const maybePromise = renderer.domElement.requestPointerLock?.();
    if (maybePromise && typeof maybePromise.catch === 'function') {
      await maybePromise;
    }
  } catch {
    // Pointer lock may be unavailable in embedded webviews; drag-to-look remains active
  }
}

startBtn.addEventListener('click', requestLock);
renderer.domElement.addEventListener('click', () => {
  if (document.pointerLockElement !== renderer.domElement) {
    requestLock();
  }
});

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
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// 7. Game Loop
const clock = new THREE.Clock();
const FIXED_TIME_STEP = 1 / 60;
let gameMinutes = 21 * 60 + 30; // Start at 21:30
let smokeEmitAccum = 0;

function animate() {
  requestAnimationFrame(animate);

  const rawDt = Math.min(clock.getDelta(), 0.1);
  if (!overlay.classList.contains('hidden')) {
    composer.render();
    return;
  }

  const dt = isWasted ? rawDt * 0.35 : rawDt; // Classic GTA III slow-motion on WASTED

  const shadowFocus = activeVehicle ? activeVehicle.body.position : player.body.position;
  dirLight.target.position.set(shadowFocus.x, 0, shadowFocus.z);
  dirLight.position.set(
    shadowFocus.x + 48,
    65,
    shadowFocus.z + 38
  );
  world.step(FIXED_TIME_STEP, dt, 6);
  fx.update(dt);
  smokeEmitAccum += dt;
  const emitSmokeNow = smokeEmitAccum >= 0.08;
  if (emitSmokeNow) smokeEmitAccum = 0;

  // Update in-game clock (1 game minute per real second)
  gameMinutes = (gameMinutes + dt) % (24 * 60);
  const hh = String(Math.floor(gameMinutes / 60)).padStart(2, '0');
  const mm = String(Math.floor(gameMinutes % 60)).padStart(2, '0');
  hudClock.textContent = `${hh}:${mm}`;

  for (const car of cars) {
    const carInput =
      car === activeVehicle
        ? {
            forward: player.keys.forward,
            backward: player.keys.backward,
            left: player.keys.left,
            right: player.keys.right,
            handbrake: player.keys.jump,
          }
        : null;
    car.update(dt, carInput);
  }

  for (const ai of aiCars) {
    if (wantedLevel >= 1 && ai.car.name === 'POLICE' && !ai.car.exploded && !isWasted) {
      // Police cruiser actively chases the player when Wanted >= 1
      const targetPos = activeVehicle ? activeVehicle.body.position : player.body.position;
      const cp = ai.car.body.position;
      const dx = targetPos.x - cp.x;
      const dz = targetPos.z - cp.z;
      const dist = Math.hypot(dx, dz);
      const fwd = new CANNON.Vec3(0, 0, -1);
      ai.car.body.quaternion.vmult(fwd, fwd);
      const curYaw = Math.atan2(-fwd.x, -fwd.z);
      const desYaw = Math.atan2(-dx, -dz);
      let diff = desYaw - curYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ai.car.update(dt, {
        forward: dist > 4.5 && ai.car.speed < 18,
        backward: false,
        left: diff > 0.1,
        right: diff < -0.1,
        handbrake: dist <= 4.5,
      });
    } else {
      ai.update(dt);
    }
  }

  const npcThreats = [];
  if (activeVehicle && activeVehicle.speed > 1.5) {
    npcThreats.push(activeVehicle.body.position);
  } else if (player.isAiming) {
    npcThreats.push(player.body.position);
  }
  for (const car of [...cars, ...aiCars.map((ai) => ai.car)]) {
    if (car.speed > 1.5) npcThreats.push(car.body.position);
  }
  for (let i = npcs.length - 1; i >= 0; i--) {
    const npc = npcs[i];
    npc.update(dt, npcThreats, player.body.position, npcs);
    if (npc.removed) {
      npcs.splice(i, 1);
    }
  }

  // Car smoke/fire & high-speed car-vs-NPC ramming
  const allCars = [...cars, ...aiCars.map((a) => a.car)];
  for (const c of allCars) {
    if (!c.exploded && emitSmokeNow) {
      if (c.health < 40) fx.spawnSmoke(c.getHoodWorldPosition());
      if (c.health < 20) fx.spawnFire(c.getHoodWorldPosition());
    }
    if (c.speed > 5.0) {
      const cp = c.body.position;
      for (const npc of npcs) {
        if (npc.isDead) continue;
        const np = npc.mesh.position;
        if (Math.hypot(cp.x - np.x, cp.z - np.z) < 2.1) {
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

  // Car-vs-Player ramming damage on foot
  if (!isWasted && !activeVehicle) {
    const pp = player.body.position;
    const currentContacts = new Set();
    for (const c of allCars) {
      const cp = c.body.position;
      if (c.speed > 7.0 && Math.hypot(pp.x - cp.x, pp.z - cp.z) < 2.2) {
        currentContacts.add(c);
        if (!playerRammingContacts.has(c)) {
          fx.spawnBlood(new THREE.Vector3(pp.x, pp.y + 0.4, pp.z));
          damagePlayer(Math.round(Math.min(40, c.speed * 2.4)));
          player.body.velocity.y = 4.5;
        }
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
      activeEffects[i].obj.geometry?.dispose();
      activeEffects.splice(i, 1);
    }
  }

  crosshair.classList.toggle(
    'aiming',
    !activeVehicle && player.weapon === 'pistol' && player.isAiming
  );

  // Synthesized audio (engine, H horn, police siren on wanted)
  soundEngine.updateEngine(
    Boolean(activeVehicle),
    activeVehicle ? activeVehicle.speed : 0
  );
  soundEngine.setHorn(Boolean(activeVehicle) && hornPressed);
  soundEngine.updateSiren(wantedLevel >= 1, clock.elapsedTime);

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
    speedometerHud.textContent = `${Math.round(activeVehicle.speed * 3.6)} KM/H`;
    speedometerHud.classList.remove('hidden');
  } else {
    player.update(dt);
    const nearbyCar = findNearestCar();
    interactPrompt.classList.toggle('hidden', !nearbyCar);
    speedometerHud.classList.add('hidden');
  }

  maintainPlayableSurface(dt);

  // Render rotating circular mini-map
  const focusPos = activeVehicle
    ? activeVehicle.body.position
    : player.body.position;
  maintainCityPedestrians(dt, focusPos);
  gta3Loader.updateStreaming(focusPos.x, focusPos.z, reportMapProgress);
  rainSystem.update(dt, focusPos.x, focusPos.z);
  const blips = [
    ...cars.map((c) => ({
      x: c.body.position.x,
      z: c.body.position.z,
      color: c === activeVehicle ? '#f0b949' : '#d9534f',
    })),
    ...aiCars.map((ai) => ({
      x: ai.car.body.position.x,
      z: ai.car.body.position.z,
      color: '#5aa9e6',
    })),
    {
      x: streetServices.garagePos.x,
      z: streetServices.garagePos.z,
      color: '#34c77b', // Pay 'n' Spray
    },
    {
      x: HOSPITAL_POS.x,
      z: HOSPITAL_POS.z,
      color: '#ff4d4d', // Sweeney General Hospital
    },
    ...(missionDirector
      ? [...missionDirector.givers, ...missionDirector.targets].map((m) => ({
          x: m.position.x,
          z: m.position.z,
          color: '#f2c14e', // Story Mission blip
        }))
      : []),
    streetServices.missionActive
      ? {
          x: streetServices.destPos.x,
          z: streetServices.destPos.z,
          color: '#f0b949', // Yellow destination
        }
      : {
          x: streetServices.startPos.x,
          z: streetServices.startPos.z,
          color: '#3b8cff', // Blue mission start
        },
  ];
  minimap.render(focusPos.x, focusPos.z, player.cameraYaw, blips);
  if (worldMapOpen && clock.elapsedTime >= nextWorldMapRender) {
    worldMap.renderWorldMap(
      focusPos.x,
      focusPos.z,
      player.cameraYaw,
      blips
    );
    nextWorldMapRender = clock.elapsedTime + 0.15;
  }

  // Explosion screen shake
  if (shakeTimer > 0) {
    shakeTimer -= dt;
    const mag = 0.35 * (shakeTimer / 0.65);
    camera.position.x += (Math.random() - 0.5) * mag;
    camera.position.y += (Math.random() - 0.5) * mag;
    camera.position.z += (Math.random() - 0.5) * mag;
  }

  composer.render();
}

animate();
