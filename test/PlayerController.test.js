import assert from 'node:assert/strict';
import test from 'node:test';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';

// Minimal DOM stubs so the controller can be constructed headlessly.
globalThis.localStorage = { getItem: () => null };
globalThis.window = { addEventListener() {} };
globalThis.document = { addEventListener() {}, hidden: false };

const { PlayerController } = await import('../src/player/PlayerController.js');

function createPlayer() {
  const scene = new THREE.Scene();
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 100);
  const player = new PlayerController(scene, world, new CANNON.Material(), camera, {});
  return { player, world, camera };
}

test('applyMovement writes velocity pre-step without syncing mesh; syncVisual uses interpolated transform', () => {
  const { player, world } = createPlayer();
  player.keys.forward = true;
  player.body.position.set(5, 1.2, 20);

  player.applyMovement(1 / 60);

  assert.ok(player.body.velocity.z < 0, `expected forward velocity, got ${player.body.velocity.z}`);
  assert.equal(player.mesh.position.x, 0);

  world.step(1 / 60, 1 / 60, 2);
  player.body.interpolatedPosition.set(7, 1.2, 20);
  player.syncVisual(1 / 60);

  assert.equal(player.mesh.position.x, 7);
  assert.equal(player.mesh.position.y, 1.2);
  assert.equal(player.mesh.position.z, 20);
});

test('legacy update() still moves and syncs the mesh in one call', () => {
  const { player } = createPlayer();
  assert.equal(player.body.collisionFilterGroup, 2);
  player.keys.forward = true;
  player.update(1 / 60);
  assert.ok(player.body.velocity.z < 0);
  assert.equal(player.mesh.position.x, player.body.position.x);
});

test('aiming caps movement speed even while sprint is held', () => {
  const walking = createPlayer().player;
  walking.isGrounded = true;
  walking.keys.forward = true;
  walking.applyMovement(0.1);

  const aiming = createPlayer().player;
  aiming.isGrounded = true;
  aiming.isAiming = true;
  aiming.keys.sprint = true;
  aiming.keys.forward = true;
  aiming.applyMovement(0.1);

  assert.ok(Math.abs(aiming.body.velocity.z) < Math.abs(walking.body.velocity.z));
  assert.ok(Math.abs(aiming.body.velocity.z) < 3.25);
});

test('weapon spread tightens while aiming and widens while sprinting', () => {
  const player = createPlayer().player;
  const standingSpread = player.getWeaponSpreadMultiplier();

  player.isAiming = true;
  const aimedSpread = player.getWeaponSpreadMultiplier();
  player.body.velocity.set(0, 0, -3.25);
  const movingAimSpread = player.getWeaponSpreadMultiplier();

  player.isAiming = false;
  player.keys.sprint = true;
  player.body.velocity.set(0, 0, -11.2);
  const sprintSpread = player.getWeaponSpreadMultiplier();

  assert.ok(aimedSpread < standingSpread);
  assert.ok(movingAimSpread > aimedSpread);
  assert.ok(sprintSpread > standingSpread);
});

test('camera recoil recovers without permanently changing the user camera pitch', () => {
  const { player } = createPlayer();
  const cameraPitch = player.cameraPitch;

  player.triggerRecoil('shotgun');
  const recoilKick = player.cameraRecoilPitch;
  player.syncVisual(0.1);

  assert.equal(player.cameraPitch, cameraPitch);
  assert.ok(recoilKick > 0);
  assert.ok(player.cameraRecoilPitch < recoilKick);
});
