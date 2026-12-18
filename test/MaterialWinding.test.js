import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  analyzeMaterialWinding,
  materialNeedsDoubleSide,
  textureHasTransparentPixels,
} from '../src/rw/materialWinding.js';
import { AssetManager } from '../src/rw/assetManager.js';

function winding(positions, normals, indices) {
  return analyzeMaterialWinding(
    new Float32Array(positions),
    normals ? new Float32Array(normals) : null,
    new Map([[0, indices]]),
    0
  );
}

test('analyzeMaterialWinding detects outward and reversed triangles', () => {
  // Counter-clockwise in XY -> geometric normal +Z, vertex normals +Z.
  const outward = winding(
    [0, 0, 0, 1, 0, 0, 0, 1, 0],
    [0, 0, 1, 0, 0, 1, 0, 0, 1],
    [0, 1, 2]
  );
  assert.equal(outward.triangleCount, 1);
  assert.equal(outward.invertedTriangles, 0);
  assert.equal(outward.hasNormals, true);

  // Same triangle reversed (positions and index order both flipped).
  const reversed = winding(
    [0, 0, 0, 0, 1, 0, 1, 0, 0],
    [0, 0, 1, 0, 0, 1, 0, 0, 1],
    [0, 1, 2]
  );
  assert.equal(reversed.invertedTriangles, 1);
});

test('analyzeMaterialWinding handles missing normals and empty groups', () => {
  const noNormals = winding(
    [0, 0, 0, 1, 0, 0, 0, 1, 0],
    null,
    [0, 1, 2]
  );
  assert.equal(noNormals.hasNormals, false);
  assert.equal(noNormals.invertedTriangles, 0);

  const empty = analyzeMaterialWinding(new Float32Array(9), null, new Map(), 0);
  assert.equal(empty.triangleCount, 0);
  assert.equal(empty.invertedTriangles, 0);
});

test('textureHasTransparentPixels checks the alpha channel, not the format', () => {
  assert.equal(textureHasTransparentPixels(new Uint8Array([255, 255, 255, 255])), false);
  assert.equal(
    textureHasTransparentPixels(new Uint8Array([255, 255, 255, 255, 1, 2, 3, 0])),
    true
  );
  assert.equal(textureHasTransparentPixels(null), false);
});

test('materialNeedsDoubleSide only keeps DoubleSide when required', () => {
  assert.equal(
    materialNeedsDoubleSide({ hasTransparentPixels: true, triangleCount: 100 }),
    true
  );
  assert.equal(
    materialNeedsDoubleSide({ invertedTriangles: 1, triangleCount: 100 }),
    true
  );
  assert.equal(
    materialNeedsDoubleSide({ hasNormals: false, triangleCount: 100 }),
    true
  );
  assert.equal(
    materialNeedsDoubleSide({ invertedTriangles: 0, triangleCount: 100 }),
    false
  );
  assert.equal(materialNeedsDoubleSide({ triangleCount: 0 }), false);
});

test('AssetManager applies FrontSide to opaque, consistently wound materials', () => {
  const assetManager = new AssetManager();
  const map = new THREE.Texture();
  const txdMap = new Map([
    ['opaque', { map, hasTransparentPixels: false }],
    ['cutout', { map, hasTransparentPixels: true }],
  ]);
  const baseMat = { color: [255, 255, 255, 255], textureName: 'opaque' };

  const opaque = assetManager._buildThreeMaterial(baseMat, txdMap, {});
  assert.equal(opaque.side, THREE.FrontSide);
  assert.equal(opaque.alphaTest, 0);

  const cutout = assetManager._buildThreeMaterial(
    { color: [255, 255, 255, 255], textureName: 'cutout' },
    txdMap,
    {}
  );
  assert.equal(cutout.side, THREE.DoubleSide);
  assert.ok(cutout.alphaTest > 0);

  const forced = assetManager._buildThreeMaterial(baseMat, txdMap, {
    forceDoubleSide: true,
  });
  assert.equal(forced.side, THREE.DoubleSide);
});