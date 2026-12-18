import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export const CITY_BLOCK_SIZE = 32;
export const CITY_ROAD_WIDTH = 18;
export const CITY_GRID_STEP = CITY_BLOCK_SIZE + CITY_ROAD_WIDTH;
const BLOCK_SIZE = CITY_BLOCK_SIZE;
const ROAD_WIDTH = CITY_ROAD_WIDTH;
const STEP = CITY_GRID_STEP;
const GRID_HALF = 4;
const CITY_HALF_EXTENT = GRID_HALF * STEP + BLOCK_SIZE / 2 + ROAD_WIDTH;
const SIDEWALK_HEIGHT = 0.16;
const PARK_BLOCKS = new Set(['0,-1', '-3,3', '3,3', '-3,-3', '3,-3']);

const BUILDING_PALETTE = [
  '#6e3b36', // weathered brick red
  '#525962', // concrete slate
  '#7d6741', // industrial ochre
  '#4a5543', // muted olive
  '#3b4b59', // dark steel blue
  '#59473c', // gritty brown
  '#6d7175', // pale cement
  '#454b54', // charcoal concrete
];

function createRng(seed = 2001) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createBuildingTexture(baseColorHex, cols, rows, rng) {
  const cellW = 24;
  const cellH = 30;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseColorHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Fine mottling gives painted concrete and brick a less flat, game-like finish.
  for (let i = 0; i < canvas.width * canvas.height * 0.012; i++) {
    const nx = Math.floor(rng() * canvas.width);
    const ny = Math.floor(rng() * canvas.height);
    const shade = rng() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.055)';
    ctx.fillStyle = shade;
    ctx.fillRect(nx, ny, 1 + Math.floor(rng() * 3), 1 + Math.floor(rng() * 3));
  }

  for (let i = 0; i < canvas.width * canvas.height * 0.03; i++) {
    const nx = Math.floor(rng() * canvas.width);
    const ny = Math.floor(rng() * canvas.height);
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.1)';
    ctx.fillRect(nx, ny, 2, 1);
  }

  // Concrete floor bands add readable facade depth at street distance.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  for (let r = 0; r < rows; r++) {
    const floorY = r * cellH;
    ctx.fillRect(0, floorY, canvas.width, 2);
    ctx.fillStyle = 'rgba(255, 232, 196, 0.1)';
    ctx.fillRect(0, floorY + 2, canvas.width, 1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  }

  for (let r = 0; r < rows; r++) {
    const isGroundFloor = r === rows - 1;
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + 5;
      const wy = r * cellH + 5;
      const ww = cellW - 10;
      const wh = cellH - 10;

      // Deep sill, metal frame, reflective panes and a warm interior strip.
      ctx.fillStyle = 'rgba(5, 8, 12, 0.7)';
      ctx.fillRect(wx - 3, wy - 2, ww + 6, wh + 5);
      ctx.fillStyle = '#353a3d';
      ctx.fillRect(wx - 2, wy - 1, ww + 4, wh + 2);

      if (isGroundFloor) {
        ctx.fillStyle = '#14181e';
        ctx.fillRect(wx, wy + 2, ww, wh - 1);
        ctx.fillStyle = 'rgba(206, 169, 112, 0.3)';
        ctx.fillRect(wx, wy + wh - 2, ww, 1);
      } else {
        const lit = rng() < 0.28;
        ctx.fillStyle = lit ? '#e7c46d' : '#141d27';
        ctx.fillRect(wx, wy, ww, wh - 2);
        ctx.fillStyle = lit ? 'rgba(255, 239, 177, 0.45)' : 'rgba(138, 184, 211, 0.2)';
        ctx.fillRect(wx + 2, wy + 2, Math.max(1, ww * 0.22), wh - 6);
        ctx.fillStyle = 'rgba(3, 8, 14, 0.48)';
        ctx.fillRect(wx + 2, wy + wh - 5, ww - 4, 2);
        ctx.fillStyle = '#454b50';
        ctx.fillRect(wx + ww / 2 - 0.6, wy, 1.2, wh - 2);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createAsphaltTexture(rng) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#20242b';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4500; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 42);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSidewalkTexture(rng) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#535a63';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.lineWidth = 2;
  for (let g = 0; g <= size; g += 32) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(size, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNeonSignTexture(text, colorHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0e1116';
  ctx.fillRect(0, 0, 256, 64);

  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);

  ctx.fillStyle = colorHex;
  ctx.font = '900 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CityBuilder {
  constructor(scene, world, worldMaterial) {
    this.scene = scene;
    this.world = world;
    this.worldMaterial = worldMaterial;
    this.buildingBodies = [];
    this.sidewalkBodies = [];
    this.visualGroup = new THREE.Group();
    this.scene.add(this.visualGroup);
    this.rng = createRng(10222001);
    this.occluderVersion = 0;
    this.roofAcGeometry = new THREE.BoxGeometry(1, 1.4, 1);
    this.roofTankGeometry = new THREE.CylinderGeometry(0.75, 0.9, 1.5, 8);
    this.roofTankMaterial = new THREE.MeshStandardMaterial({
      color: '#59616a',
      roughness: 0.7,
      metalness: 0.35,
    });
    this.fallbackDisposed = false;
  }

  /**
   * Hides the procedural fallback city and removes its building colliders
   * once the authentic GTA III Liberty City map has loaded.
   */
  hideFallbackCity() {
    if (this.fallbackDisposed) return;
    this.fallbackDisposed = true;
    this.scene.remove(this.visualGroup);
    for (const b of this.buildingBodies) {
      this.world.removeBody(b);
    }
    this.buildingBodies.length = 0;
    for (const s of this.sidewalkBodies) {
      this.world.removeBody(s);
    }
    this.sidewalkBodies.length = 0;

    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    this.visualGroup.traverse((object) => {
      if (!object.isMesh) return;
      if (object.geometry) geometries.add(object.geometry);
      for (const material of Array.isArray(object.material)
        ? object.material
        : [object.material]) {
        if (!material) continue;
        materials.add(material);
        for (const key of ['map', 'normalMap', 'emissiveMap', 'alphaMap']) {
          if (material[key]?.isTexture) textures.add(material[key]);
        }
      }
    });
    for (const texture of textures) texture.dispose();
    for (const material of materials) material.dispose();
    for (const geometry of geometries) geometry.dispose();
    this.roofAcGeometry.dispose();
    this.roofTankGeometry.dispose();
    this.roofTankMaterial.dispose();
    this.occluderVersion++;
  }

  /** Solid building/pillar volumes (world space) for occlusion culling. */
  getOccluders() {
    const boxes = [];
    const corner = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    for (const body of this.buildingBodies) {
      for (const shape of body.shapes) {
        if (!(shape instanceof CANNON.Box)) continue;
        const half = shape.halfExtents;
        // The procedural ground slab is not an occluder; skip oversized bodies.
        if (Math.max(half.x, half.y, half.z) > 200) continue;
        quaternion.set(
          body.quaternion.x,
          body.quaternion.y,
          body.quaternion.z,
          body.quaternion.w
        );
        const p = body.position;
        const points = [];
        for (const x of [-half.x, half.x]) {
          for (const y of [-half.y, half.y]) {
            for (const z of [-half.z, half.z]) {
              corner.set(x, y, z).applyQuaternion(quaternion).add(p);
              points.push(corner.clone());
            }
          }
        }
        boxes.push(new THREE.Box3().setFromPoints(points));
      }
    }
    return boxes;
  }

  build() {
    this.buildGroundAndRoads();
    this.buildRoadMarkings();
    this.buildCityBlocks();
    this.buildElevatedTrainTrack();
    this.buildStreetlightsAndNeon();
    this.buildBoundaryBarriers();
    this.occluderVersion++;
  }

  buildGroundAndRoads() {
    const groundGeo = new THREE.BoxGeometry(
      CITY_HALF_EXTENT * 2,
      2,
      CITY_HALF_EXTENT * 2
    );
    const asphaltTexture = createAsphaltTexture(this.rng);
    const groundMat = new THREE.MeshStandardMaterial({
      map: asphaltTexture,
      roughness: 0.72,
      metalness: 0.06,
      bumpMap: asphaltTexture,
      bumpScale: 0.018,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.set(0, -1.04, 0);
    groundMesh.receiveShadow = true;
    // Keep wet asphalt road underlay on scene so there's never a blue void under streets
    this.visualGroup.add(groundMesh);

    const groundBody = new CANNON.Body({
      mass: 0,
      material: this.worldMaterial,
    });
    groundBody.addShape(
      new CANNON.Box(new CANNON.Vec3(CITY_HALF_EXTENT, 1, CITY_HALF_EXTENT))
    );
    groundBody.position.set(0, -1, 0);
    this.world.addBody(groundBody);
    this.buildingBodies.push(groundBody);
  }

  buildRoadMarkings() {
    const markingGroup = new THREE.Group();
    const roadCenters = [];
    for (let i = -GRID_HALF; i <= GRID_HALF + 1; i++) {
      roadCenters.push(i * STEP - STEP / 2);
    }

    const yellowMat = new THREE.MeshBasicMaterial({ color: '#c49622' });
    const whiteMat = new THREE.MeshBasicMaterial({ color: '#9aa2ab' });
    const dashGeoX = new THREE.PlaneGeometry(3.2, 0.22);
    const dashGeoZ = new THREE.PlaneGeometry(0.22, 3.2);

    for (const roadPos of roadCenters) {
      for (let b = -GRID_HALF; b <= GRID_HALF; b++) {
        const blockCenter = b * STEP;
        for (let offset = -13; offset <= 13; offset += 6.5) {
          const dashX = new THREE.Mesh(dashGeoX, yellowMat);
          dashX.rotation.x = -Math.PI / 2;
          dashX.position.set(blockCenter + offset, 0.015, roadPos);
          markingGroup.add(dashX);

          const dashZ = new THREE.Mesh(dashGeoZ, yellowMat);
          dashZ.rotation.x = -Math.PI / 2;
          dashZ.position.set(roadPos, 0.015, blockCenter + offset);
          markingGroup.add(dashZ);
        }
      }
    }

    const stripeGeoH = new THREE.PlaneGeometry(1.6, 0.45);
    const stripeGeoV = new THREE.PlaneGeometry(0.45, 1.6);
    for (const rx of roadCenters) {
      for (const rz of roadCenters) {
        for (let s = -4; s <= 4; s += 2) {
          const m1 = new THREE.Mesh(stripeGeoH, whiteMat);
          m1.rotation.x = -Math.PI / 2;
          m1.position.set(rx - 7.5, 0.016, rz + s);
          markingGroup.add(m1);

          const m3 = new THREE.Mesh(stripeGeoV, whiteMat);
          m3.rotation.x = -Math.PI / 2;
          m3.position.set(rx + s, 0.016, rz - 7.5);
          markingGroup.add(m3);
        }
      }
    }

    this.visualGroup.add(markingGroup);
  }

  buildCityBlocks() {
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: createSidewalkTexture(this.rng),
      roughness: 0.85,
      metalness: 0.05,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: '#20242a',
      roughness: 0.95,
    });

    for (let gx = -GRID_HALF; gx <= GRID_HALF; gx++) {
      for (let gz = -GRID_HALF; gz <= GRID_HALF; gz++) {
        const cx = gx * STEP;
        const cz = gz * STEP;

        // Raised sidewalk slab
        const swGeo = new THREE.BoxGeometry(
          BLOCK_SIZE,
          SIDEWALK_HEIGHT,
          BLOCK_SIZE
        );
        const swMesh = new THREE.Mesh(swGeo, sidewalkMat);
        swMesh.position.set(cx, SIDEWALK_HEIGHT / 2, cz);
        swMesh.receiveShadow = true;
        swMesh.castShadow = true;
        this.visualGroup.add(swMesh);

        const swBody = new CANNON.Body({
          mass: 0,
          material: this.worldMaterial,
        });
        swBody.addShape(
          new CANNON.Box(
            new CANNON.Vec3(BLOCK_SIZE / 2, SIDEWALK_HEIGHT / 2, BLOCK_SIZE / 2)
          )
        );
        swBody.position.set(cx, SIDEWALK_HEIGHT / 2, cz);
        this.world.addBody(swBody);
        this.sidewalkBodies.push(swBody);

        if (PARK_BLOCKS.has(`${gx},${gz}`)) {
          this.buildParkBlock(cx, cz);
        } else {
          this.populateBlockBuildings(cx, cz, roofMat, gx, gz);
        }
      }
    }
  }

  buildParkBlock(cx, cz) {
    const grass = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK_SIZE - 4, 0.08, BLOCK_SIZE - 4),
      new THREE.MeshStandardMaterial({ color: '#2d4732', roughness: 0.95 })
    );
    grass.position.set(cx, SIDEWALK_HEIGHT + 0.04, cz);
    grass.receiveShadow = true;
    this.visualGroup.add(grass);

    const pathMat = new THREE.MeshStandardMaterial({
      color: '#a69b84',
      roughness: 0.95,
    });
    const eastWestPath = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK_SIZE - 6, 0.06, 2.2),
      pathMat
    );
    eastWestPath.position.set(cx, SIDEWALK_HEIGHT + 0.07, cz);
    const northSouthPath = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.06, BLOCK_SIZE - 6),
      pathMat
    );
    northSouthPath.position.set(cx, SIDEWALK_HEIGHT + 0.07, cz);
    this.visualGroup.add(eastWestPath, northSouthPath);

    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3525', roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2a5934', roughness: 0.9 });
    const benchMat = new THREE.MeshStandardMaterial({ color: '#725237', roughness: 0.86 });
    const benchLegMat = new THREE.MeshStandardMaterial({
      color: '#30363d',
      roughness: 0.72,
      metalness: 0.35,
    });
    const treeOffsets = [
      [-10, -10], [10, -10], [-10, 10], [10, 10], [-10, 0], [10, 0],
    ];
    for (const [tx, tz] of treeOffsets) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 2.8, 6), trunkMat);
      trunk.position.set(cx + tx, SIDEWALK_HEIGHT + 1.2, cz + tz);
      trunk.castShadow = true;
      const leaves = new THREE.Mesh(new THREE.ConeGeometry(2.3, 4.2, 7), leafMat);
      leaves.position.set(cx + tx, SIDEWALK_HEIGHT + 3.8, cz + tz);
      leaves.castShadow = true;
      this.visualGroup.add(trunk, leaves);
    }

    for (const side of [-1, 1]) {
      const benchX = cx + side * 7;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(3, 0.18, 0.55), benchMat);
      seat.position.set(benchX, SIDEWALK_HEIGHT + 0.65, cz);
      const back = new THREE.Mesh(new THREE.BoxGeometry(3, 0.8, 0.16), benchMat);
      back.position.set(benchX, SIDEWALK_HEIGHT + 1.02, cz - 0.24);
      const legs = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.62, 0.16), benchLegMat);
      legs.position.set(benchX, SIDEWALK_HEIGHT + 0.31, cz);
      this.visualGroup.add(seat, back, legs);
    }
  }

  populateBlockBuildings(blockX, blockZ, roofMat, gx, gz) {
    const splitX = this.rng() < 0.7;
    const splitZ = this.rng() < 0.7;

    const xSlots = splitX ? [-6.5, 6.5] : [0];
    const zSlots = splitZ ? [-6.5, 6.5] : [0];
    const baseW = splitX ? 11.0 : 24.0;
    const baseD = splitZ ? 11.0 : 24.0;

    for (const ox of xSlots) {
      for (const oz of zSlots) {
        // Reserve front-left lot on block (46, 0) for Pay 'n' Spray garage
        if (gx === 1 && gz === 0 && ox <= 0 && oz >= 0) {
          continue;
        }
        const w = baseW - this.rng() * 1.4;
        const d = baseD - this.rng() * 1.4;
        const districtDistance = Math.max(Math.abs(gx), Math.abs(gz));
        const minStories = districtDistance <= 1 ? 7 : districtDistance <= 2 ? 5 : 2;
        const maxStories = districtDistance <= 1 ? 14 : districtDistance <= 2 ? 10 : 6;
        const stories =
          minStories + Math.floor(this.rng() * (maxStories - minStories + 1));
        const h = stories * 3.6;

        const color =
          BUILDING_PALETTE[Math.floor(this.rng() * BUILDING_PALETTE.length)];
        const cols = Math.max(2, Math.round(w / 2.6));
        const wallTex = createBuildingTexture(color, cols, stories, this.rng);

        const wallMat = new THREE.MeshStandardMaterial({
          map: wallTex,
          roughness: 0.88,
          metalness: 0.05,
        });

        const materials = [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat];
        const bMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), materials);
        const bx = blockX + ox;
        const bz = blockZ + oz;
        const by = SIDEWALK_HEIGHT + h / 2;

        bMesh.position.set(bx, by, bz);
        bMesh.castShadow = true;
        bMesh.receiveShadow = true;
        this.visualGroup.add(bMesh);

        // Rooftop AC / Water Tower detail on taller buildings
        if (stories >= 5 && this.rng() < 0.55) {
          const ac = new THREE.Mesh(this.roofAcGeometry, roofMat);
          ac.scale.set(w * 0.35, 1, d * 0.35);
          ac.position.set(bx, SIDEWALK_HEIGHT + h + 0.7, bz);
          ac.castShadow = true;
          this.visualGroup.add(ac);
        }

        if (stories >= 7 && this.rng() < 0.38) {
          const tank = new THREE.Mesh(this.roofTankGeometry, this.roofTankMaterial);
          tank.position.set(
            bx + (this.rng() - 0.5) * w * 0.4,
            SIDEWALK_HEIGHT + h + 1.0,
            bz + (this.rng() - 0.5) * d * 0.4
          );
          tank.castShadow = true;
          this.visualGroup.add(tank);
        }

        const bBody = new CANNON.Body({
          mass: 0,
          material: this.worldMaterial,
        });
        bBody.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
        bBody.position.set(bx, by, bz);
        this.world.addBody(bBody);
        this.buildingBodies.push(bBody);
      }
    }
  }

  /**
   * Iconic GTA III Portland Elevated L-Train Viaduct along x = -23
   */
  buildElevatedTrainTrack() {
    const trackX = -23;
    const trackY = 6.8;
    const concreteMat = new THREE.MeshStandardMaterial({
      color: '#4b525c',
      roughness: 0.9,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#2c323a',
      roughness: 0.65,
      metalness: 0.5,
    });

    const span = CITY_HALF_EXTENT * 2 - 16;
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.7, span),
      steelMat
    );
    deck.position.set(trackX, trackY, 0);
    deck.castShadow = true;
    this.visualGroup.add(deck);

    for (let z = -CITY_HALF_EXTENT + 28; z <= CITY_HALF_EXTENT - 28; z += 28) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, trackY, 1.4),
        concreteMat
      );
      pillar.position.set(trackX, trackY / 2, z);
      pillar.castShadow = true;
      this.visualGroup.add(pillar);

      const pBody = new CANNON.Body({ mass: 0, material: this.worldMaterial });
      pBody.addShape(new CANNON.Box(new CANNON.Vec3(0.7, trackY / 2, 0.7)));
      pBody.position.set(trackX, trackY / 2, z);
      this.world.addBody(pBody);
      this.buildingBodies.push(pBody);
    }
  }

  buildStreetlightsAndNeon() {
    const poleMat = new THREE.MeshStandardMaterial({
      color: '#2b3038',
      roughness: 0.6,
      metalness: 0.5,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffdf88' });
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 5.2, 6);
    const armGeo = new THREE.BoxGeometry(1.4, 0.1, 0.1);
    const bulbGeo = new THREE.BoxGeometry(0.45, 0.12, 0.25);

    const lampCoords = [];
    for (let gx = -GRID_HALF; gx <= GRID_HALF; gx++) {
      for (let gz = -GRID_HALF; gz <= GRID_HALF; gz++) {
        const side = (gx + gz) % 2 === 0 ? 1 : -1;
        lampCoords.push([
          gx * STEP + side * (BLOCK_SIZE / 2 - 0.5),
          gz * STEP + BLOCK_SIZE / 2 - 0.5,
        ]);
      }
    }

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCoords.length);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, lampCoords.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampCoords.length);
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const unitScale = new THREE.Vector3(1, 1, 1);
    let accentLights = 0;

    lampCoords.forEach(([lx, lz], idx) => {
      const dir = lx < 0 ? 1 : -1;
      matrix.compose(
        new THREE.Vector3(lx, SIDEWALK_HEIGHT + 2.6, lz),
        rotation,
        unitScale
      );
      poles.setMatrixAt(idx, matrix);
      matrix.compose(
        new THREE.Vector3(lx + dir * 0.65, SIDEWALK_HEIGHT + 5.15, lz),
        rotation,
        unitScale
      );
      arms.setMatrixAt(idx, matrix);
      matrix.compose(
        new THREE.Vector3(lx + dir * 1.15, SIDEWALK_HEIGHT + 5.08, lz),
        rotation,
        unitScale
      );
      bulbs.setMatrixAt(idx, matrix);

      if (Math.hypot(lx, lz) < STEP * 1.6 && accentLights < 8) {
        const light = new THREE.PointLight('#ffcc66', 22, 26, 1.4);
        light.position.set(lx + dir * 1.15, SIDEWALK_HEIGHT + 4.8, lz);
        this.visualGroup.add(light);
        accentLights++;
      }
    });
    poles.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    poles.castShadow = true;
    this.visualGroup.add(poles, arms, bulbs);

    const neonSpecs = [
      { text: 'AMMU-NATION', color: '#ff3b5c', x: -6.5, y: 4.5, z: 12.2, rotY: 0 },
      { text: "LUIGI'S CLUB", color: '#38e8ff', x: 6.5, y: 5.0, z: 12.2, rotY: 0 },
      { text: '24/7 DINER', color: '#ffaa2b', x: -12.2, y: 4.2, z: -6.5, rotY: -Math.PI / 2 },
      { text: 'HEAD RADIO', color: '#b55cff', x: 12.2, y: 5.4, z: -6.5, rotY: Math.PI / 2 },
      {
        text: "8-BALL'S",
        color: '#ff5238',
        x: STEP - 6.5,
        y: 4.5,
        z: -STEP + 11.8,
        rotY: 0,
      },
    ];

    for (const n of neonSpecs) {
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6, 1.15),
        new THREE.MeshBasicMaterial({
          map: createNeonSignTexture(n.text, n.color),
          side: THREE.DoubleSide,
        })
      );
      sign.position.set(n.x, n.y, n.z);
      sign.rotation.y = n.rotY;
      this.visualGroup.add(sign);

      const glow = new THREE.PointLight(n.color, 12, 14, 1.5);
      glow.position.set(
        n.x + Math.sin(n.rotY) * 1.0,
        n.y,
        n.z + Math.cos(n.rotY) * 1.0
      );
      this.visualGroup.add(glow);
    }
  }

  buildBoundaryBarriers() {
    const wallHeight = 3;
    const thickness = 2;
    const span = CITY_HALF_EXTENT * 2;
    const walls = [
      { x: 0, z: -CITY_HALF_EXTENT - thickness / 2, w: span, d: thickness },
      { x: 0, z: CITY_HALF_EXTENT + thickness / 2, w: span, d: thickness },
      { x: -CITY_HALF_EXTENT - thickness / 2, z: 0, w: thickness, d: span },
      { x: CITY_HALF_EXTENT + thickness / 2, z: 0, w: thickness, d: span },
    ];

    for (const wall of walls) {
      const body = new CANNON.Body({ mass: 0, material: this.worldMaterial });
      body.addShape(
        new CANNON.Box(new CANNON.Vec3(wall.w / 2, wallHeight / 2, wall.d / 2))
      );
      body.position.set(wall.x, wallHeight / 2, wall.z);
      this.world.addBody(body);
      this.buildingBodies.push(body);
    }
  }

  /**
   * Builds 2D triangle arrays compatible with Minimap.setAtlasData() so the
   * tactical radar & interactive World Map render cleanly even in fallback mode.
   */
  getMinimapAtlasData() {
    const pushQuad = (arr, x1, z1, x2, z2) => {
      arr.push(x1, z1, x2, z1, x2, z2);
      arr.push(x1, z1, x2, z2, x1, z2);
    };

    const land = [];
    const parks = [];
    const buildings = [];
    const roads = [];

    const E = CITY_HALF_EXTENT;
    pushQuad(land, -E, -E, E, E);

    // Street grid strips along X and Z between city blocks
    for (let g = -GRID_HALF; g <= GRID_HALF + 1; g++) {
      const roadCenter = g * STEP - STEP / 2;
      pushQuad(roads, -E, roadCenter - ROAD_WIDTH / 2, E, roadCenter + ROAD_WIDTH / 2);
      pushQuad(roads, roadCenter - ROAD_WIDTH / 2, -E, roadCenter + ROAD_WIDTH / 2, E);
    }

    // Parks & building blocks
    for (let gx = -GRID_HALF; gx <= GRID_HALF; gx++) {
      for (let gz = -GRID_HALF; gz <= GRID_HALF; gz++) {
        const cx = gx * STEP;
        const cz = gz * STEP;
        const half = BLOCK_SIZE / 2;
        if (PARK_BLOCKS.has(`${gx},${gz}`)) {
          pushQuad(parks, cx - half, cz - half, cx + half, cz + half);
        } else {
          pushQuad(buildings, cx - half + 2, cz - half + 2, cx + half - 2, cz + half - 2);
        }
      }
    }

    return {
      land: new Float32Array(land),
      parks: new Float32Array(parks),
      buildings: new Float32Array(buildings),
      roads: new Float32Array(roads),
      districts: [
        { name: 'PORTLAND DOWNTOWN', x: 0, z: 0 },
        { name: 'RED LIGHT DISTRICT', x: -STEP * 2, z: -STEP * 2 },
        { name: 'CHINATOWN', x: STEP * 2, z: STEP * 2 },
        { name: 'CALLAHAN HARBOR', x: -STEP * 2, z: STEP * 2 },
      ],
    };
  }
}
