import * as THREE from 'three';

const BOX_POOL_CAPACITY = 384;
const SMOKE_POOL_CAPACITY = 256;
const SKID_POOL_CAPACITY = 128;
const FIREBALL_POOL_SIZE = 6;

const _matrix = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _yawQuat = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _zeroScale = new THREE.Vector3(0, 0, 0);

/**
 * Fixed-capacity ring pool of instanced boxes/planes. Acquiring a slot
 * overwrites its previous owner (marked dead) instead of allocating a
 * new mesh/material per particle like the old implementation did.
 */
class InstancePool {
  constructor(scene, geometry, material, capacity) {
    this.capacity = capacity;
    this.geometry = geometry;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // The pool's bounding sphere is rebuilt from live instances every frame
    // (see refreshBoundingSphere). Leaving frustumCulled enabled with a
    // stale capacity-sized sphere would cull everything or nothing.
    this.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 0);
    this.mesh.boundingSphere = this.boundingSphere;
    this.mesh.frustumCulled = true;
    this.mesh.visible = false;
    this.mesh.userData.isEffect = true;
    this.owners = new Array(capacity).fill(null);
    this.cursor = 0;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) this.mesh.setMatrixAt(i, zero);
    scene.add(this.mesh);
  }

  refreshBoundingSphere() {
    const geometryRadius = this.geometry?.boundingSphere?.radius ?? 0.5;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    let live = 0;

    for (const owner of this.owners) {
      if (!owner || owner.dead) continue;
      live++;
      // Skid marks don't carry a scale; they are written with unit scale.
      const scale = owner.scale ?? 1;
      const r = scale * geometryRadius;
      if (owner.pos.x - r < minX) minX = owner.pos.x - r;
      if (owner.pos.x + r > maxX) maxX = owner.pos.x + r;
      if (owner.pos.y - r < minY) minY = owner.pos.y - r;
      if (owner.pos.y + r > maxY) maxY = owner.pos.y + r;
      if (owner.pos.z - r < minZ) minZ = owner.pos.z - r;
      if (owner.pos.z + r > maxZ) maxZ = owner.pos.z + r;
    }

    if (live === 0) {
      this.boundingSphere.center.set(0, 0, 0);
      this.boundingSphere.radius = 0;
      this.mesh.visible = false;
      return;
    }

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    this.boundingSphere.center.set(cx, cy, cz);
    this.boundingSphere.radius = Math.max(
      maxX - cx,
      cx - minX,
      maxY - cy,
      cy - minY,
      maxZ - cz,
      cz - minZ,
      0
    );
    this.mesh.visible = true;
  }

  acquire(owner) {
    const slot = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const previous = this.owners[slot];
    if (previous) previous.dead = true;
    this.owners[slot] = owner;
    return slot;
  }

  release(slot, owner) {
    if (this.owners[slot] === owner) {
      this.owners[slot] = null;
      this.write(slot, null, 0);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  write(slot, position, scale, yaw = null) {
    if (position) {
      if (yaw !== null) _yawQuat.setFromAxisAngle(_up, yaw);
      else _yawQuat.copy(_quat);
      _scale.setScalar(scale);
      _matrix.compose(position, _yawQuat, _scale);
    } else {
      _matrix.makeScale(_zeroScale.x, _zeroScale.y, _zeroScale.z);
    }
    this.mesh.setMatrixAt(slot, _matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  setColor(slot, colorHex) {
    this.mesh.setColorAt(slot, _color.set(colorHex));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

const _color = new THREE.Color();

export class ParticleFX {
  /**
   * @param {THREE.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.skidMarks = [];

    this.smallBoxGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    this.smokeGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    this.fireballGeo = new THREE.SphereGeometry(1, 12, 10);
    this.skidGeo = new THREE.PlaneGeometry(0.28, 0.72);
    this.skidGeo.rotateX(-Math.PI / 2);

    this.boxPool = new InstancePool(
      scene,
      this.smallBoxGeo,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95 }),
      BOX_POOL_CAPACITY
    );
    this.smokePool = new InstancePool(
      scene,
      this.smokeGeo,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8 }),
      SMOKE_POOL_CAPACITY
    );
    this.skidPool = new InstancePool(
      scene,
      this.skidGeo,
      new THREE.MeshBasicMaterial({
        color: '#111317',
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }),
      SKID_POOL_CAPACITY
    );

    // Preallocated fireball meshes (per-fireball opacity fade).
    this.fireballs = [];
    for (let i = 0; i < FIREBALL_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(
        this.fireballGeo,
        new THREE.MeshBasicMaterial({ color: '#ff6a1a', transparent: true, opacity: 0.92 })
      );
      mesh.visible = false;
      mesh.userData.isEffect = true;
      scene.add(mesh);
      this.fireballs.push({ mesh, ttl: 0, maxTtl: 0.65, active: false });
    }
    this._fireballCursor = 0;
  }

  get activeParticleCount() {
    let n = 0;
    for (const p of this.particles) if (!p.dead) n++;
    return n;
  }

  get activeSkidCount() {
    let n = 0;
    for (const s of this.skidMarks) if (!s.dead) n++;
    return n;
  }

  get activeFireballCount() {
    let n = 0;
    for (const f of this.fireballs) if (f.active) n++;
    return n;
  }

  _spawnParticle(pool, pos, vel, gravity, ttl, scale, colorHex) {
    const particle = {
      pool,
      slot: -1,
      pos: pos.clone(),
      vel,
      gravity,
      ttl,
      maxTtl: ttl,
      scale,
      dead: false,
    };
    particle.slot = pool.acquire(particle);
    pool.setColor(particle.slot, colorHex);
    pool.write(particle.slot, particle.pos, scale);
    this.particles.push(particle);
    return particle;
  }

  spawnBurst(pos, colorHex, count, speed, gravity = 14, ttl = 0.55, geo = this.smallBoxGeo) {
    const pool = geo === this.smokeGeo ? this.smokePool : this.boxPool;
    for (let i = 0; i < count; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * speed * 2,
        Math.random() * speed * 1.1 + 1.2,
        (Math.random() - 0.5) * speed * 2
      );
      this._spawnParticle(pool, pos, vel, gravity, ttl * (0.7 + Math.random() * 0.6), 1, colorHex);
    }
  }

  spawnBlood(pos) {
    this.spawnBurst(pos, '#a81414', 10, 3.2, 15, 0.5);
  }

  spawnSparks(pos) {
    this.spawnBurst(pos, '#ffcf4d', 12, 5.5, 16, 0.38);
  }

  spawnSmoke(pos) {
    this._spawnParticle(
      this.smokePool,
      pos,
      new THREE.Vector3(
        (Math.random() - 0.5) * 0.8,
        2.2 + Math.random() * 1.2,
        (Math.random() - 0.5) * 0.8
      ),
      -0.6,
      1.1,
      1,
      '#5a6068'
    );
  }

  spawnFire(pos) {
    const color = Math.random() < 0.5 ? '#ff4518' : '#ff9f1c';
    this.spawnBurst(pos, color, 2, 1.4, -2.5, 0.42, this.smokeGeo);
  }

  spawnTireSmoke(pos) {
    this._spawnParticle(
      this.smokePool,
      pos,
      new THREE.Vector3(
        (Math.random() - 0.5) * 1.4,
        0.75 + Math.random() * 0.6,
        (Math.random() - 0.5) * 1.4
      ),
      -0.35,
      0.55,
      0.85,
      '#cfd6de'
    );
  }

  spawnTurboFlame(pos, backwardDir) {
    const color = Math.random() < 0.45 ? '#38bdf8' : '#ff7b1c';
    this._spawnParticle(
      this.boxPool,
      pos,
      new THREE.Vector3(
        backwardDir.x * (6 + Math.random() * 3) + (Math.random() - 0.5) * 0.9,
        0.4 + (Math.random() - 0.5) * 0.5,
        backwardDir.z * (6 + Math.random() * 3) + (Math.random() - 0.5) * 0.9
      ),
      0.5,
      0.16,
      1.35,
      color
    );
  }

  spawnSkidMark(x, y, z, yaw) {
    const skid = { slot: -1, ttl: 4.5, maxTtl: 4.5, dead: false, pos: new THREE.Vector3(x, y, z), yaw };
    skid.slot = this.skidPool.acquire(skid);
    this.skidPool.write(skid.slot, skid.pos, 1, yaw);
    this.skidMarks.push(skid);
  }

  spawnExplosion(pos) {
    const fireball = this.fireballs[this._fireballCursor];
    this._fireballCursor = (this._fireballCursor + 1) % this.fireballs.length;
    fireball.active = true;
    fireball.ttl = 0.65;
    fireball.maxTtl = 0.65;
    fireball.mesh.visible = true;
    fireball.mesh.position.copy(pos);
    fireball.mesh.scale.setScalar(0.8);
    fireball.mesh.material.opacity = 0.9;

    this.spawnBurst(pos, '#ff9a24', 24, 11, 12, 0.9, this.smokeGeo);
    this.spawnBurst(pos, '#ffdf5c', 18, 14, 15, 0.65, this.smallBoxGeo);
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (p.dead) {
        this.particles.splice(i, 1);
        continue;
      }
      p.ttl -= dt;
      if (p.ttl <= 0) {
        p.pool.release(p.slot, p);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.06) {
        p.pos.y = 0.06;
        p.vel.y *= -0.25;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
      }
      p.pool.write(p.slot, p.pos, p.scale);
    }

    for (const fb of this.fireballs) {
      if (!fb.active) continue;
      fb.ttl -= dt;
      if (fb.ttl <= 0) {
        fb.active = false;
        fb.mesh.visible = false;
        continue;
      }
      const progress = 1 - fb.ttl / fb.maxTtl;
      fb.mesh.scale.setScalar(0.8 + progress * 4.6);
      fb.mesh.material.opacity = (1 - progress) * 0.9;
    }

    for (let i = this.skidMarks.length - 1; i >= 0; i--) {
      const sm = this.skidMarks[i];
      if (sm.dead) {
        this.skidMarks.splice(i, 1);
        continue;
      }
      sm.ttl -= dt;
      if (sm.ttl <= 0) {
        this.skidPool.release(sm.slot, sm);
        this.skidMarks.splice(i, 1);
      } else if (sm.ttl < 0.9) {
        // Shrink out over the last moment (per-instance opacity not available).
        this.skidPool.write(sm.slot, sm.pos, Math.max(0.01, sm.ttl / 0.9), sm.yaw);
      }
    }

    // Keep instanced pools cullable using their live-instance bounds.
    this.boxPool.refreshBoundingSphere();
    this.smokePool.refreshBoundingSphere();
    this.skidPool.refreshBoundingSphere();
  }
}
