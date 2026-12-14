import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CITY_GRID_STEP } from './CityBuilder.js';

const RESPRAY_COLORS = [
  '#8f2424', // Crimson
  '#c49622', // Taxi Yellow
  '#26466b', // Midnight Blue
  '#2d6b45', // British Racing Green
  '#8a4b1f', // Burnt Orange
  '#5e366e', // Dark Plum
  '#7c848c', // Metallic Silver
];

function createPayNSpraySignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#14181e';
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = '#d99b26';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 116);

  ctx.fillStyle = '#e03e36';
  ctx.font = '900 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText("PAY 'N' SPRAY", 256, 52);

  ctx.fillStyle = '#f0b949';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('SUA XE • SON MOI • XOA TRUY NA ($200)', 256, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMissionRing(colorHex) {
  const group = new THREE.Group();

  const ringGeo = new THREE.RingGeometry(2.0, 2.75, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.06;

  const cylGeo = new THREE.CylinderGeometry(2.35, 2.35, 2.2, 24, 1, true);
  const cylMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.22,
  });
  const beacon = new THREE.Mesh(cylGeo, cylMat);
  beacon.position.y = 1.1;

  group.add(ring, beacon);
  return group;
}

export class StreetServices {
  /**
   * @param {THREE.Scene} scene
   * @param {CANNON.World} world
   * @param {CANNON.Material} worldMaterial
   */
  constructor(scene, world, worldMaterial, mapScale = 1) {
    this.scene = scene;
    this.world = world;
    this.worldMaterial = worldMaterial;

    const expandMapPosition = (x, z) =>
      new THREE.Vector3(
        x * mapScale,
        0.16,
        20 + (z - 20) * mapScale
      );

    this.garagePos = expandMapPosition(40.5, 5.5);
    this.garageCooldown = 0;

    // Ammu-Nation Resupply Zone (Armor + Full Ammo for $150)
    this.ammuPos = expandMapPosition(-10, 12);
    this.ammuPos.y = 0.06;
    this.ammuCooldown = 0;

    // Taxi Mission state
    this.startPos = expandMapPosition(8, CITY_GRID_STEP / 2);
    this.startPos.y = 0.05;
    this.destPos = expandMapPosition(
      CITY_GRID_STEP / 2,
      -CITY_GRID_STEP / 2
    );
    this.destPos.y = 0.05;
    this.missionActive = false;
    this.missionTimer = 0;
    this.pulseTime = 0;
    this.missionsEnabled = true;

    this.buildPayNSpray();
    this.buildMissionRings();
  }

  buildPayNSpray() {
    const gx = this.garagePos.x;
    const gy = this.garagePos.y;
    const gz = this.garagePos.z;

    const wallMat = new THREE.MeshStandardMaterial({
      color: '#464d56',
      roughness: 0.9,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: '#22262c',
      roughness: 0.95,
    });

    const addPart = (w, h, d, x, y, z, mat) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      const body = new CANNON.Body({
        mass: 0,
        material: this.worldMaterial,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
      body.position.set(x, y, z);
      this.world.addBody(body);
    };

    // Garage dimensions: 9.5m deep (X), 8m wide (Z), 4.2m tall
    // Open front faces -X (toward x = 20 road)
    addPart(0.6, 4.2, 8.0, gx + 4.45, gy + 2.1, gz, wallMat); // Back wall
    addPart(9.5, 4.2, 0.6, gx, gy + 2.1, gz - 3.7, wallMat); // North side wall
    addPart(9.5, 4.2, 0.6, gx, gy + 2.1, gz + 3.7, wallMat); // South side wall
    addPart(9.5, 0.5, 8.0, gx, gy + 4.45, gz, roofMat); // Roof

    // Prominent PAY 'N' SPRAY sign above open entrance facing -X
    const signGeo = new THREE.BoxGeometry(0.35, 1.5, 7.2);
    const signMat = new THREE.MeshBasicMaterial({
      map: createPayNSpraySignTexture(),
    });
    const signMesh = new THREE.Mesh(signGeo, [
      wallMat,
      signMat, // -X face (facing the road!)
      wallMat,
      wallMat,
      wallMat,
      wallMat,
    ]);
    signMesh.position.set(gx - 4.6, gy + 4.75, gz);
    this.scene.add(signMesh);

    // Glowing service pad inside garage
    const padGeo = new THREE.PlaneGeometry(5.5, 4.8);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshBasicMaterial({
      color: '#34c77b',
      transparent: true,
      opacity: 0.28,
    });
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(gx + 0.4, gy + 0.03, gz);
    this.scene.add(pad);

    // Warm interior light
    const light = new THREE.PointLight('#ffd480', 18, 16);
    light.position.set(gx, gy + 3.6, gz);
    this.scene.add(light);
  }

  buildMissionRings() {
    this.blueRing = createMissionRing('#3b8cff');
    this.blueRing.position.copy(this.startPos);
    this.scene.add(this.blueRing);

    this.yellowRing = createMissionRing('#f0b949');
    this.yellowRing.position.copy(this.destPos);
    this.yellowRing.visible = false;
    this.scene.add(this.yellowRing);

    this.ammuRing = createMissionRing('#d968ff');
    this.ammuRing.position.copy(this.ammuPos);
    this.scene.add(this.ammuRing);
  }

  /**
   * Repositions the Taxi mission rings & Ammu-Nation onto real GTA III road surfaces.
   */
  repositionMissions(startVec, destVec, ammuVec = null) {
    if (startVec) {
      this.startPos.copy(startVec);
      this.blueRing.position.copy(startVec);
    }
    if (destVec) {
      this.destPos.copy(destVec);
      this.yellowRing.position.copy(destVec);
    }
    if (ammuVec) {
      this.ammuPos.copy(ammuVec);
      this.ammuRing.position.copy(ammuVec);
    }
  }

  setMissionsEnabled(enabled) {
    this.missionsEnabled = Boolean(enabled);
    if (!this.missionsEnabled) this.missionActive = false;
    if (this.blueRing) this.blueRing.visible = this.missionsEnabled;
    if (this.yellowRing) this.yellowRing.visible = this.missionsEnabled && this.missionActive;
  }

  /**
   * @param {number} dt
   * @param {import('./Car.js').Car | null} activeVehicle
   * @param {object} callbacks
   */
  update(dt, activeVehicle, callbacks) {
    this.pulseTime += dt;
    const pulse = 1 + Math.sin(this.pulseTime * 4) * 0.06;
    this.blueRing.scale.set(pulse, 1, pulse);
    this.yellowRing.scale.set(pulse, 1, pulse);
    this.ammuRing.scale.set(pulse, 1, pulse);

    if (this.garageCooldown > 0) {
      this.garageCooldown -= dt;
    }
    if (this.ammuCooldown > 0) {
      this.ammuCooldown -= dt;
    }

    // 1. Check Pay 'n' Spray trigger
    if (activeVehicle && this.garageCooldown <= 0) {
      const vp = activeVehicle.body.position;
      const distToGarage = Math.hypot(
        vp.x - this.garagePos.x,
        vp.z - this.garagePos.z
      );
      if (distToGarage < 3.1) {
        this.garageCooldown = 4.5;
        const choices = RESPRAY_COLORS.filter((c) => c !== activeVehicle.color);
        const nextColor = choices[Math.floor(Math.random() * choices.length)];
        activeVehicle.repair(nextColor);

        callbacks.onRespray();
      }
    }

    if (!this.missionsEnabled) return;

    // 2. Taxi / Delivery Mission logic
    if (!this.missionActive) {
      if (activeVehicle) {
        const vp = activeVehicle.body.position;
        const dist = Math.hypot(vp.x - this.startPos.x, vp.z - this.startPos.z);
        if (dist < 3.2) {
          this.missionActive = true;
          this.missionTimer = 40;
          this.blueRing.visible = false;
          this.yellowRing.visible = true;
          callbacks.onMissionStart();
        }
      }
    } else {
      this.missionTimer -= dt;
      if (this.missionTimer <= 0) {
        this.missionActive = false;
        this.yellowRing.visible = false;
        this.blueRing.visible = true;
        callbacks.onMissionFail();
      } else if (activeVehicle) {
        const vp = activeVehicle.body.position;
        const dist = Math.hypot(vp.x - this.destPos.x, vp.z - this.destPos.z);
        if (dist < 3.4) {
          this.missionActive = false;
          this.yellowRing.visible = false;
          this.blueRing.visible = true;
          callbacks.onMissionPass();
        }
      }
    }
  }
}
