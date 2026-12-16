import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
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

test('NPC accelerates into a quicker run when fleeing a nearby threat', () => {
  const scene = { add() {} };
  const waypoints = [
    new THREE.Vector2(5, 0),
    new THREE.Vector2(100, 0),
  ];
  const walker = new NPC(scene, { waypoints });
  const fleeingNpc = new NPC(scene, { waypoints });
  walker.speed = 2;
  fleeingNpc.speed = 2;
  const walkerCycle = walker.walkCycle;
  const fleeingCycle = fleeingNpc.walkCycle;

  walker.update(0.05);
  fleeingNpc.update(0.05, [{ x: 0, z: 0 }]);

  const walkingSpeed = Math.hypot(walker.velocityX, walker.velocityZ);
  const fleeingSpeed = Math.hypot(fleeingNpc.velocityX, fleeingNpc.velocityZ);
  assert.ok(fleeingSpeed > walkingSpeed);
  assert.ok(fleeingNpc.walkCycle - fleeingCycle > walker.walkCycle - walkerCycle);
});
