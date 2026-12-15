import assert from 'node:assert/strict';
import test from 'node:test';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { raySphereT, shotRaycast } from '../src/world/shotRaycast.js';

function worldWithWall() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
  const wall = new CANNON.Body({ mass: 0 });
  wall.addShape(new CANNON.Box(new CANNON.Vec3(5, 5, 0.5)));
  wall.position.set(0, 0, -10);
  world.addBody(wall);
  return { world, wall };
}

test('raySphereT finds entry distance and misses cleanly', () => {
  const origin = new THREE.Vector3(0, 0, 0);
  const dir = new THREE.Vector3(0, 0, -1);
  assert.equal(raySphereT(origin, dir, { x: 0, y: 0, z: -5 }, 1), 4);
  assert.equal(raySphereT(origin, dir, { x: 5, y: 0, z: -5 }, 1), null);
});

test('shotRaycast prefers a nearer character sphere over the wall behind', () => {
  const { world } = worldWithWall();
  const origin = new THREE.Vector3(0, 0, 0);
  const dir = new THREE.Vector3(0, 0, -1);
  const npc = { name: 'npc-ref' };
  const hit = shotRaycast(world, origin, dir, 60, {
    characters: [{ center: { x: 0, y: 0, z: -5 }, radius: 0.6, ref: npc }],
  });
  assert.equal(hit.type, 'character');
  assert.equal(hit.ref, npc);
  assert.ok(Math.abs(hit.point.z - -4.4) < 0.01);
});

test('shotRaycast hits the physics wall when no character is nearer', () => {
  const { world, wall } = worldWithWall();
  const origin = new THREE.Vector3(0, 0, 0);
  const dir = new THREE.Vector3(0, 0, -1);
  const hit = shotRaycast(world, origin, dir, 60, { characters: [] });
  assert.equal(hit.type, 'body');
  assert.equal(hit.body, wall);
  assert.ok(Math.abs(hit.point.z - -9.5) < 0.05);
});

test('shotRaycast returns null beyond range', () => {
  const { world } = worldWithWall();
  const origin = new THREE.Vector3(0, 0, 0);
  const dir = new THREE.Vector3(0, 0, -1);
  assert.equal(shotRaycast(world, origin, dir, 5, { characters: [] }), null);
});
