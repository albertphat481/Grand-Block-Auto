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
    this.worldRoot = new THREE.Group();
    this.worldRoot.rotation.x = -Math.PI / 2;
    this.scene.add(this.worldRoot);
  }

  async init() {
    await this.assets.init();

    // Load default.ide (contains vehicles, peds, generic props)
    try {
      const defIde = await fetchText('/game/DATA/default.ide');
      parseIde(defIde, this.modelDb);
    } catch (e) {
      console.warn('Could not load default.ide:', e);
    }

    // Load gta3.dat and Portland IDEs
    const datText = await fetchText('/game/DATA/gta3.dat');
    const { ides } = parseGtaDat(datText);
    const portlandIdes = ides.filter((p) => {
      const u = p.toUpperCase();
      return (
        u.includes('GENERIC') ||
        u.includes('INDUST') ||
        u.includes('INDROADS')
      );
    });

    await Promise.all(
      portlandIdes.map(async (rel) => {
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
   * Streams Portland NW district buildings & roads into the scene
   * and builds Cannon-es colliders for buildings.
   * @param {(msg: string) => void} [onProgress]
   */
  async loadPortland(onProgress) {
    onProgress?.('Đang đọc dữ liệu bản đồ Portland (INDUSTNW.IPL)...');
    const iplText = await fetchText('/game/DATA/MAPS/INDUSTNW/INDUSTNW.IPL');
    const allInstances = parseIpl(iplText);

    const filtered = allInstances.filter((inst) => {
      const name = inst.modelName.toLowerCase();
      if (name.startsWith('lod')) return false;
      return this.modelDb.has(name);
    });

    // Prioritize roads, land, and main buildings
    filtered.sort((a, b) => {
      const score = (n) => {
        const l = n.toLowerCase();
        if (l.includes('land') || l.includes('road')) return 0;
        if (l.includes('build') || l.includes('tower') || l.includes('rail')) return 1;
        return 2;
      };
      return score(a.modelName) - score(b.modelName);
    });

    const toLoad = filtered.slice(0, 180);
    const uniqueModels = new Map();
    for (const inst of toLoad) {
      const k = inst.modelName.toLowerCase();
      if (!uniqueModels.has(k)) uniqueModels.set(k, []);
      uniqueModels.get(k).push(inst);
    }

    let done = 0;
    const total = uniqueModels.size;
    const placedMeshes = [];
    const centroid = new THREE.Vector3();
    let count = 0;

    for (const [key, instList] of uniqueModels) {
      const entry = this.modelDb.get(key);
      done++;
      if (done % 10 === 0 || done === total) {
        onProgress?.(`Đang tải Liberty City (${done}/${total}): ${entry.modelName}`);
      }

      const template = await this.assets.buildModel(entry.modelName, entry.txdName, {
        subdivision: 0,
        useNormalMaps: false,
        isVehicle: false,
        castShadow: true,
        receiveShadow: true,
      });
      if (!template) continue;

      for (const inst of instList) {
        const clone = template.clone();
        clone.position.set(inst.pos[0], inst.pos[1], inst.pos[2]);
        clone.scale.set(inst.scale[0], inst.scale[1], inst.scale[2]);
        clone.quaternion.set(inst.quat[0], inst.quat[1], inst.quat[2], inst.quat[3]);
        clone.userData.gtaName = entry.modelName.toLowerCase();
        this.worldRoot.add(clone);
        placedMeshes.push(clone);

        centroid.x += inst.pos[0];
        centroid.y += inst.pos[2];
        centroid.z += -inst.pos[1];
        count++;
      }
    }

    if (count > 0) {
      centroid.divideScalar(count);
      // Center Portland around (0, 0, 0) so game spawn/roads align cleanly
      this.worldRoot.position.set(-centroid.x, -centroid.y + 0.5, -centroid.z);
      this.worldRoot.updateMatrixWorld(true);

      // Generate static Cannon-es box colliders for real GTA III buildings
      const box = new THREE.Box3();
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();

      for (const mesh of placedMeshes) {
        const name = mesh.userData.gtaName || '';
        if (name.includes('road') || name.includes('land') || name.includes('ground')) {
          continue;
        }
        box.setFromObject(mesh);
        box.getSize(size);
        box.getCenter(center);

        // Skip huge terrain/sky wrappers or tiny props, and keep spawn intersection clear
        if (size.y < 2.2 || size.x > 75 || size.z > 75) continue;
        if (Math.hypot(center.x, center.z - 20) < 16) continue;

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
