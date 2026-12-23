import assert from 'node:assert/strict';
import test from 'node:test';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { Gta3MapLoader, isMapOccluder } from '../src/world/Gta3MapLoader.js';

test('findRoadNear returns the nearest indexed road inside the distance band', () => {
  const loader = new Gta3MapLoader({ add() {} }, {}, {});
  const near = { modelName: 'road_a', worldX: 40, worldZ: 0, pos: [0, 0, 5] };
  const far = { modelName: 'road_b', worldX: 80, worldZ: 0, pos: [0, 0, 5] };
  const tooClose = { modelName: 'road_c', worldX: 10, worldZ: 0, pos: [0, 0, 5] };
  loader.allInstances = [far, tooClose, near];
  loader._buildGroundIndex();

  assert.equal(loader.findRoadNear(0, 0, 32, 90), near);
  assert.equal(loader.findRoadNear(0, 0, 32, 90, (i) => i === far), far);
  assert.equal(loader.findRoadNear(0, 0, 200, 300), null);
});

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

test('preserves the active map when a streamed region has no ground collision', async () => {
  const scene = new THREE.Scene();
  const world = {
    addBody() {},
    removeBody() {},
  };
  const loader = new Gta3MapLoader(scene, world, new CANNON.Material());
  const activeRoot = loader.worldRoot;
  activeRoot.add(new THREE.Object3D());
  loader.streamCenter = { x: 0, z: 20 };
  loader.allInstances = [
    {
      modelName: 'road_missing',
      worldX: 200,
      worldZ: 20,
      pos: [200, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
  ];
  loader.modelDb.set('road_missing', {
    modelName: 'road_missing',
    txdName: 'generic',
  });
  loader._buildGroundIndex();
  loader.assets.getDff = async () => null;
  loader.assets.getTxd = async () => new Map();
  loader.assets.buildModel = async () => null;

  await assert.rejects(
    loader._loadRegion(200, 20),
    /No playable ground collision/
  );
  assert.equal(loader.worldRoot, activeRoot);
  assert.deepEqual(loader.streamCenter, { x: 0, z: 20 });
  assert.ok(scene.children.includes(activeRoot));
});

test('builds map roads from the same transformed COL triangles as collision', () => {
  const loader = new Gta3MapLoader(
    new THREE.Scene(),
    {},
    new CANNON.Material()
  );
  loader.worldRoot.position.set(12, 2, 20);
  loader.allInstances = [
    {
      modelName: 'road_tile',
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
  ];
  loader.collisionModels.set('road_tile', {
    vertices: new Float32Array([
      -5, -5, 0,
      5, -5, 0,
      0, 5, 0,
    ]),
    faces: [0, 1, 2],
    boxes: [],
    spheres: [],
  });

  const roads = loader.getMinimapRoads();

  assert.equal(roads.length, 1);
  assert.ok(Math.abs(roads[0].minX - 6.4) < 1e-5);
  assert.ok(Math.abs(roads[0].maxX - 17.6) < 1e-5);
  assert.ok(Math.abs(roads[0].minZ - 14.4) < 1e-5);
  assert.ok(Math.abs(roads[0].maxZ - 25.6) < 1e-5);
});

test('occluder filter accepts buildings and rejects vehicles/props', () => {
  assert.equal(isMapOccluder('building_a'), true);
  assert.equal(isMapOccluder('warehouse1z'), true);
  assert.equal(isMapOccluder('policecar'), false);
  assert.equal(isMapOccluder('ambulance'), false);
  assert.equal(isMapOccluder('road_tile'), false);
  assert.equal(isMapOccluder('trafficlight1'), false);
  assert.equal(isMapOccluder('tree1'), false);
  assert.equal(isMapOccluder('bridge'), false);
});

test('streams per-chunk merge entries and building occluders', async () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -20, 0) });
  const loader = new Gta3MapLoader(scene, world, new CANNON.Material());
  loader.worldRoot.position.z = 20;
  loader.worldRoot.updateMatrixWorld(true);

  // GTA III models use +Z as up; the map root rotates -90° about X to Y-up.
  const templateFor = (name) => {
    const group = new THREE.Group();
    if (name === 'building_a') {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(10, 10, 20),
        new THREE.MeshBasicMaterial({ color: 0xff0000 })
      );
      mesh.position.z = 10;
      group.add(mesh);
    } else {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(20, 20, 0.5),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      mesh.position.z = -0.25;
      group.add(mesh);
    }
    return group;
  };

  loader.assets.getDff = async () => ({});
  loader.assets.getTxd = async () => new Map();
  loader.assets.buildModel = async (name) => templateFor(name);

  loader.allInstances = [
    {
      modelName: 'road_a',
      worldX: 0,
      worldZ: 20,
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
    {
      modelName: 'building_a',
      worldX: 0,
      worldZ: 0,
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
    {
      modelName: 'building_a',
      worldX: 20,
      worldZ: 0,
      pos: [20, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
  ];
  loader.modelDb.set('road_a', { modelName: 'road_a', txdName: 'generic' });
  loader.modelDb.set('building_a', { modelName: 'building_a', txdName: 'generic' });
  loader.collisionModels.set('road_a', {
    vertices: new Float32Array([
      0, 0, 0,
      20, 0, 0,
      20, 20, 0,
      0, 20, 0,
    ]),
    faces: [0, 1, 2, 0, 2, 3],
    boxes: [],
    spheres: [],
  });
  loader._buildGroundIndex();

  await loader._loadRegion(0, 20);

  assert.ok(loader.occluderVersion > 0, 'region load should bump occluder version');
  assert.ok(loader.getOccluders().length >= 1, 'building should contribute an occluder');
  const buildingOccluder = loader
    .getOccluders()
    .find((box) => box.getSize(new THREE.Vector3()).y > 10);
  assert.ok(buildingOccluder, 'expected a tall building occluder');
  assert.ok(
    buildingOccluder.containsPoint(buildingOccluder.getCenter(new THREE.Vector3())),
    'building occluder should contain its own volume'
  );
  assert.ok(loader.getChunkEntries().length >= 1, 'region should expose cullable chunks');
  for (const entry of loader.getChunkEntries()) {
    assert.ok(entry.object.isGroup);
    assert.ok(entry.localBox.isEmpty() === false);
  }
});

test('uses COL collision triangles when the render mesh is too small', async () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -20, 0),
  });
  const loader = new Gta3MapLoader(scene, world, new CANNON.Material());
  loader.worldRoot.position.z = 20;
  loader.worldRoot.updateMatrixWorld(true);
  loader.allInstances = [
    {
      modelName: 'road_tile',
      worldX: 0,
      worldZ: 20,
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
  ];
  loader.modelDb.set('road_tile', {
    modelName: 'road_tile',
    txdName: 'generic',
  });
  const collisionModel = {
    vertices: new Float32Array([
      0, 0, 0,
      20, 0, 0,
      20, 20, 0,
      0, 20, 0,
    ]),
    faces: [0, 1, 2, 0, 2, 3],
    boxes: [{ min: [30, 0, -1], max: [40, 10, 1] }],
  };
  loader.collisionModels.set('road_tile', collisionModel);
  loader._buildGroundIndex();
  loader.assets.getDff = async () => ({});
  loader.assets.getTxd = async () => new Map();
  loader.assets.buildModel = async () =>
    new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.5, 0.25),
      new THREE.MeshBasicMaterial()
    );

  await loader._loadRegion(0, 20);
  const onCollisionMesh = new CANNON.Body({ mass: 1 });
  onCollisionMesh.addShape(new CANNON.Sphere(0.3));
  onCollisionMesh.position.set(8, 2, 12);
  world.addBody(onCollisionMesh);

  const beyondCollisionMesh = new CANNON.Body({ mass: 1 });
  beyondCollisionMesh.addShape(new CANNON.Sphere(0.3));
  beyondCollisionMesh.position.set(60, 2, 12);
  world.addBody(beyondCollisionMesh);

  const onCollisionBox = new CANNON.Body({ mass: 1 });
  onCollisionBox.addShape(new CANNON.Sphere(0.3));
  onCollisionBox.position.set(40, 3, 12);
  world.addBody(onCollisionBox);

  for (let i = 0; i < 90; i++) world.step(1 / 60);

  assert.equal(collisionModel.vertices.length, 12);
  assert.ok(
    onCollisionMesh.position.y > 0.25,
    `sphere over the COL surface should be supported outside the small render mesh (y=${onCollisionMesh.position.y})`
  );
  assert.ok(
    onCollisionBox.position.y > 1.25,
    'sphere over a COL box surface should be supported'
  );
  assert.ok(
    beyondCollisionMesh.position.y < -2,
    'sphere beyond the COL surface should fall'
  );
});

test('uses the traffic light COL box instead of a road-blocking render AABB', async () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -20, 0),
  });
  const loader = new Gta3MapLoader(scene, world, new CANNON.Material());
  loader.worldRoot.position.z = 20;
  loader.allInstances = [
    {
      modelName: 'road_segment',
      worldX: 0,
      worldZ: 20,
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
    {
      modelName: 'trafficlight1',
      worldX: 3.12,
      worldZ: 17.65,
      pos: [3.12 / loader.mapScale, (20 - 17.65) / loader.mapScale, 3.44],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
  ];
  loader.modelDb.set('road_segment', {
    modelName: 'road_segment',
    txdName: 'generic',
  });
  loader.modelDb.set('trafficlight1', {
    modelName: 'trafficlight1',
    txdName: 'generic',
  });
  loader.collisionModels.set('trafficlight1', {
    vertices: new Float32Array(),
    faces: [],
    boxes: [
      {
        min: [2.78, -0.02, -3.27],
        max: [3.07, 0.31, 0.497],
      },
    ],
    spheres: [],
  });
  loader._buildGroundIndex();
  loader.assets.getDff = async () => ({});
  loader.assets.getTxd = async () => new Map();
  loader.assets.buildModel = async (modelName) =>
    new THREE.Mesh(
      modelName === 'trafficlight1'
        ? new THREE.BoxGeometry(12, 0.3, 4)
        : new THREE.BoxGeometry(20, 40, 0.2),
      new THREE.MeshBasicMaterial()
    );

  await loader._loadRegion(0, 20);
  const ground = new CANNON.Body({ mass: 0 });
  ground.addShape(new CANNON.Box(new CANNON.Vec3(50, 0.1, 50)));
  ground.position.set(0, 0, 20);
  world.addBody(ground);
  const player = new CANNON.Body({ mass: 1 });
  player.addShape(new CANNON.Box(new CANNON.Vec3(0.3, 0.9, 0.3)));
  player.position.set(0, 1, 20);
  world.addBody(player);

  for (let i = 0; i < 60; i++) {
    player.velocity.z = -6;
    world.step(1 / 60);
  }

  assert.ok(
    player.position.z < 16,
    `player should pass the overhead signal (z=${player.position.z})`
  );
  assert.ok(player.position.y > 0.8, 'road collision should keep the player grounded');
});

test('uses a box collider for flat road slabs instead of COL/render trimeshes', async () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -20, 0),
  });
  const loader = new Gta3MapLoader(scene, world, new CANNON.Material());
  loader.worldRoot.position.z = 20;
  loader.worldRoot.updateMatrixWorld(true);
  loader.allInstances = [
    {
      modelName: 'road_tile',
      worldX: 0,
      worldZ: 20,
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
  ];
  loader.modelDb.set('road_tile', {
    modelName: 'road_tile',
    txdName: 'generic',
  });
  loader.collisionModels.set('road_tile', {
    vertices: new Float32Array([
      0, 0, 0,
      20, 0, 0,
      20, 20, 0,
      0, 20, 0,
    ]),
    faces: [0, 1, 2, 0, 2, 3],
    boxes: [{ min: [30, 0, -1], max: [40, 10, 1] }],
    spheres: [],
  });
  loader._buildGroundIndex();
  loader.assets.getDff = async () => ({});
  loader.assets.getTxd = async () => new Map();
  loader.assets.buildModel = async () =>
    new THREE.Mesh(
      new THREE.BoxGeometry(20, 20, 0.5),
      new THREE.MeshBasicMaterial()
    );

  await loader._loadRegion(0, 20);

  assert.ok(
    loader.mapBodies.some((body) =>
      body.shapes.some((shape) => shape instanceof CANNON.Box && !(shape instanceof CANNON.Trimesh))
    ),
    'expected a Box ground collider for the flat road slab'
  );
  assert.equal(
    loader.mapBodies.some((body) =>
      body.shapes.some((shape) => shape instanceof CANNON.Trimesh)
    ),
    false,
    'flat road slab should not also build trimesh colliders'
  );

  const onSlab = new CANNON.Body({ mass: 1 });
  onSlab.addShape(new CANNON.Sphere(0.3));
  onSlab.position.set(0, 2, 20);
  world.addBody(onSlab);

  const overColBoxOnly = new CANNON.Body({ mass: 1 });
  overColBoxOnly.addShape(new CANNON.Sphere(0.3));
  overColBoxOnly.position.set(40, 3, 12);
  world.addBody(overColBoxOnly);

  for (let i = 0; i < 90; i++) world.step(1 / 60);

  assert.ok(onSlab.position.y > 0.3, 'sphere over the road slab box should be supported');
  assert.ok(overColBoxOnly.position.y < -2, 'sphere over the COL-only area should fall (box collider wins)');
});

test('uses COL boxes alone when present instead of also adding face trimeshes', async () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -20, 0),
  });
  const loader = new Gta3MapLoader(scene, world, new CANNON.Material());
  loader.worldRoot.position.z = 20;
  loader.worldRoot.updateMatrixWorld(true);
  loader.allInstances = [
    {
      // Ground instance (away from the test positions) so the region loads.
      modelName: 'road_segment',
      worldX: -40,
      worldZ: 20,
      pos: [-40, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
    {
      modelName: 'building_tile',
      worldX: 0,
      worldZ: 20,
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      quat: [0, 0, 0, 1],
    },
  ];
  loader.modelDb.set('road_segment', {
    modelName: 'road_segment',
    txdName: 'generic',
  });
  loader.modelDb.set('building_tile', {
    modelName: 'building_tile',
    txdName: 'generic',
  });
  loader.collisionModels.set('building_tile', {
    vertices: new Float32Array([
      0, 0, 0,
      20, 0, 0,
      20, 20, 0,
      0, 20, 0,
    ]),
    faces: [0, 1, 2, 0, 2, 3],
    boxes: [{ min: [30, 0, -1], max: [40, 10, 1] }],
    spheres: [],
  });
  loader._buildGroundIndex();
  loader.assets.getDff = async () => ({});
  loader.assets.getTxd = async () => new Map();
  loader.assets.buildModel = async (modelName) =>
    new THREE.Mesh(
      modelName === 'road_segment'
        ? new THREE.BoxGeometry(20, 40, 0.2)
        : new THREE.BoxGeometry(0.5, 0.5, 0.25),
      new THREE.MeshBasicMaterial()
    );

  await loader._loadRegion(0, 20);

  // The face trimesh must not be added alongside the COL box: the building
  // body (the one carrying the COL box shape) has no Trimesh shape.
  const buildingBody = loader.mapBodies.find((body) =>
    body.shapes.some(
      (shape) => shape instanceof CANNON.Box && Math.abs(shape.halfExtents.x - 5.6) < 0.1
    )
  );
  assert.ok(buildingBody, 'expected a body carrying the COL box');
  assert.equal(
    buildingBody.shapes.some((shape) => shape instanceof CANNON.Trimesh),
    false
  );

  const overFaceOnly = new CANNON.Body({ mass: 1 });
  overFaceOnly.addShape(new CANNON.Sphere(0.3));
  overFaceOnly.position.set(8, 2, 12);
  world.addBody(overFaceOnly);

  const overBox = new CANNON.Body({ mass: 1 });
  overBox.addShape(new CANNON.Sphere(0.3));
  overBox.position.set(40, 3, 12);
  world.addBody(overBox);

  for (let i = 0; i < 90; i++) world.step(1 / 60);

  assert.ok(overFaceOnly.position.y < -2, 'sphere over the unused face area should fall');
  assert.ok(overBox.position.y > 1.25, 'sphere over the COL box should be supported');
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
