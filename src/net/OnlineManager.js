import * as THREE from 'three';
import { buildHighPolyHumanoid, updateHumanoidAnimation } from '../world/HumanModel.js';
import { buildHighPolyCarMesh } from '../vehicles/CarModels.js';

const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];
const LOBBY_TOPIC = 'grandblockauto/_lobby/rooms';
const STALE_PLAYER_MS = 12000;
const STALE_ROOM_MS = 11000;

function encodeMqttString(str) {
  const utf8 = new TextEncoder().encode(str);
  const out = new Uint8Array(2 + utf8.length);
  out[0] = (utf8.length >> 8) & 0xff;
  out[1] = utf8.length & 0xff;
  out.set(utf8, 2);
  return out;
}

function encodeRemainingLength(len) {
  const bytes = [];
  let x = len;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    bytes.push(digit);
  } while (x > 0);
  return new Uint8Array(bytes);
}

function concatBytes(...arrays) {
  const total = arrays.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function buildMqttConnectPacket(clientId) {
  const proto = encodeMqttString('MQTT');
  const flags = new Uint8Array([4, 0x02, 0, 30]); // v3.1.1, CleanSession, KeepAlive 30s
  const idBytes = encodeMqttString(clientId);
  const payload = concatBytes(proto, flags, idBytes);
  return concatBytes(new Uint8Array([0x10]), encodeRemainingLength(payload.length), payload);
}

function buildMqttSubscribePacket(packetId, topic) {
  const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const tBytes = encodeMqttString(topic);
  const qos = new Uint8Array([0]);
  const payload = concatBytes(pid, tBytes, qos);
  return concatBytes(new Uint8Array([0x82]), encodeRemainingLength(payload.length), payload);
}

function buildMqttPublishPacket(topic, message) {
  const tBytes = encodeMqttString(topic);
  const mBytes = new TextEncoder().encode(message);
  const payload = concatBytes(tBytes, mBytes);
  return concatBytes(new Uint8Array([0x30]), encodeRemainingLength(payload.length), payload);
}

function createNameplateSprite(name, color = '#4ce0b3') {
  if (typeof document === 'undefined') {
    const placeholder = new THREE.Object3D();
    placeholder.position.y = 2.05;
    return placeholder;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 56;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(10, 14, 20, 0.82)';
  ctx.fillRect(8, 8, 240, 40);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, 240, 40);
  ctx.fillStyle = '#f2f6fa';
  ctx.font = 'bold 22px "Roboto Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 14), 128, 29);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  sprite.scale.set(1.85, 0.42, 1);
  sprite.position.y = 2.05;
  return sprite;
}

export class OnlineManager {
  /**
   * @param {THREE.Scene} scene
   * @param {{
   *   onStatus?: (text: string, count: number) => void,
   *   onChat?: (sender: string, text: string) => void,
   *   onRemoteFire?: (event: object) => void,
   * }} callbacks
   */
  constructor(scene, callbacks = {}) {
    this.scene = scene;
    this.onStatus = callbacks.onStatus || null;
    this.onChat = callbacks.onChat || null;
    this.onRemoteFire = callbacks.onRemoteFire || null;

    this.enabled = false;
    this.playerId = `p_${Math.random().toString(36).slice(2, 9)}`;
    this.nickname = 'Claude';
    this.roomId = 'LIBERTY-1';
    this.kills = 0;

    this.bc = null;
    this.ws = null;
    this.wsReady = false;
    this.brokerIndex = 0;
    this.pingMs = null;
    this.lastPingSentAt = 0;
    this.pingTimer = null;
    this.beaconTimer = null;
    this.reconnectTimer = null;
    this.sendAccum = 0;
    this.remotes = new Map();
    this.seenMsgIds = new Set();
    this._blipsBuf = [];

    // Lobby room discovery state
    this.lobbyBc = null;
    this.lobbyWs = null;
    this.lobbyRooms = new Map();
    this.lobbyPruneTimer = null;
    this.onRoomsUpdate = null;

    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => {
        if (this.enabled) {
          this._broadcast({ type: 'leave', id: this.playerId, name: this.nickname });
        }
      });
    }
  }

  connect(nickname, roomId) {
    this.stopLobbyDiscovery();
    this.disconnect();
    this.enabled = true;
    this.nickname = (nickname || 'Claude').trim().slice(0, 16) || 'Claude';
    const cleanRoom = (roomId || 'LIBERTY-1')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-_]/g, '')
      .slice(0, 20);
    this.roomId = cleanRoom || 'LIBERTY-1';

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.bc = new BroadcastChannel(`gba_online_${this.roomId}`);
        this.bc.onmessage = (ev) => this._handleMessage(ev.data);
      } catch {
        this.bc = null;
      }
      try {
        this.lobbyBc = new BroadcastChannel('gba_online_lobby');
      } catch {
        this.lobbyBc = null;
      }
    }

    this._connectWss();
    this._publishRoomBeacon();
    this.beaconTimer = setInterval(() => this._publishRoomBeacon(), 3500);
    this._emitStatus('ONLINE');
  }

  _publishRoomBeacon() {
    if (!this.enabled) return;
    const beacon = {
      type: 'room_beacon',
      room: this.roomId,
      host: this.nickname,
      players: 1 + this.remotes.size,
      ts: Date.now(),
    };
    if (this.lobbyBc) {
      try {
        this.lobbyBc.postMessage(beacon);
      } catch {
        // ignore
      }
    }
    if (this.wsReady && this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(buildMqttPublishPacket(LOBBY_TOPIC, JSON.stringify(beacon)));
      } catch {
        // ignore
      }
    }
  }

  /**
   * Listens to the global Liberty City room directory topic + BroadcastChannel
   * so players in the Lobby Menu see all currently active online rooms in real time.
   * @param {(rooms: Array<{room:string, host:string, players:number, lastSeen:number}>) => void} callback
   */
  startLobbyDiscovery(callback) {
    this.onRoomsUpdate = callback;
    this.lobbyRooms.clear();

    const handleBeacon = (msg) => {
      if (!msg || msg.type !== 'room_beacon' || !msg.room) return;
      const key = String(msg.room).trim().toUpperCase();
      if (!key) return;
      const existing = this.lobbyRooms.get(key);
      this.lobbyRooms.set(key, {
        room: key,
        host: msg.host || existing?.host || 'Player',
        players: Math.max(1, Number(msg.players) || 1),
        lastSeen: performance.now(),
      });
      this._emitLobbyRooms();
    };

    if (typeof BroadcastChannel !== 'undefined' && !this.lobbyBc) {
      try {
        this.lobbyBc = new BroadcastChannel('gba_online_lobby');
        this.lobbyBc.onmessage = (ev) => handleBeacon(ev.data);
      } catch {
        this.lobbyBc = null;
      }
    } else if (this.lobbyBc) {
      this.lobbyBc.onmessage = (ev) => handleBeacon(ev.data);
    }

    if (typeof WebSocket !== 'undefined' && !this.lobbyWs) {
      try {
        const ws = new WebSocket(MQTT_BROKERS[0], 'mqtt');
        ws.binaryType = 'arraybuffer';
        this.lobbyWs = ws;
        ws.onopen = () => {
          if (this.lobbyWs !== ws) return;
          ws.send(buildMqttConnectPacket(`gba_lob_${this.playerId}`));
        };
        ws.onmessage = (ev) => {
          if (this.lobbyWs !== ws) return;
          const buf = new Uint8Array(ev.data);
          let idx = 0;
          while (idx < buf.length) {
            const packetType = buf[idx] >> 4;
            idx++;
            let mult = 1;
            let remLen = 0;
            let b = 0;
            do {
              if (idx >= buf.length) return;
              b = buf[idx++];
              remLen += (b & 0x7f) * mult;
              mult *= 128;
            } while ((b & 0x80) !== 0);
            const bodyEnd = Math.min(buf.length, idx + remLen);
            if (packetType === 2) {
              ws.send(buildMqttSubscribePacket(2, LOBBY_TOPIC));
            } else if (packetType === 3 && idx + 2 <= bodyEnd) {
              const topicLen = (buf[idx] << 8) | buf[idx + 1];
              const payloadStart = idx + 2 + topicLen;
              if (payloadStart <= bodyEnd) {
                try {
                  handleBeacon(JSON.parse(new TextDecoder().decode(buf.subarray(payloadStart, bodyEnd))));
                } catch {
                  // ignore
                }
              }
            }
            idx = bodyEnd;
          }
        };
        ws.onerror = () => {};
        ws.onclose = () => {
          if (this.lobbyWs === ws) this.lobbyWs = null;
        };
      } catch {
        this.lobbyWs = null;
      }
    }

    if (!this.lobbyPruneTimer) {
      this.lobbyPruneTimer = setInterval(() => {
        const now = performance.now();
        let changed = false;
        for (const [key, info] of this.lobbyRooms.entries()) {
          if (now - info.lastSeen > STALE_ROOM_MS) {
            this.lobbyRooms.delete(key);
            changed = true;
          }
        }
        if (changed) this._emitLobbyRooms();
      }, 3000);
    }
    this._emitLobbyRooms();
  }

  stopLobbyDiscovery() {
    if (this.lobbyPruneTimer) {
      clearInterval(this.lobbyPruneTimer);
      this.lobbyPruneTimer = null;
    }
    if (this.lobbyWs) {
      try {
        this.lobbyWs.close();
      } catch {
        // ignore
      }
      this.lobbyWs = null;
    }
    if (this.lobbyBc && !this.enabled) {
      this.lobbyBc.close();
      this.lobbyBc = null;
    }
  }

  _emitLobbyRooms() {
    const list = [...this.lobbyRooms.values()].sort((a, b) => b.players - a.players);
    this.onRoomsUpdate?.(list);
  }

  _connectWss() {
    if (typeof WebSocket === 'undefined' || !this.enabled) return;
    const brokerUrl = MQTT_BROKERS[this.brokerIndex % MQTT_BROKERS.length];
    try {
      const ws = new WebSocket(brokerUrl, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws || !this.enabled) return;
        ws.send(buildMqttConnectPacket(`gba_${this.playerId}`));
      };

      ws.onmessage = (ev) => {
        if (this.ws !== ws || !this.enabled) return;
        const buf = new Uint8Array(ev.data);
        let idx = 0;
        while (idx < buf.length) {
          const packetType = buf[idx] >> 4;
          idx++;
          let mult = 1;
          let remLen = 0;
          let b = 0;
          do {
            if (idx >= buf.length) return;
            b = buf[idx++];
            remLen += (b & 0x7f) * mult;
            mult *= 128;
          } while ((b & 0x80) !== 0);

          const bodyEnd = Math.min(buf.length, idx + remLen);
          if (packetType === 2) {
            this.wsReady = true;
            ws.send(buildMqttSubscribePacket(1, `grandblockauto/${this.roomId}/state`));
            this.lastPingSentAt = performance.now();
            ws.send(new Uint8Array([0xc0, 0x00]));
            this._emitStatus('ONLINE');
            this._broadcast({ type: 'join', id: this.playerId, name: this.nickname });
            this._publishRoomBeacon();
            this.pingTimer = setInterval(() => {
              if (this.wsReady && ws.readyState === WebSocket.OPEN) {
                this.lastPingSentAt = performance.now();
                ws.send(new Uint8Array([0xc0, 0x00]));
              }
            }, 15000);
          } else if (packetType === 13) {
            // PINGRESP -> measure real RTT ping
            if (this.lastPingSentAt > 0) {
              this.pingMs = Math.max(1, Math.round(performance.now() - this.lastPingSentAt));
              this._emitStatus('ONLINE • KẾT NỐI TOÀN CẦU');
            }
          } else if (packetType === 3 && idx + 2 <= bodyEnd) {
            const topicLen = (buf[idx] << 8) | buf[idx + 1];
            const payloadStart = idx + 2 + topicLen;
            if (payloadStart <= bodyEnd) {
              const jsonText = new TextDecoder().decode(buf.subarray(payloadStart, bodyEnd));
              try {
                this._handleMessage(JSON.parse(jsonText));
              } catch {
                // ignore malformed packet
              }
            }
          }
          idx = bodyEnd;
        }
      };

      ws.onerror = () => {
        this.wsReady = false;
      };
      ws.onclose = () => {
        this.wsReady = false;
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (this.enabled && !this.reconnectTimer) {
          this.brokerIndex = (this.brokerIndex + 1) % MQTT_BROKERS.length;
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (this.enabled && !this.wsReady) this._connectWss();
          }, 3500);
        }
      };
    } catch {
      this.wsReady = false;
    }
  }

  disconnect() {
    if (this.enabled) {
      this._broadcast({ type: 'leave', id: this.playerId, name: this.nickname });
    }
    this.enabled = false;
    this.wsReady = false;
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.beaconTimer) {
      clearInterval(this.beaconTimer);
      this.beaconTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.bc) {
      this.bc.close();
      this.bc = null;
    }
    if (this.lobbyBc) {
      this.lobbyBc.close();
      this.lobbyBc = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    for (const remote of this.remotes.values()) {
      this.scene.remove(remote.root);
    }
    this.remotes.clear();
  }

  _broadcast(payload) {
    if (!this.enabled) return;
    if (payload.type !== 'state' && !payload.mid) {
      payload.mid = `${this.playerId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    }
    if (this.bc) {
      try {
        this.bc.postMessage(payload);
      } catch {
        // ignore
      }
    }
    if (this.wsReady && this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(
          buildMqttPublishPacket(`grandblockauto/${this.roomId}/state`, JSON.stringify(payload))
        );
      } catch {
        // ignore
      }
    }
  }

  sendChat(text) {
    if (!this.enabled || !text) return;
    const clean = text.trim().slice(0, 100);
    if (!clean) return;
    this.onChat?.(this.nickname, clean);
    this._broadcast({
      type: 'chat',
      id: this.playerId,
      name: this.nickname,
      text: clean,
    });
  }

  sendFire(muzzlePos, hitPoint, weapon, targetPlayerId = null, damage = 0) {
    if (!this.enabled) return;
    this._broadcast({
      type: 'fire',
      id: this.playerId,
      name: this.nickname,
      weapon,
      mx: Math.round(muzzlePos.x * 100) / 100,
      my: Math.round(muzzlePos.y * 100) / 100,
      mz: Math.round(muzzlePos.z * 100) / 100,
      hx: Math.round(hitPoint.x * 100) / 100,
      hy: Math.round(hitPoint.y * 100) / 100,
      hz: Math.round(hitPoint.z * 100) / 100,
      targetId: targetPlayerId,
      damage,
    });
  }

  _handleMessage(msg) {
    if (!msg || msg.id === this.playerId) return;

    // Deduplicate event packets arriving over both BroadcastChannel & WSS
    if (msg.mid) {
      if (this.seenMsgIds.has(msg.mid)) return;
      this.seenMsgIds.add(msg.mid);
      if (this.seenMsgIds.size > 240) {
        const first = this.seenMsgIds.values().next().value;
        this.seenMsgIds.delete(first);
      }
    }

    if (msg.type === 'chat') {
      this.onChat?.(msg.name || 'Player', msg.text || '');
      return;
    }
    if (msg.type === 'join') {
      this.onChat?.('Hệ thống', `${msg.name || 'Player'} đã vào phòng!`);
      return;
    }
    if (msg.type === 'leave') {
      const existing = this.remotes.get(msg.id);
      if (existing) {
        this.scene.remove(existing.root);
        this.remotes.delete(msg.id);
        this.onChat?.('Hệ thống', `${existing.name} đã rời phòng.`);
        this._emitStatus(this.wsReady ? 'ONLINE • KẾT NỐI TOÀN CẦU' : 'ONLINE • PHÒNG');
      }
      return;
    }
    if (msg.type === 'fire') {
      this.onRemoteFire?.({
        ...msg,
        isHitOnLocal: msg.targetId === this.playerId,
      });
      return;
    }
    if (msg.type !== 'state') return;

    let remote = this.remotes.get(msg.id);
    if (!remote) {
      remote = this._createRemoteAvatar(msg.id, msg.name || 'Player');
      this.remotes.set(msg.id, remote);
      this._emitStatus(this.wsReady ? 'ONLINE • KẾT NỐI TOÀN CẦU' : 'ONLINE • PHÒNG');
    }

    remote.lastSeen = performance.now();
    remote.targetPos.set(msg.x || 0, msg.y || 0, msg.z || 0);
    remote.targetYaw = msg.yaw || 0;
    remote.speed = msg.speed || 0;
    remote.snapshots.push({ at: remote.lastSeen, pos: remote.targetPos.clone(), yaw: remote.targetYaw, speed: remote.speed });
    if (remote.snapshots.length > 8) remote.snapshots.shift();
    remote.inCar = Boolean(msg.inCar);
    remote.activity = msg.activity && typeof msg.activity === 'object' ? msg.activity : null;
    remote.weapon = msg.weapon || 'fist';
    remote.isAiming = Boolean(msg.isAiming);
    remote.hp = typeof msg.hp === 'number' ? msg.hp : 100;
    remote.kills = typeof msg.kills === 'number' ? msg.kills : 0;

    const nextCarName = msg.carName || 'TOYOTA CAMRY TRD';
    const nextCarColor = msg.carColor || '#26466b';
    if (remote.carName !== nextCarName || remote.carColor !== nextCarColor) {
      remote.carName = nextCarName;
      remote.carColor = nextCarColor;
      this._rebuildRemoteCar(remote, nextCarName, nextCarColor);
    }

    remote.pedRoot.visible = !remote.inCar;
    if (remote.carGroup) remote.carGroup.visible = remote.inCar;
    remote.nameplate.position.y = remote.inCar ? 1.55 : 2.05;
  }

  _rebuildRemoteCar(remote, carName, carColor) {
    if (remote.carGroup) {
      remote.root.remove(remote.carGroup);
    }
    const fakeCar = {
      name: carName,
      scene: { add: () => {} },
      mesh: null,
      proceduralGroup: null,
    };
    buildHighPolyCarMesh(fakeCar, carColor);
    remote.carObj = fakeCar;
    remote.carGroup = fakeCar.mesh;
    remote.carGroup.visible = remote.inCar;
    // Tag all remote car meshes for PvP hit detection
    remote.carGroup.traverse((obj) => {
      if (obj.isMesh) obj.userData.remotePlayerId = remote.id;
    });
    remote.root.add(remote.carGroup);
  }

  _createRemoteAvatar(id, name) {
    const root = new THREE.Group();

    const jacketPalette = ['#26466b', '#7a2c2c', '#2d6b45', '#5e366e', '#8a4b1f'];
    const jacketColor = jacketPalette[Math.abs(id.charCodeAt(2) || 0) % jacketPalette.length];

    const human = buildHighPolyHumanoid({
      jacketColor,
      pantsColor: '#252a32',
      skinColor: '#d4a380',
      hairColor: '#1b1613',
      hasJacketDetails: true,
      castShadow: false,
    });
    const pedRoot = human.root;
    pedRoot.position.y = -0.9;
    pedRoot.traverse((obj) => {
      if (obj.isMesh) obj.userData.remotePlayerId = id;
    });
    root.add(pedRoot);

    const nameplate = createNameplateSprite(name);
    root.add(nameplate);

    this.scene.add(root);
    const remote = {
      id,
      name,
      root,
      pedRoot,
      human,
      carGroup: null,
      carName: 'TOYOTA CAMRY TRD',
      carColor: '#26466b',
      nameplate,
      targetPos: new THREE.Vector3(),
      targetYaw: 0,
      snapshots: [],
      speed: 0,
      inCar: false,
      weapon: 'fist',
      isAiming: false,
      hp: 100,
      kills: 0,
      walkCycle: 0,
      activity: null,
      lastSeen: performance.now(),
    };
    this._rebuildRemoteCar(remote, 'TOYOTA CAMRY TRD', '#26466b');
    return remote;
  }

  _emitStatus(label) {
    const pingText = this.pingMs ? ` • ${this.pingMs}ms` : '';
    const prefix = label.includes(this.roomId) ? label : `${label} • ${this.roomId}`;
    this.onStatus?.(`${prefix}${pingText}`, 1 + this.remotes.size);
  }

  update(dt, localState) {
    if (!this.enabled) return;
    dt = Math.min(0.05, Math.max(0, Number(dt) || 0));

    this.sendAccum += dt;
    const sendInterval = Math.abs(localState.speed || 0) > 10 ? 0.066 : 0.1;
    if (this.sendAccum >= sendInterval) {
      this.sendAccum %= sendInterval;
      this._broadcast({
        type: 'state',
        id: this.playerId,
        name: this.nickname,
        ts: Date.now(),
        x: Math.round(localState.x * 100) / 100,
        y: Math.round(localState.y * 100) / 100,
        z: Math.round(localState.z * 100) / 100,
        yaw: Math.round(localState.yaw * 1000) / 1000,
        speed: Math.round(localState.speed * 10) / 10,
        inCar: localState.inCar,
        carName: localState.carName,
        carColor: localState.carColor,
        weapon: localState.weapon,
        isAiming: localState.isAiming,
        hp: Math.round(localState.hp ?? 100),
        kills: this.kills,
        activity: localState.activity || null,
      });
    }

    const now = performance.now();
    const blend = 1 - Math.exp(-13 * dt);
    let removedAny = false;

    for (const [id, remote] of this.remotes.entries()) {
      if (now - remote.lastSeen > STALE_PLAYER_MS) {
        this.scene.remove(remote.root);
        this.remotes.delete(id);
        removedAny = true;
        continue;
      }

      const snapshots = remote.snapshots;
      const renderAt = now - 100;
      while (snapshots.length > 2 && snapshots[1].at <= renderAt) snapshots.shift();
      const a = snapshots[0];
      const b = snapshots[1];
      if (a && b && b.at > a.at && renderAt <= b.at) {
        const alpha = THREE.MathUtils.clamp((renderAt - a.at) / (b.at - a.at), 0, 1);
        remote.root.position.lerpVectors(a.pos, b.pos, alpha);
        let yawDiff = b.yaw - a.yaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        remote.root.rotation.y = a.yaw + yawDiff * alpha;
      } else {
        const latest = snapshots[snapshots.length - 1];
        const extrapolate = latest ? THREE.MathUtils.clamp((renderAt - latest.at) / 1000, 0, 0.12) : 0;
        if (latest && extrapolate > 0) {
          remote.root.position.set(
            latest.pos.x - Math.sin(latest.yaw) * latest.speed * extrapolate,
            latest.pos.y,
            latest.pos.z - Math.cos(latest.yaw) * latest.speed * extrapolate
          );
          remote.root.rotation.y = latest.yaw;
        } else {
          remote.root.position.lerp(remote.targetPos, blend);
          let diff = remote.targetYaw - remote.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          remote.root.rotation.y += diff * blend;
        }
      }

      // Distance cull remote 3D mesh beyond 260m while preserving radar blip
      const distSq =
        (remote.root.position.x - localState.x) ** 2 +
        (remote.root.position.z - localState.z) ** 2;
      remote.root.visible = distSq <= 260 * 260;

      if (remote.root.visible) {
        updateHumanoidAnimation(remote.human, dt);
        if (!remote.inCar) {
          if (remote.speed > 0.4) {
            remote.walkCycle += dt * remote.speed * 1.55;
            const swing = Math.sin(remote.walkCycle) * 0.6;
            remote.human.leftLegPivot.rotation.x = swing;
            remote.human.rightLegPivot.rotation.x = -swing;
            remote.human.leftArmPivot.rotation.x = -swing * 0.75;
            remote.human.rightArmPivot.rotation.x = remote.isAiming ? -Math.PI / 2 : swing * 0.75;
          } else {
            remote.human.leftLegPivot.rotation.x *= 0.85;
            remote.human.rightLegPivot.rotation.x *= 0.85;
            remote.human.leftArmPivot.rotation.x *= 0.85;
            remote.human.rightArmPivot.rotation.x = remote.isAiming
              ? -Math.PI / 2
              : remote.human.rightArmPivot.rotation.x * 0.85;
          }
        } else if (remote.carObj) {
          remote.wheelSpin = (remote.wheelSpin || 0) - (remote.speed * dt) / 0.34;
          remote.carObj.frontLeftWheel.spinGroup.rotation.x = remote.wheelSpin;
          remote.carObj.frontRightWheel.spinGroup.rotation.x = remote.wheelSpin;
          remote.carObj.rearLeftWheel.spinGroup.rotation.x = remote.wheelSpin;
          remote.carObj.rearRightWheel.spinGroup.rotation.x = remote.wheelSpin;
        }
      }
    }

    if (removedAny) {
      this._emitStatus(this.wsReady ? 'ONLINE • KẾT NỐI TOÀN CẦU' : 'ONLINE • PHÒNG');
    }
  }

  getPlayersList(localPos, localState) {
    const list = [
      {
        id: this.playerId,
        name: `${this.nickname} (Bạn)`,
        status: localState.inCar ? `Lái ${localState.carName}` : 'Đi bộ',
        hp: Math.round(localState.hp ?? 100),
        kills: this.kills,
        dist: 0,
        isLocal: true,
      },
    ];
    for (const remote of this.remotes.values()) {
      const dist = Math.round(
        Math.hypot(remote.root.position.x - localPos.x, remote.root.position.z - localPos.z)
      );
      list.push({
        id: remote.id,
        name: remote.name,
        status: remote.inCar ? `Lái ${remote.carName}` : 'Đi bộ',
        hp: remote.hp,
        kills: remote.kills,
        dist,
        isLocal: false,
      });
    }
    return list;
  }

  getRemoteBlips() {
    this._blipsBuf.length = 0;
    if (!this.enabled || this.remotes.size === 0) return this._blipsBuf;
    for (const remote of this.remotes.values()) {
      this._blipsBuf.push({
        x: remote.root.position.x,
        z: remote.root.position.z,
        color: '#34e89e',
        icon: '●',
      });
    }
    return this._blipsBuf;
  }
}
