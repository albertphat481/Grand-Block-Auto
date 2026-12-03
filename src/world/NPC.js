import * as THREE from 'three';

const SIDEWALK_Y = 0.16;

// Shared geometries across all NPC instances (never disposed on individual NPC removal)
const NPC_GEO = {
  torso: new THREE.CylinderGeometry(0.21, 0.18, 0.56, 8),
  neck: new THREE.CylinderGeometry(0.065, 0.075, 0.1, 6),
  head: new THREE.SphereGeometry(0.145, 10, 8),
  hair: new THREE.SphereGeometry(0.152, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
  shades: new THREE.BoxGeometry(0.22, 0.045, 0.06),
  hatBrim: new THREE.CylinderGeometry(0.21, 0.21, 0.025, 10),
  hatCrown: new THREE.CylinderGeometry(0.13, 0.145, 0.1, 8),
  leg: new THREE.CylinderGeometry(0.088, 0.07, 0.6, 6),
  shoe: new THREE.BoxGeometry(0.13, 0.1, 0.21),
  sleeve: new THREE.CylinderGeometry(0.072, 0.056, 0.42, 6),
  hand: new THREE.SphereGeometry(0.052, 6, 6),
};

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
    this.voiceGender = voiceGender;
    this.chatCooldown = 5 + Math.random() * 18;

    this.targetIdx = (startCorner + 1) % this.waypoints.length;
    const startPt = this.waypoints[startCorner % this.waypoints.length];
    this.walkCycle = Math.random() * Math.PI * 2;
    this.speed = 2.1 + Math.random() * 0.5;
    this.hitTimer = 0;
    this.fleeTimer = 0;
    this.fleeFromPosition = new THREE.Vector3();
    this.hp = 100;
    this.isDead = false;
    this.removed = false;
    this.despawnTimer = 8.0;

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

    this.shirtMat = new THREE.MeshStandardMaterial({
      color: style.shirt,
      roughness: 0.72,
      metalness: 0.1,
    });
    this.pantsMat = new THREE.MeshStandardMaterial({
      color: style.pants,
      roughness: 0.85,
    });
    this.skinMat = new THREE.MeshStandardMaterial({
      color: skinHex,
      roughness: 0.75,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: style.hair,
      roughness: 0.85,
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: '#15171a',
      roughness: 0.7,
    });
    const shirtMat = this.shirtMat;
    const pantsMat = this.pantsMat;
    const skinMat = this.skinMat;

    // Tapered sculpted torso
    const torso = new THREE.Mesh(NPC_GEO.torso, shirtMat);
    torso.scale.set(1.15, 1, 0.68);
    torso.position.y = 0.99;
    torso.castShadow = true;
    this.mesh.add(torso);

    // Neck + Rounded Head
    const neck = new THREE.Mesh(NPC_GEO.neck, skinMat);
    neck.position.y = 1.3;
    this.mesh.add(neck);

    const head = new THREE.Mesh(NPC_GEO.head, skinMat);
    head.scale.set(0.95, 1.1, 1);
    head.position.y = 1.46;
    this.mesh.add(head);

    const hair = new THREE.Mesh(NPC_GEO.hair, hairMat);
    hair.position.set(0, 1.48, -0.01);
    this.mesh.add(hair);

    if (style.shades) {
      const shades = new THREE.Mesh(NPC_GEO.shades, shoeMat);
      shades.position.set(0, 1.47, 0.12);
      this.mesh.add(shades);
    }
    if (style.hat === 'fedora' || style.hat === 'cop') {
      const hatMat = new THREE.MeshStandardMaterial({
        color: style.hat === 'cop' ? '#182436' : '#1b1d22',
        roughness: 0.75,
      });
      const brim = new THREE.Mesh(NPC_GEO.hatBrim, hatMat);
      brim.position.set(0, 1.56, 0.02);
      const crown = new THREE.Mesh(NPC_GEO.hatCrown, hatMat);
      crown.position.set(0, 1.61, 0);
      this.mesh.add(brim, crown);
    }

    // Articulated Legs
    const buildLeg = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.11, 0.7, 0);
      const leg = new THREE.Mesh(NPC_GEO.leg, pantsMat);
      leg.position.y = -0.3;
      const shoe = new THREE.Mesh(NPC_GEO.shoe, shoeMat);
      shoe.position.set(0, -0.63, 0.03);
      pivot.add(leg, shoe);
      return pivot;
    };
    this.leftLeg = buildLeg(-1);
    this.rightLeg = buildLeg(1);
    this.mesh.add(this.leftLeg, this.rightLeg);

    // Articulated Arms
    const buildArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.28, 1.22, 0);
      const sleeve = new THREE.Mesh(NPC_GEO.sleeve, shirtMat);
      sleeve.position.y = -0.21;
      const hand = new THREE.Mesh(NPC_GEO.hand, skinMat);
      hand.position.y = -0.44;
      pivot.add(sleeve, hand);
      return pivot;
    };
    this.leftArm = buildArm(-1);
    this.rightArm = buildArm(1);
    this.mesh.add(this.leftArm, this.rightArm);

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

  update(dt, threats = [], listenerPosition = null, neighbors = []) {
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
      if (dist < 8 && dist < nearestThreatDist) {
        nearestThreat = threat;
        nearestThreatDist = dist;
      }
    }
    if (nearestThreat) {
      if (this.fleeTimer <= 0) {
        this.onVoice?.('panic', this.mesh.position, this.voiceGender);
      }
      this.fleeFromPosition.copy(nearestThreat);
      this.fleeTimer = Math.max(this.fleeTimer, 1.2);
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

    const activeSpeed = fleeing ? this.speed * 2.1 : this.speed;
    let target = this.waypoints[this.targetIdx];
    let dx = target.x - this.mesh.position.x;
    let dz = target.y - this.mesh.position.z;
    let dist = Math.hypot(dx, dz);
    if (!fleeing && dist < 0.6) {
      this.targetIdx = (this.targetIdx + 1) % this.waypoints.length;
      target = this.waypoints[this.targetIdx];
      dx = target.x - this.mesh.position.x;
      dz = target.y - this.mesh.position.z;
      dist = Math.hypot(dx, dz);
    }

    let moveX = fleeing ? fleeX : dx / Math.max(dist, 0.001);
    let moveZ = fleeing ? fleeZ : dz / Math.max(dist, 0.001);
    for (const neighbor of neighbors) {
      if (neighbor === this || neighbor.isDead || neighbor.removed) continue;
      const offsetX = this.mesh.position.x - neighbor.mesh.position.x;
      const offsetZ = this.mesh.position.z - neighbor.mesh.position.z;
      const separation = Math.hypot(offsetX, offsetZ);
      if (separation > 0.001 && separation < 1.8) {
        const weight = (1.8 - separation) / 1.8;
        moveX += (offsetX / separation) * weight * 1.5;
        moveZ += (offsetZ / separation) * weight * 1.5;
      }
    }

    const moveLength = Math.hypot(moveX, moveZ);
    if (moveLength > 0.001) {
      moveX /= moveLength;
      moveZ /= moveLength;
      const step = Math.min(activeSpeed * dt, fleeing ? activeSpeed * dt : dist);
      this.mesh.position.x += moveX * step;
      this.mesh.position.z += moveZ * step;
      const targetHeight = target.height ?? SIDEWALK_Y;
      this.mesh.position.y += (targetHeight - this.mesh.position.y) * Math.min(1, dt * 8);
      const targetYaw = Math.atan2(moveX, moveZ);
      let yawDiff = targetYaw - this.mesh.rotation.y;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.mesh.rotation.y += yawDiff * Math.min(1, dt * 8);
    }

    this.walkCycle += dt * activeSpeed * 2.2;
    const swing = Math.sin(this.walkCycle) * 0.55;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.7;
    this.rightArm.rotation.x = swing * 0.7;

    if (this.gtaModel) {
      const running = fleeing || this.hitTimer > 0;
      this.gtaModel.position.y = Math.abs(Math.sin(this.walkCycle)) * (running ? 0.1 : 0.055);
      this.gtaModel.rotation.x = running ? 0.14 : 0.05;
      this.gtaModel.rotation.z = Math.sin(this.walkCycle) * (running ? 0.08 : 0.045);
      this.gtaModel.rotation.y = Math.PI + Math.cos(this.walkCycle) * 0.07;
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
