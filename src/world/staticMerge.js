import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merges all descendant meshes of `root` that share material + shadow
 * flags into one mesh per group, baking each mesh's root-relative world
 * transform into the geometry. The streamed GTA region clones one
 * multi-mesh template per map instance (~500 instances); merging cuts
 * that from ~1000 draw calls to one per material per chunk (or one
 * per material when chunking is disabled).
 *
 * With `chunkSize > 0`, groups are further split by a uniform spatial
 * grid so each merged mesh stays local and Three.js frustum culling can
 * still discard off-screen regions (merging an entire 520m stream into a
 * single bounding volume currently disables culling for the map).
 * Each chunk is exposed as a Group so callers can register it with the
 * occlusion culler using the chunk's root-local Box3.
 *
 * @returns {{mergedGroups:number, removedMeshes:number, keptMeshes:number, chunks:Array<{object:import('three').Object3D, localBox:import('three').Box3}>}}
 */
export function mergeStaticMeshes(root, { chunkSize = 0 } = {}) {
  const stats = { mergedGroups: 0, removedMeshes: 0, keptMeshes: 0, chunks: 0 };
  root.updateMatrixWorld(true);
  const rootInverse = root.matrixWorld.clone().invert();

  const meshes = [];
  root.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj);
  });

  const infos = [];
  for (const mesh of meshes) {
    if (!mesh.geometry || Array.isArray(mesh.material) || !mesh.material) {
      stats.keptMeshes++;
      continue;
    }
    if (mesh.geometry.morphAttributes && Object.keys(mesh.geometry.morphAttributes).length > 0) {
      stats.keptMeshes++;
      continue;
    }
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) {
      stats.keptMeshes++;
      continue;
    }
    const attrs = Object.keys(mesh.geometry.attributes).sort().join(',');
    const materialKey = [
      mesh.material.uuid,
      mesh.castShadow ? 1 : 0,
      mesh.receiveShadow ? 1 : 0,
      mesh.geometry.index ? 'i' : 'n',
      attrs,
    ].join('|');

    const rootBox = mesh.geometry.boundingBox
      .clone()
      .applyMatrix4(mesh.matrixWorld)
      .applyMatrix4(rootInverse);

    let cellKey = '';
    if (chunkSize > 0) {
      const center = rootBox.getCenter(new THREE.Vector3());
      cellKey = `${Math.floor(center.x / chunkSize)},${Math.floor(center.y / chunkSize)},${Math.floor(center.z / chunkSize)}`;
    }

    infos.push({ mesh, rootBox, cellKey, key: (cellKey ? `${cellKey}|` : '') + materialKey });
  }

  // Union of every mesh per cell, used as the culling volume for the chunk.
  const cellBoxes = new Map();
  if (chunkSize > 0) {
    for (const info of infos) {
      if (!info.cellKey) continue;
      let box = cellBoxes.get(info.cellKey);
      if (!box) {
        box = new THREE.Box3();
        cellBoxes.set(info.cellKey, box);
      }
      box.union(info.rootBox);
    }
  }

  const groups = new Map();
  for (const info of infos) {
    let group = groups.get(info.key);
    if (!group) {
      group = [];
      groups.set(info.key, group);
    }
    group.push(info);
  }

  const chunkGroups = new Map(); // cellKey -> { group, box }
  const chunks = [];
  for (const group of groups.values()) {
    if (group.length < 2) {
      stats.keptMeshes += group.length;
      continue;
    }
    const baked = [];
    for (const info of group) {
      const geo = info.mesh.geometry.clone();
      geo.applyMatrix4(info.mesh.matrixWorld);
      geo.applyMatrix4(rootInverse);
      baked.push(geo);
    }
    const mergedGeo = mergeGeometries(baked, false);
    if (!mergedGeo) {
      for (const geo of baked) geo.dispose();
      stats.keptMeshes += group.length;
      continue;
    }
    const first = group[0].mesh;
    const merged = new THREE.Mesh(mergedGeo, first.material);
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    merged.matrixAutoUpdate = false;
    merged.updateMatrix();

    let target = root;
    if (chunkSize > 0 && group[0].cellKey) {
      let chunk = chunkGroups.get(group[0].cellKey);
      if (!chunk) {
        const chunkRoot = new THREE.Group();
        chunkRoot.name = `static-chunk-${group[0].cellKey}`;
        chunk = { group: chunkRoot, box: cellBoxes.get(group[0].cellKey)?.clone() || new THREE.Box3() };
        chunkGroups.set(group[0].cellKey, chunk);
        root.add(chunkRoot);
        chunks.push(chunk);
      }
      target = chunk.group;
    }
    target.add(merged);

    for (const info of group) {
      info.mesh.parent?.remove(info.mesh);
      stats.removedMeshes++;
    }
    stats.mergedGroups++;
  }

  stats.chunks = chunks.length;
  return { ...stats, chunks: chunks.map(({ group, box }) => ({ object: group, localBox: box })) };
}
