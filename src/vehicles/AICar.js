import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Car } from './Car.js';

const WAYPOINT_REACH_DIST = 3.6;
const LOOKAHEAD_DIST = 11.5;
const _aiFwd = new CANNON.Vec3();
const _aiRight = new CANNON.Vec3();
const _aiFrom = new CANNON.Vec3();
const _aiTo = new CANNON.Vec3();
const _aiRayResult = new CANNON.RaycastResult();
const _aiLateralOffsets = [-1.15, 0, 1.15];

/**
 * Generates a clockwise right-hand-lane rectangular patrol loop
 * given road center coordinates [xMin, xMax, zMin, zMax].
 */
export function createRoadLoop(xMin, xMax, zMin, zMax, laneOffset = 3.0) {
  return [
    new THREE.Vector2(xMax - laneOffset, zMin + laneOffset),
    new THREE.Vector2(xMax - laneOffset, zMax - laneOffset),
    new THREE.Vector2(xMin + laneOffset, zMax - laneOffset),
    new THREE.Vector2(xMin + laneOffset, zMin + laneOffset),
  ];
}

export class AICar {
  /**
   * @param {THREE.Scene} scene
   * @param {CANNON.World} world
   * @param {CANNON.Material} carMaterial
   * @param {object} options
   * @param {string} options.color
   * @param {THREE.Vector2[]} options.waypoints
   * @param {number} [options.startIndex=0]
   */
  constructor(scene, world, carMaterial, { color, waypoints, startIndex = 0, name = 'SEDAN' }) {
    this.world = world;
    this.waypoints = waypoints;
    this.targetIndex = (startIndex + 1) % waypoints.length;

    const startPt = waypoints[startIndex % waypoints.length];
    const nextPt = waypoints[this.targetIndex];
    const dx = nextPt.x - startPt.x;
    const dz = nextPt.y - startPt.y;
    // Car forward is -Z, so yaw = atan2(-dx, -dz)
    const initialYaw = Math.atan2(-dx, -dz);

    this.car = new Car(scene, world, carMaterial, {
      color,
      position: new THREE.Vector3(startPt.x, 0.65, startPt.y),
      yaw: initialYaw,
      name,
    });

    this.isBlocked = false;
    this.rayCheckTimer = Math.random() * 0.05;
    this.cruiseSpeed = 10.2 + Math.random() * 5.2;
    this.laneJitter = (Math.random() - 0.5) * 0.65;
    this.sensorDistances = [LOOKAHEAD_DIST, LOOKAHEAD_DIST, LOOKAHEAD_DIST];
    this.avoidSide = 0;
    this.avoidClearTimer = 0;
    this.stuckTimer = 0;
    this.reverseTimer = 0;
  }

  scanObstacles() {
    const pos = this.car.body.position;
    const quat = this.car.body.quaternion;

    _aiFwd.set(0, 0, -1);
    _aiRight.set(1, 0, 0);
    quat.vmult(_aiFwd, _aiFwd);
    quat.vmult(_aiRight, _aiRight);

    for (let i = 0; i < _aiLateralOffsets.length; i++) {
      const offset = _aiLateralOffsets[i];
      _aiFrom.set(
        pos.x + _aiFwd.x * 2.1 + _aiRight.x * offset,
        pos.y + 0.48,
        pos.z + _aiFwd.z * 2.1 + _aiRight.z * offset
      );
      _aiTo.set(
        _aiFrom.x + _aiFwd.x * LOOKAHEAD_DIST,
        _aiFrom.y,
        _aiFrom.z + _aiFwd.z * LOOKAHEAD_DIST
      );

      _aiRayResult.reset();
      this.world.raycastClosest(_aiFrom, _aiTo, { skipBackfaces: true }, _aiRayResult);

      if (
        _aiRayResult.hasHit &&
        _aiRayResult.body !== this.car.body &&
        Math.abs(_aiRayResult.hitNormalWorld.y) < 0.62 &&
        _aiRayResult.hitPointWorld.y > pos.y - 0.25
      ) {
        this.sensorDistances[i] = Math.max(0, _aiRayResult.distance - 2.1);
      } else {
        this.sensorDistances[i] = LOOKAHEAD_DIST;
      }
    }

    const centerDistance = this.sensorDistances[1];
    this.isBlocked = centerDistance < 5.0;
    return this.sensorDistances;
  }

  checkObstacleAhead() {
    this.scanObstacles();
    return this.isBlocked;
  }

  /**
   * Computes the steering input for a target WITHOUT applying it, so the
   * caller can apply it before world.step() (see Car.applyPhysics).
   */
  computeDriveInput(targetX, targetZ, dt, requestedSpeed = this.cruiseSpeed) {
    const pos = this.car.body.position;
    let dx = targetX - pos.x;
    let dz = targetZ - pos.z;
    let dist = Math.hypot(dx, dz);

    this.rayCheckTimer -= dt;
    if (this.rayCheckTimer <= 0) {
      this.rayCheckTimer = 0.12;
      this.scanObstacles();
    }

    const [leftDistance, frontDistance, rightDistance] = this.sensorDistances;
    if (frontDistance < 8.5) {
      if (!this.avoidSide) {
        const leftOpen = leftDistance > frontDistance + 1.4;
        const rightOpen = rightDistance > frontDistance + 1.4;
        if (leftOpen || rightOpen) {
          this.avoidSide = leftOpen && rightOpen
            ? (leftDistance > rightDistance ? -1 : 1)
            : leftOpen ? -1 : 1;
        }
      }
      this.avoidClearTimer = 0.55;
    } else if (this.avoidClearTimer > 0) {
      this.avoidClearTimer = Math.max(0, this.avoidClearTimer - dt);
      if (this.avoidClearTimer === 0) this.avoidSide = 0;
    }

    if (this.avoidSide) {
      _aiRight.set(1, 0, 0);
      this.car.body.quaternion.vmult(_aiRight, _aiRight);
      const blend = THREE.MathUtils.clamp((8.5 - frontDistance) / 4.5, 0, 1);
      dx += _aiRight.x * this.avoidSide * 2.4 * blend;
      dz += _aiRight.z * this.avoidSide * 2.4 * blend;
      dist = Math.hypot(dx, dz);
    }

    // Convert desired world direction to a smooth, speed-aware steering command.
    _aiFwd.set(0, 0, -1);
    this.car.body.quaternion.vmult(_aiFwd, _aiFwd);
    const currentYaw = Math.atan2(-_aiFwd.x, -_aiFwd.z);
    const desiredYaw = Math.atan2(-dx, -dz);

    let angleDiff = desiredYaw - currentYaw;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    const cornerFactor = THREE.MathUtils.clamp(1 - Math.abs(angleDiff) * 0.5, 0.32, 1);
    let targetSpeed = requestedSpeed * cornerFactor;
    if (frontDistance < 10) {
      targetSpeed = Math.min(targetSpeed, THREE.MathUtils.clamp((frontDistance - 2.2) * 1.65, 0, requestedSpeed));
    }

    this.reverseTimer = Math.max(0, this.reverseTimer - dt);
    if (this.car.speed < 0.55 && dist > 5 && frontDistance < 5.5) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 2.0 && this.reverseTimer <= 0) {
        this.reverseTimer = 0.85;
        if (!this.avoidSide) this.avoidSide = Math.random() < 0.5 ? -1 : 1;
        this.stuckTimer = 0;
      }
    } else if (this.car.speed > 1.2 || frontDistance > 7) {
      this.stuckTimer = 0;
    }

    const reversing = this.reverseTimer > 0;
    const brake = reversing || this.car.speed > targetSpeed + 1.3;
    const deadzone = Math.abs(angleDiff) > 0.055;

    const input = {
      forward: !brake && this.car.speed < targetSpeed,
      backward: brake,
      left: deadzone && angleDiff > 0,
      right: deadzone && angleDiff < 0,
      handbrake: reversing,
    };

    return input;
  }

  /** Legacy combined call: compute + apply in one step. */
  driveToward(targetX, targetZ, dt, requestedSpeed = this.cruiseSpeed) {
    this.car.update(dt, this.computeDriveInput(targetX, targetZ, dt, requestedSpeed));
  }

  /** Patrol steering input without applying it (see computeDriveInput). */
  computeUpdateInput(dt) {
    if (this.car.exploded) {
      return null;
    }

    let target = this.waypoints[this.targetIndex];
    let dx = target.x - this.car.body.position.x;
    let dz = target.y - this.car.body.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < WAYPOINT_REACH_DIST) {
      this.targetIndex = (this.targetIndex + 1) % this.waypoints.length;
      target = this.waypoints[this.targetIndex];
      dx = target.x - this.car.body.position.x;
      dz = target.y - this.car.body.position.z;
    }

    const next = this.waypoints[(this.targetIndex + 1) % this.waypoints.length];
    const cornerBlend = THREE.MathUtils.clamp((13 - dist) / 13, 0, 0.28);
    const aimX = target.x * (1 - cornerBlend) + next.x * cornerBlend;
    const aimZ = target.y * (1 - cornerBlend) + next.y * cornerBlend;
    return this.computeDriveInput(aimX, aimZ, dt, this.cruiseSpeed);
  }

  /** Legacy combined patrol update: compute + apply in one step. */
  update(dt) {
    this.car.update(dt, this.computeUpdateInput(dt));
  }
}
