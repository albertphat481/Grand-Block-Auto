import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ParticleFX } from '../src/world/ParticleFX.js';

const ORIGIN = new THREE.Vector3(0, 1, 0);

test('particles spawn into pools and expire on update', () => {
  const fx = new ParticleFX(new THREE.Scene());
  fx.spawnBlood(ORIGIN);
  assert.equal(fx.activeParticleCount, 10);
  fx.spawnSmoke(ORIGIN);
  fx.spawnTireSmoke(ORIGIN);
  fx.spawnTurboFlame(ORIGIN, new THREE.Vector3(0, 0, 1));
  assert.equal(fx.activeParticleCount, 13);

  fx.update(2);
  assert.equal(fx.activeParticleCount, 0);
});

test('pools are fixed-capacity: heavy spawning overwrites instead of growing', () => {
  const fx = new ParticleFX(new THREE.Scene());
  for (let i = 0; i < 200; i++) fx.spawnBurst(ORIGIN, '#ff0000', 10, 3, 14, 0.5);
  assert.ok(fx.activeParticleCount <= 384, `active=${fx.activeParticleCount}`);
  fx.update(1 / 60);
  assert.ok(fx.activeParticleCount <= 384);
});

test('skid marks and fireballs are capacity-capped and expire', () => {
  const fx = new ParticleFX(new THREE.Scene());
  for (let i = 0; i < 200; i++) fx.spawnSkidMark(i * 0.1, 0, 0, 0.3);
  assert.ok(fx.activeSkidCount <= 128, `skids=${fx.activeSkidCount}`);

  fx.spawnExplosion(ORIGIN);
  assert.equal(fx.activeFireballCount, 1);
  fx.update(5);
  assert.equal(fx.activeFireballCount, 0);
  assert.equal(fx.activeSkidCount, 0);
});

test('particle pools are cullable from live-instance bounds only', () => {
  const fx = new ParticleFX(new THREE.Scene());
  fx.spawnSmoke(new THREE.Vector3(100, 5, 100));
  assert.equal(fx.smokePool.mesh.visible, false, 'empty pool is hidden before first update');

  fx.update(0.016);
  const pool = fx.smokePool;
  assert.equal(pool.mesh.visible, true);
  assert.ok(pool.boundingSphere.radius > 0);
  assert.ok(pool.boundingSphere.containsPoint(fx.particles[0].pos));

  fx.update(10);
  assert.equal(pool.mesh.visible, false, 'empty pool must be cullable');
  assert.equal(pool.boundingSphere.radius, 0);

  // Skid marks do not carry a scale; their bounds must still be finite.
  fx.spawnSkidMark(50, 0, 60, 0.3);
  fx.update(0.016);
  assert.equal(fx.skidPool.mesh.visible, true);
  assert.ok(Number.isFinite(fx.skidPool.boundingSphere.radius));
  assert.ok(fx.skidPool.boundingSphere.containsPoint(new THREE.Vector3(50, 0, 60)));
});
