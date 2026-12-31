import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { buildHighPolyCarMesh } from './CarModels.js';

export const MAX_VEHICLE_SPEED_KMH = 160;
export const MAX_VEHICLE_SPEED = MAX_VEHICLE_SPEED_KMH / 3.6;
const MAX_FORWARD_SPEED = MAX_VEHICLE_SPEED;
const MAX_REVERSE_SPEED = 11;
const ACCEL_FORCE = 25;
const BRAKE_FORCE = 40;
const TURN_SPEED = 2.45;
const DRIFT_TURN_BOOST = 1.32;
const _carForward = new CANNON.Vec3();
const _carRight = new CANNON.Vec3();
const _collisionOffset = new CANNON.Vec3();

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
  constructor(scene, world, carMaterial, { color, position, yaw = 0, name = 'TOYOTA CAMRY TRD' }) {
    this.scene = scene;
    this.world = world;
    this.color = color;
    this.name = name;

    this.steerAngle = 0;
    this.smoothedSteer = 0;
    this.wheelSpin = 0;
    this.speed = 0;
    const upper = name.toUpperCase();
    this.isMgTank = upper.includes('MASCHINENGEWEHR');
    this.isTank = this.isMgTank || upper.includes('PANZER') || upper.includes('TANK');
    this.isPolice = upper.includes('POLICE');
    this.isSwat = upper.includes('SWAT') || upper.includes('BEARCAT');
    this.isFiretruck = upper.includes('FIRETRUCK');
    this.isAmbulance = upper.includes('AMBULANCE');
    this.isEmergency = this.isPolice || this.isSwat || this.isFiretruck || this.isAmbulance;
    this.isHeavy = this.isTank || this.isFiretruck || this.isSwat || this.isAmbulance;
    this.isBulletproof = this.isTank || this.isSwat; // 14.5mm tank armor & SWAT BearCat deflect small-arms fire
    this.isSport =
      upper.includes('AVENTADOR') ||
      upper.includes('MCLAREN') ||
      upper.includes('VIPER') ||
      upper.includes('MUSTANG') ||
      upper.includes('CHARGER R/T') ||
      upper.includes('FERRARI') ||
      upper.includes('URUS');
    this.isSuvOrPickup =
      upper.includes('RAPTOR') ||
      upper.includes('F-150') ||
      upper.includes('HUMMER') ||
      upper.includes('CHEROKEE');
    this.mass = this.isTank
      ? 3900
      : this.isFiretruck
        ? 3100
        : this.isSwat
          ? 2250
          : this.isAmbulance
            ? 1850
            : this.isSport
              ? 1120
              : 1320;
    this.maxForwardSpeed = this.isMgTank
      ? 58 / 3.6
      : this.isTank
        ? 64 / 3.6
        : this.isFiretruck
          ? 122 / 3.6
          : this.isSwat
            ? 110 / 3.6
            : this.isSuvOrPickup
              ? 142 / 3.6
              : upper.includes('FERRARI') || upper.includes('URUS') || upper.includes('AVENTADOR') || upper.includes('MCLAREN')
                ? 178 / 3.6
                : MAX_FORWARD_SPEED;
    this.health = this.isMgTank
      ? 520
      : this.isTank
        ? 450
        : this.isSwat
          ? 180
          : this.isFiretruck
            ? 220
            : this.isSuvOrPickup || this.isAmbulance
              ? 145
              : 100;
    this.maxHealth = this.health;
    this.exploded = false;
    this.lastCollideDmgTime = 0;
    this.onSparks = null;
    this.onExplode = null;
    this.gtaWrapper = null;
    this.sirenActive = false;
    this.sirenClock = 0;
    this.cannonRecoil = 0;
    this.cannonCooldown = 0;

    this.initPhysics(carMaterial, position, yaw);
    this.initMesh(color);
    this.syncMesh();
  }

  initPhysics(carMaterial, position, yaw) {
    // Boxy sedan dimensions: width 2.0m, height 1.1m, length 4.2m
    this.body = new CANNON.Body({
      mass: this.mass,
      material: carMaterial,
      linearDamping: 0.08,
      angularDamping: 0.65,
      allowSleep: true,
    });
    this.body.sleepSpeedLimit = 0.5;
    this.body.sleepTimeLimit = 0.6;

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
    // Keep render interpolation valid before the first world.step().
    this.body.interpolatedPosition.copy(this.body.position);
    this.body.interpolatedQuaternion.copy(this.body.quaternion);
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
      if (impact > 3.5) {
        this.body.quaternion.vmult(cp, _collisionOffset);
        const hitPos = new THREE.Vector3(
          this.body.position.x + _collisionOffset.x,
          this.body.position.y + _collisionOffset.y,
          this.body.position.z + _collisionOffset.z
        );
        this.onImpact?.(impact, hitPos);
      }
      if (impact > 9.5) {
        this.lastCollideDmgTime = now;
        const dmg = Math.min(25, Math.round((impact - 8.0) * 2.5));
        const hitPos = new THREE.Vector3(
          this.body.position.x + _collisionOffset.x,
          this.body.position.y + _collisionOffset.y,
          this.body.position.z + _collisionOffset.z
        );
        this.takeDamage(dmg, hitPos);
      }
    });
    this.world.addBody(this.body);
  }

  takeDamage(amount, hitPos = null, { armorPiercing = false } = {}) {
    if (this.exploded) return;
    if (this.isBulletproof && !armorPiercing) {
      if (this.isSwat) {
        // Armored SWAT BearCat resists small-arms fire (takes 30% damage)
        if (hitPos) this.onSparks?.(hitPos);
        amount = Math.max(1, Math.round(amount * 0.3));
      } else {
        // 14.5mm bulletproof tank armor deflects small-arms rounds with metallic sparks
        if (hitPos) this.onSparks?.(hitPos);
        return;
      }
    }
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
   * Arcade driving physics, to be called BEFORE world.step() so the
   * rewritten velocity is what the solver integrates this frame.
   * @param {number} dt
   * @param {{ forward: boolean, backward: boolean, left: boolean, right: boolean, handbrake: boolean } | null} input
   */
  applyPhysics(dt, input) {
    if (this.exploded) {
      input = null;
    }
    const hasDriveInput = Boolean(
      input && (input.forward || input.backward || input.left || input.right || input.handbrake)
    );
    if (hasDriveInput) this.body.wakeUp();
    if (this.body.sleepState === CANNON.Body.SLEEPING && !hasDriveInput) {
      // Parked/asleep: skip the velocity rewrite; cannon keeps it frozen
      // out of the solver until a collision or drive input wakes it.
      this._forwardSpeed = 0;
      this._accelInput = 0;
      this._handbrake = false;
      this._turretWorldYaw =
        input && typeof input.turretWorldYaw === 'number' ? input.turretWorldYaw : undefined;
      return;
    }
    // Local axes in world space (-Z is forward, +X is right)
    _carForward.set(0, 0, -1);
    _carRight.set(1, 0, 0);
    this.body.quaternion.vmult(_carForward, _carForward);
    this.body.quaternion.vmult(_carRight, _carRight);
    const forward = _carForward;
    const right = _carRight;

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
    const boostMult = input && input.boost ? 1.4 : 1.0;
    const isSuper =
      this.name.includes('AVENTADOR') ||
      this.name.includes('MCLAREN') ||
      this.name.includes('FERRARI') ||
      this.name.includes('URUS');
    const isSport = this.isSport;
    const isPoliceOrVip = this.isPolice || this.name.includes('MERCEDES');
    const isHeavy = this.isHeavy;
    const powerMult =
      this.name.includes('FERRARI') || this.name.includes('AVENTADOR')
        ? 1.38
        : this.name.includes('URUS') || this.name.includes('MCLAREN')
          ? 1.34
          : isSuper
            ? 1.32
            : this.name.includes('CHARGER R/T')
              ? 1.24
              : isSport
                ? 1.16
                : isPoliceOrVip
                  ? 1.1
                  : isHeavy
                    ? 0.88
                    : 1.0;

    // Progressive torque curve: strong planted launch, smooth pull, aerodynamic drag at top speed
    const maxSpd = this.maxForwardSpeed || MAX_FORWARD_SPEED;
    const speedRatio = Math.min(1, Math.max(0, forwardSpeed) / maxSpd);
    if (accelInput > 0) {
      if (forwardSpeed < maxSpd) {
        const torqueCurve = 1.15 - speedRatio * 0.42;
        forwardSpeed += ACCEL_FORCE * powerMult * boostMult * torqueCurve * dt;
      }
    } else if (accelInput < 0) {
      if (forwardSpeed > 0.5) {
        forwardSpeed -= BRAKE_FORCE * dt;
      } else if (forwardSpeed > -MAX_REVERSE_SPEED) {
        forwardSpeed -= ACCEL_FORCE * 0.72 * dt;
      }
    } else {
      // Natural engine braking & rolling resistance
      forwardSpeed *= Math.pow(0.32, dt);
      if (Math.abs(forwardSpeed) < 0.08) forwardSpeed = 0;
    }

    if (handbrake) {
      // Handbrake slows forward speed while letting the rear kick out smoothly
      forwardSpeed *= Math.pow(0.28, dt);
    }

    forwardSpeed = Math.max(
      -MAX_REVERSE_SPEED,
      Math.min(maxSpd, forwardSpeed)
    );

    // Planted lateral tire grip (firmly planted normally; progressive controlled slide on handbrake)
    const lateralGripFactor = handbrake ? 0.22 : this.isHeavy ? 0.00072 : this.isSport ? 0.00088 : 0.0012;
    lateralSpeed *= Math.pow(lateralGripFactor, dt);

    // Reconstruct horizontal velocity & apply speed-based aerodynamic downforce
    vel.x = forward.x * forwardSpeed + right.x * lateralSpeed;
    vel.z = forward.z * forwardSpeed + right.z * lateralSpeed;
    const horizontalSpeed = Math.hypot(vel.x, vel.z);
    if (horizontalSpeed > maxSpd) {
      const speedScale = maxSpd / horizontalSpeed;
      vel.x *= speedScale;
      vel.z *= speedScale;
    }
    if (horizontalSpeed > 4.0) {
      // Keep car planted to road slopes & suppress micro-bounces over Trimesh seams
      if (vel.y > 1.2) vel.y = 1.2;
      if (vel.y > -2.5 && vel.y <= 0.5) {
        vel.y -= Math.min(3.5, horizontalSpeed * 0.08) * dt;
      }
    }

    // Weighted, speed-sensitive steering: builds up smoothly (never twitchy) & stays stable at 160 km/h
    const absSpeed = Math.abs(forwardSpeed);
    const steerBlend = 1 - Math.exp(-(steerInput !== 0 ? 9.5 : 13.0) * dt);
    this.smoothedSteer += (steerInput - this.smoothedSteer) * steerBlend;

    if (absSpeed > 0.25 && Math.abs(this.smoothedSteer) > 0.005) {
      const lowSpeedRamp = Math.min(1, absSpeed / 4.2);
      // Reduce yaw sensitivity smoothly at high speeds so steering feels heavy and planted
      const highSpeedStability = 1.0 - Math.min(0.42, (absSpeed / MAX_FORWARD_SPEED) * 0.42);
      const dirSign = forwardSpeed >= 0 ? 1 : -1;
      const driftMult = handbrake ? DRIFT_TURN_BOOST : 1.0;
      const turnSpeed = this.isHeavy ? TURN_SPEED * 0.78 : this.isSport ? TURN_SPEED * 1.06 : TURN_SPEED;
      const targetYawRate =
        this.smoothedSteer * turnSpeed * lowSpeedRamp * highSpeedStability * dirSign * driftMult;
      const yawLerp = 1 - Math.exp(-11.0 * dt);
      this.body.angularVelocity.y += (targetYawRate - this.body.angularVelocity.y) * yawLerp;
    } else {
      this.body.angularVelocity.y *= Math.pow(0.005, dt);
    }

    this.speed = Math.hypot(vel.x, vel.z);

    // Stash for syncVisuals(), which runs after world.step().
    this._forwardSpeed = forwardSpeed;
    this._accelInput = accelInput;
    this._handbrake = handbrake;
    this._turretWorldYaw =
      input && typeof input.turretWorldYaw === 'number' ? input.turretWorldYaw : undefined;
  }

  /** Legacy combined update: physics write + visuals in one call. */
  update(dt, input) {
    this.applyPhysics(dt, input);
    this.syncVisuals(dt);
  }

  /**
   * Wheel/turret/tilt/lamp visuals + mesh sync from the interpolated
   * body transform. Call AFTER world.step().
   */
  syncVisuals(dt) {
    const forwardSpeed = this._forwardSpeed || 0;
    const accelInput = this._accelInput || 0;
    const handbrake = Boolean(this._handbrake);
    const absSpeed = Math.abs(forwardSpeed);

    // Visual wheel steering & spinning
    const targetSteer = this.smoothedSteer * 0.4;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 14);
    this.frontLeftWheel.steerPivot.rotation.y = this.steerAngle;
    this.frontRightWheel.steerPivot.rotation.y = this.steerAngle;

    this.wheelSpin -= (forwardSpeed * dt) / 0.34;
    this.frontLeftWheel.spinGroup.rotation.x = this.wheelSpin;
    this.frontRightWheel.spinGroup.rotation.x = this.wheelSpin;
    this.rearLeftWheel.spinGroup.rotation.x = this.wheelSpin;
    this.rearRightWheel.spinGroup.rotation.x = this.wheelSpin;

    // Tank roadwheels, 360-degree turret aiming & 47mm barrel recoil recovery
    if (this.isTank) {
      if (this.cannonCooldown > 0) this.cannonCooldown = Math.max(0, this.cannonCooldown - dt);
      if (this.tankRoadWheels) {
        for (let i = 0; i < this.tankRoadWheels.length; i++) {
          this.tankRoadWheels[i].rotation.x = this.wheelSpin;
        }
      }
      if (this.turretGroup && typeof this._turretWorldYaw === 'number') {
        _carForward.set(0, 0, -1);
        this.body.quaternion.vmult(_carForward, _carForward);
        const hullYaw = Math.atan2(-_carForward.x, -_carForward.z);
        let desiredLocal = this._turretWorldYaw - hullYaw;
        while (desiredLocal > Math.PI) desiredLocal -= Math.PI * 2;
        while (desiredLocal < -Math.PI) desiredLocal += Math.PI * 2;
        let diff = desiredLocal - this.turretGroup.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.turretGroup.rotation.y += diff * Math.min(1, dt * 6.5);
      }
      if (this.cannonRecoilGroup) {
        if (this.cannonRecoil > 0) {
          this.cannonRecoil = Math.max(0, this.cannonRecoil - dt * 2.2);
        }
        this.cannonRecoilGroup.position.z = -0.92 + this.cannonRecoil * 0.42;
      }
    }

    // Weighted chassis suspension: squat on launch, nose-dive on brake, body roll on corners
    const bodyTiltTarget = this.gtaWrapper || this.proceduralGroup;
    if (bodyTiltTarget) {
      const targetPitch = accelInput > 0 ? 0.036 : accelInput < 0 ? -0.048 : 0;
      const targetRoll = -this.smoothedSteer * Math.min(1, absSpeed / 11) * 0.068;
      const suspLerp = 1 - Math.exp(-8.5 * dt);
      bodyTiltTarget.rotation.x += (targetPitch - bodyTiltTarget.rotation.x) * suspLerp;
      bodyTiltTarget.rotation.z += (targetRoll - bodyTiltTarget.rotation.z) * suspLerp;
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

    this.syncMesh(true);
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

  getCannonMuzzleWorldPosition(targetVec) {
    this.mesh.updateMatrixWorld(true);
    if (this.cannonMuzzle) {
      return this.cannonMuzzle.getWorldPosition(targetVec);
    }
    return this.getHoodWorldPosition();
  }

  getCannonForwardDirection(targetVec) {
    this.mesh.updateMatrixWorld(true);
    const q = new THREE.Quaternion();
    (this.turretGroup || this.mesh).getWorldQuaternion(q);
    return targetVec.set(0, 0, -1).applyQuaternion(q).normalize();
  }

  triggerCannonFire() {
    this.cannonRecoil = this.isMgTank ? 0.22 : 1.0;
    this.cannonCooldown = this.isMgTank ? 0.09 : 1.35;
  }

  syncMesh(useInterpolated = false) {
    const pos = useInterpolated ? this.body.interpolatedPosition : this.body.position;
    const quat = useInterpolated ? this.body.interpolatedQuaternion : this.body.quaternion;
    this.mesh.position.set(pos.x, pos.y, pos.z);
    this.mesh.quaternion.set(quat.x, quat.y, quat.z, quat.w);
  }
}
