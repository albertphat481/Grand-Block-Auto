import * as THREE from 'three';
import * as CANNON from 'cannon-es';

const WALK_SPEED = 6.2;
const SPRINT_SPEED = 11.2;
const JUMP_SPEED = 7.4;
const CAMERA_DISTANCE = 5.4;
const CAMERA_HEIGHT_OFFSET = 1.45;
const MOUSE_SENSITIVITY = 0.0022;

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
    this.world.addBody(this.body);
  }

  initMesh() {
    this.mesh = new THREE.Group();

    const jacketMat = new THREE.MeshStandardMaterial({
      color: '#1b1f26', // Sleek black leather jacket (Claude Speed)
      roughness: 0.42,
      metalness: 0.18,
    });
    const teeMat = new THREE.MeshStandardMaterial({
      color: '#2c313a',
      roughness: 0.85,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: '#43513e', // Classic olive cargo pants
      roughness: 0.88,
    });
    const beltMat = new THREE.MeshStandardMaterial({
      color: '#141518',
      roughness: 0.5,
      metalness: 0.3,
    });
    const buckleMat = new THREE.MeshStandardMaterial({
      color: '#b8c0c8',
      roughness: 0.3,
      metalness: 0.85,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#d4a380',
      roughness: 0.72,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: '#1c1613',
      roughness: 0.82,
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: '#16181c',
      roughness: 0.65,
      metalness: 0.15,
    });

    // Feet at local y = 0 relative to visualRoot; visualRoot sits at -0.90 from body center
    this.visualRoot = new THREE.Group();
    this.visualRoot.position.y = -0.9;
    this.mesh.add(this.visualRoot);

    // Sculpted Torso (tapered leather jacket + open front tee + popped collar + belt)
    const torsoGroup = new THREE.Group();
    const chest = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.2, 0.58, 12),
      jacketMat
    );
    chest.scale.set(1.18, 1, 0.68);
    chest.position.y = 1.06;
    chest.castShadow = true;
    torsoGroup.add(chest);

    const innerTee = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.1, 0.52, 8),
      teeMat
    );
    innerTee.scale.set(1.0, 1, 0.75);
    innerTee.position.set(0, 1.07, 0.11);
    torsoGroup.add(innerTee);

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.18, 0.11, 12, 1, true, Math.PI * 0.15, Math.PI * 1.7),
      jacketMat
    );
    collar.position.set(0, 1.36, -0.01);
    torsoGroup.add(collar);

    const belt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.205, 0.205, 0.07, 12),
      beltMat
    );
    belt.scale.set(1.18, 1, 0.7);
    belt.position.y = 0.77;
    torsoGroup.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.04), buckleMat);
    buckle.position.set(0, 0.77, 0.145);
    torsoGroup.add(buckle);
    this.visualRoot.add(torsoGroup);

    // Neck & Sculpted Head
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.085, 0.12, 10),
      skinMat
    );
    neck.position.y = 1.38;
    this.visualRoot.add(neck);

    const headGroup = new THREE.Group();
    headGroup.position.y = 1.54;
    const cranium = new THREE.Mesh(
      new THREE.SphereGeometry(0.155, 16, 14),
      skinMat
    );
    cranium.scale.set(0.95, 1.12, 1.0);
    cranium.castShadow = true;
    headGroup.add(cranium);

    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.162, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hairTop.scale.set(0.97, 1.1, 1.04);
    hairTop.position.set(0, 0.02, -0.01);
    hairTop.castShadow = true;
    headGroup.add(hairTop);

    const bangs = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.06, 0.1),
      hairMat
    );
    bangs.position.set(0, 0.11, 0.11);
    bangs.rotation.x = 0.18;
    headGroup.add(bangs);
    this.visualRoot.add(headGroup);

    // Articulated Arms (shoulder cap + tapered sleeve + rounded hand)
    const buildArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.31, 1.3, 0);

      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), jacketMat);
      shoulder.castShadow = true;
      pivot.add(shoulder);

      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.082, 0.064, 0.44, 10),
        jacketMat
      );
      sleeve.position.y = -0.22;
      sleeve.castShadow = true;
      pivot.add(sleeve);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), skinMat);
      hand.scale.set(0.85, 1.15, 0.85);
      hand.position.y = -0.47;
      hand.castShadow = true;
      pivot.add(hand);

      return pivot;
    };

    this.leftArmPivot = buildArm(-1);
    this.visualRoot.add(this.leftArmPivot);

    this.rightArmPivot = buildArm(1);

    // Detailed Low-Poly Pistol attached to right hand (visible when weapon === 'pistol')
    this.pistolGroup = new THREE.Group();
    this.pistolGroup.position.set(0, -0.46, 0.12);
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

    this.visualRoot.add(this.rightArmPivot);

    // Articulated Legs (tapered cargo pants + pockets + chunky boots)
    const buildLeg = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.125, 0.74, 0);

      const thigh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.102, 0.082, 0.62, 10),
        pantsMat
      );
      thigh.position.y = -0.31;
      thigh.castShadow = true;
      pivot.add(thigh);

      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.12), pantsMat);
      pocket.position.set(side * 0.085, -0.22, 0.01);
      pivot.add(pocket);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.13, 0.25), shoeMat);
      boot.position.set(0, -0.67, 0.04);
      boot.castShadow = true;
      pivot.add(boot);

      return pivot;
    };

    this.leftLegPivot = buildLeg(-1);
    this.rightLegPivot = buildLeg(1);
    this.visualRoot.add(this.leftLegPivot, this.rightLegPivot);

    this.scene.add(this.mesh);
  }

  initInput() {
    window.addEventListener('keydown', (e) => {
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
      this.cameraYaw -= e.movementX * MOUSE_SENSITIVITY;
      this.cameraPitch += e.movementY * MOUSE_SENSITIVITY;
      // Clamp pitch so camera stays at a comfortable third-person angle
      this.cameraPitch = Math.max(-0.18, Math.min(1.15, this.cameraPitch));
    });
  }

  setWeapon(weapon) {
    this.weapon = weapon;
    this.pistolGroup.visible = weapon === 'pistol';
    this.uziGroup.visible = weapon === 'uzi';
    this.shotgunGroup.visible = weapon === 'shotgun';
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

  update(dt) {
    this.checkGrounded();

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

    // Sync mesh position with physics body
    this.mesh.position.set(
      this.body.position.x,
      this.body.position.y,
      this.body.position.z
    );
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
    }

    this.updateCamera();
  }

  updateCamera() {
    const modeDist = this.cameraMode === 1 ? 3.8 : this.cameraMode === 2 ? 7.6 : CAMERA_DISTANCE;
    const dist = this.isAiming ? 3.1 : modeDist;
    const shoulderOffset = this.isAiming ? 0.55 : 0;
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);

    const targetX = this.body.position.x + rightX * shoulderOffset;
    const targetY = this.body.position.y + CAMERA_HEIGHT_OFFSET;
    const targetZ = this.body.position.z + rightZ * shoulderOffset;

    const horizDist = dist * Math.cos(this.cameraPitch);
    const vertDist = dist * Math.sin(this.cameraPitch);

    const desiredX = targetX + Math.sin(this.cameraYaw) * horizDist;
    const desiredY = Math.max(0.35, targetY + vertDist);
    const desiredZ = targetZ + Math.cos(this.cameraYaw) * horizDist;

    // Physics raycast from player head to desired camera to prevent clipping into buildings
    const from = new CANNON.Vec3(targetX, targetY, targetZ);
    const to = new CANNON.Vec3(desiredX, desiredY, desiredZ);
    const result = new CANNON.RaycastResult();
    this.world.raycastClosest(from, to, { skipBackfaces: true }, result);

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
