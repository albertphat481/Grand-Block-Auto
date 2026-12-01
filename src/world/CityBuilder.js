import * as THREE from 'three';
import * as CANNON from 'cannon-es';

const BLOCK_SIZE = 28;
const ROAD_WIDTH = 12;
const STEP = BLOCK_SIZE + ROAD_WIDTH; // 40m center-to-center
const CITY_HALF_EXTENT = 66; // 3*28 + 4*12 = 132m total (-66 to +66)
const SIDEWALK_HEIGHT = 0.16;

// Classic GTA III muted, gritty urban palette
const BUILDING_PALETTE = [
  '#6e3b36', // weathered brick red
  '#525962', // concrete slate
  '#7d6741', // industrial ochre
  '#4a5543', // muted olive
  '#3b4b59', // dark steel blue
  '#59473c', // gritty brown
  '#6d7175', // pale cement
];

// Deterministic PRNG so the 3x3 city layout is consistent every load
function createRng(seed = 2001) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates a crisp PS2/GTA-III style low-poly building facade texture
 * with brick/concrete grain and lit/unlit window grids.
 */
function createBuildingTexture(baseColorHex, cols, rows, rng) {
  const cellW = 16;
  const cellH = 20;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext('2d');

  // Base wall color
  ctx.fillStyle = baseColorHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle brick/concrete grain noise
  for (let i = 0; i < canvas.width * canvas.height * 0.14; i++) {
    const nx = Math.floor(rng() * canvas.width);
    const ny = Math.floor(rng() * canvas.height);
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.1)';
    ctx.fillRect(nx, ny, 2, 1);
  }

  // Horizontal floor ledges
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, r * cellH, canvas.width, 2);
  }

  // Windows
  for (let r = 0; r < rows; r++) {
    const isGroundFloor = r === rows - 1;
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + 4;
      const wy = r * cellH + 5;
      const ww = cellW - 8;
      const wh = cellH - 9;

      // Window frame
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(wx - 1, wy - 1, ww + 2, wh + 2);

      if (isGroundFloor) {
        ctx.fillStyle = '#14181e';
        ctx.fillRect(wx - 1, wy, ww + 2, wh + 3);
      } else {
        const lit = rng() < 0.28;
        ctx.fillStyle = lit ? '#e0b052' : '#181e26';
        ctx.fillRect(wx, wy, ww, wh);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Generates a grainy wet asphalt texture that tiles across the city ground.
 */
function createAsphaltTexture(rng) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#22262d';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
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

  // Concrete slab grid lines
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

  for (let i = 0; i < 700; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 1, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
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
  ctx.font = '900 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CityBuilder {
  /**
   * @param {THREE.Scene} scene
   * @param {CANNON.World} world
   * @param {CANNON.Material} worldMaterial
   */
  constructor(scene, world, worldMaterial) {
    this.scene = scene;
    this.world = world;
    this.worldMaterial = worldMaterial;
    this.buildingBodies = [];
    this.rng = createRng(10222001); // GTA III release date seed
  }

  build() {
    this.buildGroundAndRoads();
    this.buildRoadMarkings();
    this.buildCityBlocks();
    this.buildStreetlightsAndNeon();
    this.buildBoundaryBarriers();
  }

  buildGroundAndRoads() {
    // Visual wet asphalt base (slightly glossy to reflect streetlights & neon)
    const groundGeo = new THREE.BoxGeometry(
      CITY_HALF_EXTENT * 2,
      2,
      CITY_HALF_EXTENT * 2
    );
    const groundMat = new THREE.MeshStandardMaterial({
      map: createAsphaltTexture(this.rng),
      roughness: 0.34,
      metalness: 0.18,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.set(0, -1, 0);
    groundMesh.receiveShadow = true;
    this.scene.add(groundMesh);

    // Physics ground slab (top surface at y = 0)
    const groundBody = new CANNON.Body({
      mass: 0,
      material: this.worldMaterial,
    });
    groundBody.addShape(
      new CANNON.Box(new CANNON.Vec3(CITY_HALF_EXTENT, 1, CITY_HALF_EXTENT))
    );
    groundBody.position.set(0, -1, 0);
    this.world.addBody(groundBody);
  }

  buildRoadMarkings() {
    const markingGroup = new THREE.Group();
    const roadCenters = [-60, -20, 20, 60];
    const yellowMat = new THREE.MeshBasicMaterial({ color: '#b58d2b' });
    const whiteMat = new THREE.MeshBasicMaterial({ color: '#8f969e' });

    const dashGeoX = new THREE.PlaneGeometry(3.0, 0.22);
    const dashGeoZ = new THREE.PlaneGeometry(0.22, 3.0);

    // Dashed yellow centerlines along road segments between intersections
    for (const roadPos of roadCenters) {
      for (const blockCenter of [-40, 0, 40]) {
        for (let offset = -12; offset <= 12; offset += 6) {
          // Horizontal road (along X)
          const dashX = new THREE.Mesh(dashGeoX, yellowMat);
          dashX.rotation.x = -Math.PI / 2;
          dashX.position.set(blockCenter + offset, 0.015, roadPos);
          markingGroup.add(dashX);

          // Vertical road (along Z)
          const dashZ = new THREE.Mesh(dashGeoZ, yellowMat);
          dashZ.rotation.x = -Math.PI / 2;
          dashZ.position.set(roadPos, 0.015, blockCenter + offset);
          markingGroup.add(dashZ);
        }
      }
    }

    // Crosswalk stripes at inner intersections
    const stripeGeoH = new THREE.PlaneGeometry(1.6, 0.45);
    const stripeGeoV = new THREE.PlaneGeometry(0.45, 1.6);
    for (const rx of roadCenters) {
      for (const rz of roadCenters) {
        for (let s = -4; s <= 4; s += 2) {
          if (rx > -60) {
            const m1 = new THREE.Mesh(stripeGeoH, whiteMat);
            m1.rotation.x = -Math.PI / 2;
            m1.position.set(rx - 6.8, 0.016, rz + s);
            markingGroup.add(m1);
          }
          if (rx < 60) {
            const m2 = new THREE.Mesh(stripeGeoH, whiteMat);
            m2.rotation.x = -Math.PI / 2;
            m2.position.set(rx + 6.8, 0.016, rz + s);
            markingGroup.add(m2);
          }
          if (rz > -60) {
            const m3 = new THREE.Mesh(stripeGeoV, whiteMat);
            m3.rotation.x = -Math.PI / 2;
            m3.position.set(rx + s, 0.016, rz - 6.8);
            markingGroup.add(m3);
          }
          if (rz < 60) {
            const m4 = new THREE.Mesh(stripeGeoV, whiteMat);
            m4.rotation.x = -Math.PI / 2;
            m4.position.set(rx + s, 0.016, rz + 6.8);
            markingGroup.add(m4);
          }
        }
      }
    }

    this.scene.add(markingGroup);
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

    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        const cx = gx * STEP;
        const cz = gz * STEP;

        // 1. Raised sidewalk slab (28 x 0.16 x 28)
        const swGeo = new THREE.BoxGeometry(
          BLOCK_SIZE,
          SIDEWALK_HEIGHT,
          BLOCK_SIZE
        );
        const swMesh = new THREE.Mesh(swGeo, sidewalkMat);
        swMesh.position.set(cx, SIDEWALK_HEIGHT / 2, cz);
        swMesh.receiveShadow = true;
        swMesh.castShadow = true;
        this.scene.add(swMesh);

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

        // 2. Multi-story boxy buildings inside the block (leaving ~3m sidewalk margin)
        this.populateBlockBuildings(cx, cz, roofMat);
      }
    }
  }

  populateBlockBuildings(blockX, blockZ, roofMat) {
    // Subdivide each 22x22 inner lot into 2x2 or 1x2 building footprints for variety
    const splitX = this.rng() < 0.65;
    const splitZ = this.rng() < 0.65;

    const xSlots = splitX ? [-5.5, 5.5] : [0];
    const zSlots = splitZ ? [-5.5, 5.5] : [0];
    const baseW = splitX ? 9.5 : 20.5;
    const baseD = splitZ ? 9.5 : 20.5;

    for (const ox of xSlots) {
      for (const oz of zSlots) {
        // Reserve front-left lot on block (40, 0) for Pay 'n' Spray garage
        if (blockX === 40 && blockZ === 0 && ox <= 0 && oz >= 0) {
          continue;
        }
        const w = baseW - this.rng() * 1.4;
        const d = baseD - this.rng() * 1.4;
        const stories = 2 + Math.floor(this.rng() * 5); // 2 to 6 stories
        const h = stories * 3.6;

        const color =
          BUILDING_PALETTE[Math.floor(this.rng() * BUILDING_PALETTE.length)];
        const cols = Math.max(2, Math.round(w / 2.6));
        const rows = stories;
        const wallTex = createBuildingTexture(color, cols, rows, this.rng);

        const wallMat = new THREE.MeshStandardMaterial({
          map: wallTex,
          roughness: 0.88,
          metalness: 0.05,
        });

        // BoxGeometry materials: [+X, -X, +Y (roof), -Y, +Z, -Z]
        const materials = [
          wallMat,
          wallMat,
          roofMat,
          roofMat,
          wallMat,
          wallMat,
        ];

        const bGeo = new THREE.BoxGeometry(w, h, d);
        const bMesh = new THREE.Mesh(bGeo, materials);
        const bx = blockX + ox;
        const bz = blockZ + oz;
        const by = SIDEWALK_HEIGHT + h / 2;

        bMesh.position.set(bx, by, bz);
        bMesh.castShadow = true;
        bMesh.receiveShadow = true;
        this.scene.add(bMesh);

        // Static physics collider so player cannot walk through walls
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

    // Streetlamps along the central intersections
    const lampCoords = [
      [-13.5, 13.5],
      [13.5, 13.5],
      [-13.5, -13.5],
      [13.5, -13.5],
      [-26.5, 13.5],
      [26.5, 13.5],
      [-26.5, -13.5],
      [26.5, -13.5],
    ];

    lampCoords.forEach(([lx, lz], idx) => {
      const group = new THREE.Group();
      group.position.set(lx, SIDEWALK_HEIGHT, lz);

      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 2.6;
      pole.castShadow = true;
      group.add(pole);

      const dir = lx < 0 ? 1 : -1;
      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.set(dir * 0.65, 5.15, 0);
      group.add(arm);

      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(dir * 1.15, 5.08, 0);
      group.add(bulb);

      // Warm yellow streetlight pool (subset uses PointLight for performance)
      if (idx < 6) {
        const light = new THREE.PointLight('#ffcc66', 22, 24, 1.4);
        light.position.set(dir * 1.15, 4.8, 0);
        group.add(light);
      }

      this.scene.add(group);
    });

    // Neon signs mounted on buildings facing the main avenues
    const neonSpecs = [
      { text: 'AMMU-NATION', color: '#ff3b5c', x: -5.5, y: 4.5, z: 10.6, rotY: 0 },
      { text: 'CLUB LIBERTY', color: '#38e8ff', x: 5.5, y: 5.0, z: 10.6, rotY: 0 },
      { text: '24/7 DINER', color: '#ffaa2b', x: -10.6, y: 4.2, z: -5.5, rotY: -Math.PI / 2 },
      { text: 'HEAD RADIO', color: '#b55cff', x: 10.6, y: 5.4, z: -5.5, rotY: Math.PI / 2 },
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
      this.scene.add(sign);

      const glow = new THREE.PointLight(n.color, 12, 14, 1.5);
      glow.position.set(
        n.x + Math.sin(n.rotY) * 1.0,
        n.y,
        n.z + Math.cos(n.rotY) * 1.0
      );
      this.scene.add(glow);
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
      const body = new CANNON.Body({
        mass: 0,
        material: this.worldMaterial,
      });
      body.addShape(
        new CANNON.Box(new CANNON.Vec3(wall.w / 2, wallHeight / 2, wall.d / 2))
      );
      body.position.set(wall.x, wallHeight / 2, wall.z);
      this.world.addBody(body);
    }
  }
}
