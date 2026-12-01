import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { CityBuilder } from './world/CityBuilder.js';
import { PlayerController } from './player/PlayerController.js';
import { Car } from './vehicles/Car.js';
import { AICar, createRoadLoop } from './vehicles/AICar.js';
import { NPC } from './world/NPC.js';
import { StreetServices } from './world/StreetServices.js';
import { RainSystem } from './world/RainSystem.js';
import { ParticleFX } from './world/ParticleFX.js';
import { Gta3MapLoader } from './world/Gta3MapLoader.js';
import { Minimap } from './ui/Minimap.js';
import { MobileControls } from './ui/MobileControls.js';
import { SoundEngine } from './audio/SoundEngine.js';

const container = document.getElementById('game-container');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('start-btn');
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
const soundEngine = new SoundEngine();

helpToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  helpPopover.classList.toggle('hidden');
  helpToggle.blur();
});

// 1. Scene & Twilight/Dusk GTA III Atmosphere
const FOG_COLOR = 0x242836;
const scene = new THREE.Scene();
scene.background = new THREE.Color(FOG_COLOR);
scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0024);

const camera = new THREE.PerspectiveCamera(
  65,
  window.innerWidth / window.innerHeight,
  0.2,
  1400
);

// Ocean plane surrounding the 3 islands of Liberty City
const oceanMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(4000, 4000),
  new THREE.MeshStandardMaterial({
    color: '#0b1e2e',
    roughness: 0.8,
    metalness: 0.15,
    envMapIntensity: 0.25,
  })
);
oceanMesh.rotation.x = -Math.PI / 2;
oceanMesh.position.y = -4.5;
scene.add(oceanMesh);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// RAGE / GTA IV-inspired Post-Processing (Bloom + ACES Output) & Dynamic IBL Sky Reflections
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.12,
  0.35,
  0.94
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
const hemiLight = new THREE.HemisphereLight(0x9bb2d4, 0x2f2836, 1.15);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffb87a, 1.45);
dirLight.position.set(48, 65, 38);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 2048;
dirLight.shadow.mapSize.height = 2048;
dirLight.shadow.camera.near = 10;
dirLight.shadow.camera.far = 190;
const shadowExtent = 75;
dirLight.shadow.camera.left = -shadowExtent;
dirLight.shadow.camera.right = shadowExtent;
dirLight.shadow.camera.top = shadowExtent;
dirLight.shadow.camera.bottom = -shadowExtent;
dirLight.shadow.bias = -0.0005;
scene.add(dirLight);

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

const streetServices = new StreetServices(scene, world, worldMaterial);
const rainSystem = new RainSystem(scene);
const fx = new ParticleFX(scene);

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
    position: new THREE.Vector3(-6, 0.65, 15.3),
    yaw: Math.PI / 2,
    name: 'KURUMA',
  }),
  new Car(scene, world, carMaterial, {
    color: '#c49622', // Liberty taxi parked at northeast curb
    position: new THREE.Vector3(15.3, 0.65, -16),
    yaw: 0,
    name: 'TAXI',
  }),
  new Car(scene, world, carMaterial, {
    color: '#26466b', // Midnight blue Banshee parked at northwest curb
    position: new THREE.Vector3(-17.2, 0.65, -24.8),
    yaw: -Math.PI / 2,
    name: 'BANSHEE',
  }),
];

// 5 AI Patrol Cars driving along fixed right-hand lanes of the 7x7 grid
const aiCars = [
  new AICar(scene, world, carMaterial, {
    color: '#5a636e',
    waypoints: createRoadLoop(-23, 23, -23, 23),
    startIndex: 0,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#c49622',
    waypoints: createRoadLoop(-69, -23, -23, 23),
    startIndex: 1,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#4e6348',
    waypoints: createRoadLoop(23, 69, -69, 23),
    startIndex: 2,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#733838',
    waypoints: createRoadLoop(-23, 69, 23, 69),
    startIndex: 0,
  }),
  new AICar(scene, world, carMaterial, {
    color: '#2c3d52',
    waypoints: createRoadLoop(-69, 23, -69, -23),
    startIndex: 3,
  }),
];
const aiNames = ['SENTINEL', 'CABBIE', 'MANANA', 'STALLION', 'POLICE'];
aiCars.forEach((ai, i) => {
  ai.car.name = aiNames[i % aiNames.length];
});

// Sidewalk NPC pedestrians
const npcs = [
  new NPC(scene, { blockX: 0, blockZ: 0, shirtColor: '#8c3b3b', startCorner: 2 }),
  new NPC(scene, { blockX: 0, blockZ: 0, shirtColor: '#3b6d8c', startCorner: 0 }),
  new NPC(scene, { blockX: -40, blockZ: 0, shirtColor: '#6d7a3b', startCorner: 1 }),
  new NPC(scene, { blockX: 40, blockZ: 0, shirtColor: '#8c6e3b', startCorner: 3 }),
  new NPC(scene, { blockX: 0, blockZ: -40, shirtColor: '#5c4b73', startCorner: 2 }),
  new NPC(scene, { blockX: 0, blockZ: 40, shirtColor: '#486b5e', startCorner: 0 }),
];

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
  mesh.position.set(x, 0.65, z);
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
const HOSPITAL_POS = new THREE.Vector3(-46, 1.2, -23);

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
const gta3Loader = new Gta3MapLoader(scene, world, worldMaterial);
const brandSubEl = document.querySelector('.brand-sub');
(async () => {
  try {
    await gta3Loader.init();
    const vehicleModelMap = {
      KURUMA: ['kuruma', 'kuruma'],
      TAXI: ['taxi', 'taxi'],
      BANSHEE: ['banshee', 'banshee'],
      SENTINEL: ['sentinel', 'sentinel'],
      CABBIE: ['cabbie', 'cabbie'],
      MANANA: ['manana', 'manana'],
      STALLION: ['stallion', 'stallion'],
      POLICE: ['police', 'police'],
    };
    await Promise.all([
      player.attachGtaModel(gta3Loader.assets),
      ...npcs.map((npc, i) => {
        const pedModels = ['male01', 'female01', 'gang01', 'gang02', 'b_man1', 'cop'];
        return npc.attachGtaModel(gta3Loader.assets, pedModels[i % pedModels.length]);
      }),
      ...[...cars, ...aiCars.map((a) => a.car)].map((car) => {
        const pair = vehicleModelMap[car.name] || ['kuruma', 'kuruma'];
        return car.attachGtaModel(gta3Loader.assets, pair[0], pair[1]);
      }),
    ]);

    // Hide fake procedural city only after the first ~36 nearby Portland models are rendered
    let hidFallback = false;
    await gta3Loader.loadAllMaps((msg, loadedCount) => {
      if (!hidFallback && loadedCount >= 36) {
        hidFallback = true;
        city.hideFallbackCity();
      }
      if (brandSubEl) brandSubEl.textContent = msg;
    });
    if (brandSubEl) brandSubEl.textContent = 'LIBERTY CITY // RAGE EDITION';
  } catch (err) {
    console.warn('GTA III asset stream fallback:', err);
  }
})();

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
      const killed = npc.takeDamage(40);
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
  player.mesh.visible = false;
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

  activeVehicle = null;
  radioHud.classList.add('hidden');
  soundEngine.stopRadio();
}

let hornPressed = false;
const mobileControls = new MobileControls(player, renderer.domElement, {
  onFire: () => {
    soundEngine.unlock();
    if (player.weapon !== 'pistol') selectWeapon('pistol');
    firePistol();
  },
  onSwapWeapon: () => {
    soundEngine.unlock();
    selectWeapon(player.weapon === 'pistol' ? 'fist' : 'pistol');
  },
  onToggleVehicle: () => {
    soundEngine.unlock();
    if (isWasted) return;
    if (activeVehicle) {
      exitVehicle();
    } else {
      const car = findNearestCar();
      if (car) enterVehicle(car);
    }
  },
  onHorn: (active) => {
    soundEngine.unlock();
    hornPressed = active;
  },
  onRadio: () => {
    soundEngine.unlock();
    if (activeVehicle) {
      radioHud.textContent = soundEngine.cycleRadio();
    }
  },
});
window.addEventListener('keydown', (e) => {
  soundEngine.unlock();
  if (e.code === 'KeyH') hornPressed = true;
  if (e.code === 'Digit1') selectWeapon('fist');
  if (e.code === 'Digit2') selectWeapon('pistol');
  if (e.code === 'KeyR' && !e.repeat && activeVehicle) {
    radioHud.textContent = soundEngine.cycleRadio();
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
  const dt = isWasted ? rawDt * 0.35 : rawDt; // Classic GTA III slow-motion on WASTED
  world.step(FIXED_TIME_STEP, dt, 3);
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

  for (let i = npcs.length - 1; i >= 0; i--) {
    const npc = npcs[i];
    npc.update(dt);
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
          const killed = npc.takeDamage(100);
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

  // Keep player above ground inside the city; drown only in outer ocean
  if (!isWasted && !activeVehicle) {
    const pp = player.body.position;
    const inCity = Math.abs(pp.x) <= 166 && Math.abs(pp.z) <= 166;
    if (inCity && pp.y < -0.4) {
      pp.y = 1.2;
      player.body.velocity.y = 0;
    } else if (!inCity && pp.y < -3.0) {
      triggerWasted();
    }
  }

  // Car-vs-Player ramming damage on foot
  if (!isWasted && !activeVehicle) {
    const pp = player.body.position;
    for (const c of allCars) {
      if (c.speed > 7.0) {
        const cp = c.body.position;
        if (Math.hypot(pp.x - cp.x, pp.z - cp.z) < 2.2) {
          fx.spawnBlood(new THREE.Vector3(pp.x, pp.y + 0.4, pp.z));
          damagePlayer(Math.round(c.speed * 4.5));
          player.body.velocity.y = 4.5;
        }
      }
    }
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
    mobileControls.setMode(true, false);
  } else {
    player.update(dt);
    const nearbyCar = findNearestCar();
    interactPrompt.classList.toggle('hidden', !nearbyCar);
    speedometerHud.classList.add('hidden');
    mobileControls.setMode(false, Boolean(nearbyCar));
  }

  // Render rotating circular mini-map
  const focusPos = activeVehicle
    ? activeVehicle.body.position
    : player.body.position;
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
