import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export const MAX_VEHICLE_SPEED_KMH = 160;
export const MAX_VEHICLE_SPEED = MAX_VEHICLE_SPEED_KMH / 3.6;
const MAX_FORWARD_SPEED = MAX_VEHICLE_SPEED;
const MAX_REVERSE_SPEED = 10;
const ACCEL_FORCE = 24;
const BRAKE_FORCE = 34;
const TURN_SPEED = 2.6;
const DRIFT_TURN_BOOST = 1.35;

export class Car {
  /**
   * @param {THREE.Scene} scene
   * @param {CANNON.World} world
   * @param {CANNON.Material} carMaterial
   * @param {object} options
   * @param {string} options.color
   * @param {THREE.Vector3} options.position
   * @param {number} [options.yaw=0]
   */
  constructor(scene, world, carMaterial, { color, position, yaw = 0, name = 'KURUMA' }) {
    this.scene = scene;
    this.world = world;
    this.color = color;
    this.name = name;

    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.speed = 0;
    this.health = 100;
    this.maxHealth = 100;
    this.exploded = false;
    this.lastCollideDmgTime = 0;
    this.onSparks = null;
    this.onExplode = null;
    this.gtaWrapper = null;

    this.initPhysics(carMaterial, position, yaw);
    this.initMesh(color);
    this.syncMesh();
  }

  initPhysics(carMaterial, position, yaw) {
    // Boxy sedan dimensions: width 2.0m, height 1.1m, length 4.2m
    this.body = new CANNON.Body({
      mass: 1200,
      material: carMaterial,
      linearDamping: 0.08,
      angularDamping: 0.65,
      allowSleep: false,
    });

    // Keep car upright (arcade GTA style: only yaw rotation)
    this.body.angularFactor.set(0, 1, 0);

    // Upper chassis collider (raised above 0.16m curbs so car never snags)
    this.body.addShape(
      new CANNON.Box(new CANNON.Vec3(0.98, 0.38, 2.05)),
      new CANNON.Vec3(0, 0.17, 0)
    );
    // 4 smooth wheel-sphere contacts at bottom (lowest point at y = -0.55)
    const wheelRadius = 0.3;
    const wheelOffsets = [
      [-0.82, -0.25, -1.28],
      [0.82, -0.25, -1.28],
      [-0.82, -0.25, 1.28],
      [0.82, -0.25, 1.28],
    ];
    for (const [wx, wy, wz] of wheelOffsets) {
      this.body.addShape(
        new CANNON.Sphere(wheelRadius),
        new CANNON.Vec3(wx, wy, wz)
      );
    }

    this.body.position.set(position.x, position.y, position.z);
    this.body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw);
    this.body.addEventListener('collide', (e) => {
      if (this.exploded) return;
      const now = performance.now();
      if (now - this.lastCollideDmgTime < 400) return;
      // Only take crash damage if the car is actually moving fast
      if (this.speed < 4.5) return;
      const impact = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (impact > 6.5) {
        this.lastCollideDmgTime = now;
        const dmg = Math.min(25, Math.round((impact - 5.5) * 3.0));
        const cp = e.contact.bi === this.body ? e.contact.ri : e.contact.rj;
        const hitPos = new THREE.Vector3(
          this.body.position.x + cp.x,
          this.body.position.y + cp.y,
          this.body.position.z + cp.z
        );
        this.takeDamage(dmg, hitPos);
      }
    });
    this.world.addBody(this.body);
  }

  takeDamage(amount, hitPos = null) {
    if (this.exploded) return;
    this.health = Math.max(0, this.health - amount);
    if (hitPos) {
      this.onSparks?.(hitPos);
    }
    this.applyDamageVisuals();

    if (this.health <= 0 && !this.exploded) {
      this.exploded = true;
      this.bodyMat.color.set('#141414');
      this.glassMat.color.set('#0b0b0b');
      this.headlightMat.emissiveIntensity = 0;
      this.taillightMat.emissiveIntensity = 0;
      if (this.gtaWrapper) {
        this.gtaWrapper.traverse((obj) => {
          if (!obj.isMesh || !obj.material) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.color?.set('#181818');
        });
      }
      if (this.headlightBeam) this.headlightBeam.intensity = 0;
      this.onExplode?.(this);
    }
  }

  applyDamageVisuals() {
    if (this.health < 70) {
      this.chassis.scale.z = 0.93;
      this.hoodTrim.rotation.x = 0.08;
      this.hoodTrim.position.y = 0.27;
      this.frontBumper.rotation.z = 0.06;
      if (this.gtaWrapper) {
        this.gtaWrapper.scale.z = 0.93;
      }
      // Cracked / frosted windshield look
      this.glassMat.color.set('#5a6773');
      this.glassMat.roughness = 0.78;
      this.glassMat.metalness = 0.1;
    }
  }

  repair(newColorHex) {
    this.health = this.maxHealth;
    this.exploded = false;
    this.chassis.scale.z = 1;
    this.hoodTrim.rotation.x = 0;
    this.hoodTrim.position.y = 0.24;
    this.frontBumper.rotation.z = 0;
    if (this.gtaWrapper) {
      this.gtaWrapper.scale.z = 1;
      this.gtaWrapper.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m.userData?.isCarPaint) m.color?.set('#ffffff');
        }
      });
    }
    if (this.headlightBeam) this.headlightBeam.intensity = 14;
    this.glassMat.color.set('#26384a');
    this.glassMat.roughness = 0.12;
    this.glassMat.metalness = 0.78;
    this.headlightMat.emissiveIntensity = 1.8;
    this.taillightMat.emissiveIntensity = 1.8;
    this.setColor(newColorHex);
  }

  getHoodWorldPosition() {
    const fwd = new CANNON.Vec3(0, 0, -1);
    this.body.quaternion.vmult(fwd, fwd);
    return new THREE.Vector3(
      this.body.position.x + fwd.x * 1.4,
      this.body.position.y + 0.35,
      this.body.position.z + fwd.z * 1.4
    );
  }

  setColor(newColorHex) {
    this.color = newColorHex;
    if (this.bodyMat) {
      this.bodyMat.color.set(newColorHex);
    }
    if (this.gtaWrapper) {
      this.gtaWrapper.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m.userData?.isCarPaint) {
            m.color.set(newColorHex);
          }
        }
      });
    }
  }

  /**
   * Replaces the placeholder mesh with an authentic GTA III .dff/.txd model.
   * @param {import('../rw/assetManager.js').AssetManager} assets
   * @param {string} modelName
   * @param {string} txdName
   */
  async attachGtaModel(assets, modelName, txdName) {
    try {
      const model = await assets.buildModel(modelName, txdName, {
        subdivision: 0,
        useNormalMaps: false,
        isVehicle: true,
        vehicleColor: new THREE.Color(this.color).getHex(),
        castShadow: true,
        receiveShadow: true,
      });
      if (!model) return;

      model.rotation.x = -Math.PI / 2;
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.x -= center.x;
      model.position.z -= center.z;
      model.position.y -= box.min.y + 0.55;

      model.traverse((obj) => {
        if (obj.isMesh && obj.material) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      const wrapper = new THREE.Group();
      // model.rotation.x = -Math.PI/2 already maps GTA +Y (front) to -Z (front)
      wrapper.add(model);

      // Hide placeholder meshes and show real GTA III vehicle
      if (this.proceduralGroup) {
        this.proceduralGroup.visible = false;
      }
      this.gtaWrapper = wrapper;
      this.mesh.add(wrapper);
    } catch (e) {
      console.warn(`Could not load GTA III vehicle ${modelName}:`, e);
    }
  }

  initMesh(colorHex) {
    this.mesh = new THREE.Group();
    this.proceduralGroup = new THREE.Group();
    this.mesh.add(this.proceduralGroup);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.55,
      metalness: 0.25,
    });
    const bodyMat = this.bodyMat;
    this.glassMat = new THREE.MeshStandardMaterial({
      color: '#26384a',
      roughness: 0.12,
      metalness: 0.78,
    });
    const glassMat = this.glassMat;
    const bumperMat = new THREE.MeshStandardMaterial({
      color: '#181b20',
      roughness: 0.8,
      metalness: 0.2,
    });
    const grilleMat = new THREE.MeshStandardMaterial({
      color: '#0e1014',
      roughness: 0.5,
      metalness: 0.6,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: '#9aa4b0',
      roughness: 0.25,
      metalness: 0.85,
    });
    const plateMat = new THREE.MeshBasicMaterial({ color: '#e6d89c' });
    const wheelMat = new THREE.MeshStandardMaterial({
      color: '#141619',
      roughness: 0.9,
    });
    const hubMat = new THREE.MeshStandardMaterial({
      color: '#7a838e',
      roughness: 0.4,
      metalness: 0.65,
    });
    this.headlightMat = new THREE.MeshStandardMaterial({
      color: '#fff4c2',
      emissive: '#ffe082',
      emissiveIntensity: 1.8,
    });
    const headlightMat = this.headlightMat;
    this.taillightMat = new THREE.MeshStandardMaterial({
      color: '#ef2b2b',
      emissive: '#d61c1c',
      emissiveIntensity: 1.8,
    });
    const taillightMat = this.taillightMat;

    // Lower chassis
    this.chassis = new THREE.Mesh(
      new THREE.BoxGeometry(1.96, 0.54, 4.16),
      bodyMat
    );
    this.chassis.position.y = -0.05;
    this.chassis.castShadow = true;
    this.chassis.receiveShadow = true;
    this.mesh.add(this.chassis);

    // Subtle hood & trunk trim
    this.hoodTrim = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.06, 1.05),
      bodyMat
    );
    this.hoodTrim.position.set(0, 0.24, -1.35);
    this.mesh.add(this.hoodTrim);

    // Upper cabin
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.64, 0.48, 2.02),
      bodyMat
    );
    cabin.position.set(0, 0.45, 0.14);
    cabin.castShadow = true;
    this.mesh.add(cabin);

    // Reflective windshield & rear glass
    const frontGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.36, 0.08),
      glassMat
    );
    frontGlass.position.set(0, 0.43, -0.86);
    frontGlass.rotation.x = -0.22;
    this.mesh.add(frontGlass);

    const rearGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.34, 0.08),
      glassMat
    );
    rearGlass.position.set(0, 0.43, 1.14);
    rearGlass.rotation.x = 0.22;
    this.mesh.add(rearGlass);

    // Side windows strip
    const sideGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.68, 0.3, 1.62),
      glassMat
    );
    sideGlass.position.set(0, 0.44, 0.14);
    this.mesh.add(sideGlass);

    // Front grille + chrome bar
    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.22, 0.08),
      grilleMat
    );
    grille.position.set(0, -0.02, -2.08);
    const grilleBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.04, 0.1),
      chromeMat
    );
    grilleBar.position.set(0, -0.02, -2.08);
    this.mesh.add(grille, grilleBar);

    // Side mirrors
    const mirrorGeo = new THREE.BoxGeometry(0.16, 0.1, 0.12);
    const mirrorL = new THREE.Mesh(mirrorGeo, bumperMat);
    mirrorL.position.set(-0.96, 0.28, -0.78);
    const mirrorR = new THREE.Mesh(mirrorGeo, bumperMat);
    mirrorR.position.set(0.96, 0.28, -0.78);
    this.mesh.add(mirrorL, mirrorR);

    // Dual exhaust pipes at rear
    const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.24, 8);
    exhaustGeo.rotateX(Math.PI / 2);
    const exL = new THREE.Mesh(exhaustGeo, chromeMat);
    exL.position.set(-0.48, -0.26, 2.12);
    const exR = new THREE.Mesh(exhaustGeo, chromeMat);
    exR.position.set(0.48, -0.26, 2.12);
    this.mesh.add(exL, exR);

    // Vehicle-specific GTA III accessories (Taxi sign, Police lightbar, Banshee spoiler)
    if (this.name === 'TAXI' || this.name === 'CABBIE') {
      const taxiSign = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.18, 0.26),
        new THREE.MeshBasicMaterial({ color: '#ffdf66' })
      );
      taxiSign.position.set(0, 0.78, 0.1);
      this.mesh.add(taxiSign);
    } else if (this.name === 'POLICE') {
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.24), bumperMat);
      barBase.position.set(0, 0.73, 0.1);
      const redLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.12, 0.22),
        new THREE.MeshBasicMaterial({ color: '#ff2b2b' })
      );
      redLight.position.set(-0.32, 0.77, 0.1);
      const blueLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.12, 0.22),
        new THREE.MeshBasicMaterial({ color: '#2b8aff' })
      );
      blueLight.position.set(0.32, 0.77, 0.1);
      this.mesh.add(barBase, redLight, blueLight);
    } else if (this.name === 'BANSHEE' || this.name === 'STALLION') {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.06, 0.28), bodyMat);
      wing.position.set(0, 0.36, 1.88);
      const strutGeo = new THREE.BoxGeometry(0.08, 0.16, 0.16);
      const sL = new THREE.Mesh(strutGeo, bumperMat);
      sL.position.set(-0.56, 0.27, 1.88);
      const sR = new THREE.Mesh(strutGeo, bumperMat);
      sR.position.set(0.56, 0.27, 1.88);
      this.mesh.add(wing, sL, sR);
    }

    // Front & rear license plates
    const plateGeo = new THREE.BoxGeometry(0.44, 0.14, 0.05);
    const frontPlate = new THREE.Mesh(plateGeo, plateMat);
    frontPlate.position.set(0, -0.22, -2.14);
    const rearPlate = new THREE.Mesh(plateGeo, plateMat);
    rearPlate.position.set(0, -0.1, 2.1);
    this.mesh.add(frontPlate, rearPlate);

    // Bumpers
    this.frontBumper = new THREE.Mesh(
      new THREE.BoxGeometry(2.02, 0.18, 0.18),
      bumperMat
    );
    this.frontBumper.position.set(0, -0.24, -2.06);
    this.mesh.add(this.frontBumper);

    const rearBumper = new THREE.Mesh(
      new THREE.BoxGeometry(2.02, 0.18, 0.18),
      bumperMat
    );
    rearBumper.position.set(0, -0.24, 2.06);
    this.mesh.add(rearBumper);

    // Headlights (-Z is front) & Taillights (+Z is rear) + real SpotLight beam
    const hlGeo = new THREE.BoxGeometry(0.36, 0.16, 0.08);
    const hlLeft = new THREE.Mesh(hlGeo, headlightMat);
    hlLeft.position.set(-0.62, 0.02, -2.08);
    const hlRight = new THREE.Mesh(hlGeo, headlightMat);
    hlRight.position.set(0.62, 0.02, -2.08);
    this.mesh.add(hlLeft, hlRight);

    this.headlightBeam = new THREE.SpotLight('#fff0c2', 0, 24, Math.PI / 5, 0.55, 1.4);
    this.headlightBeam.position.set(0, 0.12, -2.05);
    this.headlightTarget = new THREE.Object3D();
    this.headlightTarget.position.set(0, -0.45, -11);
    this.mesh.add(this.headlightBeam, this.headlightTarget);
    this.headlightBeam.target = this.headlightTarget;

    const tlGeo = new THREE.BoxGeometry(0.38, 0.15, 0.08);
    const tlLeft = new THREE.Mesh(tlGeo, taillightMat);
    tlLeft.position.set(-0.62, 0.04, 2.08);
    const tlRight = new THREE.Mesh(tlGeo, taillightMat);
    tlRight.position.set(0.62, 0.04, 2.08);
    this.mesh.add(tlLeft, tlRight);

    // 4 High-Poly Wheels (24 segments, radius 0.34, width 0.24) kept on this.mesh
    const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 24);
    tireGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 16);
    hubGeo.rotateZ(Math.PI / 2);

    const makeWheel = (x, z) => {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(x, -0.24, z);

      const spinGroup = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, wheelMat);
      tire.castShadow = true;
      const hub = new THREE.Mesh(hubGeo, hubMat);
      spinGroup.add(tire, hub);

      steerPivot.add(spinGroup);
      this.mesh.add(steerPivot);
      return { steerPivot, spinGroup };
    };

    // Move procedural body parts into proceduralGroup (keep lights & wheels on this.mesh)
    const childrenToMove = this.mesh.children.filter(
      (c) =>
        c !== this.proceduralGroup &&
        c !== hlLeft &&
        c !== hlRight &&
        c !== tlLeft &&
        c !== tlRight &&
        c !== this.headlightBeam &&
        c !== this.headlightTarget
    );
    for (const c of childrenToMove) {
      this.proceduralGroup.add(c);
    }

    this.frontLeftWheel = makeWheel(-0.94, -1.28);
    this.frontRightWheel = makeWheel(0.94, -1.28);
    this.rearLeftWheel = makeWheel(-0.94, 1.28);
    this.rearRightWheel = makeWheel(0.94, 1.28);

    this.scene.add(this.mesh);
  }

  /**
   * Arcade driving physics update.
   * @param {number} dt
   * @param {{ forward: boolean, backward: boolean, left: boolean, right: boolean, handbrake: boolean } | null} input
   */
  update(dt, input) {
    if (this.exploded) {
      input = null;
    }
    // Local axes in world space (-Z is forward, +X is right)
    const forward = new CANNON.Vec3(0, 0, -1);
    const right = new CANNON.Vec3(1, 0, 0);
    this.body.quaternion.vmult(forward, forward);
    this.body.quaternion.vmult(right, right);

    const vel = this.body.velocity;
    let forwardSpeed = vel.x * forward.x + vel.z * forward.z;
    let lateralSpeed = vel.x * right.x + vel.z * right.z;

    const accelInput = input
      ? (input.forward ? 1 : 0) - (input.backward ? 1 : 0)
      : 0;
    const steerInput = input
      ? (input.left ? 1 : 0) - (input.right ? 1 : 0)
      : 0;
    const handbrake = Boolean(input && input.handbrake);

    // Longitudinal acceleration / braking / reverse
    if (accelInput > 0) {
      if (forwardSpeed < MAX_FORWARD_SPEED) {
        forwardSpeed += ACCEL_FORCE * dt;
      }
    } else if (accelInput < 0) {
      if (forwardSpeed > 0.5) {
        forwardSpeed -= BRAKE_FORCE * dt;
      } else if (forwardSpeed > -MAX_REVERSE_SPEED) {
        forwardSpeed -= ACCEL_FORCE * 0.7 * dt;
      }
    } else {
      // Gentle rolling resistance
      forwardSpeed *= Math.pow(0.45, dt);
      if (Math.abs(forwardSpeed) < 0.05) forwardSpeed = 0;
    }

    if (handbrake) {
      // Handbrake slows forward speed slightly while letting rear slide
      forwardSpeed *= Math.pow(0.35, dt);
    }

    forwardSpeed = Math.max(
      -MAX_REVERSE_SPEED,
      Math.min(MAX_FORWARD_SPEED, forwardSpeed)
    );

    // Lateral grip (high normally, looser during handbrake for light drift)
    const lateralGripFactor = handbrake ? 0.14 : 0.004;
    lateralSpeed *= Math.pow(lateralGripFactor, dt);

    // Reconstruct horizontal velocity
    vel.x = forward.x * forwardSpeed + right.x * lateralSpeed;
    vel.z = forward.z * forwardSpeed + right.z * lateralSpeed;
    const horizontalSpeed = Math.hypot(vel.x, vel.z);
    if (horizontalSpeed > MAX_FORWARD_SPEED) {
      const speedScale = MAX_FORWARD_SPEED / horizontalSpeed;
      vel.x *= speedScale;
      vel.z *= speedScale;
    }

    // Steering (yaw angular velocity proportional to movement speed)
    const absSpeed = Math.abs(forwardSpeed);
    if (absSpeed > 0.2 && steerInput !== 0) {
      const speedFactor = Math.min(1, absSpeed / 3.5);
      const dirSign = forwardSpeed >= 0 ? 1 : -1;
      const driftMult = handbrake ? DRIFT_TURN_BOOST : 1.0;
      this.body.angularVelocity.y =
        steerInput * TURN_SPEED * speedFactor * dirSign * driftMult;
    } else {
      this.body.angularVelocity.y *= Math.pow(0.02, dt);
    }

    this.speed = Math.hypot(vel.x, vel.z);

    // Visual wheel steering & spinning
    const targetSteer = steerInput * 0.42;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 12);
    this.frontLeftWheel.steerPivot.rotation.y = this.steerAngle;
    this.frontRightWheel.steerPivot.rotation.y = this.steerAngle;

    this.wheelSpin -= (forwardSpeed * dt) / 0.34;
    this.frontLeftWheel.spinGroup.rotation.x = this.wheelSpin;
    this.frontRightWheel.spinGroup.rotation.x = this.wheelSpin;
    this.rearLeftWheel.spinGroup.rotation.x = this.wheelSpin;
    this.rearRightWheel.spinGroup.rotation.x = this.wheelSpin;

    // RAGE / GTA IV-style heavy suspension body roll & pitch
    if (this.gtaWrapper) {
      const targetPitch = accelInput > 0 ? 0.035 : accelInput < 0 ? -0.045 : 0;
      const targetRoll = -steerInput * Math.min(1, absSpeed / 12) * 0.065;
      this.gtaWrapper.rotation.x += (targetPitch - this.gtaWrapper.rotation.x) * Math.min(1, dt * 8);
      this.gtaWrapper.rotation.z += (targetRoll - this.gtaWrapper.rotation.z) * Math.min(1, dt * 8);
    }

    this.syncMesh();
  }

  syncMesh() {
    this.mesh.position.set(
      this.body.position.x,
      this.body.position.y,
      this.body.position.z
    );
    this.mesh.quaternion.set(
      this.body.quaternion.x,
      this.body.quaternion.y,
      this.body.quaternion.z,
      this.body.quaternion.w
    );
  }
}
