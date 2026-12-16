import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { buildHighPolyHumanoid, updateHumanoidAnimation } from './HumanModel.js';

const SIDEWALK_Y = 0.16;
const _npcRayFrom = new CANNON.Vec3();
const _npcRayTo = new CANNON.Vec3();
const _npcRayResult = new CANNON.RaycastResult();

export class NPC {
  /**
   * @param {THREE.Scene} scene
   * @param {object} options
   * @param {number} options.blockX
   * @param {number} options.blockZ
   * @param {string} options.shirtColor
   * @param {number} [options.startCorner=0]
   * @param {THREE.Vector2[]} [options.waypoints]
   * @param {(type: string, position: THREE.Vector3, gender: string) => void} [options.onVoice]
   * @param {(position: THREE.Vector3) => void} [options.onFootstep]
   * @param {string} [options.voiceGender]
   */
  constructor(
    scene,
    {
      blockX = 0,
      blockZ = 0,
      shirtColor = '#68717d',
      startCorner = 0,
      waypoints = null,
      onVoice = null,
      onFootstep = null,
      voiceGender = 'male',
    }
  ) {
    this.scene = scene;
    const margin = 12.6;
    this.waypoints = waypoints || [
      new THREE.Vector2(blockX - margin, blockZ - margin),
      new THREE.Vector2(blockX + margin, blockZ - margin),
      new THREE.Vector2(blockX + margin, blockZ + margin),
      new THREE.Vector2(blockX - margin, blockZ + margin),
    ];
    this.onVoice = onVoice;
    this.onFootstep = onFootstep;
    this.voiceGender = voiceGender;
    this.chatCooldown = 5 + Math.random() * 18;

    this.targetIdx = (startCorner + 1) % this.waypoints.length;
    const startPt = this.waypoints[startCorner % this.waypoints.length];
    this.walkCycle = Math.random() * Math.PI * 2;
    this.speed = 2.1 + Math.random() * 0.5;
    this.velocityX = 0;
    this.velocityZ = 0;
    this.hitTimer = 0;
    this.fleeTimer = 0;
    this.fleeFromPosition = new THREE.Vector3();
    this.hp = 100;
    this.isDead = false;
    this.removed = false;
    this.despawnTimer = 8.0;
    this.wallStuckTimer = 0;
    this.wallTurnSign = Math.random() < 0.5 ? 1 : -1;
    this.avoidDirX = 0;
    this.avoidDirZ = 0;
    this.avoidTimer = 0;
    this.probeTimer = Math.random() * 0.08;
    this._probeHit = null;
    this._probeSlide = null;
    this.waypointPause = 0;
    this.lastStepBeat = Math.floor(this.walkCycle / Math.PI);

    this.mesh = new THREE.Group();
    this.mesh.position.set(startPt.x, startPt.height ?? SIDEWALK_Y, startPt.y);

    const archetypes = [
      { shirt: '#23272e', pants: '#1a1d22', hair: '#1a1512', hat: 'fedora', shades: true },  // Mafia
      { shirt: '#274366', pants: '#192230', hair: '#121214', hat: null, shades: false },    // Triad
      { shirt: shirtColor, pants: '#2d3742', hair: '#3b281c', hat: 'cap', shades: false },  // Street
      { shirt: '#5e4b3c', pants: '#2c2926', hair: '#2b221b', hat: null, shades: true },     // Business
      { shirt: '#22334a', pants: '#18212e', hair: '#1c1815', hat: 'cop', shades: false },   // LCPD Cop
    ];
    const style = archetypes[Math.floor(Math.random() * archetypes.length)];
    const skinTones = ['#d6a684', '#c48f6b', '#8d5b3c', '#e0b799'];
    const skinHex = skinTones[Math.floor(Math.random() * skinTones.length)];

    const human = buildHighPolyHumanoid({
      jacketColor: style.shirt,
      pantsColor: style.pants,
      skinColor: skinHex,
      hairColor: style.hair,
      hat: style.hat,
      shades: style.shades,
      hasJacketDetails: style.hat === 'fedora' || style.hat === null,
      castShadow: false,
    });
    this.humanModel = human;
    this.shirtMat = human.shirtMat;
    this.pantsMat = human.pantsMat;
    this.skinMat = human.skinMat;
    this.leftLeg = human.leftLegPivot;
    this.rightLeg = human.rightLegPivot;
    this.leftArm = human.leftArmPivot;
    this.rightArm = human.rightArmPivot;
    for (const child of [...human.root.children]) {
      this.mesh.add(child);
    }

    // Tag all child meshes for raycast hit detection (keep shared geometries intact on remove)
    this.placeholderGeometries = new Set();
    this.placeholderMaterials = new Set();
    this.mesh.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.npc = this;
        for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) {
          if (material) this.placeholderMaterials.add(material);
        }
      }
    });

    this.scene.add(this.mesh);
  }

  async attachGtaModel(assets, modelName, modelTemplate = null) {
    try {
      const model = modelTemplate
        ? modelTemplate.clone(true)
        : await assets.buildModel(modelName, modelName, {
            subdivision: 0,
            useNormalMaps: false,
            isVehicle: false,
            castShadow: true,
            receiveShadow: true,
          });
      if (!model || this.removed) return;

      model.rotation.x = -Math.PI / 2;
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.x -= center.x;
      model.position.z -= center.z;
      model.position.y -= box.min.y;

      model.traverse((obj) => {
        if (obj.isMesh) {
          obj.userData.npc = this;
          obj.castShadow = false;
          obj.receiveShadow = false;
        }
      });

      const wrapper = new THREE.Group();
      wrapper.rotation.y = Math.PI;
      wrapper.add(model);
      this.humanModel.eyeRoot.position.set(0, 1.52, 0.13);
      wrapper.add(this.humanModel.eyeRoot);

      for (const c of this.mesh.children) {
        c.visible = false;
      }
      this.gtaModel = wrapper;
      this.mesh.add(wrapper);
      return true;
    } catch (e) {
      console.warn(`Could not load GTA III NPC ${modelName}:`, e);
      return false;
    }
  }

  setModelReleaseCallback(callback) {
    if (this.removed) {
      callback();
      return;
    }
    this.releaseModel = callback;
  }

  /**
   * Applies damage to the NPC. Returns true if this hit killed the NPC.
   * @param {number} amount
   * @returns {boolean}
   */
  takeDamage(amount, sourcePosition = null) {
    if (this.isDead) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) {
      this.isDead = true;
      this.onVoice?.('death', this.mesh.position, this.voiceGender);
      this.mesh.rotation.x = -Math.PI / 2;
      this.mesh.position.y = SIDEWALK_Y + 0.2;
      this.shirtMat.color.multiplyScalar(0.35);
      this.pantsMat.color.multiplyScalar(0.35);
      this.skinMat.color.multiplyScalar(0.45);
      return true;
    }
    this.hitTimer = 1.4;
    if (sourcePosition) {
      this.fleeFromPosition.copy(sourcePosition);
      this.fleeTimer = 2.8;
      this.onVoice?.('panic', this.mesh.position, this.voiceGender);
    }
    return false;
  }

  onHit() {
    this.takeDamage(35);
  }

  probeWall(world, x, y, z, dirX, dirZ, probeDist = 0.9) {
    if (!world) return null;
    _npcRayFrom.set(x, y + 0.9, z);
    _npcRayTo.set(x + dirX * probeDist, y + 0.9, z + dirZ * probeDist);
    _npcRayResult.reset();
    world.raycastClosest(_npcRayFrom, _npcRayTo, { skipBackfaces: true }, _npcRayResult);
    if (_npcRayResult.hasHit && Math.abs(_npcRayResult.hitNormalWorld.y) < 0.55) {
      return _npcRayResult;
    }
    return null;
  }

  update(dt, threats = [], listenerPosition = null, neighbors = [], world = null) {
    dt = Math.min(0.05, Math.max(0, Number(dt) || 0));
    if (this.removed) return;

    if (this.isDead) {
      this.despawnTimer -= dt;
      if (this.despawnTimer <= 0) {
        this.remove();
      }
      return;
    }

    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
    }

    let fleeX = 0;
    let fleeZ = 0;
    let nearestThreatDist = Infinity;
    let nearestThreat = null;
    for (const threat of threats) {
      const dx = this.mesh.position.x - threat.x;
      const dz = this.mesh.position.z - threat.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 10 && dist > 0.001) {
        const urgency = ((10 - dist) / 10) ** 2;
        fleeX += (dx / dist) * urgency;
        fleeZ += (dz / dist) * urgency;
        if (dist < nearestThreatDist) {
          nearestThreat = threat;
          nearestThreatDist = dist;
        }
      }
    }
    if (nearestThreat) {
      if (this.fleeTimer <= 0) {
        this.onVoice?.('panic', this.mesh.position, this.voiceGender);
      }
      const panicLength = Math.hypot(fleeX, fleeZ) || 1;
      this.fleeFromPosition.set(
        this.mesh.position.x - fleeX / panicLength,
        this.mesh.position.y,
        this.mesh.position.z - fleeZ / panicLength
      );
      this.fleeTimer = Math.max(this.fleeTimer, 1.6);
    }

    if (this.chatCooldown > 0) {
      this.chatCooldown -= dt;
    } else if (
      listenerPosition &&
      Math.hypot(
        this.mesh.position.x - listenerPosition.x,
        this.mesh.position.z - listenerPosition.z
      ) < 24
    ) {
      this.onVoice?.('chat', this.mesh.position, this.voiceGender);
      this.chatCooldown = 12 + Math.random() * 22;
    }

    const fleeing = this.fleeTimer > 0;
    if (fleeing) {
      this.fleeTimer = Math.max(0, this.fleeTimer - dt);
      fleeX = this.mesh.position.x - this.fleeFromPosition.x;
      fleeZ = this.mesh.position.z - this.fleeFromPosition.z;
      const fleeLength = Math.hypot(fleeX, fleeZ);
      if (fleeLength < 0.001) {
        fleeX = Math.cos(this.mesh.rotation.y);
        fleeZ = -Math.sin(this.mesh.rotation.y);
      } else {
        fleeX /= fleeLength;
        fleeZ /= fleeLength;
      }
    }

    const activeSpeed = fleeing ? this.speed * 1.9 : this.speed;
    let target = this.waypoints[this.targetIdx];
    let dx = target.x - this.mesh.position.x;
    let dz = target.y - this.mesh.position.z;
    let dist = Math.hypot(dx, dz);
    if (!fleeing && dist < 0.72 && this.waypointPause <= 0) {
      this.targetIdx = (this.targetIdx + 1) % this.waypoints.length;
      this.waypointPause = Math.random() < 0.38 ? 0.45 + Math.random() * 1.4 : 0;
      target = this.waypoints[this.targetIdx];
      dx = target.x - this.mesh.position.x;
      dz = target.y - this.mesh.position.z;
      dist = Math.hypot(dx, dz);
    }

    const pausing = !fleeing && this.waypointPause > 0;
    if (pausing) this.waypointPause = Math.max(0, this.waypointPause - dt);
    let moveX = fleeing ? fleeX : pausing ? 0 : dx / Math.max(dist, 0.001);
    let moveZ = fleeing ? fleeZ : pausing ? 0 : dz / Math.max(dist, 0.001);

    // Give the player room while walking so pedestrians do not pass through them.
    if (listenerPosition) {
      const awayX = this.mesh.position.x - listenerPosition.x;
      const awayZ = this.mesh.position.z - listenerPosition.z;
      const playerDistance = Math.hypot(awayX, awayZ);
      if (playerDistance > 0.001 && playerDistance < 1.7) {
        const urgency = ((1.7 - playerDistance) / 1.7) ** 2;
        moveX += (awayX / playerDistance) * urgency * 3.2;
        moveZ += (awayZ / playerDistance) * urgency * 3.2;
      }
    }

    for (const neighbor of neighbors) {
      if (neighbor === this || neighbor.isDead || neighbor.removed) continue;
      const offsetX = this.mesh.position.x - neighbor.mesh.position.x;
      const offsetZ = this.mesh.position.z - neighbor.mesh.position.z;
      const separation = Math.hypot(offsetX, offsetZ);
      if (separation > 0.001 && separation < 2.2) {
        const weight = ((2.2 - separation) / 2.2) ** 2;
        moveX += (offsetX / separation) * weight * 2.0;
        moveZ += (offsetZ / separation) * weight * 2.0;
      }
    }

    const moveLength = Math.hypot(moveX, moveZ);
    if (pausing) {
      const settle = Math.exp(-8 * dt);
      this.velocityX *= settle;
      this.velocityZ *= settle;
    }
    if (moveLength > 0.001) {
      moveX /= moveLength;
      moveZ /= moveLength;

      if (this.avoidTimer > 0) {
        this.avoidTimer = Math.max(0, this.avoidTimer - dt);
        moveX = moveX * 0.3 + this.avoidDirX * 0.7;
        moveZ = moveZ * 0.3 + this.avoidDirZ * 0.7;
        const al = Math.hypot(moveX, moveZ);
        if (al > 0.001) {
          moveX /= al;
          moveZ /= al;
        }
      }

      let blocked = false;
      const probeStep = activeSpeed * dt;
      if (world) {
        const curX = this.mesh.position.x;
        const curY = this.mesh.position.y;
        const curZ = this.mesh.position.z;
        // Throttle wall probes (~8Hz like AICar sensors): reuse the cached
        // hit/slide between probes instead of raycasting every frame.
        let hit = null;
        let freshProbe = false;
        if (this.avoidTimer <= 0) {
          this.probeTimer -= dt;
          if (this.probeTimer <= 0) {
            freshProbe = true;
            this.probeTimer = 0.12 + Math.random() * 0.03;
            const h = this.probeWall(world, curX, curY, curZ, moveX, moveZ, Math.max(0.85, probeStep + 0.55));
            this._probeHit = h ? { hitNormalWorld: { x: h.hitNormalWorld.x, z: h.hitNormalWorld.z } } : null;
            if (!this._probeHit) this._probeSlide = null;
          }
          hit = this._probeHit;
        }
        if (hit && !freshProbe && this._probeSlide) {
          moveX = this._probeSlide.x;
          moveZ = this._probeSlide.z;
        } else if (hit && freshProbe) {
          // Project desired movement onto wall tangent so NPC slides around buildings instead of clipping
          const nx = hit.hitNormalWorld.x;
          const nz = hit.hitNormalWorld.z;
          const nLen = Math.hypot(nx, nz) || 1;
          const unx = nx / nLen;
          const unz = nz / nLen;
          const dot = moveX * unx + moveZ * unz;
          let slideX = moveX - Math.min(0, dot) * unx;
          let slideZ = moveZ - Math.min(0, dot) * unz;
          const slideLen = Math.hypot(slideX, slideZ);
          if (slideLen > 0.15) {
            slideX /= slideLen;
            slideZ /= slideLen;
          } else {
            // Head-on wall: turn 90 degrees along wall tangent
            slideX = -unz * this.wallTurnSign;
            slideZ = unx * this.wallTurnSign;
          }

          if (!this.probeWall(world, curX, curY, curZ, slideX, slideZ, 0.75)) {
            moveX = slideX;
            moveZ = slideZ;
            this.avoidDirX = slideX;
            this.avoidDirZ = slideZ;
            this.avoidTimer = 0.55;
            this._probeSlide = { x: slideX, z: slideZ };
            this.wallStuckTimer = 0;
          } else if (!this.probeWall(world, curX, curY, curZ, -slideX, -slideZ, 0.75)) {
            this.wallTurnSign *= -1;
            moveX = -slideX;
            moveZ = -slideZ;
            this.avoidDirX = moveX;
            this.avoidDirZ = moveZ;
            this.avoidTimer = 0.65;
            this._probeSlide = { x: moveX, z: moveZ };
            this.wallStuckTimer = 0;
          } else {
            // Cornered: step gently away from wall normal and skip blocked waypoint
            blocked = true;
            this._probeSlide = null;
            this.mesh.position.x += unx * Math.min(0.12, probeStep);
            this.mesh.position.z += unz * Math.min(0.12, probeStep);
            this.wallStuckTimer += dt;
            if (!fleeing && this.wallStuckTimer > 0.7) {
              this.targetIdx = (this.targetIdx + 1) % this.waypoints.length;
              this.wallStuckTimer = 0;
            }
          }
        } else {
          this.wallStuckTimer = 0;
        }
      }

      if (!blocked) {
        const response = 1 - Math.exp(-(fleeing ? 10 : 5.5) * dt);
        this.velocityX += (moveX * activeSpeed - this.velocityX) * response;
        this.velocityZ += (moveZ * activeSpeed - this.velocityZ) * response;
        const velocityLength = Math.hypot(this.velocityX, this.velocityZ);
        const step = Math.min(velocityLength * dt, fleeing ? velocityLength * dt : dist);
        if (velocityLength > 0.001) {
          this.mesh.position.x += (this.velocityX / velocityLength) * step;
          this.mesh.position.z += (this.velocityZ / velocityLength) * step;
        }
      } else {
        const blockedDamping = Math.exp(-10 * dt);
        this.velocityX *= blockedDamping;
        this.velocityZ *= blockedDamping;
      }
      const targetHeight = target.height ?? SIDEWALK_Y;
      this.mesh.position.y += (targetHeight - this.mesh.position.y) * Math.min(1, dt * 8);
      const targetYaw = Math.atan2(
        Math.abs(this.velocityX) + Math.abs(this.velocityZ) > 0.05 ? this.velocityX : moveX,
        Math.abs(this.velocityX) + Math.abs(this.velocityZ) > 0.05 ? this.velocityZ : moveZ
      );
      let yawDiff = targetYaw - this.mesh.rotation.y;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.mesh.rotation.y += yawDiff * Math.min(1, dt * 8);
    }

    const movingSpeed = Math.hypot(this.velocityX, this.velocityZ);
    const speedRatio = movingSpeed / Math.max(0.1, this.speed);
    const runBlend = Math.max(
      THREE.MathUtils.clamp((speedRatio - 0.82) / 0.9, 0, 1),
      fleeing || this.hitTimer > 0 ? 0.72 : 0
    );
    const gaitSpeed = this.speed * (1 + runBlend * 0.9);
    this.walkCycle += dt * Math.max(0.35, movingSpeed) * (2.0 + runBlend * 0.35);
    const stepBeat = Math.floor(this.walkCycle / Math.PI);
    if (movingSpeed > 1.0 && stepBeat !== this.lastStepBeat) this.onFootstep?.(this.mesh.position);
    this.lastStepBeat = stepBeat;
    const gait = Math.min(1, movingSpeed / Math.max(0.1, gaitSpeed));
    const swing = Math.sin(this.walkCycle) * (0.5 + runBlend * 0.16) * gait;
    const limbBlend = 1 - Math.exp(-14 * dt);
    this.leftLeg.rotation.x += (swing - this.leftLeg.rotation.x) * limbBlend;
    this.rightLeg.rotation.x += (-swing - this.rightLeg.rotation.x) * limbBlend;
    this.leftArm.rotation.x += (-swing * 0.7 - this.leftArm.rotation.x) * limbBlend;
    this.rightArm.rotation.x += (swing * 0.7 - this.rightArm.rotation.x) * limbBlend;

    if (this.gtaModel) {
      this.gtaModel.position.y =
        Math.abs(Math.sin(this.walkCycle)) * (0.055 + runBlend * 0.045) * gait;
      this.gtaModel.rotation.x = (0.05 + runBlend * 0.09) * gait;
      this.gtaModel.rotation.z =
        Math.sin(this.walkCycle) * (0.045 + runBlend * 0.035) * gait;
      this.gtaModel.rotation.y = Math.PI + Math.cos(this.walkCycle) * 0.07 * gait;
    }
    if (!this.isDead) updateHumanoidAnimation(this.humanModel, dt);
    const head = this.humanModel?.headGroup;
    if (head && !this.isDead) {
      const headBob = Math.sin(this.walkCycle * 0.5) * 0.02 * gait;
      head.rotation.x += (headBob - head.rotation.x) * limbBlend;
      head.rotation.z += (Math.sin(this.walkCycle * 0.25) * 0.012 * gait - head.rotation.z) * limbBlend;
    }
  }

  remove() {
    if (this.removed) return;
    this.scene.remove(this.mesh);
    for (const geometry of this.placeholderGeometries) geometry.dispose();
    for (const material of this.placeholderMaterials) material.dispose();
    this.releaseModel?.();
    this.releaseModel = null;
    this.removed = true;
  }
}
