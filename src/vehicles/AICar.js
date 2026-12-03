import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Car } from './Car.js';

const WAYPOINT_REACH_DIST = 3.2;
const LOOKAHEAD_DIST = 7.2;
const AI_CRUISE_SPEED = 9.5;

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
  }

  checkObstacleAhead() {
    const pos = this.car.body.position;
    const quat = this.car.body.quaternion;

    const forward = new CANNON.Vec3(0, 0, -1);
    const right = new CANNON.Vec3(1, 0, 0);
    quat.vmult(forward, forward);
    quat.vmult(right, right);

    const lateralOffsets = [-0.75, 0, 0.75];
    const rayResult = new CANNON.RaycastResult();

    for (const offset of lateralOffsets) {
      const from = new CANNON.Vec3(
        pos.x + forward.x * 2.25 + right.x * offset,
        pos.y + 0.15,
        pos.z + forward.z * 2.25 + right.z * offset
      );
      const to = new CANNON.Vec3(
        from.x + forward.x * LOOKAHEAD_DIST,
        from.y,
        from.z + forward.z * LOOKAHEAD_DIST
      );

      rayResult.reset();
      this.world.raycastClosest(from, to, { skipBackfaces: true }, rayResult);

      if (
        rayResult.hasHit &&
        rayResult.body !== this.car.body &&
        Math.abs(rayResult.hitNormalWorld.y) < 0.5 &&
        rayResult.hitPointWorld.y > pos.y - 0.15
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
    const forward = new CANNON.Vec3(0, 0, -1);
    this.car.body.quaternion.vmult(forward, forward);
    const currentYaw = Math.atan2(-forward.x, -forward.z);
    const desiredYaw = Math.atan2(-dx, -dz);

    let angleDiff = desiredYaw - currentYaw;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    this.isBlocked = this.checkObstacleAhead();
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
