import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { mergeStaticMeshes } from '../src/world/staticMerge.js';

test('merges same-material static meshes and keeps loners untouched', () => {
  const root = new THREE.Group();
  root.position.set(100, 0, 0);
  root.scale.setScalar(2);
  const red = new THREE.MeshBasicMaterial({ color: '#ff0000' });
  const blue = new THREE.MeshBasicMaterial({ color: '#0000ff' });

  const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), red);
  a.position.set(0, 0, 0);
  const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), red);
  b.position.set(5, 0, 0);
  const loner = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), blue);
  loner.position.set(20, 0, 0);
  root.add(a, b, loner);

  const stats = mergeStaticMeshes(root);

  assert.equal(stats.mergedGroups, 1);
  assert.equal(stats.removedMeshes, 2);
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  assert.equal(meshes.length, 2);
  assert.ok(meshes.includes(loner), 'single-mesh material group stays unmerged');

  const merged = meshes.find((m) => m.material === red);
  assert.ok(merged);
  merged.geometry.computeBoundingBox();
  const bb = merged.geometry.boundingBox;
  // Baked in root-local space (not world): spans the two boxes at x=0 and x=5.
  assert.ok(Math.abs(bb.min.x - -0.5) < 1e-6, `minX=${bb.min.x}`);
  assert.ok(Math.abs(bb.max.x - 5.5) < 1e-6, `maxX=${bb.max.x}`);
});

test('does not merge meshes with different shadow flags', () => {
  const root = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial();
  const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  a.castShadow = true;
  const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  b.castShadow = false;
  root.add(a, b);

  const stats = mergeStaticMeshes(root);
  assert.equal(stats.mergedGroups, 0);
  assert.equal(stats.removedMeshes, 0);
});

test('chunked merging keeps merged meshes local to their spatial cell', () => {
  const root = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial();
  const make = (x) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    mesh.position.set(x, 0, 0);
    return mesh;
  };
  // Two pairs, well separated in x. Each pair shares a material and must
  // merge inside its own chunk instead of into one continent-sized mesh.
  root.add(make(-250), make(-240), make(250), make(260));

  const result = mergeStaticMeshes(root, { chunkSize: 100 });

  assert.equal(result.chunks.length, 2);
  assert.equal(result.mergedGroups, 2);
  assert.equal(result.removedMeshes, 4);

  // Every merged mesh lives in a chunk group, and each chunk geometry is
  // local to its cell (not a single merged volume spanning both cells).
  const chunkMeshes = [];
  root.traverse((obj) => {
    if (obj.isMesh) chunkMeshes.push(obj);
  });
  assert.equal(chunkMeshes.length, 2);

  for (const chunk of result.chunks) {
    assert.ok(chunk.localBox.isEmpty() === false);
    assert.ok(chunk.localBox.max.x - chunk.localBox.min.x < 100 + 2);
    assert.ok(chunk.object.children.length === 1);
  }

  const boxes = chunkMeshes.map((mesh) => {
    mesh.geometry.computeBoundingBox();
    return mesh.geometry.boundingBox.clone();
  });
  const left = boxes.find((b) => b.min.x < 0);
  const right = boxes.find((b) => b.min.x > 0);
  assert.ok(left, 'expected a merged mesh in the left cell');
  assert.ok(right, 'expected a merged mesh in the right cell');
  assert.ok(left.max.x < 0, 'left mesh must not cross into the right cell');
  assert.ok(right.min.x > 0, 'right mesh must not cross into the left cell');
});

test('chunked merged meshes are individually frustum cullable', () => {
  const root = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial();
  const make = (x) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    mesh.position.set(x, 0, 0);
    return mesh;
  };
  // Left cluster near the origin, right cluster far outside a narrow view.
  root.add(make(-50), make(-40), make(800), make(810));

  const result = mergeStaticMeshes(root, { chunkSize: 100 });
  assert.equal(result.chunks.length, 2);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
  camera.position.set(0, 0, 1000);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    )
  );

  const chunkMeshes = result.chunks.map((chunk) => chunk.object.children[0]);
  const centers = result.chunks.map((chunk) =>
    chunk.localBox.getCenter(new THREE.Vector3())
  );
  const nearMesh = chunkMeshes[centers.indexOf(centers.find((c) => Math.abs(c.x) < 100))];
  const farMesh = chunkMeshes[centers.indexOf(centers.find((c) => c.x > 500))];

  assert.equal(frustum.intersectsObject(nearMesh), true);
  assert.equal(frustum.intersectsObject(farMesh), false);
});

test('chunk size 0 preserves the original single-region merge', () => {
  const root = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial();
  root.add(
    new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat),
    new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat)
  );

  const result = mergeStaticMeshes(root, { chunkSize: 0 });
  assert.equal(result.mergedGroups, 1);
  assert.equal(result.chunks.length, 0);

  let meshes = 0;
  root.traverse((obj) => { if (obj.isMesh) meshes++; });
  assert.equal(meshes, 1);
});

test('chunked merging bakes transformed roots and keeps chunk boxes root-local', () => {
  const root = new THREE.Group();
  root.position.set(1000, 0, 0);
  root.scale.setScalar(2);
  root.rotation.y = Math.PI / 2;
  const mat = new THREE.MeshBasicMaterial();
  const make = (x) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    mesh.position.set(x, 0, 0);
    return mesh;
  };
  root.add(make(-250), make(-240), make(250), make(260));

  const result = mergeStaticMeshes(root, { chunkSize: 100 });
  assert.equal(result.chunks.length, 2);

  const centers = result.chunks.map((chunk) =>
    chunk.localBox.getCenter(new THREE.Vector3())
  );
  const left = centers.find((c) => c.x < 0);
  const right = centers.find((c) => c.x > 0);
  assert.ok(left && right, 'expected two root-local chunk centers');
  assert.ok(Math.abs(left.x + 245) < 1, `left center ${left.x}`);
  assert.ok(Math.abs(right.x - 255) < 1, `right center ${right.x}`);

  // Merged geometry stays in root-local space, not world space.
  const mergedBoxes = [];
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.geometry.computeBoundingBox();
      mergedBoxes.push(obj.geometry.boundingBox.clone());
    }
  });
  assert.equal(mergedBoxes.length, 2);
  assert.ok(mergedBoxes.some((b) => b.min.x < -100));
  assert.ok(mergedBoxes.some((b) => b.min.x > 100));
});
