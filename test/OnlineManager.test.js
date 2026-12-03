import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { OnlineManager } from '../src/net/OnlineManager.js';

test('OnlineManager deduplicates chat/fire events and syncs remote player + car state', () => {
  const scene = new THREE.Scene();
  const chats = [];
  const fires = [];
  const mgr = new OnlineManager(scene, {
    onChat: (sender, text) => chats.push({ sender, text }),
    onRemoteFire: (ev) => fires.push(ev),
  });
  mgr.enabled = true;
  mgr.playerId = 'local_1';

  // Duplicate chat with same mid (e.g. arriving over both BroadcastChannel & WSS)
  const chatPacket = {
    type: 'chat',
    mid: 'msg_100',
    id: 'remote_2',
    name: 'Tommy',
    text: 'Meet at Portland!',
  };
  mgr._handleMessage(chatPacket);
  mgr._handleMessage(chatPacket);
  assert.equal(chats.length, 1);
  assert.equal(chats[0].text, 'Meet at Portland!');

  // Duplicate fire targeting local player
  const firePacket = {
    type: 'fire',
    mid: 'fire_200',
    id: 'remote_2',
    name: 'Tommy',
    weapon: 'pistol',
    mx: 1, my: 1, mz: 1,
    hx: 2, hy: 1, hz: 2,
    targetId: 'local_1',
    damage: 25,
  };
  mgr._handleMessage(firePacket);
  mgr._handleMessage(firePacket);
  assert.equal(fires.length, 1);
  assert.equal(fires[0].isHitOnLocal, true);

  // Remote state sync creates 3D avatar and switches into POLICE car
  mgr._handleMessage({
    type: 'state',
    id: 'remote_2',
    name: 'Tommy',
    x: 12, y: 1, z: 24,
    yaw: 0.5,
    speed: 14,
    inCar: true,
    carName: 'POLICE',
    carColor: '#1b2636',
    hp: 92,
  });
  assert.equal(mgr.remotes.size, 1);
  const remote = mgr.remotes.get('remote_2');
  assert.equal(remote.inCar, true);
  assert.equal(remote.carName, 'POLICE');
  assert.equal(mgr.getRemoteBlips().length, 1);

  // Leave packet removes remote player immediately
  mgr._handleMessage({ type: 'leave', mid: 'leave_1', id: 'remote_2', name: 'Tommy' });
  assert.equal(mgr.remotes.size, 0);
});
