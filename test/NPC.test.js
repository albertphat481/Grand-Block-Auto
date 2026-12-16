import assert from 'node:assert/strict';
import test from 'node:test';
import { NPC } from '../src/world/NPC.js';

test('throttles wall-probe raycasts instead of probing every frame', () => {
  const scene = { add() {} };
  const npc = new NPC(scene, { blockX: 0, blockZ: 0 });
  let probes = 0;
  const mockWorld = {
    raycastClosest() {
      probes++;
      return false;
    },
  };

  for (let i = 0; i < 60; i++) {
    npc.update(1 / 60, [], null, [], mockWorld);
  }

  // 1 simulated second at 60fps; unthrottled probing would be ~60 calls.
  assert.ok(probes > 0, 'NPC should still probe walls sometimes');
  assert.ok(probes <= 12, `expected throttled probes, got ${probes} in 60 frames`);
});
