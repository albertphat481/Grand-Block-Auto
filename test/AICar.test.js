import assert from 'node:assert/strict';
import test from 'node:test';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { AICar, createRoadLoop } from '../src/vehicles/AICar.js';

function createAiCar() {
  const scene = new THREE.Scene();
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
  const waypoints = createRoadLoop(-20, 20, -20, 20);
  const ai = new AICar(scene, world, new CANNON.Material(), {
    color: '#445566',
    waypoints,
    startIndex: 0,
  });
  return { ai, world };
}

test('computeDriveInput returns a steering input without applying it to the car', () => {
  const { ai } = createAiCar();
  const input = ai.computeDriveInput(10, 10, 1 / 60);
  assert.equal(typeof input.forward, 'boolean');
  assert.equal(typeof input.left, 'boolean');
  // Not applied yet: the split lets main.js apply it pre-step.
  assert.equal(ai.car.body.velocity.x, 0);
  assert.equal(ai.car.body.velocity.z, 0);
  assert.equal(ai.car.speed, 0);
});

test('computeUpdateInput returns patrol input without applying it', () => {
  const { ai } = createAiCar();
  const input = ai.computeUpdateInput(1 / 60);
  assert.equal(typeof input.forward, 'boolean');
  assert.equal(ai.car.body.velocity.x, 0);
  assert.equal(ai.car.body.velocity.z, 0);
});

test('legacy driveToward still applies the computed input', () => {
  const { ai } = createAiCar();
  ai.driveToward(10, 10, 1 / 60);
  assert.ok(
    Math.abs(ai.car.body.velocity.x) > 0 || Math.abs(ai.car.body.velocity.z) > 0,
    'car velocity should be written by the legacy combined call'
  );
});
