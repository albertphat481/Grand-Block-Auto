import assert from 'node:assert/strict';
import test from 'node:test';
import { Gta3MapLoader } from '../src/world/Gta3MapLoader.js';

test('does not replace the active map region when the player is over open water', () => {
  const scene = { add() {} };
  const loader = new Gta3MapLoader(scene, {}, {});
  loader.allInstances = [
    { modelName: 'road_segment', worldX: 0, worldZ: 0, pos: [0, 0, 0] },
  ];
  loader._buildGroundIndex();
  loader.streamCenter = { x: 0, z: 0 };

  loader.updateStreaming(300, 300);

  assert.deepEqual(loader.streamCenter, { x: 0, z: 0 });
  assert.equal(loader.loadingRegion, false);
  assert.equal(loader.pendingStream, null);
});

test('rejects an initial map region without nearby playable ground', async () => {
  const scene = { add() {} };
  const loader = new Gta3MapLoader(scene, {}, {});
  loader.allInstances = [
    { modelName: 'road_segment', worldX: 0, worldZ: 0, pos: [0, 0, 0] },
  ];
  loader._buildGroundIndex();

  await assert.rejects(
    loader._loadRegion(300, 300),
    /No drivable map surface was found/
  );
});
