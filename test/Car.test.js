import assert from 'node:assert/strict';
import test from 'node:test';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { Car, MAX_VEHICLE_SPEED } from '../src/vehicles/Car.js';
import { parseIpl } from '../src/rw/mapParser.js';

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

test('does not take crash damage from uneven road/ground seams at high speed', () => {
  const car = createCar();
  car.speed = 35;

  // Simulate high-speed vertical road-seam contact
  car.body.dispatchEvent({
    type: 'collide',
    contact: {
      bi: car.body,
      bj: {},
      ni: new CANNON.Vec3(0, 0.95, 0.1),
      ri: new CANNON.Vec3(0, -0.35, -1.2),
      rj: new CANNON.Vec3(),
      getImpactVelocityAlongNormal: () => 22,
    },
  });
  // Simulate low tire/curb grazing contact
  car.body.dispatchEvent({
    type: 'collide',
    contact: {
      bi: car.body,
      bj: {},
      ni: new CANNON.Vec3(0.9, 0.1, 0),
      ri: new CANNON.Vec3(0.8, -0.3, -1.2),
      rj: new CANNON.Vec3(),
      getImpactVelocityAlongNormal: () => 18,
    },
  });

  assert.equal(car.health, 100);
});

test('parseIpl conjugates RenderWare IPL quaternions so asymmetric traffic lights sit on curbs', () => {
  const ipl = `inst\n1405, trafficlight1, 900.834, -456.543, 17.2018, 1, 1, 1, 0, 0, 0.707107, 0.707107\nend`;
  const [inst] = parseIpl(ipl);
  assert.deepEqual(inst.quat, [-0, -0, -0.707107, 0.707107]);
});

test('PANZER 47MM tank spawns with heavy armor and 47mm 600-dmg hit one-shots cars and other tanks', () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
  const tank = new Car(scene, world, new CANNON.Material(), {
    color: '#474f48',
    position: new THREE.Vector3(),
    name: 'PANZER 47MM',
  });
  const enemyTank = new Car(scene, world, new CANNON.Material(), {
    color: '#52584a',
    position: new THREE.Vector3(0, 0, -10),
    name: 'PANZER 47MM',
  });
  assert.equal(tank.isTank, true);
  assert.equal(tank.health, 450);
  enemyTank.takeDamage(600);
  assert.equal(enemyTank.exploded, true);
  assert.equal(enemyTank.health, 0);
});
