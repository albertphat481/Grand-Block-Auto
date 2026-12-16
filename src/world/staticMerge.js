import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merges all descendant meshes of `root` that share material + shadow
 * flags into one mesh per group, baking each mesh's root-relative world
 * transform into the geometry. The streamed GTA region clones one
 * multi-mesh template per map instance (~500 instances); merging cuts
 * that from ~1000 draw calls to one per material. Meshes with array
 * materials, morphs, or mixed attribute sets are left untouched, as are
 * single-mesh groups. Merging is all-or-nothing per group: if
 * mergeGeometries rejects a group, the originals stay.
 *
 * @returns {{mergedGroups:number, removedMeshes:number, keptMeshes:number}}
 */
export function mergeStaticMeshes(root) {
  const stats = { mergedGroups: 0, removedMeshes: 0, keptMeshes: 0 };
  root.updateMatrixWorld(true);
  const rootInverse = root.matrixWorld.clone().invert();

  const meshes = [];
  root.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj);
  });

  const groups = new Map();
  for (const mesh of meshes) {
    if (!mesh.geometry || Array.isArray(mesh.material) || !mesh.material) {
      stats.keptMeshes++;
      continue;
    }
    if (mesh.geometry.morphAttributes && Object.keys(mesh.geometry.morphAttributes).length > 0) {
      stats.keptMeshes++;
      continue;
    }
    const attrs = Object.keys(mesh.geometry.attributes).sort().join(',');
    const key = [
      mesh.material.uuid,
      mesh.castShadow ? 1 : 0,
      mesh.receiveShadow ? 1 : 0,
      mesh.geometry.index ? 'i' : 'n',
      attrs,
    ].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(mesh);
  }

  for (const group of groups.values()) {
    if (group.length < 2) {
      stats.keptMeshes += group.length;
      continue;
    }
    const baked = [];
    for (const mesh of group) {
      const geo = mesh.geometry.clone();
      const rel = rootInverse.clone().multiply(mesh.matrixWorld);
      geo.applyMatrix4(rel);
      baked.push(geo);
    }
    const mergedGeo = mergeGeometries(baked, false);
    if (!mergedGeo) {
      for (const geo of baked) geo.dispose();
      stats.keptMeshes += group.length;
      continue;
    }
    const first = group[0];
    const merged = new THREE.Mesh(mergedGeo, first.material);
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    merged.matrixAutoUpdate = false;
    merged.updateMatrix();
    root.add(merged);
    for (const mesh of group) {
      mesh.parent?.remove(mesh);
      stats.removedMeshes++;
    }
    stats.mergedGroups++;
  }

  return stats;
}
