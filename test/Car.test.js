import assert from 'node:assert/strict';
import test from 'node:test';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { Car, MAX_VEHICLE_SPEED } from '../src/vehicles/Car.js';

function createCar() {
  const scene = new THREE.Scene();
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
  return new Car(scene, world, new CANNON.Material(), {
    color: '#334455',
    position: new THREE.Vector3(),
  });
}

test('caps forward acceleration at 160 km/h', () => {
  const car = createCar();
  car.body.velocity.set(0, 0, -(MAX_VEHICLE_SPEED - 0.1));

  car.update(1 / 60, {
    forward: true,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  });

  assert.ok(car.speed <= MAX_VEHICLE_SPEED);
  assert.ok(car.speed > MAX_VEHICLE_SPEED - 0.01);
});

test('caps collision-driven sideways speed at 160 km/h', () => {
  const car = createCar();
  car.body.velocity.set(80, 0, 0);

  car.update(1 / 60, null);

  assert.ok(car.speed <= MAX_VEHICLE_SPEED);
});
