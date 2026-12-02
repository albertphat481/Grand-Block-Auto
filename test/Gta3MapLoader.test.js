import assert from 'node:assert/strict';
import test from 'node:test';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { Gta3MapLoader } from '../src/world/Gta3MapLoader.js';

test('does not replace the active map region when the player is over open water', () => {
  const scene = { add() {} };
  const loader = new Gta3MapLoader(scene, {}, {});
  loader.allInstances = [
    { modelName: 'road_segment', worldX: 0, worldZ: 0, pos: [0, 0, 0] },
  ];
  loader._buildGroundIndex();
  loader.streamCenter = { x: 0, z: 0 };

  loader.updateStreaming(300, 300);

  assert.deepEqual(loader.streamCenter, { x: 0, z: 0 });
  assert.equal(loader.loadingRegion, false);
  assert.equal(loader.pendingStream, null);
});

test('rejects an initial map region without nearby playable ground', async () => {
  const scene = { add() {} };
  const loader = new Gta3MapLoader(scene, {}, {});
  loader.allInstances = [
    { modelName: 'road_segment', worldX: 0, worldZ: 0, pos: [0, 0, 0] },
  ];
  loader._buildGroundIndex();

  await assert.rejects(
    loader._loadRegion(300, 300),
    /No drivable map surface was found/
  );
});

test('uses actual land triangles instead of a rectangular land collision box', async () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -20, 0),
  });
  const loader = new Gta3MapLoader(scene, world, new CANNON.Material());
  loader.worldRoot.position.z = 20;
  loader.worldRoot.updateMatrixWorld(true);
  loader.allInstances = [
    {
      modelName: 'land_tile',
      worldX: 0,
      worldZ: 20,
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
  ];
  loader.modelDb.set('land_tile', {
    modelName: 'land_tile',
    txdName: 'generic',
  });
  loader._buildGroundIndex();
  loader.assets.getDff = async () => ({});
  loader.assets.getTxd = async () => ({});
  loader.assets.buildModel = async () =>
    new THREE.Mesh(
      new THREE.BoxGeometry(20, 20, 0.5),
      new THREE.MeshBasicMaterial()
    );

  await loader._loadRegion(0, 20);
  assert.ok(
    loader.mapBodies.some((body) =>
      body.shapes.some((shape) => shape instanceof CANNON.Trimesh)
    )
  );
  assert.equal(
    loader.mapBodies.some((body) =>
      body.shapes.some((shape) => shape instanceof CANNON.Box)
    ),
    false
  );

  const onLand = new CANNON.Body({ mass: 1 });
  onLand.addShape(new CANNON.Sphere(0.3));
  onLand.position.set(8, 2, 20);
  world.addBody(onLand);

  const beyondLand = new CANNON.Body({ mass: 1 });
  beyondLand.addShape(new CANNON.Sphere(0.3));
  beyondLand.position.set(20, 2, 20);
  world.addBody(beyondLand);

  for (let i = 0; i < 90; i++) world.step(1 / 60);

  assert.ok(onLand.position.y > 0.3, 'sphere over the land mesh should be supported');
  assert.ok(beyondLand.position.y < -2, 'sphere outside the land mesh should fall');
});
