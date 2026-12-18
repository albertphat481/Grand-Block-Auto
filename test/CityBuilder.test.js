import assert from 'node:assert/strict';
import test from 'node:test';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { CityBuilder } from '../src/world/CityBuilder.js';

function makeBody(halfExtents, position) {
  const body = new CANNON.Body({ mass: 0 });
  body.addShape(new CANNON.Box(new CANNON.Vec3(...halfExtents)));
  body.position.set(...position);
  return body;
}

test('CityBuilder occluders include buildings but skip the ground slab', () => {
  const city = new CityBuilder(new THREE.Scene(), {}, new CANNON.Material());

  // The procedural ground is huge and must not be treated as a building.
  city.buildingBodies.push(makeBody([500, 1, 500], [0, -1, 0]));
  city.buildingBodies.push(makeBody([5, 5, 5], [0, 5, 0]));
  city.buildingBodies.push(makeBody([0.7, 3.4, 0.7], [20, 3.4, 20]));

  const boxes = city.getOccluders();
  assert.equal(boxes.length, 2, 'ground slab should be skipped');

  const building = boxes.find((box) => box.containsPoint(new THREE.Vector3(0, 5, 0)));
  assert.ok(building, 'expected the 10m tall building occluder');
  assert.ok(building.containsPoint(new THREE.Vector3(0, 9.9, 0)));
  assert.ok(!building.containsPoint(new THREE.Vector3(0, 10.1, 0)));

  const pillar = boxes.find((box) => box.containsPoint(new THREE.Vector3(20, 3, 20)));
  assert.ok(pillar, 'expected the train pillar occluder');
});

test('hideFallbackCity invalidates occluders and disposes fallback geometry', () => {
  const city = new CityBuilder(new THREE.Scene(), new CANNON.World(), new CANNON.Material());
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  let disposed = false;
  const originalDispose = geometry.dispose.bind(geometry);
  geometry.dispose = () => {
    disposed = true;
    originalDispose();
  };
  city.visualGroup.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));
  const version = city.occluderVersion;

  city.hideFallbackCity();

  assert.equal(city.occluderVersion, version + 1);
  assert.equal(city.visualGroup.parent, null);
  assert.equal(disposed, true);
});