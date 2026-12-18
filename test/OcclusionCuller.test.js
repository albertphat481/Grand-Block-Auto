import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { OcclusionCuller, rayIntersectsAABB } from '../src/world/OcclusionCuller.js';

const camera = new THREE.PerspectiveCamera();
camera.position.set(0, 0, 0);

function hiddenBehindWall() {
  const culler = new OcclusionCuller({
    cellSize: 8,
    updateInterval: 0,
    hideDelay: 0,
    minDistance: 0,
  });
  culler.setOccluders([
    new THREE.Box3(new THREE.Vector3(-5, -1, 5), new THREE.Vector3(5, 20, 15)),
  ]);
  const object = new THREE.Object3D();
  object.position.set(0, 0, 30);
  const localBox = new THREE.Box3(
    new THREE.Vector3(-1, -1, 29),
    new THREE.Vector3(1, 1, 31)
  );
  culler.addEntry(object, localBox);
  culler.update(camera, 0.1);
  return { culler, object };
}

test('rayIntersectsAABB handles hits, misses and parallel rays', () => {
  const origin = new THREE.Vector3(0, 0, 0);
  const dir = new THREE.Vector3(0, 0, 1);
  const min = new THREE.Vector3(-1, -1, 5);
  const max = new THREE.Vector3(1, 1, 10);

  assert.equal(rayIntersectsAABB(origin, dir, min, max, 20), true);
  assert.equal(rayIntersectsAABB(origin, dir, min, max, 4), false);
  assert.equal(
    rayIntersectsAABB(origin, new THREE.Vector3(1, 0, 0), min, max, 20),
    false
  );
  assert.equal(
    rayIntersectsAABB(
      new THREE.Vector3(0, 20, 0),
      new THREE.Vector3(0, 0, 1),
      min,
      max,
      20
    ),
    false
  );
  assert.equal(
    rayIntersectsAABB(
      new THREE.Vector3(0, 0, 20),
      new THREE.Vector3(0, 0, -1),
      min,
      max,
      20
    ),
    true
  );
});

test('occlusion culler hides an object fully behind a wall', () => {
  const { object } = hiddenBehindWall();
  assert.equal(object.visible, false);
});

test('occlusion culler keeps an object visible when nothing occludes it', () => {
  const culler = new OcclusionCuller({
    cellSize: 8,
    updateInterval: 0,
    hideDelay: 0,
    minDistance: 0,
  });
  culler.setOccluders([
    new THREE.Box3(new THREE.Vector3(20, -1, 5), new THREE.Vector3(30, 20, 15)),
  ]);
  const object = new THREE.Object3D();
  object.position.set(0, 0, 30);
  culler.addEntry(
    object,
    new THREE.Box3(new THREE.Vector3(-1, -1, 29), new THREE.Vector3(1, 1, 31))
  );
  culler.update(camera, 0.1);
  assert.equal(object.visible, true);
});

test('occlusion culler does not hide close objects', () => {
  const culler = new OcclusionCuller({
    cellSize: 8,
    updateInterval: 0,
    hideDelay: 0,
    minDistance: 12,
  });
  culler.setOccluders([
    new THREE.Box3(new THREE.Vector3(-5, -1, 1), new THREE.Vector3(5, 20, 4)),
  ]);
  const object = new THREE.Object3D();
  object.position.set(0, 0, 5);
  culler.addEntry(
    object,
    new THREE.Box3(new THREE.Vector3(-1, -1, 4), new THREE.Vector3(1, 1, 6))
  );
  culler.update(camera, 0.1);
  assert.equal(object.visible, true);
});

test('occlusion culler uses hide hysteresis and shows immediately when visible', () => {
  const culler = new OcclusionCuller({
    cellSize: 8,
    updateInterval: 0,
    hideDelay: 0.25,
    showDelay: 0,
    minDistance: 0,
  });
  culler.setOccluders([
    new THREE.Box3(new THREE.Vector3(-5, -1, 5), new THREE.Vector3(5, 20, 15)),
  ]);
  const object = new THREE.Object3D();
  object.position.set(0, 0, 30);
  culler.addEntry(
    object,
    new THREE.Box3(new THREE.Vector3(-1, -1, 29), new THREE.Vector3(1, 1, 31))
  );

  culler.update(camera, 0.1);
  assert.equal(object.visible, true, 'should stay visible for the hide delay');
  culler.update(camera, 0.1);
  assert.equal(object.visible, true, 'should stay visible for the hide delay');
  culler.update(camera, 0.1);
  assert.equal(object.visible, false, 'should hide after the hide delay');

  culler.setOccluders([]);
  culler.update(camera, 0.1);
  assert.equal(object.visible, true, 'should reappear immediately');
});

test('occlusion culler never culls the active vehicle', () => {
  const culler = new OcclusionCuller({
    cellSize: 8,
    updateInterval: 0,
    hideDelay: 0,
    minDistance: 0,
  });
  culler.setOccluders([
    new THREE.Box3(new THREE.Vector3(-50, -50, -50), new THREE.Vector3(50, 50, 50)),
  ]);
  const active = new THREE.Object3D();
  active.position.set(0, 0, 30);
  const other = new THREE.Object3D();
  other.position.set(0, 0, 30);

  culler.addEntry(active, new THREE.Box3(new THREE.Vector3(-1, -1, 29), new THREE.Vector3(1, 1, 31)));
  culler.addEntry(other, new THREE.Box3(new THREE.Vector3(-1, -1, 29), new THREE.Vector3(1, 1, 31)));
  culler.setActiveVehicle({ mesh: active });
  culler.update(camera, 0.1);

  assert.equal(active.visible, true);
  assert.equal(other.visible, false);
});

test('removing an entry forces the object visible again', () => {
  const { culler, object } = hiddenBehindWall();
  assert.equal(object.visible, false);
  culler.removeEntry(object);
  assert.equal(object.visible, true);
});

test('pausing reveals entries and resuming re-culls them', () => {
  const { culler, object } = hiddenBehindWall();
  assert.equal(object.visible, false);

  culler.setPaused(true);
  assert.equal(object.visible, true, 'pause should reveal entries');
  culler.update(camera, 0.1);
  assert.equal(object.visible, true, 'paused culler must not re-cull');

  culler.setPaused(false);
  culler.update(camera, 0.1);
  assert.equal(object.visible, false, 'resume should re-cull immediately');
});

test('setChunks swaps chunk entries and culls the new chunks', () => {
  const culler = new OcclusionCuller({
    cellSize: 8,
    updateInterval: 0,
    hideDelay: 0,
    minDistance: 0,
  });
  culler.setOccluders([
    new THREE.Box3(new THREE.Vector3(-50, -50, -50), new THREE.Vector3(50, 50, 50)),
  ]);
  const box = new THREE.Box3(new THREE.Vector3(-1, -1, 29), new THREE.Vector3(1, 1, 31));

  const oldChunk = new THREE.Object3D();
  oldChunk.position.set(0, 0, 30);
  culler.setChunks([{ object: oldChunk, localBox: box }]);
  culler.update(camera, 0.1);
  assert.equal(oldChunk.visible, false);

  const newChunk = new THREE.Object3D();
  newChunk.position.set(0, 0, 30);
  culler.setChunks([{ object: newChunk, localBox: box }]);
  assert.equal(oldChunk.visible, true, 'removed chunk should be unhidden');
  culler.update(camera, 0.1);
  assert.equal(newChunk.visible, false, 'new chunk should be culled');
});