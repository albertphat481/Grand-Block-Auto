import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { buildHighPolyHumanoid } from './HumanModel.js';

const _doorOffset = new CANNON.Vec3();
const _rayFrom = new CANNON.Vec3();
const _rayTo = new CANNON.Vec3();
const _rayRes = new CANNON.RaycastResult();
const _muzzleWorld = new THREE.Vector3();

/**
 * LCPD Police Officer bound to a patrol car.
 * - Sits visibly inside the patrol car while patrolling or chasing.
 * - Exits the car with a drawn pistol and shoots when the wanted player stops/slows down.
 * - Runs back into the patrol car to resume the chase when the player drives away.
 */
export class PoliceOfficer {
  /**
   * @param {THREE.Scene} scene
   * @param {import('../vehicles/Car.js').Car} car
   */
  constructor(scene, car) {
    this.scene = scene;
    this.car = car;
    this.state = 'in_car'; // 'in_car' | 'on_foot' | 'returning'
    this.hp = 100;
    this.isDead = false;
    this.fireCooldown = 0.6;
    this.recoilTimer = 0;
    this.walkCycle = 0;
    this.returnTimer = 0;

    // 1. Seated officer upper-body inside the cruiser driver seat
    const seatedHuman = buildHighPolyHumanoid({
      jacketColor: '#1b2c44',
      pantsColor: '#121b2b',
      skinColor: '#d6a684',
      hairColor: '#1b1815',
      hat: 'cop',
      shades: true,
      hasJacketDetails: true,
      castShadow: false,
    });
    this.seatedMesh = seatedHuman.root;
    // Scale slightly and position in front-left driver seat looking forward (-Z)
    this.seatedMesh.scale.setScalar(0.76);
    this.seatedMesh.rotation.y = Math.PI;
    this.seatedMesh.position.set(-0.36, -0.58, -0.08);
    // Tuck legs forward while seated
    seatedHuman.leftLegPivot.rotation.x = -Math.PI / 2.2;
    seatedHuman.rightLegPivot.rotation.x = -Math.PI / 2.2;
    seatedHuman.leftArmPivot.rotation.x = -0.85;
    seatedHuman.rightArmPivot.rotation.x = -0.85;
    if (car.proceduralGroup) {
      car.proceduralGroup.add(this.seatedMesh);
    } else {
      car.mesh.add(this.seatedMesh);
    }

    // 2. Full standing combat officer mesh (visible when on_foot or returning)
    const standingHuman = buildHighPolyHumanoid({
      jacketColor: '#1b2c44',
      pantsColor: '#121b2b',
      skinColor: '#d6a684',
      hairColor: '#1b1815',
      hat: 'cop',
      shades: true,
      hasJacketDetails: true,
      castShadow: false,
    });
    this.mesh = standingHuman.root;
    this.leftLeg = standingHuman.leftLegPivot;
    this.rightLeg = standingHuman.rightLegPivot;
    this.leftArm = standingHuman.leftArmPivot;
    this.rightArm = standingHuman.rightArmPivot;

    // 9mm LCPD Service Pistol in right hand
    const gunMat = new THREE.MeshStandardMaterial({ color: '#1b1f24', roughness: 0.35, metalness: 0.8 });
    const slideMat = new THREE.MeshStandardMaterial({ color: '#39414a', roughness: 0.28, metalness: 0.88 });
    this.pistolGroup = new THREE.Group();
    this.pistolGroup.position.set(0, -0.45, 0.08);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.075), gunMat);
    grip.position.set(0, -0.02, 0.02);
    grip.rotation.x = 0.22;
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.068, 0.25), slideMat);
    slide.position.set(0, 0.065, 0.12);
    this.muzzlePoint = new THREE.Object3D();
    this.muzzlePoint.position.set(0, 0.065, 0.27);
    this.pistolGroup.add(grip, slide, this.muzzlePoint);
    this.rightArm.add(this.pistolGroup);

    this.mesh.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.policeOfficer = this;
      }
    });

    this.mesh.visible = false;
    this.scene.add(this.mesh);
  }

  /**
   * Returns true if the police car should remain parked (officer is outside).
   */
  get isCarOccupied() {
    return this.state === 'in_car' && !this.isDead;
  }

  takeDamage(amount) {
    if (this.isDead || this.state === 'in_car') return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) {
      this.isDead = true;
      this.mesh.rotation.x = -Math.PI / 2;
      this.mesh.position.y += 0.15;
      return true;
    }
    return false;
  }

  getDoorWorldPosition(side = -1) {
    _doorOffset.set(side * 1.95, 0, -0.15);
    this.car.body.quaternion.vmult(_doorOffset, _doorOffset);
    return {
      x: this.car.body.position.x + _doorOffset.x,
      y: this.car.body.position.y - 0.52,
      z: this.car.body.position.z + _doorOffset.z,
    };
  }

  exitCar(world, getSurfaceY) {
    let door = this.getDoorWorldPosition(-1);
    if (world) {
      _rayFrom.set(this.car.body.position.x, this.car.body.position.y + 0.3, this.car.body.position.z);
      _rayTo.set(door.x, this.car.body.position.y + 0.3, door.z);
      _rayRes.reset();
      world.raycastClosest(_rayFrom, _rayTo, { skipBackfaces: true }, _rayRes);
      if (_rayRes.hasHit && _rayRes.body !== this.car.body) {
        door = this.getDoorWorldPosition(1);
      }
    }
    const groundY = getSurfaceY ? getSurfaceY(door.x, door.z, door.y) : door.y;
    this.mesh.position.set(door.x, groundY, door.z);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.visible = true;
    this.seatedMesh.visible = false;
    this.state = 'on_foot';
    this.fireCooldown = 0.55;
  }

  enterCar() {
    this.state = 'in_car';
    this.mesh.visible = false;
    this.seatedMesh.visible = true;
    this.returnTimer = 0;
  }

  /**
   * Updates officer behavior & returns whether the patrol car should brake/hold position.
   */
  update(dt, { wantedLevel, targetPos, targetSpeed, playerInCar, isWasted, world, onShoot, getSurfaceY }) {
    if (this.car.exploded) {
      if (!this.isDead) {
        this.isDead = true;
        this.seatedMesh.visible = false;
        this.mesh.visible = false;
      }
      return true;
    }

    if (this.isDead) {
      return true;
    }

    const carPos = this.car.body.position;
    const distCarToTarget = Math.hypot(targetPos.x - carPos.x, targetPos.z - carPos.z);

    if (this.state === 'in_car') {
      this.seatedMesh.visible = true;
      this.mesh.visible = false;
      // Criminal stopped (or slow on foot/stopped car) and cruiser is close & slow -> exit and open fire!
      const criminalStopped = !playerInCar ? targetSpeed < 5.5 : targetSpeed < 4.2;
      if (
        wantedLevel >= 1 &&
        !isWasted &&
        criminalStopped &&
        distCarToTarget < 18.5 &&
        this.car.speed < 7.5
      ) {
        this.exitCar(world, getSurfaceY);
        return true;
      }
      return false;
    }

    if (this.state === 'on_foot') {
      const distCopToTarget = Math.hypot(
        targetPos.x - this.mesh.position.x,
        targetPos.z - this.mesh.position.z
      );

      // If wanted cleared, wasted, or criminal drives away -> get back in the cruiser and chase!
      const criminalFleeingInCar = playerInCar && targetSpeed > 5.0 && distCopToTarget > 10.5;
      if (wantedLevel === 0 || isWasted || criminalFleeingInCar || distCopToTarget > 25) {
        this.state = 'returning';
        this.returnTimer = 0;
        return true;
      }

      // Aim directly at target
      const dx = targetPos.x - this.mesh.position.x;
      const dz = targetPos.z - this.mesh.position.z;
      const targetYaw = Math.atan2(dx, dz);
      let yawDiff = targetYaw - this.mesh.rotation.y;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.mesh.rotation.y += yawDiff * Math.min(1, dt * 12);

      // Advance cautiously if > 11m away (respecting walls)
      if (distCopToTarget > 11.0) {
        const dirX = dx / Math.max(0.01, distCopToTarget);
        const dirZ = dz / Math.max(0.01, distCopToTarget);
        const step = 3.2 * dt;
        let blocked = false;
        if (world) {
          _rayFrom.set(this.mesh.position.x, this.mesh.position.y + 0.9, this.mesh.position.z);
          _rayTo.set(this.mesh.position.x + dirX * 0.9, this.mesh.position.y + 0.9, this.mesh.position.z + dirZ * 0.9);
          _rayRes.reset();
          world.raycastClosest(_rayFrom, _rayTo, { skipBackfaces: true }, _rayRes);
          if (_rayRes.hasHit && Math.abs(_rayRes.hitNormalWorld.y) < 0.55) {
            blocked = true;
          }
        }
        if (!blocked) {
          this.mesh.position.x += dirX * step;
          this.mesh.position.z += dirZ * step;
          if (getSurfaceY) {
            const gy = getSurfaceY(this.mesh.position.x, this.mesh.position.z, this.mesh.position.y);
            this.mesh.position.y += (gy - this.mesh.position.y) * Math.min(1, dt * 10);
          }
          this.walkCycle += dt * 7.5;
          const swing = Math.sin(this.walkCycle) * 0.55;
          this.leftLeg.rotation.x = swing;
          this.rightLeg.rotation.x = -swing;
          this.leftArm.rotation.x = -swing * 0.6;
        }
      } else {
        this.leftLeg.rotation.x *= 0.8;
        this.rightLeg.rotation.x *= 0.8;
        this.leftArm.rotation.x *= 0.8;
      }

      // Hold pistol aimed at player + recoil kick
      if (this.recoilTimer > 0) this.recoilTimer = Math.max(0, this.recoilTimer - dt);
      this.rightArm.rotation.x = -Math.PI / 2 - (this.recoilTimer / 0.14) * 0.24;

      // Fire periodically when in line of sight
      this.fireCooldown -= dt;
      if (this.fireCooldown <= 0 && distCopToTarget < 24) {
        this.fireCooldown = 0.95 + Math.random() * 0.35;
        this.recoilTimer = 0.14;
        this.mesh.updateMatrixWorld(true);
        this.muzzlePoint.getWorldPosition(_muzzleWorld);
        onShoot?.(_muzzleWorld.clone(), targetPos);
      }
      return true;
    }

    if (this.state === 'returning') {
      this.returnTimer += dt;
      const door = this.getDoorWorldPosition(-1);
      const dx = door.x - this.mesh.position.x;
      const dz = door.z - this.mesh.position.z;
      const distToDoor = Math.hypot(dx, dz);

      if (distToDoor < 2.4 || this.returnTimer > 3.2) {
        this.enterCar();
        return false;
      }

      const dirX = dx / Math.max(0.01, distToDoor);
      const dirZ = dz / Math.max(0.01, distToDoor);
      const step = Math.min(5.2 * dt, distToDoor);
      this.mesh.position.x += dirX * step;
      this.mesh.position.z += dirZ * step;
      if (getSurfaceY) {
        const gy = getSurfaceY(this.mesh.position.x, this.mesh.position.z, this.mesh.position.y);
        this.mesh.position.y += (gy - this.mesh.position.y) * Math.min(1, dt * 10);
      }
      this.mesh.rotation.y = Math.atan2(dirX, dirZ);

      this.walkCycle += dt * 11.0;
      const swing = Math.sin(this.walkCycle) * 0.7;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.7;
      this.rightArm.rotation.x = swing * 0.7;
      return true;
    }

    return false;
  }
}
