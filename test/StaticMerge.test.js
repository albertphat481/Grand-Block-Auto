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
