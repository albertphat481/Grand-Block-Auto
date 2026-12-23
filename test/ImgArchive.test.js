import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ImgArchive } from '../src/rw/imgArchive.js';

test('ImgArchive shares one loose-manifest request across archives and falls back to it', async (t) => {
  const manifest = {
    'foo.dff': '/game/models/loose/foo.dff',
    'bar.txd': '/game/models/loose/bar.txd',
  };
  let manifestCalls = 0;
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/game/models/loose_manifest.json')) {
      manifestCalls++;
      return { ok: true, status: 200, json: async () => manifest };
    }
    if (u.endsWith('.dir')) return { ok: false, status: 404 };
    const basename = u.split('/game/')[1]?.split('/').pop().toLowerCase();
    const rel = manifest[basename];
    if (!rel) return { ok: false, status: 404 };
    const body = new TextEncoder().encode(rel);
    return { ok: true, status: 200, arrayBuffer: async () => body.buffer };
  };

  const gta3 = new ImgArchive('/game/models/gta3.dir', '/game/models/gta3.img');
  const txd = new ImgArchive('/game/models/txd.dir', '/game/models/txd.img');
  await Promise.all([gta3.init(), txd.init()]);

  assert.equal(manifestCalls, 1, 'both archives should share a single manifest request');

  const foo = await gta3.getFile('foo.dff');
  assert.ok(foo, 'gta3 archive should fall back to the loose manifest');
  assert.equal(new TextDecoder().decode(foo), '/game/models/loose/foo.dff');

  const bar = await txd.getFile('bar.txd');
  assert.ok(bar, 'txd archive should fall back to the loose manifest');
  assert.equal(new TextDecoder().decode(bar), '/game/models/loose/bar.txd');
});