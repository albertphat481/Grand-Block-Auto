import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import fs from 'node:fs';
import { AssetManager } from '../src/rw/assetManager.js';

function makeBundle(map, normalMap = null) {
  return { map, hasAlpha: false, _normalMap: normalMap };
}

test('evictTexturesNotUsed frees unreferenced TXD bundles and keeps used ones', () => {
  const assets = new AssetManager('/game');

  const keptTex = new THREE.Texture();
  const keptNormal = new THREE.Texture();
  const evictedTex = new THREE.Texture();

  const kept = new Map([['kept', makeBundle(keptTex, keptNormal)]]);
  const evicted = new Map([['gone', makeBundle(evictedTex)]]);
  assets.txdBundles.set('kept.txd', kept);
  assets.txdBundles.set('evicted.txd', evicted);
  assets.txdCache.set('kept.txd', Promise.resolve(kept));
  assets.txdCache.set('evicted.txd', Promise.resolve(evicted));

  const disposed = [];
  evictedTex.dispose = () => disposed.push('evicted');
  keptNormal.dispose = () => disposed.push('kept-normal');

  const evictedCount = assets.evictTexturesNotUsed(new Set([keptTex, keptNormal]));

  assert.equal(evictedCount, 1);
  assert.deepEqual(disposed, ['evicted']);
  assert.equal(assets.txdBundles.has('evicted.txd'), false);
  assert.equal(assets.txdCache.has('evicted.txd'), false);
  assert.equal(assets.txdBundles.has('kept.txd'), true);
  assert.equal(assets.txdCache.has('kept.txd'), true);
  assert.equal(assets.txdBundles.get('kept.txd').get('kept')._normalMap, keptNormal);
});

test('evictTexturesNotUsed skips TXDs with builds in flight', () => {
  const assets = new AssetManager('/game');
  const tex = new THREE.Texture();
  const bundles = new Map([['pending', makeBundle(tex)]]);
  assets.txdBundles.set('pending.txd', bundles);
  assets.txdCache.set('pending.txd', Promise.resolve(bundles));
  assets.txdPending.add('pending.txd');

  assert.equal(assets.evictTexturesNotUsed(new Set()), 0);
  assert.equal(assets.txdBundles.has('pending.txd'), true);
  assert.equal(assets.txdCache.has('pending.txd'), true);
});

test('getTxd registers bundles for eviction and keeps textures in use by a model', async (t) => {
  const txdPath = new URL('../public/game/models/districts/portland/windowlit.txd', import.meta.url);
  const txdBytes = fs.readFileSync(txdPath);
  const manifest = { 'windowlit.txd': '/game/models/districts/portland/windowlit.txd' };
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/game/models/loose_manifest.json')) {
      return { ok: true, status: 200, json: async () => manifest };
    }
    if (u.endsWith('.dir')) return { ok: false, status: 404 };
    if (u.endsWith('windowlit.txd')) {
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () =>
          txdBytes.buffer.slice(txdBytes.byteOffset, txdBytes.byteOffset + txdBytes.byteLength),
      };
    }
    return { ok: false, status: 404 };
  };

  const assets = new AssetManager('/game');
  const bundles = await assets.getTxd('windowlit');
  assert.equal(bundles.size, 1);
  assert.equal(assets.txdBundles.has('windowlit'), true);
  assert.equal(assets.txdBundles.get('windowlit').size, 1);

  const texture = bundles.get([...bundles.keys()][0]).map;
  assert.equal(assets.evictTexturesNotUsed(new Set([texture])), 0);
  assert.equal(assets.txdBundles.has('windowlit'), true);

  assert.equal(assets.evictTexturesNotUsed(new Set()), 1);
  assert.equal(assets.txdBundles.has('windowlit'), false);
  assert.equal(assets.txdCache.has('windowlit'), false);
});