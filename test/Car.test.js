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

test('applyPhysics writes velocity pre-step without moving the mesh; syncVisuals uses interpolated transform', () => {
  const car = createCar();
  const world = car.world;

  car.applyPhysics(1 / 60, {
    forward: true,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  });

  // Velocity is written immediately (pre-step), mesh is not synced yet.
  assert.ok(car.body.velocity.z < 0, `expected forward velocity, got ${car.body.velocity.z}`);
  assert.equal(car.mesh.position.z, 0);

  // Simulate a mid-substep render: interpolation differs from the body.
  world.step(1 / 60, 1 / 60, 2);
  car.body.interpolatedPosition.set(3, 4, 5);
  car.syncVisuals(1 / 60);

  assert.equal(car.mesh.position.x, 3);
  assert.equal(car.mesh.position.y, 4);
  assert.equal(car.mesh.position.z, 5);
});

test('parked car body sleeps when stationary and wakes on drive input', () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -20, 0) });
  world.allowSleep = true;
  const ground = new CANNON.Body({ mass: 0 });
  ground.addShape(new CANNON.Plane());
  ground.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
  world.addBody(ground);
  const car = new Car(scene, world, new CANNON.Material(), {
    color: '#334455',
    position: new THREE.Vector3(0, 0.65, 0),
  });

  assert.equal(car.body.allowSleep, true);

  for (let i = 0; i < 240; i++) {
    car.update(1 / 60, null);
    world.step(1 / 60);
  }
  assert.equal(car.body.sleepState, CANNON.Body.SLEEPING);

  car.applyPhysics(1 / 60, {
    forward: true,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  });
  assert.notEqual(car.body.sleepState, CANNON.Body.SLEEPING);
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
  enemyTank.takeDamage(600, null, { armorPiercing: true });
  assert.equal(enemyTank.exploded, true);
  assert.equal(enemyTank.health, 0);
});

test('PANZERKAMPFWAGEN MASCHINENGEWEHR has 14.5mm bulletproof armor, MG turret, and 58 km/h cap', () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
  const mgTank = new Car(scene, world, new CANNON.Material(), {
    color: '#5a5e52',
    position: new THREE.Vector3(),
    name: 'PANZERKAMPFWAGEN MASCHINENGEWEHR',
  });

  assert.equal(mgTank.isTank, true);
  assert.equal(mgTank.isMgTank, true);
  assert.equal(mgTank.isBulletproof, true);
  assert.equal(mgTank.health, 520);

  // Small-arms bullets bounce off 14.5mm armor with 0 damage
  mgTank.takeDamage(40);
  assert.equal(mgTank.health, 520);
  assert.equal(mgTank.exploded, false);

  // Top speed is strictly capped at 58 km/h (16.111 m/s)
  const max58Ms = 58 / 3.6;
  mgTank.body.velocity.set(0, 0, -25);
  mgTank.update(1 / 60, {
    forward: true,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  });
  assert.ok(mgTank.speed <= max58Ms + 0.01);

  // 47mm armor-piercing shell still penetrates and destroys it
  mgTank.takeDamage(600, null, { armorPiercing: true });
  assert.equal(mgTank.exploded, true);
  assert.equal(mgTank.health, 0);
});

test('new real-world vehicle classes (DODGE CHARGER R/T, FORD F-150 RAPTOR, PIERCE ARROW FIRETRUCK, LENCO BEARCAT SWAT) instantiate with class armor and speed caps', () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
  const mat = new CANNON.Material();

  const charger = new Car(scene, world, mat, { color: '#1b1d24', position: new THREE.Vector3(), name: 'DODGE CHARGER R/T' });
  const raptor = new Car(scene, world, mat, { color: '#9c4c26', position: new THREE.Vector3(), name: 'FORD F-150 RAPTOR' });
  const firetruck = new Car(scene, world, mat, { color: '#c81d1d', position: new THREE.Vector3(), name: 'PIERCE ARROW FIRETRUCK' });
  const swat = new Car(scene, world, mat, { color: '#1a222d', position: new THREE.Vector3(), name: 'LENCO BEARCAT SWAT' });

  assert.equal(charger.health, 100);
  assert.equal(raptor.health, 145);
  assert.equal(firetruck.health, 220);
  assert.equal(swat.health, 180);
  assert.equal(swat.isBulletproof, true);

  // Small arms deal reduced (30%) damage to nerfed SWAT BearCat armor
  swat.takeDamage(35);
  assert.equal(swat.health, 169);
  // Armor-piercing hit damages it normally
  swat.takeDamage(100, null, { armorPiercing: true });
  assert.equal(swat.health, 69);
});

test('LAMBORGHINI URUS and FERRARI 430 instantiate with 178 km/h supercar tuning', () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
  const mat = new CANNON.Material();

  const urus = new Car(scene, world, mat, { color: '#d4b817', position: new THREE.Vector3(), name: 'LAMBORGHINI URUS' });
  const ferrari = new Car(scene, world, mat, { color: '#d41717', position: new THREE.Vector3(5, 0, 0), name: 'FERRARI 430' });

  assert.ok(urus.maxForwardSpeed > 177 / 3.6 && urus.maxForwardSpeed < 179 / 3.6);
  assert.ok(ferrari.maxForwardSpeed > 177 / 3.6 && ferrari.maxForwardSpeed < 179 / 3.6);
});
