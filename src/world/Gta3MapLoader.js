import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { AssetManager } from '../rw/assetManager.js';
import { parseCol } from '../rw/colParser.js';
import { fetchText, parseGtaDat, parseIde, parseIpl } from '../rw/mapParser.js';
import { mergeStaticMeshes } from './staticMerge.js';

export const MAP_WORLD_SCALE = 1.12;

const OPTIONAL_ROAD_IPLS = [
  'DATA/MAPS/COMROAD/comroad.ipl',
  'DATA/MAPS/INDROADS/indroads.ipl',
  'DATA/MAPS/SUBROADS/subroads.ipl',
];
const MAX_STREAM_GROUND_DISTANCE = 48;
const MAP_MERGE_CHUNK_SIZE = 320;

// Buildings are usable occluders for the CPU occlusion culler. Roads, ground,
// water and breakable props are intentionally excluded so culling can never
// hide a car/ped that is visually above or in front of them.
export function isMapOccluder(modelName) {
  const key = modelName.toLowerCase();
  if (!/(building|house|apartment|tower|block|warehouse|factory|shop|store|church|hospital|police|firestation)/.test(key)) {
    return false;
  }
  if (/(land|sea|water|road|ground|sidewalk|pavement|walkway|bridge|tunnel|tunl|ramp|track|rail|lamp|traffic|sign|tree|grass|dirt|sand|plane|decal|car|vehicle|ambulance|boat|heli|bike)/.test(key)) {
    return false;
  }
  return true;
}

function createVerticalSurfaceBody(object, center, material) {
  object.updateWorldMatrix(true, true);

  const vertices = [];
  const indices = [];
  const body = new CANNON.Body({ mass: 0, material });
  let triangleCount = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const edge1 = new THREE.Vector3();
  const edge2 = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const addShape = () => {
    if (indices.length === 0) return;
    body.addShape(new CANNON.Trimesh(vertices, indices));
    vertices.length = 0;
    indices.length = 0;
    triangleCount = 0;
  };

  object.traverse((child) => {
    if (!child.isMesh || !child.geometry?.attributes.position) return;

    const position = child.geometry.attributes.position;
    const index = child.geometry.index;
    const vertexCount = index ? index.count : position.count;

    for (let i = 0; i + 2 < vertexCount; i += 3) {
      const ia = index ? index.getX(i) : i;
      const ib = index ? index.getX(i + 1) : i + 1;
      const ic = index ? index.getX(i + 2) : i + 2;
      a.fromBufferAttribute(position, ia).applyMatrix4(child.matrixWorld);
      b.fromBufferAttribute(position, ib).applyMatrix4(child.matrixWorld);
      c.fromBufferAttribute(position, ic).applyMatrix4(child.matrixWorld);
      edge1.subVectors(b, a);
      edge2.subVectors(c, a);
      normal.crossVectors(edge1, edge2);

      const normalLengthSq = normal.lengthSq();
      if (
        normalLengthSq < 1e-8 ||
        Math.abs(normal.y) > Math.sqrt(normalLengthSq) * 0.25
      ) {
        continue;
      }

      const offset = vertices.length / 3;
      for (const vertex of [a, b, c]) {
        vertices.push(
          vertex.x - center.x,
          vertex.y - center.y,
          vertex.z - center.z
        );
      }
      indices.push(offset, offset + 1, offset + 2);
      triangleCount++;
      if (triangleCount === 8000) addShape();
    }
  });

  addShape();
  if (body.shapes.length === 0) return null;

  body.position.set(center.x, center.y, center.z);
  return body;
}

function createGroundSurfaceBody(object, center, material) {
  object.updateWorldMatrix(true, true);

  const vertices = [];
  const indices = [];
  const body = new CANNON.Body({ mass: 0, material });
  let triangleCount = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const edge1 = new THREE.Vector3();
  const edge2 = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const swap = new THREE.Vector3();
  const addShape = () => {
    if (indices.length === 0) return;
    body.addShape(new CANNON.Trimesh(vertices, indices));
    vertices.length = 0;
    indices.length = 0;
    triangleCount = 0;
  };

  object.traverse((child) => {
    if (!child.isMesh || !child.geometry?.attributes.position) return;

    const position = child.geometry.attributes.position;
    const index = child.geometry.index;
    const vertexCount = index ? index.count : position.count;

    for (let i = 0; i + 2 < vertexCount; i += 3) {
      const ia = index ? index.getX(i) : i;
      const ib = index ? index.getX(i + 1) : i + 1;
      const ic = index ? index.getX(i + 2) : i + 2;
      a.fromBufferAttribute(position, ia).applyMatrix4(child.matrixWorld);
      b.fromBufferAttribute(position, ib).applyMatrix4(child.matrixWorld);
      c.fromBufferAttribute(position, ic).applyMatrix4(child.matrixWorld);
      edge1.subVectors(b, a);
      edge2.subVectors(c, a);
      normal.crossVectors(edge1, edge2);

      const normalLengthSq = normal.lengthSq();
      if (
        normalLengthSq < 1e-8 ||
        Math.abs(normal.y) <= Math.sqrt(normalLengthSq) * 0.25
      ) {
        continue;
      }

      if (normal.y < 0) {
        swap.copy(b);
        b.copy(c);
        c.copy(swap);
      }

      const offset = vertices.length / 3;
      for (const vertex of [a, b, c]) {
        vertices.push(
          vertex.x - center.x,
          vertex.y - center.y,
          vertex.z - center.z
        );
      }
      indices.push(offset, offset + 1, offset + 2);
      triangleCount++;
      if (triangleCount === 8000) addShape();
    }
  });

  addShape();
  if (body.shapes.length === 0) return null;

  body.position.set(center.x, center.y, center.z);
  return body;
}

function createColGroundSurfaceBody(model, instance, root, material) {
  root.updateWorldMatrix(true, false);
  const instanceMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...instance.pos),
    new THREE.Quaternion(...instance.quat),
    new THREE.Vector3(...instance.scale)
  );
  const worldMatrix = new THREE.Matrix4().multiplyMatrices(
    root.matrixWorld,
    instanceMatrix
  );
  const bounds = new THREE.Box3();
  const triangles = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const edge1 = new THREE.Vector3();
  const edge2 = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const swap = new THREE.Vector3();

  const addTriangle = (aPoint, bPoint, cPoint) => {
    a.fromArray(aPoint).applyMatrix4(worldMatrix);
    b.fromArray(bPoint).applyMatrix4(worldMatrix);
    c.fromArray(cPoint).applyMatrix4(worldMatrix);
    edge1.subVectors(b, a);
    edge2.subVectors(c, a);
    normal.crossVectors(edge1, edge2);
    const normalLengthSq = normal.lengthSq();
    if (
      normalLengthSq < 1e-8 ||
      Math.abs(normal.y) <= Math.sqrt(normalLengthSq) * 0.25
    ) {
      return;
    }

    if (normal.y < 0) {
      swap.copy(b);
      b.copy(c);
      c.copy(swap);
    }

    triangles.push([a.clone(), b.clone(), c.clone()]);
    bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  };

  const getModelPoint = (index) => [
    model.vertices[index * 3],
    model.vertices[index * 3 + 1],
    model.vertices[index * 3 + 2],
  ];
  for (let i = 0; i + 2 < model.faces.length; i += 3) {
    addTriangle(
      getModelPoint(model.faces[i]),
      getModelPoint(model.faces[i + 1]),
      getModelPoint(model.faces[i + 2])
    );
  }

  for (const box of model.boxes) {
    const min = box.min;
    const max = box.max;
    const a = [min[0], min[1], max[2]];
    const b = [max[0], min[1], max[2]];
    const c = [max[0], max[1], max[2]];
    const d = [min[0], max[1], max[2]];
    addTriangle(a, b, c);
    addTriangle(a, c, d);
  }

  if (triangles.length === 0) return null;

  const center = bounds.getCenter(new THREE.Vector3());
  const body = new CANNON.Body({ mass: 0, material });
  const vertices = [];
  const indices = [];
  const addShape = () => {
    if (indices.length === 0) return;
    body.addShape(new CANNON.Trimesh(vertices, indices));
    vertices.length = 0;
    indices.length = 0;
  };

  for (const triangle of triangles) {
    const offset = vertices.length / 3;
    for (const vertex of triangle) {
      vertices.push(
        vertex.x - center.x,
        vertex.y - center.y,
        vertex.z - center.z
      );
    }
    indices.push(offset, offset + 1, offset + 2);
    if (indices.length === 8000 * 3) addShape();
  }
  addShape();
  body.position.set(center.x, center.y, center.z);
  return body;
}

function createColCollisionBody(model, instance, root, material) {
  root.updateWorldMatrix(true, false);
  const instanceQuaternion = new THREE.Quaternion(...instance.quat);
  const instanceMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...instance.pos),
    instanceQuaternion,
    new THREE.Vector3(...instance.scale)
  );
  const worldMatrix = new THREE.Matrix4().multiplyMatrices(
    root.matrixWorld,
    instanceMatrix
  );
  const origin = new THREE.Vector3().applyMatrix4(worldMatrix);
  const worldRotation = root
    .getWorldQuaternion(new THREE.Quaternion())
    .multiply(instanceQuaternion);
  const worldScale = root
    .getWorldScale(new THREE.Vector3())
    .multiply(new THREE.Vector3(...instance.scale));
  const shapeOrientation = new CANNON.Quaternion(
    worldRotation.x,
    worldRotation.y,
    worldRotation.z,
    worldRotation.w
  );
  const body = new CANNON.Body({ mass: 0, material });
  body.position.set(origin.x, origin.y, origin.z);

  for (const sphere of model.spheres || []) {
    const radius =
      sphere.radius *
      Math.max(
        Math.abs(worldScale.x),
        Math.abs(worldScale.y),
        Math.abs(worldScale.z)
      );
    if (radius <= 0) continue;

    const center = new THREE.Vector3(...sphere.center).applyMatrix4(worldMatrix);
    body.addShape(
      new CANNON.Sphere(radius),
      new CANNON.Vec3(
        center.x - origin.x,
        center.y - origin.y,
        center.z - origin.z
      )
    );
  }

  for (const box of model.boxes || []) {
    const localCenter = new THREE.Vector3(
      (box.min[0] + box.max[0]) / 2,
      (box.min[1] + box.max[1]) / 2,
      (box.min[2] + box.max[2]) / 2
    );
    const center = localCenter.clone().applyMatrix4(worldMatrix);
    const halfExtents = new CANNON.Vec3(
      Math.abs(box.max[0] - box.min[0]) * Math.abs(worldScale.x) / 2,
      Math.abs(box.max[1] - box.min[1]) * Math.abs(worldScale.y) / 2,
      Math.abs(box.max[2] - box.min[2]) * Math.abs(worldScale.z) / 2
    );
    if (halfExtents.x <= 0 || halfExtents.y <= 0 || halfExtents.z <= 0) continue;

    body.addShape(
      new CANNON.Box(halfExtents),
      new CANNON.Vec3(
        center.x - origin.x,
        center.y - origin.y,
        center.z - origin.z
      ),
      shapeOrientation
    );
  }

  const vertices = [];
  const indices = [];
  const addTriangleShape = () => {
    if (indices.length === 0) return;
    body.addShape(new CANNON.Trimesh(vertices, indices));
    vertices.length = 0;
    indices.length = 0;
  };
  // Prefer the cheap COL spheres/boxes when present; only fall back to the
  // expensive face Trimesh when a model has neither (one shape family per
  // body instead of paying narrowphase for all three stacked together).
  const useFaces = body.shapes.length === 0;
  for (let i = 0; useFaces && i + 2 < model.faces.length; i += 3) {
    const face = [model.faces[i], model.faces[i + 1], model.faces[i + 2]];
    if (face.some((index) => index * 3 + 2 >= model.vertices.length)) continue;

    const offset = vertices.length / 3;
    for (const index of face) {
      const point = new THREE.Vector3(
        model.vertices[index * 3],
        model.vertices[index * 3 + 1],
        model.vertices[index * 3 + 2]
      ).applyMatrix4(worldMatrix);
      vertices.push(
        point.x - origin.x,
        point.y - origin.y,
        point.z - origin.z
      );
    }
    indices.push(offset, offset + 1, offset + 2);
    if (indices.length === 8000 * 3) addTriangleShape();
  }
  addTriangleShape();

  return body.shapes.length > 0 ? body : null;
}

function collectUsedTextures(root, out = new Set()) {
  root.traverse((object) => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      for (const key of Object.keys(material)) {
        const value = material[key];
        if (value && value.isTexture) out.add(value);
      }
    }
  });
  return out;
}

export class Gta3MapLoader {
  /**
   * @param {THREE.Scene} scene
   * @param {CANNON.World} world
   * @param {CANNON.Material} worldMaterial
   */
  constructor(scene, world, worldMaterial, mapScale = MAP_WORLD_SCALE) {
    this.scene = scene;
    this.world = world;
    this.worldMaterial = worldMaterial;
    this.assets = new AssetManager('/game');
    this.modelDb = new Map();
    this.collisionModels = new Map();
    this.pedModels = [];
    this.iplPaths = [];
    this.allInstances = [];
    this.mapBodies = [];
    this.streamCenter = null;
    this.pendingStream = null;
    this.loadingRegion = false;
    this.roadDimensions = new Map();
    this.groundCells = new Map();
    this.groundCellSize = 64;
    this.streamRadius = 260;
    this.streamRefreshDistance = 95;
    this.mapScale = mapScale;
    // Merged per-chunk render entries for the occlusion culler, plus the
    // solid building volumes used as occluders. Both are replaced whenever
    // a map region is streamed.
    this.mapChunks = [];
    this.occluders = [];
    this.occluderVersion = 0;
    this.worldRoot = new THREE.Group();
    this.worldRoot.rotation.x = -Math.PI / 2;
    this.worldRoot.scale.set(mapScale, mapScale, 1);
    this.scene.add(this.worldRoot);
  }

  async init() {
    await this.assets.init();

    // Load default.ide (vehicles, peds, generic props)
    try {
      const defIde = await fetchText('/game/DATA/default.ide');
      parseIde(defIde, this.modelDb, [], this.pedModels);
    } catch (e) {
      console.warn('Could not load default.ide:', e);
    }

    // Load ALL IDEs and IPLs from gta3.dat (Portland, Staunton, Shoreside Vale)
    const datText = await fetchText('/game/DATA/gta3.dat');
    const { ides, ipls, colFiles } = parseGtaDat(datText);
    this.iplPaths = ipls.filter((p) => {
      const u = p.toUpperCase();
      return !u.endsWith('CULL.IPL') && !u.endsWith('OVERVIEW.IPL');
    });

    const unavailableCollisionFiles = [];
    await Promise.all(
      colFiles.map(async (rel) => {
        try {
          let response = await fetch(`/game/${rel}`);
          if (!response.ok) {
            const lowerName = rel.split('/').pop().toLowerCase();
            response = await fetch(`/game/col/${lowerName}`);
          }
          if (!response.ok) {
            unavailableCollisionFiles.push(`${rel} (${response.status})`);
            return;
          }
          const collisionData = parseCol(await response.arrayBuffer());
          for (const [name, model] of collisionData) {
            this.collisionModels.set(name, model);
          }
        } catch (error) {
          unavailableCollisionFiles.push(rel);
          console.warn(`Failed to load GTA III collision file ${rel}:`, error);
        }
      })
    );
    if (unavailableCollisionFiles.length > 0) {
      console.warn(
        'Some GTA III collision files are unavailable; render-mesh collision will be used:',
        unavailableCollisionFiles
      );
    }

    await Promise.all(
      ides.map(async (rel) => {
        try {
          const text = await fetchText(`/game/${rel}`);
          parseIde(text, this.modelDb, [], this.pedModels);
        } catch (e) {
          console.warn(`Failed IDE ${rel}:`, e);
        }
      })
    );
    this.pedModels = [
      ...new Map(
        this.pedModels
          .filter((entry) => entry.modelName.toLowerCase() !== 'null')
          .map((entry) => [entry.modelName.toLowerCase(), entry])
      ).values(),
    ];
  }

  /**
   * Streams ALL GTA III districts (Portland, Staunton Island, Shoreside Vale)
   * into the scene and generates building colliders.
   * @param {(msg: string) => void} [onProgress]
   */
  async loadAllMaps(onProgress) {
    onProgress?.('Đang đọc toàn bộ bản đồ Liberty City...');

    const allInstances = [];
    let portlandCentroid = new THREE.Vector3();
    let portlandCount = 0;
    const portlandRoads = [];

    const activePaths = new Set(this.iplPaths.map((path) => path.toLowerCase()));
    const mapPaths = [
      ...this.iplPaths,
      ...OPTIONAL_ROAD_IPLS.filter((path) => !activePaths.has(path.toLowerCase())),
    ];

    await Promise.all(
      mapPaths.map(async (rel) => {
        try {
          const iplText = await fetchText(`/game/${rel}`);
          const insts = parseIpl(iplText);
          const isPortlandNW = rel.toUpperCase().includes('INDUSTNW');
          for (const inst of insts) {
            const name = inst.modelName.toLowerCase();
            if (name.startsWith('lod') || !this.modelDb.has(name)) continue;
            allInstances.push(inst);
            if (isPortlandNW) {
              portlandCentroid.x += inst.pos[0];
              portlandCentroid.y += inst.pos[2];
              portlandCentroid.z += -inst.pos[1];
              portlandCount++;
              if (name.includes('road')) {
                portlandRoads.push(inst);
              }
            }
          }
        } catch (e) {
          if (OPTIONAL_ROAD_IPLS.includes(rel)) {
            console.info(`Optional road data unavailable: ${rel}`);
          } else {
            console.warn(`Failed IPL ${rel}:`, e);
          }
        }
      })
    );

    if (allInstances.length === 0) {
      throw new Error('No GTA III map instances were loaded from the IPL files.');
    }

    // Anchor the player near a real road instead of centering the whole district,
    // which can place the spawn inside a building.
    if (portlandCount > 0) {
      portlandCentroid.divideScalar(portlandCount);
      const spawnSource = new THREE.Vector2(
        portlandCentroid.x,
        -portlandCentroid.z - 40
      );
      const spawnRoad = portlandRoads.reduce((nearest, road) => {
        if (!nearest) return road;
        const roadDist = Math.hypot(
          road.pos[0] - spawnSource.x,
          road.pos[1] - spawnSource.y
        );
        const nearestDist = Math.hypot(
          nearest.pos[0] - spawnSource.x,
          nearest.pos[1] - spawnSource.y
        );
        return roadDist < nearestDist ? road : nearest;
      }, null);
      const anchor = spawnRoad
        ? spawnRoad.pos
        : [portlandCentroid.x, -portlandCentroid.z, portlandCentroid.y];
      this.worldRoot.position.set(
        -anchor[0] * this.mapScale,
        -anchor[2],
        anchor[1] * this.mapScale + 20
      );
      this.worldRoot.updateMatrixWorld(true);
    }

    this.allInstances = allInstances;
    for (const inst of this.allInstances) {
      inst.worldX = inst.pos[0] * this.mapScale + this.worldRoot.position.x;
      inst.worldZ = -inst.pos[1] * this.mapScale + this.worldRoot.position.z;
    }
    this._buildGroundIndex();

    this.loadingRegion = true;
    try {
      await this._loadRegion(0, 20, onProgress);
      if (this.worldRoot.children.length === 0) {
        throw new Error('No GTA III map geometry was loaded for the starting area.');
      }
    } finally {
      this.loadingRegion = false;
      const pending = this.pendingStream;
      this.pendingStream = null;
      if (pending) this.updateStreaming(pending.x, pending.z, onProgress);
    }
  }

  updateStreaming(x, z, onProgress) {
    if (!this.allInstances.length) return;
    if (this.loadingRegion) {
      this.pendingStream = { x, z };
      return;
    }
    if (
      this.streamCenter &&
      !this.getGroundHeightAt(x, z, MAX_STREAM_GROUND_DISTANCE)
    ) {
      return;
    }
    if (
      this.streamCenter &&
      Math.hypot(x - this.streamCenter.x, z - this.streamCenter.z) <
        this.streamRefreshDistance
    ) {
      return;
    }

    this.loadingRegion = true;
    this._loadRegion(x, z, onProgress)
      .catch((error) => {
        console.warn('Failed to stream GTA III map region:', error);
      })
      .finally(() => {
        this.loadingRegion = false;
        const pending = this.pendingStream;
        this.pendingStream = null;
        if (pending) this.updateStreaming(pending.x, pending.z, onProgress);
      });
  }

  getMinimapRoads() {
    this.worldRoot.updateMatrixWorld(true);
    const rootMatrix = this.worldRoot.matrixWorld;
    const roads = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const edge1 = new THREE.Vector3();
    const edge2 = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const swap = new THREE.Vector3();

    for (const instance of this.allInstances) {
      const key = instance.modelName.toLowerCase();
      if (!/(road|sidewalk|pavement|walkway|street|avenue|bridge|hghwy|tunl|tunnel|overpass|ramp|runway|rd_)/.test(key)) {
        continue;
      }

      const model = this.collisionModels.get(key);
      if (!model) continue;

      const instanceMatrix = new THREE.Matrix4().compose(
        new THREE.Vector3(...instance.pos),
        new THREE.Quaternion(...instance.quat),
        new THREE.Vector3(...instance.scale)
      );
      const worldMatrix = new THREE.Matrix4().multiplyMatrices(
        rootMatrix,
        instanceMatrix
      );
      const addTriangle = (aPoint, bPoint, cPoint) => {
        a.fromArray(aPoint).applyMatrix4(worldMatrix);
        b.fromArray(bPoint).applyMatrix4(worldMatrix);
        c.fromArray(cPoint).applyMatrix4(worldMatrix);
        edge1.subVectors(b, a);
        edge2.subVectors(c, a);
        normal.crossVectors(edge1, edge2);
        const normalLengthSq = normal.lengthSq();
        if (
          normalLengthSq < 1e-8 ||
          Math.abs(normal.y) <= Math.sqrt(normalLengthSq) * 0.25
        ) {
          return;
        }

        if (normal.y < 0) {
          swap.copy(b);
          b.copy(c);
          c.copy(swap);
        }

        const points = [a.x, a.z, b.x, b.z, c.x, c.z];
        roads.push({
          points,
          minX: Math.min(a.x, b.x, c.x),
          maxX: Math.max(a.x, b.x, c.x),
          minZ: Math.min(a.z, b.z, c.z),
          maxZ: Math.max(a.z, b.z, c.z),
        });
      };

      for (let i = 0; i + 2 < model.faces.length; i += 3) {
        const indices = [model.faces[i], model.faces[i + 1], model.faces[i + 2]];
        if (indices.some((index) => index * 3 + 2 >= model.vertices.length)) {
          continue;
        }
        addTriangle(
          [
            model.vertices[indices[0] * 3],
            model.vertices[indices[0] * 3 + 1],
            model.vertices[indices[0] * 3 + 2],
          ],
          [
            model.vertices[indices[1] * 3],
            model.vertices[indices[1] * 3 + 1],
            model.vertices[indices[1] * 3 + 2],
          ],
          [
            model.vertices[indices[2] * 3],
            model.vertices[indices[2] * 3 + 1],
            model.vertices[indices[2] * 3 + 2],
          ]
        );
      }

      for (const box of model.boxes || []) {
        const [minX, minY, minZ] = box.min;
        const [maxX, maxY, maxZ] = box.max;
        const a = [minX, minY, maxZ];
        const b = [maxX, minY, maxZ];
        const c = [maxX, maxY, maxZ];
        const d = [minX, maxY, maxZ];
        addTriangle(a, b, c);
        addTriangle(a, c, d);
      }
    }

    return roads;
  }

  /**
   * Extracts rich multi-layered Liberty City map geometry (island landmasses,
   * parks, building footprints, complete roads/bridges, and district labels)
   * directly from loaded GTA III COL & IPL data for the high-res Tactical Atlas.
   */
  getMinimapAtlasData() {
    this.worldRoot.updateMatrixWorld(true);
    const rootMatrix = this.worldRoot.matrixWorld;
    const land = [];
    const parks = [];
    const buildings = [];
    const roads = [];
    const islandFootprints = [new Map(), new Map(), new Map()];
    let activeIslandFootprint = null;

    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const edge1 = new THREE.Vector3();
    const edge2 = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const swap = new THREE.Vector3();
    const instancePos = new THREE.Vector3();
    const instanceQuat = new THREE.Quaternion();
    const instanceScale = new THREE.Vector3();
    const instanceMatrix = new THREE.Matrix4();
    const worldMatrix = new THREE.Matrix4();

    // Track island centroids in world coordinates for authentic district labels
    const islandAccum = {
      portland: { x: 0, z: 0, n: 0 },
      staunton: { x: 0, z: 0, n: 0 },
      shoreside: { x: 0, z: 0, n: 0 },
    };

    const pushTri = (targetArr, aPt, bPt, cPt, minNormalY = 0.25) => {
      a.fromArray(aPt).applyMatrix4(worldMatrix);
      b.fromArray(bPt).applyMatrix4(worldMatrix);
      c.fromArray(cPt).applyMatrix4(worldMatrix);
      edge1.subVectors(b, a);
      edge2.subVectors(c, a);
      normal.crossVectors(edge1, edge2);
      const lenSq = normal.lengthSq();
      if (lenSq < 1e-6 || Math.abs(normal.y) <= Math.sqrt(lenSq) * minNormalY) {
        return;
      }
      if (normal.y < 0) {
        swap.copy(b);
        b.copy(c);
        c.copy(swap);
      }
      if (activeIslandFootprint) {
        for (const point of [a, b, c]) {
          const x = Math.round(point.x / 5) * 5;
          const z = Math.round(point.z / 5) * 5;
          activeIslandFootprint.set(`${x},${z}`, [x, z]);
        }
      }
      targetArr.push(a.x, a.z, b.x, b.z, c.x, c.z);
    };

    for (const instance of this.allInstances) {
      const key = instance.modelName.toLowerCase();
      if (
        key.includes('sea') ||
        key.includes('water') ||
        /(trafficlight|lamppost|lampost|streetlamp|bollard|trafficcone|hydrant|parkingmeter|tree|bush|plant|sign|fence|wire|cable|light)/.test(
          key
        )
      ) {
        continue;
      }

      const model = this.collisionModels.get(key);
      if (!model) continue;

      const isRoad =
        /(road|sidewalk|pavement|walkway|street|avenue|bridge|hghwy|tunl|tunnel|overpass|ramp|runway|rd_)/.test(
          key
        );
      const isPark = /(park|grass|garden|hill|field|meadow|lawn)/.test(key);
      const isLand =
        /(land|ground|coast|beach|dock|pier|plaza|quay|harbour|harbor|port|shore|island|cliff|bank|apron|tarmac|airport)/.test(
          key
        );

      const rawX = instance.pos[0];
      const islandIndex = rawX > 550 ? 0 : rawX > -350 ? 1 : 2;
      activeIslandFootprint = islandFootprints[islandIndex];

      let targetArr = buildings;
      if (isRoad) targetArr = roads;
      else if (isPark) targetArr = parks;
      else if (isLand) targetArr = land;

      // Accumulate island centroids from original GTA III X coordinate
      // (Portland X > 500, Staunton -500..500, Shoreside X < -500)
      if (isRoad || isLand) {
        const bucket =
          rawX > 550
            ? islandAccum.portland
            : rawX > -350
              ? islandAccum.staunton
              : islandAccum.shoreside;
        bucket.x += instance.worldX;
        bucket.z += instance.worldZ;
        bucket.n++;
      }

      instancePos.set(instance.pos[0], instance.pos[1], instance.pos[2]);
      instanceQuat.set(instance.quat[0], instance.quat[1], instance.quat[2], instance.quat[3]);
      instanceScale.set(instance.scale[0], instance.scale[1], instance.scale[2]);
      instanceMatrix.compose(instancePos, instanceQuat, instanceScale);
      worldMatrix.multiplyMatrices(rootMatrix, instanceMatrix);

      if (targetArr === buildings) {
        // For buildings, project bounding boxes & top faces so blocks look crisp without noise
        let hasBoxes = false;
        for (const box of model.boxes || []) {
          const [minX, minY, minZ] = box.min;
          const [maxX, maxY, maxZ] = box.max;
          if (Math.abs(maxX - minX) < 2.2 || Math.abs(maxY - minY) < 2.2) continue;
          hasBoxes = true;
          const p0 = [minX, minY, maxZ];
          const p1 = [maxX, minY, maxZ];
          const p2 = [maxX, maxY, maxZ];
          const p3 = [minX, maxY, maxZ];
          pushTri(buildings, p0, p1, p2, 0.4);
          pushTri(buildings, p0, p2, p3, 0.4);
        }
        if (!hasBoxes && model.faces.length > 0 && model.faces.length <= 1800) {
          for (let i = 0; i + 2 < model.faces.length; i += 3) {
            const i0 = model.faces[i];
            const i1 = model.faces[i + 1];
            const i2 = model.faces[i + 2];
            if (
              i0 * 3 + 2 >= model.vertices.length ||
              i1 * 3 + 2 >= model.vertices.length ||
              i2 * 3 + 2 >= model.vertices.length
            ) {
              continue;
            }
            pushTri(
              buildings,
              [model.vertices[i0 * 3], model.vertices[i0 * 3 + 1], model.vertices[i0 * 3 + 2]],
              [model.vertices[i1 * 3], model.vertices[i1 * 3 + 1], model.vertices[i1 * 3 + 2]],
              [model.vertices[i2 * 3], model.vertices[i2 * 3 + 1], model.vertices[i2 * 3 + 2]],
              0.55
            );
          }
        }
        continue;
      }

      for (let i = 0; i + 2 < model.faces.length; i += 3) {
        const i0 = model.faces[i];
        const i1 = model.faces[i + 1];
        const i2 = model.faces[i + 2];
        if (
          i0 * 3 + 2 >= model.vertices.length ||
          i1 * 3 + 2 >= model.vertices.length ||
          i2 * 3 + 2 >= model.vertices.length
        ) {
          continue;
        }
        pushTri(
          targetArr,
          [model.vertices[i0 * 3], model.vertices[i0 * 3 + 1], model.vertices[i0 * 3 + 2]],
          [model.vertices[i1 * 3], model.vertices[i1 * 3 + 1], model.vertices[i1 * 3 + 2]],
          [model.vertices[i2 * 3], model.vertices[i2 * 3 + 1], model.vertices[i2 * 3 + 2]],
          0.22
        );
      }

      for (const box of model.boxes || []) {
        const [minX, minY, minZ] = box.min;
        const [maxX, maxY, maxZ] = box.max;
        const p0 = [minX, minY, maxZ];
        const p1 = [maxX, minY, maxZ];
        const p2 = [maxX, maxY, maxZ];
        const p3 = [minX, maxY, maxZ];
        pushTri(targetArr, p0, p1, p2, 0.22);
        pushTri(targetArr, p0, p2, p3, 0.22);
      }
    }

    // Collision archives omit many small ground faces. Add a triangulated land
    // underlay for each island so the tactical map has no transparent holes.
    const convexHull = (points) => {
      const sorted = [...points.values()].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      if (sorted.length < 3) return [];
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lower = [];
      for (const point of sorted) {
        while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), point) <= 0) lower.pop();
        lower.push(point);
      }
      const upper = [];
      for (let i = sorted.length - 1; i >= 0; i--) {
        const point = sorted[i];
        while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), point) <= 0) upper.pop();
        upper.push(point);
      }
      lower.pop();
      upper.pop();
      return lower.concat(upper);
    };
    for (const footprint of islandFootprints) {
      const hull = convexHull(footprint);
      for (let i = 1; i + 1 < hull.length; i++) {
        land.push(
          hull[0][0], hull[0][1], hull[i][0], hull[i][1], hull[i + 1][0], hull[i + 1][1]
        );
      }
    }

    const districts = [];
    if (islandAccum.portland.n > 0) {
      districts.push({
        name: 'PORTLAND',
        x: islandAccum.portland.x / islandAccum.portland.n,
        z: islandAccum.portland.z / islandAccum.portland.n,
      });
    }
    if (islandAccum.staunton.n > 0) {
      districts.push({
        name: 'STAUNTON ISLAND',
        x: islandAccum.staunton.x / islandAccum.staunton.n,
        z: islandAccum.staunton.z / islandAccum.staunton.n,
      });
    }
    if (islandAccum.shoreside.n > 0) {
      districts.push({
        name: 'SHORESIDE VALE',
        x: islandAccum.shoreside.x / islandAccum.shoreside.n,
        z: islandAccum.shoreside.z / islandAccum.shoreside.n,
      });
    }

    return {
      land: new Float32Array(land),
      parks: new Float32Array(parks),
      buildings: new Float32Array(buildings),
      roads: new Float32Array(roads),
      districts,
    };
  }

  async getPedestrianRoutesNear(x, z, radius = 72, maxRoutes = 24) {
    const roads = this.allInstances
      .filter(
        (inst) =>
          inst.modelName.toLowerCase().includes('road') &&
          Math.hypot(inst.worldX - x, inst.worldZ - z) <= radius
      )
      .sort(
        (a, b) =>
          Math.hypot(a.worldX - x, a.worldZ - z) -
          Math.hypot(b.worldX - x, b.worldZ - z)
      );
    const routes = [];

    for (const road of roads) {
      const key = road.modelName.toLowerCase();
      let dimensionsPromise = this.roadDimensions.get(key);
      if (!dimensionsPromise) {
        dimensionsPromise = this.assets.getDff(road.modelName).then((dff) => {
          if (!dff) return null;
          const min = new THREE.Vector2(Infinity, Infinity);
          const max = new THREE.Vector2(-Infinity, -Infinity);
          for (const geometry of dff.geometries) {
            const positions = geometry.positions;
            if (!positions) continue;
            for (let i = 0; i < positions.length; i += 3) {
              min.x = Math.min(min.x, positions[i]);
              min.y = Math.min(min.y, positions[i + 1]);
              max.x = Math.max(max.x, positions[i]);
              max.y = Math.max(max.y, positions[i + 1]);
            }
          }
          if (!Number.isFinite(min.x) || !Number.isFinite(min.y)) return null;
          return { width: max.x - min.x, length: max.y - min.y };
        });
        this.roadDimensions.set(key, dimensionsPromise);
      }

      const dimensions = await dimensionsPromise;
      if (!dimensions) continue;

      const alongX = dimensions.width > dimensions.length;
      const localAxis = new THREE.Vector3(alongX ? 1 : 0, alongX ? 0 : 1, 0);
      const rotation = new THREE.Quaternion(...road.quat);
      localAxis.applyQuaternion(rotation);
      const forward = new THREE.Vector2(localAxis.x, -localAxis.y).normalize();
      if (forward.lengthSq() < 0.5) continue;

      const halfLength = Math.max(
        3,
        Math.min(12, (alongX ? dimensions.width : dimensions.length) / 2 - 1)
      ) * this.mapScale;
      const sidewalkOffset =
        ((alongX ? dimensions.length : dimensions.width) / 2 + 2.5) *
        this.mapScale;
      const side = new THREE.Vector2(-forward.y, forward.x);
      const center = new THREE.Vector2(road.worldX, road.worldZ);
      const sidewalkHeight = this.getSurfaceY(
        road.worldX,
        road.worldZ,
        road.pos[2] + this.worldRoot.position.y
      );

      for (const direction of [-1, 1]) {
        const sidewalk = center.clone().addScaledVector(side, sidewalkOffset * direction);
        const start = sidewalk.clone().addScaledVector(forward, -halfLength);
        const end = sidewalk.clone().addScaledVector(forward, halfLength);
        start.height = sidewalkHeight;
        end.height = sidewalkHeight;
        if (
          Math.hypot(start.x - x, start.y - z) > radius ||
          Math.hypot(end.x - x, end.y - z) > radius
        ) {
          continue;
        }

        routes.push([start, end]);
        if (routes.length >= maxRoutes) return routes;
      }
    }

    return routes;
  }

  _buildGroundIndex() {
    this.groundCells.clear();
    for (const inst of this.allInstances) {
      const name = inst.modelName.toLowerCase();
      if (!/(road|land|ground|sidewalk|pavement|walkway|bridge|tunl|tunnel|pier|dock|ramp|overpass|street|avenue|hghwy|plaza|park)/.test(name)) continue;
      const cellX = Math.floor(inst.worldX / this.groundCellSize);
      const cellZ = Math.floor(inst.worldZ / this.groundCellSize);
      const key = `${cellX},${cellZ}`;
      if (!this.groundCells.has(key)) this.groundCells.set(key, []);
      this.groundCells.get(key).push({
        x: inst.worldX,
        z: inst.worldZ,
        y: inst.pos[2] + this.worldRoot.position.y,
        inst,
      });
    }
  }

  /**
   * Nearest ground/road instance within [minDist, maxDist] of (x,z), via
   * the ground cell index. Replaces linear allInstances scans in hot paths.
   */
  findRoadNear(x, z, minDist, maxDist, predicate = null) {
    const cellX = Math.floor(x / this.groundCellSize);
    const cellZ = Math.floor(z / this.groundCellSize);
    const cellRadius = Math.ceil(maxDist / this.groundCellSize);
    let best = null;
    let bestDist = Infinity;
    for (let dx = -cellRadius; dx <= cellRadius; dx++) {
      for (let dz = -cellRadius; dz <= cellRadius; dz++) {
        const cell = this.groundCells.get(`${cellX + dx},${cellZ + dz}`);
        if (!cell) continue;
        for (const ground of cell) {
          const distance = Math.hypot(ground.x - x, ground.z - z);
          if (distance < minDist || distance > maxDist || distance >= bestDist) continue;
          if (predicate && !predicate(ground.inst)) continue;
          best = ground.inst;
          bestDist = distance;
        }
      }
    }
    return best;
  }

  getGroundHeightAt(x, z, maxDistance = 36) {
    const cellX = Math.floor(x / this.groundCellSize);
    const cellZ = Math.floor(z / this.groundCellSize);
    const cellRadius = Math.ceil(maxDistance / this.groundCellSize);
    let nearest = null;
    let nearestDistance = maxDistance;

    for (let dx = -cellRadius; dx <= cellRadius; dx++) {
      for (let dz = -cellRadius; dz <= cellRadius; dz++) {
        const cell = this.groundCells.get(`${cellX + dx},${cellZ + dz}`);
        if (!cell) continue;
        for (const ground of cell) {
          const distance = Math.hypot(ground.x - x, ground.z - z);
          if (distance < nearestDistance) {
            nearest = ground;
            nearestDistance = distance;
          }
        }
      }
    }

    return nearest ? { height: nearest.y, distance: nearestDistance } : null;
  }

  /**
   * Raycasts downward against loaded Cannon-es map colliders near the known road
   * elevation (never from y=60 sky, which would hit building roofs or elevated tracks)
   * to find the exact playable road/sidewalk surface Y at (x, z).
   */
  getSurfaceY(x, z, fallbackY = 0) {
    const g = this.getGroundHeightAt(x, z, 36);
    const baseY = g ? g.height : fallbackY;
    const result = new CANNON.RaycastResult();
    this.world.raycastClosest(
      new CANNON.Vec3(x, baseY + 2.8, z),
      new CANNON.Vec3(x, baseY - 3.5, z),
      { skipBackfaces: false },
      result
    );
    if (
      result.hasHit &&
      result.hitNormalWorld.y > 0.45 &&
      Math.abs(result.hitPointWorld.y - baseY) <= 2.6
    ) {
      return result.hitPointWorld.y;
    }
    return baseY;
  }

  async _loadRegion(centerX, centerZ, onProgress) {
    if (!this.getGroundHeightAt(centerX, centerZ, MAX_STREAM_GROUND_DISTANCE)) {
      if (this.streamCenter) return;
      throw new Error('No drivable map surface was found near the starting point.');
    }

    const regionInstances = this.allInstances.filter(
      (inst) => Math.hypot(inst.worldX - centerX, inst.worldZ - centerZ) <= this.streamRadius
    );
    const uniqueModels = new Map();
    for (const inst of regionInstances) {
      const key = inst.modelName.toLowerCase();
      if (!uniqueModels.has(key)) uniqueModels.set(key, []);
      uniqueModels.get(key).push(inst);
    }

    const nextRoot = new THREE.Group();
    nextRoot.rotation.x = -Math.PI / 2;
    nextRoot.position.copy(this.worldRoot.position);
    nextRoot.scale.copy(this.worldRoot.scale);
    const nextBodies = [];
    let groundColliderCount = 0;
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    const scalePoint = (x, y, z) =>
      new THREE.Vector3(
        x * this.mapScale,
        y,
        20 + (z - 20) * this.mapScale
      );
    const protectedZones = [
      new THREE.Box3(scalePoint(-56, -5, -33), scalePoint(-36, 30, -13)),
      new THREE.Box3(scalePoint(30, -5, -6), scalePoint(52, 30, 18)),
    ];
    const occluders = [];
    const templateBoxes = new Map();

    try {
      let done = 0;
      const total = uniqueModels.size;
      const modelEntries = [...uniqueModels.entries()];
      const batchSize = 8;
      for (let batchStart = 0; batchStart < modelEntries.length; batchStart += batchSize) {
        const batch = modelEntries.slice(batchStart, batchStart + batchSize);
        await Promise.all(
          batch.map(([key]) => {
            const entry = this.modelDb.get(key);
            return entry
              ? Promise.all([
                  this.assets.getDff(entry.modelName),
                  this.assets.getTxd(entry.txdName),
                ])
              : Promise.resolve();
          })
        );

        for (const [key, instList] of batch) {
          const entry = this.modelDb.get(key);
          done++;
          if (done % 10 === 0 || done === total) {
            const pct = total ? Math.round((done / total) * 100) : 100;
            onProgress?.(`LIBERTY CITY ${pct}% (${done}/${total})`, done);
          }

          if (!entry) continue;
          const template = await this.assets.buildModel(entry.modelName, entry.txdName, {
            subdivision: 0,
            useNormalMaps: false,
            isVehicle: false,
            castShadow: false,
            receiveShadow: false,
          });
          if (!template) continue;
          template.traverse((object) => {
            if (object.isMesh && object.geometry && !object.geometry.boundingBox) {
              object.geometry.computeBoundingBox();
            }
          });

          const isWater = key.includes('sea') || key.includes('water');
          const isGround =
            /(road|land|ground|sidewalk|pavement|walkway|bridge|tunl|tunnel|pier|dock|ramp|overpass|street|avenue|hghwy|plaza|park)/.test(
              key
            );

          for (const inst of instList) {
            const clone = template.clone();
            clone.position.set(inst.pos[0], inst.pos[1], inst.pos[2]);
            clone.scale.set(inst.scale[0], inst.scale[1], inst.scale[2]);
            clone.quaternion.set(inst.quat[0], inst.quat[1], inst.quat[2], inst.quat[3]);
            nextRoot.add(clone);
            clone.updateWorldMatrix(true, true);
            clone.traverse((obj) => {
              obj.matrixAutoUpdate = false;
              if (obj.isMesh) {
                // Static props and buildings cast; streets receive those shadows.
                const isArchitecture =
                  /(building|house|apartment|tower|block|warehouse|factory|shop|store|church|hospital|police|firestation)/.test(
                    key
                  );
                obj.castShadow = !isGround && isArchitecture;
                obj.receiveShadow = true;
              }
            });

            if (isMapOccluder(key)) {
              let templateBox = templateBoxes.get(key);
              if (!templateBox) {
                templateBox = new THREE.Box3().setFromObject(template);
                templateBoxes.set(key, templateBox);
              }
              if (!templateBox.isEmpty()) {
                const worldBox = templateBox.clone().applyMatrix4(clone.matrixWorld);
                const size = worldBox.getSize(new THREE.Vector3());
                if (size.x <= 300 && size.y <= 120 && size.z <= 300) {
                  worldBox.expandByScalar(0.25);
                  occluders.push(worldBox);
                }
              }
            }

            if (isWater) continue;

            box.setFromObject(clone);
            box.getSize(size);
            box.getCenter(center);

            const overlapsProtected = protectedZones.some((zone) => zone.intersectsBox(box));
            const isBreakableStreetProp =
              /(trafficlight|lamppost|lampost|streetlamp|bollard|trafficcone|hydrant|parkingmeter)/.test(
                key
              );
            if (isBreakableStreetProp) continue;

            const isBarrier = /(land|bank|cliff|coast|wall)/.test(key);
            let hasBarrierCollider = false;
            if (isBarrier) {
              const body = createVerticalSurfaceBody(
                clone,
                center,
                this.worldMaterial
              );
              if (body) {
                this.world.addBody(body);
                nextBodies.push(body);
                hasBarrierCollider = true;
              }
            }

            if (isGround) {
              const hasCollisionModel = this.collisionModels.has(key);
              const hasUsableRenderBounds =
                size.x >= 1 &&
                size.z >= 1 &&
                size.x <= 250 &&
                size.z <= 250;
              if (
                !overlapsProtected &&
                (hasUsableRenderBounds ||
                  (hasCollisionModel && size.x <= 250 && size.z <= 250))
              ) {
                // Flat road slabs are rectangular: a Box collider is far
                // cheaper in SAP/narrowphase than a Trimesh and matches the
                // slab top exactly. Irregular/sloped pieces (land, bridges,
                // ramps) keep the trimesh paths below.
                const isFlatSlab =
                  hasUsableRenderBounds &&
                  size.y <= 2.5 &&
                  !/(land|bank|cliff|coast|wall|bridge|ramp|overpass)/.test(key);
                let body = null;
                if (isFlatSlab) {
                  body = new CANNON.Body({
                    mass: 0,
                    material: this.worldMaterial,
                  });
                  body.addShape(
                    new CANNON.Box(
                      new CANNON.Vec3(
                        size.x / 2,
                        Math.max(size.y, 0.2) / 2,
                        size.z / 2
                      )
                    )
                  );
                  body.position.set(
                    center.x,
                    box.max.y - Math.max(size.y, 0.2) / 2,
                    center.z
                  );
                }
                if (!body && hasCollisionModel) {
                  body = createColGroundSurfaceBody(
                    this.collisionModels.get(key),
                    inst,
                    nextRoot,
                    this.worldMaterial
                  );
                }
                if (!body && hasUsableRenderBounds) {
                  body = createGroundSurfaceBody(
                    clone,
                    center,
                    this.worldMaterial
                  );
                }
                if (
                  !body &&
                  hasUsableRenderBounds &&
                  !key.includes('land') &&
                  size.y <= 2.5
                ) {
                  body = new CANNON.Body({
                    mass: 0,
                    material: this.worldMaterial,
                  });
                  body.addShape(
                    new CANNON.Box(
                      new CANNON.Vec3(
                        size.x / 2,
                        Math.max(size.y, 0.2) / 2,
                        size.z / 2
                      )
                    )
                  );
                  body.position.set(
                    center.x,
                    box.max.y - Math.max(size.y, 0.2) / 2,
                    center.z
                  );
                }

                if (body) {
                  this.world.addBody(body);
                  nextBodies.push(body);
                  groundColliderCount++;
                }
              }
            } else if (!overlapsProtected && !hasBarrierCollider) {
              let body = this.collisionModels.has(key)
                ? createColCollisionBody(
                    this.collisionModels.get(key),
                    inst,
                    nextRoot,
                    this.worldMaterial
                  )
                : null;
              if (!body && size.y >= 2.2 && size.x <= 65 && size.z <= 65) {
                body = new CANNON.Body({
                  mass: 0,
                  material: this.worldMaterial,
                });
                body.addShape(
                  new CANNON.Box(
                    new CANNON.Vec3(size.x / 2, size.y / 2, size.z / 2)
                  )
                );
                body.position.set(center.x, center.y, center.z);
              }
              if (body) {
                this.world.addBody(body);
                nextBodies.push(body);
              }
            }
          }
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }

      if (groundColliderCount === 0) {
        throw new Error('No playable ground collision could be built for the requested GTA III region.');
      }

      // Collapse per-instance clones into one mesh per material/shadow
      // group per spatial chunk before the region goes live (draw-call
      // reduction while keeping frustum/occlusion culling volumes local).
      const mergeResult = mergeStaticMeshes(nextRoot, {
        chunkSize: MAP_MERGE_CHUNK_SIZE,
      });
      this.mapChunks = mergeResult.chunks;
      this.occluders = occluders;
      this.occluderVersion++;

      this.scene.add(nextRoot);
      const oldRoot = this.worldRoot;
      this.scene.remove(oldRoot);
      this._disposeGroup(oldRoot);
      for (const body of this.mapBodies) this.world.removeBody(body);
      this.mapBodies = nextBodies;
      this.worldRoot = nextRoot;
      this.streamCenter = { x: centerX, z: centerZ };

      // The old root is disposed and the new one live, so the only texture
      // users left are the new region: release every other bundle. Doing this
      // after the swap avoids ever rendering with a texture that was just
      // freed while the previous root was still attached.
      const evictedTextures = this.assets.evictTexturesNotUsed(
        collectUsedTextures(nextRoot)
      );
      if (evictedTextures > 0) {
        console.info(
          `[assets] evicted ${evictedTextures} unused TXD bundle(s) after streaming`
        );
      }
    } catch (error) {
      for (const body of nextBodies) this.world.removeBody(body);
      this._disposeGroup(nextRoot);
      throw error;
    }
  }

  /** Occluder AABBs (world space) for the CPU occlusion culler. */
  getOccluders() {
    return this.occluders;
  }

  /** Cullable per-chunk render groups with root-local Box3 volumes. */
  getChunkEntries() {
    return this.mapChunks;
  }

  _disposeGroup(group) {
    const geometries = new Set();
    const materials = new Set();
    group.traverse((object) => {
      if (!object.isMesh) return;
      if (object.geometry) geometries.add(object.geometry);
      for (const material of Array.isArray(object.material)
        ? object.material
        : [object.material]) {
        if (material) materials.add(material);
      }
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  }
}
