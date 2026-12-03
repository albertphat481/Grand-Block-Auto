import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Car } from './Car.js';

const WAYPOINT_REACH_DIST = 3.2;
const LOOKAHEAD_DIST = 7.2;
const AI_CRUISE_SPEED = 9.5;
const _aiFwd = new CANNON.Vec3();
const _aiRight = new CANNON.Vec3();
const _aiFrom = new CANNON.Vec3();
const _aiTo = new CANNON.Vec3();
const _aiRayResult = new CANNON.RaycastResult();
const _aiLateralOffsets = [-0.75, 0, 0.75];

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
  }

  checkObstacleAhead() {
    const pos = this.car.body.position;
    const quat = this.car.body.quaternion;

    _aiFwd.set(0, 0, -1);
    _aiRight.set(1, 0, 0);
    quat.vmult(_aiFwd, _aiFwd);
    quat.vmult(_aiRight, _aiRight);

    for (let i = 0; i < _aiLateralOffsets.length; i++) {
      const offset = _aiLateralOffsets[i];
      _aiFrom.set(
        pos.x + _aiFwd.x * 2.25 + _aiRight.x * offset,
        pos.y + 0.15,
        pos.z + _aiFwd.z * 2.25 + _aiRight.z * offset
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
        Math.abs(_aiRayResult.hitNormalWorld.y) < 0.5 &&
        _aiRayResult.hitPointWorld.y > pos.y - 0.15
      ) {
        return true;
      }
    }

    return false;
  }

  update(dt) {
    const pos = this.car.body.position;
    let target = this.waypoints[this.targetIndex];
    let dx = target.x - pos.x;
    let dz = target.y - pos.z;
    let dist = Math.hypot(dx, dz);

    if (dist < WAYPOINT_REACH_DIST) {
      this.targetIndex = (this.targetIndex + 1) % this.waypoints.length;
      target = this.waypoints[this.targetIndex];
      dx = target.x - pos.x;
      dz = target.y - pos.z;
      dist = Math.hypot(dx, dz);
    }

    // Compute desired steering toward current waypoint
    _aiFwd.set(0, 0, -1);
    this.car.body.quaternion.vmult(_aiFwd, _aiFwd);
    const currentYaw = Math.atan2(-_aiFwd.x, -_aiFwd.z);
    const desiredYaw = Math.atan2(-dx, -dz);

    let angleDiff = desiredYaw - currentYaw;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    this.rayCheckTimer -= dt;
    if (this.rayCheckTimer <= 0) {
      this.rayCheckTimer = 0.06;
      this.isBlocked = this.checkObstacleAhead();
    }
    const cornerFactor = THREE.MathUtils.clamp(
      1 - (Math.abs(angleDiff) / (Math.PI / 2)) * 0.55,
      0.35,
      1
    );
    const targetSpeed = AI_CRUISE_SPEED * cornerFactor;

    const input = {
      forward: !this.isBlocked && this.car.speed < targetSpeed,
      backward: this.isBlocked && this.car.speed > 0.6,
      left: angleDiff > 0.08,
      right: angleDiff < -0.08,
      handbrake: this.isBlocked && this.car.speed <= 0.6,
    };

    this.car.update(dt, input);
  }
}
