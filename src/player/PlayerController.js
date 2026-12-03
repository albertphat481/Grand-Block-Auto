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
    this.weapon = 'fist'; // 'fist' | 'pistol'
    this.isAiming = false;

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
      color: '#232830', // Claude-style dark leather jacket
      roughness: 0.85,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: '#343d36', // Muted olive-grey cargo pants
      roughness: 0.9,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#c79b79',
      roughness: 0.85,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: '#1b1614',
      roughness: 0.9,
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: '#141518',
      roughness: 0.95,
    });

    // Feet at local y = 0 relative to visualRoot; visualRoot sits at -0.90 from body center
    this.visualRoot = new THREE.Group();
    this.visualRoot.position.y = -0.9;
    this.mesh.add(this.visualRoot);

    // Torso (Claude-style dark leather jacket with collar & zipper)
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.62, 0.28),
      jacketMat
    );
    torso.position.y = 1.03;
    torso.castShadow = true;
    this.visualRoot.add(torso);

    const collar = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.08, 0.3),
      jacketMat
    );
    collar.position.y = 1.33;
    this.visualRoot.add(collar);

    const teeShirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.48, 0.04),
      new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.9 })
    );
    teeShirt.position.set(0, 1.04, 0.14);
    this.visualRoot.add(teeShirt);

    // Head
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.34, 0.32),
      skinMat
    );
    head.position.y = 1.53;
    head.castShadow = true;
    this.visualRoot.add(head);

    // Hair cap
    const hair = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.12, 0.35),
      hairMat
    );
    hair.position.set(0, 1.67, -0.01);
    hair.castShadow = true;
    this.visualRoot.add(hair);

    // Arms (pivoted at shoulder y = 1.30) with distinct hands
    const armGeo = new THREE.BoxGeometry(0.17, 0.44, 0.17);
    armGeo.translate(0, -0.2, 0);
    const handGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    handGeo.translate(0, -0.47, 0);

    this.leftArmPivot = new THREE.Group();
    this.leftArmPivot.position.set(-0.37, 1.3, 0);
    const leftArm = new THREE.Mesh(armGeo, jacketMat);
    const leftHand = new THREE.Mesh(handGeo, skinMat);
    leftArm.castShadow = true;
    this.leftArmPivot.add(leftArm, leftHand);
    this.visualRoot.add(this.leftArmPivot);

    this.rightArmPivot = new THREE.Group();
    this.rightArmPivot.position.set(0.37, 1.3, 0);
    const rightArm = new THREE.Mesh(armGeo, jacketMat);
    const rightHand = new THREE.Mesh(handGeo, skinMat);
    rightArm.castShadow = true;
    this.rightArmPivot.add(rightArm, rightHand);

    // Low-poly Pistol attached to right hand (visible when weapon === 'pistol')
    this.pistolGroup = new THREE.Group();
    this.pistolGroup.position.set(0, -0.46, 0.12);
    const gunMat = new THREE.MeshStandardMaterial({
      color: '#1b1e24',
      roughness: 0.4,
      metalness: 0.6,
    });
    const barrel = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.09, 0.28),
      gunMat
    );
    barrel.position.set(0, 0.04, 0.1);
    const grip = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.16, 0.09),
      gunMat
    );
    grip.position.set(0, -0.05, 0);
    this.pistolGroup.add(barrel, grip);

    this.muzzlePoint = new THREE.Object3D();
    this.muzzlePoint.position.set(0, 0.05, 0.26);
    this.pistolGroup.add(this.muzzlePoint);
    this.pistolGroup.visible = false;
    this.rightArmPivot.add(this.pistolGroup);

    this.visualRoot.add(this.rightArmPivot);

    // Legs (pivoted at hip y = 0.72)
    const legGeo = new THREE.BoxGeometry(0.22, 0.62, 0.24);
    legGeo.translate(0, -0.31, 0);
    const bootGeo = new THREE.BoxGeometry(0.23, 0.12, 0.28);
    bootGeo.translate(0, -0.66, 0.02);

    this.leftLegPivot = new THREE.Group();
    this.leftLegPivot.position.set(-0.14, 0.72, 0);
    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    const leftBoot = new THREE.Mesh(bootGeo, shoeMat);
    leftLeg.castShadow = true;
    leftBoot.castShadow = true;
    this.leftLegPivot.add(leftLeg, leftBoot);
    this.visualRoot.add(this.leftLegPivot);

    this.rightLegPivot = new THREE.Group();
    this.rightLegPivot.position.set(0.14, 0.72, 0);
    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    const rightBoot = new THREE.Mesh(bootGeo, shoeMat);
    rightLeg.castShadow = true;
    rightBoot.castShadow = true;
    this.rightLegPivot.add(rightLeg, rightBoot);
    this.visualRoot.add(this.rightLegPivot);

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
    if (weapon !== 'pistol') {
      this.isAiming = false;
    }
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
    return this.muzzlePoint.getWorldPosition(targetVec);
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

    // Raise right arm forward when aiming pistol
    if (this.weapon === 'pistol' && this.isAiming) {
      this.rightArmPivot.rotation.x = -Math.PI / 2 + this.cameraPitch * 0.6;
    }

    this.updateCamera();
  }

  updateCamera() {
    const dist = this.isAiming ? 3.2 : CAMERA_DISTANCE;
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
