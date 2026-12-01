import * as THREE from 'three';

const SIDEWALK_Y = 0.16;

export class NPC {
  /**
   * @param {THREE.Scene} scene
   * @param {object} options
   * @param {number} options.blockX
   * @param {number} options.blockZ
   * @param {string} options.shirtColor
   * @param {number} [options.startCorner=0]
   */
  constructor(scene, { blockX, blockZ, shirtColor, startCorner = 0 }) {
    this.scene = scene;
    const margin = 12.6;
    this.waypoints = [
      new THREE.Vector2(blockX - margin, blockZ - margin),
      new THREE.Vector2(blockX + margin, blockZ - margin),
      new THREE.Vector2(blockX + margin, blockZ + margin),
      new THREE.Vector2(blockX - margin, blockZ + margin),
    ];

    this.targetIdx = (startCorner + 1) % 4;
    const startPt = this.waypoints[startCorner % 4];
    this.walkCycle = Math.random() * Math.PI * 2;
    this.speed = 2.1 + Math.random() * 0.5;
    this.hitTimer = 0;
    this.hp = 100;
    this.isDead = false;
    this.removed = false;
    this.despawnTimer = 8.0;

    this.mesh = new THREE.Group();
    this.mesh.position.set(startPt.x, SIDEWALK_Y, startPt.y);

    this.shirtMat = new THREE.MeshStandardMaterial({
      color: shirtColor,
      roughness: 0.85,
    });
    this.pantsMat = new THREE.MeshStandardMaterial({
      color: '#252a30',
      roughness: 0.9,
    });
    this.skinMat = new THREE.MeshStandardMaterial({
      color: '#c49674',
      roughness: 0.85,
    });
    const shirtMat = this.shirtMat;
    const pantsMat = this.pantsMat;
    const skinMat = this.skinMat;

    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.58, 0.25),
      shirtMat
    );
    torso.position.y = 0.96;
    torso.castShadow = true;
    this.mesh.add(torso);

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.3, 0.3),
      skinMat
    );
    head.position.y = 1.44;
    head.castShadow = true;
    this.mesh.add(head);

    const legGeo = new THREE.BoxGeometry(0.18, 0.62, 0.2);
    legGeo.translate(0, -0.31, 0);
    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(-0.12, 0.66, 0);
    const lMesh = new THREE.Mesh(legGeo, pantsMat);
    lMesh.castShadow = true;
    this.leftLeg.add(lMesh);
    this.mesh.add(this.leftLeg);

    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(0.12, 0.66, 0);
    const rMesh = new THREE.Mesh(legGeo, pantsMat);
    rMesh.castShadow = true;
    this.rightLeg.add(rMesh);
    this.mesh.add(this.rightLeg);

    const armGeo = new THREE.BoxGeometry(0.15, 0.5, 0.16);
    armGeo.translate(0, -0.22, 0);
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.33, 1.22, 0);
    this.leftArm.add(new THREE.Mesh(armGeo, shirtMat));
    this.mesh.add(this.leftArm);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.33, 1.22, 0);
    this.rightArm.add(new THREE.Mesh(armGeo, shirtMat));
    this.mesh.add(this.rightArm);

    // Tag all child meshes for raycast hit detection
    this.mesh.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.npc = this;
      }
    });

    this.scene.add(this.mesh);
  }

  async attachGtaModel(assets, modelName) {
    try {
      const model = await assets.buildModel(modelName, modelName, {
        subdivision: 1,
        curvature: 0.4,
        useNormalMaps: true,
        isVehicle: false,
        castShadow: true,
        receiveShadow: true,
      });
      if (!model) return;

      model.rotation.x = -Math.PI / 2;
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.x -= center.x;
      model.position.z -= center.z;
      model.position.y -= box.min.y;

      model.traverse((obj) => {
        if (obj.isMesh) {
          obj.userData.npc = this;
          obj.castShadow = true;
          obj.receiveShadow = true;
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
    } catch (e) {
      console.warn(`Could not load GTA III NPC ${modelName}:`, e);
    }
  }

  /**
   * Applies damage to the NPC. Returns true if this hit killed the NPC.
   * @param {number} amount
   * @returns {boolean}
   */
  takeDamage(amount) {
    if (this.isDead) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) {
      this.isDead = true;
      this.mesh.rotation.x = -Math.PI / 2;
      this.mesh.position.y = SIDEWALK_Y + 0.2;
      this.shirtMat.color.multiplyScalar(0.35);
      this.pantsMat.color.multiplyScalar(0.35);
      this.skinMat.color.multiplyScalar(0.45);
      return true;
    }
    this.hitTimer = 1.4;
    return false;
  }

  onHit() {
    this.takeDamage(35);
  }

  update(dt) {
    if (this.removed) return;

    if (this.isDead) {
      this.despawnTimer -= dt;
      if (this.despawnTimer <= 0) {
        this.scene.remove(this.mesh);
        this.removed = true;
      }
      return;
    }

    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
    }

    const activeSpeed = this.hitTimer > 0 ? this.speed * 2.1 : this.speed;
    const target = this.waypoints[this.targetIdx];
    const dx = target.x - this.mesh.position.x;
    const dz = target.y - this.mesh.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.6) {
      this.targetIdx = (this.targetIdx + 1) % this.waypoints.length;
    } else {
      const nx = dx / dist;
      const nz = dz / dist;
      this.mesh.position.x += nx * activeSpeed * dt;
      this.mesh.position.z += nz * activeSpeed * dt;
      this.mesh.rotation.y = Math.atan2(nx, nz);
    }

    this.walkCycle += dt * activeSpeed * 2.2;
    const swing = Math.sin(this.walkCycle) * 0.55;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.7;
    this.rightArm.rotation.x = swing * 0.7;

    if (this.gtaModel) {
      const running = this.hitTimer > 0;
      this.gtaModel.position.y = Math.abs(Math.sin(this.walkCycle)) * (running ? 0.1 : 0.055);
      this.gtaModel.rotation.x = running ? 0.14 : 0.05;
      this.gtaModel.rotation.z = Math.sin(this.walkCycle) * (running ? 0.08 : 0.045);
      this.gtaModel.rotation.y = Math.PI + Math.cos(this.walkCycle) * 0.07;
    }
  }
}
