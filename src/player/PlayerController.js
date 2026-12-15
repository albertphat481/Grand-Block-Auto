import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { buildHighPolyHumanoid } from '../world/HumanModel.js';

const WALK_SPEED = 6.2;
const SPRINT_SPEED = 11.2;
const JUMP_SPEED = 7.4;
const CAMERA_DISTANCE = 5.4;
const CAMERA_HEIGHT_OFFSET = 1.45;
const MOUSE_SENSITIVITY = 0.0022;

// Reused camera-collision ray temps (updateCamera runs every frame on foot).
const _camFrom = new CANNON.Vec3();
const _camTo = new CANNON.Vec3();
const _camRayResult = new CANNON.RaycastResult();

export class PlayerController {
  /**
   * @param {THREE.Scene} scene
   * @param {CANNON.World} world
   * @param {CANNON.Material} playerMaterial
   * @param {THREE.Camera} camera
   * @param {HTMLElement} domElement
   */
  constructor(scene, world, playerMaterial, camera, domElement) {
    this.scene = scene;
    this.world = world;
    this.camera = camera;
    this.domElement = domElement;

    // Input state
    this.keys = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      sprint: false,
      jump: false,
    };

    // Camera orbit angles
    this.cameraYaw = 0; // Looking toward -Z initially
    this.cameraPitch = 0.28;
    this.characterYaw = Math.PI; // Facing -Z
    this.lastMouseMoveTime = 0;
    this.mouseSensitivity = Number(localStorage.getItem('gba-camera-sensitivity') || 100) / 100;

    this.isGrounded = false;
    this.jumpQueued = false;
    this.walkCycle = 0;
    this.stateLabel = 'IDLE';
    this.weapon = 'fist'; // 'fist' | 'pistol' | 'uzi' | 'shotgun'
    this.isAiming = false;
    this.punchTimer = 0;
    this.recoilTimer = 0;
    this.cameraMode = 0; // 0: Normal | 1: Close | 2: Wide

    this.initPhysics(playerMaterial);
    this.initMesh();
    this.initInput();
  }

  initPhysics(playerMaterial) {
    this.body = new CANNON.Body({
      mass: 75,
      material: playerMaterial,
      fixedRotation: true,
      linearDamping: 0.05,
      allowSleep: false,
      // Group 2 lets weapon raycasts exclude the shooter's own body via
      // collisionFilterMask while all normal collisions still apply.
      collisionFilterGroup: 2,
    });

    // Capsule-like compound body: bottom sphere + top sphere (radius 0.35m)
    // Lowest point at local y = -0.90, highest at local y = +0.80 (1.70m tall)
    const radius = 0.35;
    this.body.addShape(new CANNON.Sphere(radius), new CANNON.Vec3(0, -0.55, 0));
    this.body.addShape(
      new CANNON.Cylinder(radius, radius, 1.0, 8),
      new CANNON.Vec3(0, -0.05, 0)
    );
    this.body.addShape(new CANNON.Sphere(radius), new CANNON.Vec3(0, 0.45, 0));

    // Spawn on the central avenue looking toward the middle city block
    this.body.position.set(0, 1.2, 20);
    // Keep render interpolation valid before the first world.step().
    this.body.interpolatedPosition.copy(this.body.position);
    this.body.interpolatedQuaternion.copy(this.body.quaternion);
    this.world.addBody(this.body);
  }

  initMesh() {
    this.mesh = new THREE.Group();

    const gunMat = new THREE.MeshStandardMaterial({
      color: '#1b1e24',
      roughness: 0.32,
      metalness: 0.72,
    });
    const slideMat = new THREE.MeshStandardMaterial({
      color: '#464d57',
      roughness: 0.25,
      metalness: 0.85,
    });

    // Feet at local y = 0 relative to visualRoot; visualRoot sits at -0.90 from body center
    const human = buildHighPolyHumanoid({
      jacketColor: '#1b1f26',
      teeColor: '#2c313a',
      pantsColor: '#43513e',
      skinColor: '#d4a380',
      hairColor: '#1c1613',
      shoeColor: '#16181c',
      hasJacketDetails: true,
      castShadow: true,
    });
    this.visualRoot = human.root;
    this.visualRoot.position.y = -0.9;
    this.leftArmPivot = human.leftArmPivot;
    this.rightArmPivot = human.rightArmPivot;
    this.leftLegPivot = human.leftLegPivot;
    this.rightLegPivot = human.rightLegPivot;
    this.mesh.add(this.visualRoot);

    // Detailed Pistol attached to right hand (visible when weapon === 'pistol')
    this.pistolGroup = new THREE.Group();
    this.pistolGroup.position.set(0, -0.46, 0.12);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.075, 0.27), slideMat);
    barrel.position.set(0, 0.04, 0.1);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.085), gunMat);
    grip.position.set(0, -0.05, 0);
    grip.rotation.x = 0.18;
    this.pistolGroup.add(barrel, grip);

    this.muzzlePoint = new THREE.Object3D();
    this.muzzlePoint.position.set(0, 0.05, 0.26);
    this.pistolGroup.add(this.muzzlePoint);
    this.pistolGroup.visible = false;
    this.rightArmPivot.add(this.pistolGroup);

    // Micro-SMG (Uzi) attached to right hand
    this.uziGroup = new THREE.Group();
    this.uziGroup.position.set(0, -0.46, 0.14);
    const uziBody = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.1, 0.3), gunMat);
    uziBody.position.set(0, 0.04, 0.06);
    const uziBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), slideMat);
    uziBarrel.rotation.x = Math.PI / 2;
    uziBarrel.position.set(0, 0.05, 0.26);
    const uziMag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.06), gunMat);
    uziMag.position.set(0, -0.1, 0.04);
    this.uziMuzzle = new THREE.Object3D();
    this.uziMuzzle.position.set(0, 0.05, 0.35);
    this.uziGroup.add(uziBody, uziBarrel, uziMag, this.uziMuzzle);
    this.uziGroup.visible = false;
    this.rightArmPivot.add(this.uziGroup);

    // Pump Shotgun attached to right hand
    const woodMat = new THREE.MeshStandardMaterial({
      color: '#5a361e',
      roughness: 0.72,
    });
    this.shotgunGroup = new THREE.Group();
    this.shotgunGroup.position.set(0, -0.45, 0.12);
    const sgBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.62, 10), slideMat);
    sgBarrel.rotation.x = Math.PI / 2;
    sgBarrel.position.set(0, 0.06, 0.26);
    const sgTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.5, 8), gunMat);
    sgTube.rotation.x = Math.PI / 2;
    sgTube.position.set(0, 0.02, 0.22);
    const sgPump = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.068, 0.2), woodMat);
    sgPump.position.set(0, 0.02, 0.28);
    const sgStock = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.12, 0.28), woodMat);
    sgStock.position.set(0, 0.0, -0.14);
    sgStock.rotation.x = -0.18;
    this.shotgunMuzzle = new THREE.Object3D();
    this.shotgunMuzzle.position.set(0, 0.06, 0.58);
    this.shotgunGroup.add(sgBarrel, sgTube, sgPump, sgStock, this.shotgunMuzzle);
    this.shotgunGroup.visible = false;
    this.rightArmPivot.add(this.shotgunGroup);

    // 5. AK-47 Assault Rifle (curved banana mag + wooden handguard/stock + steel barrel)
    this.ak47Group = new THREE.Group();
    this.ak47Group.position.set(0, -0.45, 0.14);
    const akRec = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.09, 0.34), gunMat);
    akRec.position.set(0, 0.05, 0.08);
    const akHandguard = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.072, 0.22), woodMat);
    akHandguard.position.set(0, 0.05, 0.32);
    const akBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8), slideMat);
    akBarrel.rotation.x = Math.PI / 2;
    akBarrel.position.set(0, 0.06, 0.5);
    const akMag = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.24, 0.072), gunMat);
    akMag.position.set(0, -0.09, 0.18);
    akMag.rotation.x = 0.28;
    const akStock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.11, 0.26), woodMat);
    akStock.position.set(0, 0.01, -0.18);
    akStock.rotation.x = -0.12;
    this.ak47Muzzle = new THREE.Object3D();
    this.ak47Muzzle.position.set(0, 0.06, 0.68);
    this.ak47Group.add(akRec, akHandguard, akBarrel, akMag, akStock, this.ak47Muzzle);
    this.ak47Group.visible = false;
    this.rightArmPivot.add(this.ak47Group);

    // 6. Bolt-Action Sniper Rifle (long fluted barrel + telescopic scope)
    this.sniperGroup = new THREE.Group();
    this.sniperGroup.position.set(0, -0.45, 0.14);
    const snBody = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.08, 0.42), gunMat);
    snBody.position.set(0, 0.04, 0.08);
    const snBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.66, 10), slideMat);
    snBarrel.rotation.x = Math.PI / 2;
    snBarrel.position.set(0, 0.06, 0.52);
    const snScope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.28, 10), gunMat);
    snScope.rotation.x = Math.PI / 2;
    snScope.position.set(0, 0.125, 0.1);
    const snStock = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.12, 0.3), gunMat);
    snStock.position.set(0, 0.0, -0.22);
    this.sniperMuzzle = new THREE.Object3D();
    this.sniperMuzzle.position.set(0, 0.06, 0.86);
    this.sniperGroup.add(snBody, snBarrel, snScope, snStock, this.sniperMuzzle);
    this.sniperGroup.visible = false;
    this.rightArmPivot.add(this.sniperGroup);

    // 7. RPG-7 Rocket Launcher (olive tube + flared rear exhaust + conical warhead)
    const oliveMat = new THREE.MeshStandardMaterial({
      color: '#3e4f34',
      roughness: 0.62,
      metalness: 0.25,
    });
    this.rpgGroup = new THREE.Group();
    this.rpgGroup.position.set(0.03, -0.42, 0.06);
    const rpgTube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.96, 12), oliveMat);
    rpgTube.rotation.x = Math.PI / 2;
    rpgTube.position.set(0, 0.08, 0.12);
    const rpgFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.068, 0.16, 12), gunMat);
    rpgFlare.rotation.x = Math.PI / 2;
    rpgFlare.position.set(0, 0.08, -0.4);
    const rpgWarhead = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.26, 12), oliveMat);
    rpgWarhead.rotation.x = Math.PI / 2;
    rpgWarhead.position.set(0, 0.08, 0.72);
    this.rpgMuzzle = new THREE.Object3D();
    this.rpgMuzzle.position.set(0, 0.08, 0.86);
    this.rpgGroup.add(rpgTube, rpgFlare, rpgWarhead, this.rpgMuzzle);
    this.rpgGroup.visible = false;
    this.rightArmPivot.add(this.rpgGroup);

    // 8. M16 Tactical Assault Carbine (carry handle, ribbed handguard, front A-sight, straight mag)
    this.m16Group = new THREE.Group();
    this.m16Group.position.set(0, -0.45, 0.14);
    const m16Rec = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.095, 0.34), gunMat);
    m16Rec.position.set(0, 0.05, 0.08);
    const m16Handle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.045, 0.2), gunMat);
    m16Handle.position.set(0, 0.115, 0.08);
    const m16Handguard = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.26, 10), gunMat);
    m16Handguard.rotation.x = Math.PI / 2;
    m16Handguard.position.set(0, 0.055, 0.36);
    const m16Barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.32, 8), slideMat);
    m16Barrel.rotation.x = Math.PI / 2;
    m16Barrel.position.set(0, 0.06, 0.56);
    const m16Sight = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.065, 0.04), gunMat);
    m16Sight.position.set(0, 0.095, 0.52);
    const m16Mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.068), slideMat);
    m16Mag.position.set(0, -0.08, 0.16);
    m16Mag.rotation.x = 0.14;
    const m16Stock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.11, 0.26), gunMat);
    m16Stock.position.set(0, 0.03, -0.18);
    this.m16Muzzle = new THREE.Object3D();
    this.m16Muzzle.position.set(0, 0.06, 0.74);
    this.m16Group.add(m16Rec, m16Handle, m16Handguard, m16Barrel, m16Sight, m16Mag, m16Stock, this.m16Muzzle);
    this.m16Group.visible = false;
    this.rightArmPivot.add(this.m16Group);

    // 9. 6-Barrel Rotating Gatling Minigun (motor drum + 6 spinning barrels + muzzle clamp)
    this.minigunGroup = new THREE.Group();
    this.minigunGroup.position.set(0.04, -0.5, 0.16);
    const mgMotor = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.1, 0.34, 12), gunMat);
    mgMotor.rotation.x = Math.PI / 2;
    mgMotor.position.set(0, 0.02, 0.06);
    const mgDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 12), oliveMat);
    mgDrum.rotation.z = Math.PI / 2;
    mgDrum.position.set(0.1, -0.07, 0.05);
    const mgHandle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), slideMat);
    mgHandle.position.set(0, 0.14, 0.14);
    this.minigunBarrels = new THREE.Group();
    this.minigunBarrels.position.set(0, 0.02, 0.22);
    const barrelGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.66, 6);
    barrelGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = new THREE.Mesh(barrelGeo, slideMat);
      b.position.set(Math.cos(a) * 0.048, Math.sin(a) * 0.048, 0.33);
      this.minigunBarrels.add(b);
    }
    const clamp1 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 12), gunMat);
    clamp1.rotation.x = Math.PI / 2;
    clamp1.position.set(0, 0, 0.36);
    const clamp2 = clamp1.clone();
    clamp2.position.z = 0.62;
    this.minigunBarrels.add(clamp1, clamp2);
    this.minigunMuzzle = new THREE.Object3D();
    this.minigunMuzzle.position.set(0, 0.02, 0.9);
    this.minigunGroup.add(mgMotor, mgDrum, mgHandle, this.minigunBarrels, this.minigunMuzzle);
    this.minigunGroup.visible = false;
    this.rightArmPivot.add(this.minigunGroup);

    this.scene.add(this.mesh);
  }

  initInput() {
    window.addEventListener('keydown', (e) => {
      if (
        e.target &&
        (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')
      ) {
        return;
      }
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          this.keys.forward = true;
          break;
        case 'KeyS':
        case 'ArrowDown':
          this.keys.backward = true;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          this.keys.left = true;
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.keys.right = true;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.keys.sprint = true;
          break;
        case 'Space':
          e.preventDefault();
          if (!e.repeat) this.jumpQueued = true;
          this.keys.jump = true;
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          this.keys.forward = false;
          break;
        case 'KeyS':
        case 'ArrowDown':
          this.keys.backward = false;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          this.keys.left = false;
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.keys.right = false;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.keys.sprint = false;
          break;
        case 'Space':
          this.keys.jump = false;
          break;
      }
    });

    let isDragging = false;
    const clearInput = () => {
      for (const key of Object.keys(this.keys)) {
        this.keys[key] = false;
      }
      this.jumpQueued = false;
      isDragging = false;
    };
    window.addEventListener('blur', clearInput);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearInput();
    });

    window.addEventListener('mousedown', (e) => {
      if (e.button === 0) isDragging = true;
    });
    window.addEventListener('mouseup', () => {
      isDragging = false;
    });

    window.addEventListener('mousemove', (e) => {
      const locked = document.pointerLockElement === this.domElement;
      if (!locked && !isDragging) return;
      this.lastMouseMoveTime = performance.now();
      this.cameraYaw -= e.movementX * MOUSE_SENSITIVITY * this.mouseSensitivity;
      this.cameraPitch += e.movementY * MOUSE_SENSITIVITY * this.mouseSensitivity;
      // Clamp pitch so camera stays at a comfortable third-person angle
      this.cameraPitch = Math.max(-0.18, Math.min(1.15, this.cameraPitch));
    });
  }

  setWeapon(weapon) {
    this.weapon = weapon;
    this.pistolGroup.visible = weapon === 'pistol';
    this.uziGroup.visible = weapon === 'uzi';
    this.shotgunGroup.visible = weapon === 'shotgun';
    this.ak47Group.visible = weapon === 'ak47';
    this.sniperGroup.visible = weapon === 'sniper';
    this.rpgGroup.visible = weapon === 'rpg';
    this.m16Group.visible = weapon === 'm16';
    this.minigunGroup.visible = weapon === 'minigun';
    if (weapon === 'fist') {
      this.isAiming = false;
    }
  }

  triggerPunch() {
    this.punchTimer = 0.28;
  }

  triggerRecoil() {
    this.recoilTimer = 0.16;
  }

  cycleCameraMode() {
    this.cameraMode = (this.cameraMode + 1) % 3;
    return this.cameraMode;
  }

  /**
   * Swaps the blocky placeholder with the authentic GTA III Claude Speed .dff/.txd model.
   */
  async attachGtaModel(assets) {
    try {
      const model = await assets.buildModel('player', 'player', {
        subdivision: 0,
        useNormalMaps: false,
        isVehicle: false,
        castShadow: true,
        receiveShadow: true,
      });
      if (!model) return;

      model.rotation.x = -Math.PI / 2;
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.x -= center.x;
      model.position.z -= center.z;
      model.position.y -= box.min.y - 0.06;

      const wrapper = new THREE.Group();
      wrapper.rotation.y = Math.PI;
      wrapper.add(model);

      // Hide blocky placeholder limbs while keeping visualRoot & pistolGroup functional
      for (const child of this.visualRoot.children) {
        if (child !== this.rightArmPivot) {
          child.visible = false;
        }
      }
      // Hide blocky right arm sleeve/hand but keep pistolGroup visible when equipped
      for (const child of this.rightArmPivot.children) {
        if (child !== this.pistolGroup) {
          child.visible = false;
        }
      }

      this.gtaModel = wrapper;
      this.visualRoot.add(wrapper);
    } catch (e) {
      console.warn('Could not load GTA III player model:', e);
    }
  }

  getMuzzleWorldPosition(targetVec) {
    this.mesh.updateMatrixWorld(true);
    const activeMuzzle =
      this.weapon === 'uzi'
        ? this.uziMuzzle
        : this.weapon === 'shotgun'
          ? this.shotgunMuzzle
          : this.weapon === 'ak47'
            ? this.ak47Muzzle
            : this.weapon === 'sniper'
              ? this.sniperMuzzle
              : this.weapon === 'rpg'
                ? this.rpgMuzzle
                : this.weapon === 'm16'
                  ? this.m16Muzzle
                  : this.weapon === 'minigun'
                    ? this.minigunMuzzle
                    : this.muzzlePoint;
    return activeMuzzle.getWorldPosition(targetVec);
  }

  checkGrounded() {
    this.isGrounded = false;
    for (const contact of this.world.contacts) {
      if (contact.bi === this.body) {
        // contact.ni points from bi -> bj, so upward normal on bi is -ni.y
        if (-contact.ni.y > 0.5) {
          this.isGrounded = true;
          return;
        }
      } else if (contact.bj === this.body) {
        // upward normal on bj is +ni.y
        if (contact.ni.y > 0.5) {
          this.isGrounded = true;
          return;
        }
      }
    }
  }

  /**
   * Movement velocity writes, to be called BEFORE world.step().
   * Uses isGrounded cached by the previous syncVisual() call.
   */
  applyMovement(dt) {
    // Calculate movement vector relative to cameraYaw
    const forwardInput = (this.keys.forward ? 1 : 0) - (this.keys.backward ? 1 : 0);
    const strafeInput = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);

    const forwardX = -Math.sin(this.cameraYaw);
    const forwardZ = -Math.cos(this.cameraYaw);
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);

    let moveX = forwardX * forwardInput + rightX * strafeInput;
    let moveZ = forwardZ * forwardInput + rightZ * strafeInput;
    const len = Math.hypot(moveX, moveZ);

    const speed = this.keys.sprint ? SPRINT_SPEED : WALK_SPEED;

    if (len > 0.001) {
      moveX /= len;
      moveZ /= len;

      // Smoothly rotate character toward movement direction (or camera aim direction)
      const targetYaw = this.isAiming
        ? this.cameraYaw + Math.PI
        : Math.atan2(moveX, moveZ);
      let diff = targetYaw - this.characterYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.characterYaw += diff * Math.min(1, dt * 12);
    }

    const targetVelocityX = len > 0.001 ? moveX * speed : 0;
    const targetVelocityZ = len > 0.001 ? moveZ * speed : 0;
    const response = len > 0.001
      ? (this.isGrounded ? 18 : 5)
      : (this.isGrounded ? 14 : 2);
    const velocityBlend = 1 - Math.exp(-response * dt);
    this.body.velocity.x += (targetVelocityX - this.body.velocity.x) * velocityBlend;
    this.body.velocity.z += (targetVelocityZ - this.body.velocity.z) * velocityBlend;

    if (len <= 0.001) {
      if (this.isAiming) {
        let diff = this.cameraYaw + Math.PI - this.characterYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.characterYaw += diff * Math.min(1, dt * 14);
      }
    }

    // Jump
    if (this.jumpQueued && this.isGrounded) {
      this.body.velocity.y = JUMP_SPEED;
      this.isGrounded = false;
    }
    this.jumpQueued = false;
  }

  /** Legacy combined update: movement write + visuals in one call. */
  update(dt) {
    this.applyMovement(dt);
    this.syncVisual(dt);
  }

  /**
   * Mesh/limb/camera sync from the interpolated body transform.
   * Call AFTER world.step(); also refreshes the grounded state used
   * by the next frame's applyMovement().
   */
  syncVisual(dt) {
    this.checkGrounded();

    // Sync mesh position with physics body (interpolated for smooth rendering)
    const ip = this.body.interpolatedPosition;
    this.mesh.position.set(ip.x, ip.y, ip.z);
    this.mesh.rotation.y = this.characterYaw;

    // Limb & GTA III Claude walk/run animation
    const horizSpeed = Math.hypot(this.body.velocity.x, this.body.velocity.z);
    if (!this.isGrounded) {
      this.stateLabel = 'AIRBORNE';
      this.leftLegPivot.rotation.x = 0.35;
      this.rightLegPivot.rotation.x = -0.25;
      this.leftArmPivot.rotation.x = -0.4;
      this.rightArmPivot.rotation.x = 0.4;
      if (this.gtaModel) {
        this.gtaModel.position.y = 0.08;
        this.gtaModel.rotation.x = 0.12;
        this.gtaModel.rotation.z = 0;
      }
    } else if (horizSpeed > 0.4) {
      this.stateLabel = this.keys.sprint ? 'SPRINT' : 'WALK';
      this.walkCycle += dt * horizSpeed * (this.keys.sprint ? 1.75 : 1.5);
      const swing = Math.sin(this.walkCycle) * 0.65;
      this.leftLegPivot.rotation.x = swing;
      this.rightLegPivot.rotation.x = -swing;
      this.leftArmPivot.rotation.x = -swing * 0.8;
      this.rightArmPivot.rotation.x = swing * 0.8;
      if (this.gtaModel) {
        const bounceAmp = this.keys.sprint ? 0.11 : 0.065;
        const lean = this.keys.sprint ? 0.14 : 0.06;
        this.gtaModel.position.y = Math.abs(Math.sin(this.walkCycle)) * bounceAmp;
        this.gtaModel.rotation.x = lean;
        this.gtaModel.rotation.z = Math.sin(this.walkCycle) * (this.keys.sprint ? 0.085 : 0.05);
        this.gtaModel.rotation.y = Math.PI + Math.cos(this.walkCycle) * 0.08;
      }
    } else {
      this.stateLabel = 'IDLE';
      this.leftLegPivot.rotation.x *= 0.8;
      this.rightLegPivot.rotation.x *= 0.8;
      this.leftArmPivot.rotation.x *= 0.8;
      this.rightArmPivot.rotation.x *= 0.8;
      if (this.gtaModel) {
        this.gtaModel.position.y *= 0.8;
        this.gtaModel.rotation.x *= 0.8;
        this.gtaModel.rotation.z *= 0.8;
        this.gtaModel.rotation.y += (Math.PI - this.gtaModel.rotation.y) * 0.2;
      }
    }

    // Raise right arm when aiming/firing any firearm, or animate melee right hook punch
    if (this.punchTimer > 0) {
      this.punchTimer = Math.max(0, this.punchTimer - dt);
      const t = Math.sin((this.punchTimer / 0.28) * Math.PI);
      this.rightArmPivot.rotation.x = -Math.PI * 0.55 * t;
      this.rightArmPivot.rotation.z = -0.35 * t;
      this.leftArmPivot.rotation.x = 0.25 * t;
    } else {
      this.rightArmPivot.rotation.z = 0;
      if (this.recoilTimer > 0) {
        this.recoilTimer = Math.max(0, this.recoilTimer - dt);
      }
      if (this.weapon !== 'fist' && (this.isAiming || this.recoilTimer > 0)) {
        const recoilKick = (this.recoilTimer / 0.16) * 0.22;
        this.rightArmPivot.rotation.x = -Math.PI / 2 + this.cameraPitch * 0.6 - recoilKick;
      }
      if (this.weapon === 'minigun' && this.minigunBarrels && this.recoilTimer > 0) {
        this.minigunBarrels.rotation.z += dt * 30;
      }
    }

    this.updateCamera();
  }

  updateCamera() {
    const modeDist = this.cameraMode === 1 ? 3.8 : this.cameraMode === 2 ? 7.6 : CAMERA_DISTANCE;
    const dist = this.isAiming ? 3.1 : modeDist;
    const shoulderOffset = this.isAiming ? 0.55 : 0;
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);

    const ip = this.body.interpolatedPosition;
    const targetX = ip.x + rightX * shoulderOffset;
    const targetY = ip.y + CAMERA_HEIGHT_OFFSET;
    const targetZ = ip.z + rightZ * shoulderOffset;

    const horizDist = dist * Math.cos(this.cameraPitch);
    const vertDist = dist * Math.sin(this.cameraPitch);

    const desiredX = targetX + Math.sin(this.cameraYaw) * horizDist;
    const desiredY = Math.max(0.35, targetY + vertDist);
    const desiredZ = targetZ + Math.cos(this.cameraYaw) * horizDist;

    // Physics raycast from player head to desired camera to prevent clipping into buildings
    _camFrom.set(targetX, targetY, targetZ);
    _camTo.set(desiredX, desiredY, desiredZ);
    _camRayResult.reset();
    this.world.raycastClosest(_camFrom, _camTo, { skipBackfaces: true }, _camRayResult);
    const result = _camRayResult;
    const from = _camFrom;
    const to = _camTo;

    if (result.hasHit && result.body !== this.body) {
      // Pull camera slightly in front of the wall hit point
      const hitDist = result.distance;
      const safeDist = Math.max(0.8, hitDist - 0.35);
      const t = safeDist / from.distanceTo(to);
      this.camera.position.set(
        targetX + (desiredX - targetX) * t,
        Math.max(0.35, targetY + (desiredY - targetY) * t),
        targetZ + (desiredZ - targetZ) * t
      );
    } else {
      this.camera.position.set(desiredX, desiredY, desiredZ);
    }

    this.camera.lookAt(targetX, targetY - 0.35, targetZ);
  }
}
