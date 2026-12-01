import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { AssetManager } from '../rw/assetManager.js';
import { fetchText, parseGtaDat, parseIde, parseIpl } from '../rw/mapParser.js';

export class Gta3MapLoader {
  /**
   * @param {THREE.Scene} scene
   * @param {CANNON.World} world
   * @param {CANNON.Material} worldMaterial
   */
  constructor(scene, world, worldMaterial) {
    this.scene = scene;
    this.world = world;
    this.worldMaterial = worldMaterial;
    this.assets = new AssetManager('/game');
    this.modelDb = new Map();
    this.iplPaths = [];
    this.worldRoot = new THREE.Group();
    this.worldRoot.rotation.x = -Math.PI / 2;
    this.scene.add(this.worldRoot);
  }

  async init() {
    await this.assets.init();

    // Load default.ide (vehicles, peds, generic props)
    try {
      const defIde = await fetchText('/game/DATA/default.ide');
      parseIde(defIde, this.modelDb);
    } catch (e) {
      console.warn('Could not load default.ide:', e);
    }

    // Load ALL IDEs and IPLs from gta3.dat (Portland, Staunton, Shoreside Vale)
    const datText = await fetchText('/game/DATA/gta3.dat');
    const { ides, ipls } = parseGtaDat(datText);
    this.iplPaths = ipls.filter((p) => {
      const u = p.toUpperCase();
      return !u.endsWith('CULL.IPL') && !u.endsWith('OVERVIEW.IPL');
    });

    await Promise.all(
      ides.map(async (rel) => {
        try {
          const text = await fetchText(`/game/${rel}`);
          parseIde(text, this.modelDb);
        } catch (e) {
          console.warn(`Failed IDE ${rel}:`, e);
        }
      })
    );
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
    let roadYSum = 0;
    let roadCount = 0;

    await Promise.all(
      this.iplPaths.map(async (rel) => {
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
                roadYSum += inst.pos[2];
                roadCount++;
              }
            }
          }
        } catch (e) {
          console.warn(`Failed IPL ${rel}:`, e);
        }
      })
    );

    // Center world around Portland NW roads so real GTA III asphalt sits flush at y = 0
    if (portlandCount > 0) {
      portlandCentroid.divideScalar(portlandCount);
      const targetRoadY = roadCount > 0 ? roadYSum / roadCount : portlandCentroid.y;
      this.worldRoot.position.set(
        -portlandCentroid.x,
        -targetRoadY,
        -portlandCentroid.z
      );
      this.worldRoot.updateMatrixWorld(true);
    }

    // Sort instances by distance from Portland spawn so nearby streets & buildings appear FIRST!
    const px = portlandCentroid.x;
    const pz = portlandCentroid.z;
    allInstances.sort((a, b) => {
      const da = Math.hypot(a.pos[0] - px, -a.pos[1] - pz);
      const db = Math.hypot(b.pos[0] - px, -b.pos[1] - pz);
      return da - db;
    });

    // Group by modelName so each DFF/TXD is parsed only once
    const uniqueModels = new Map();
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    const maxUniqueModels = isMobile ? 220 : 520;
    for (const inst of allInstances) {
      const k = inst.modelName.toLowerCase();
      if (!uniqueModels.has(k)) {
        if (uniqueModels.size >= maxUniqueModels) continue;
        uniqueModels.set(k, []);
      }
      uniqueModels.get(k).push(inst);
    }

    // Protected clear zones (spawn, parked cars, hospital, Pay 'n' Spray)
    const protectedZones = [
      new THREE.Box3(new THREE.Vector3(-22, -5, 4), new THREE.Vector3(22, 30, 34)),
      new THREE.Box3(new THREE.Vector3(-56, -5, -33), new THREE.Vector3(-36, 30, -13)),
      new THREE.Box3(new THREE.Vector3(30, -5, -6), new THREE.Vector3(52, 30, 18)),
    ];

    let done = 0;
    const total = uniqueModels.size;
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();

    for (const [key, instList] of uniqueModels) {
      const entry = this.modelDb.get(key);
      done++;
      if (done % 10 === 0 || done === total) {
        const pct = Math.round((done / total) * 100);
        onProgress?.(`LIBERTY CITY ${pct}% (${done}/${total})`, done);
        await new Promise((r) => setTimeout(r, 0));
      }

      const template = await this.assets.buildModel(entry.modelName, entry.txdName, {
        subdivision: 0,
        useNormalMaps: false, // Keep fast & low RAM on mobile/iPhone
        isVehicle: false,
        castShadow: false,
        receiveShadow: true,
      });
      if (!template) continue;

      const isGround =
        key.includes('road') ||
        key.includes('land') ||
        key.includes('ground') ||
        key.includes('sea') ||
        key.includes('water');

      for (const inst of instList) {
        const clone = template.clone();
        clone.position.set(inst.pos[0], inst.pos[1], inst.pos[2]);
        clone.scale.set(inst.scale[0], inst.scale[1], inst.scale[2]);
        clone.quaternion.set(inst.quat[0], inst.quat[1], inst.quat[2], inst.quat[3]);
        this.worldRoot.add(clone);

        if (!isGround) {
          box.setFromObject(clone);
          box.getSize(size);
          box.getCenter(center);

          const overlapsProtected = protectedZones.some((z) => z.intersectsBox(box));
          if (
            !overlapsProtected &&
            size.y >= 2.2 &&
            size.x <= 65 &&
            size.z <= 65
          ) {
            const bBody = new CANNON.Body({
              mass: 0,
              material: this.worldMaterial,
            });
            bBody.addShape(
              new CANNON.Box(new CANNON.Vec3(size.x / 2, size.y / 2, size.z / 2))
            );
            bBody.position.set(center.x, center.y, center.z);
            this.world.addBody(bBody);
          }
        }
      }
    }
  }
}
