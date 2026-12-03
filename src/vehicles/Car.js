import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { buildHighPolyCarMesh } from './CarModels.js';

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
    this.sirenActive = false;
    this.sirenClock = 0;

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
      if (now - this.lastCollideDmgTime < 450) return;
      // Only take crash damage if the car is actually moving fast
      if (this.speed < 7.5) return;
      // Ignore ground, road-seam, slope, and curb contacts (mostly vertical normal)
      const normalY = Math.abs(e.contact.ni.y);
      if (normalY > 0.42) return;
      // Ignore low tire/underbody contacts hitting curbs or slight road mesh seams
      const cp = e.contact.bi === this.body ? e.contact.ri : e.contact.rj;
      if (cp.y < -0.14) return;

      const impact = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (impact > 9.5) {
        this.lastCollideDmgTime = now;
        const dmg = Math.min(25, Math.round((impact - 8.0) * 2.5));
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
    buildHighPolyCarMesh(this, colorHex);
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
    const boostMult = input && input.boost ? 1.45 : 1.0;

    // Longitudinal acceleration / braking / reverse
    if (accelInput > 0) {
      if (forwardSpeed < MAX_FORWARD_SPEED) {
        forwardSpeed += ACCEL_FORCE * boostMult * dt;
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

    // Reconstruct horizontal velocity & suppress micro-bounces over road Trimesh seams
    vel.x = forward.x * forwardSpeed + right.x * lateralSpeed;
    vel.z = forward.z * forwardSpeed + right.z * lateralSpeed;
    const horizontalSpeed = Math.hypot(vel.x, vel.z);
    if (horizontalSpeed > MAX_FORWARD_SPEED) {
      const speedScale = MAX_FORWARD_SPEED / horizontalSpeed;
      vel.x *= speedScale;
      vel.z *= speedScale;
    }
    if (horizontalSpeed > 4.0 && vel.y > 1.6) {
      vel.y = 1.6;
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
    const bodyTiltTarget = this.gtaWrapper || this.proceduralGroup;
    if (bodyTiltTarget) {
      const targetPitch = accelInput > 0 ? 0.032 : accelInput < 0 ? -0.042 : 0;
      const targetRoll = -steerInput * Math.min(1, absSpeed / 12) * 0.06;
      bodyTiltTarget.rotation.x += (targetPitch - bodyTiltTarget.rotation.x) * Math.min(1, dt * 8);
      bodyTiltTarget.rotation.z += (targetRoll - bodyTiltTarget.rotation.z) * Math.min(1, dt * 8);
    }

    // Dynamic brake light intensity (brighter when braking or handbraking)
    if (this.taillightMat && !this.exploded) {
      const braking = accelInput < 0 || handbrake;
      this.taillightMat.emissiveIntensity = braking ? 4.4 : 2.0;
    }

    // Alternating LCPD red/blue siren lightbar flash
    if (this.policeRedMat && this.policeBlueMat && !this.exploded) {
      if (this.sirenActive) {
        this.sirenClock += dt * 7.5;
        const redOn = Math.sin(this.sirenClock * Math.PI) >= 0;
        this.policeRedMat.color.set(redOn ? '#ff2424' : '#3a0b0b');
        this.policeBlueMat.color.set(redOn ? '#0b1c3d' : '#2e9bff');
      } else {
        this.policeRedMat.color.set('#b82020');
        this.policeBlueMat.color.set('#1f66c4');
      }
    }

    this.syncMesh();
  }

  /**
   * Rescues a car wedged against a wall, curb, or lamppost by lifting it cleanly
   * upright and nudging it slightly away from obstacles.
   */
  unstuck() {
    if (this.exploded) return;
    const fwd = new CANNON.Vec3(0, 0, -1);
    this.body.quaternion.vmult(fwd, fwd);
    const yaw = Math.atan2(-fwd.x, -fwd.z);
    this.body.position.y += 0.9;
    this.body.position.x -= fwd.x * 0.8;
    this.body.position.z -= fwd.z * 0.8;
    this.body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw);
    this.body.velocity.set(0, 0, 0);
    this.body.angularVelocity.set(0, 0, 0);
    this.body.wakeUp();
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
