import * as THREE from 'three';

export class ParticleFX {
  /**
   * @param {THREE.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.fireballs = [];

    this.smallBoxGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    this.smokeGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    this.fireballGeo = new THREE.SphereGeometry(1, 12, 10);
    this.skidGeo = new THREE.PlaneGeometry(0.28, 0.72);
    this.skidGeo.rotateX(-Math.PI / 2);
    this.skidMarks = [];
  }

  spawnBurst(pos, colorHex, count, speed, gravity = 14, ttl = 0.55, geo = this.smallBoxGeo) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
    });

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      mesh.userData.isEffect = true;
      this.scene.add(mesh);

      const vx = (Math.random() - 0.5) * speed * 2;
      const vy = Math.random() * speed * 1.1 + 1.2;
      const vz = (Math.random() - 0.5) * speed * 2;

      this.particles.push({
        mesh,
        vel: new THREE.Vector3(vx, vy, vz),
        gravity,
        ttl: ttl * (0.7 + Math.random() * 0.6),
        maxTtl: ttl,
        sharedMat: mat,
      });
    }
  }

  spawnBlood(pos) {
    this.spawnBurst(pos, '#a81414', 10, 3.2, 15, 0.5);
  }

  spawnSparks(pos) {
    this.spawnBurst(pos, '#ffcf4d', 12, 5.5, 16, 0.38);
  }

  spawnSmoke(pos) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#5a6068',
      transparent: true,
      opacity: 0.65,
    });
    const mesh = new THREE.Mesh(this.smokeGeo, mat);
    mesh.position.copy(pos);
    mesh.userData.isEffect = true;
    this.scene.add(mesh);

    this.particles.push({
      mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 0.8,
        2.2 + Math.random() * 1.2,
        (Math.random() - 0.5) * 0.8
      ),
      gravity: -0.6,
      ttl: 1.1,
      maxTtl: 1.1,
      sharedMat: null,
    });
  }

  spawnFire(pos) {
    const color = Math.random() < 0.5 ? '#ff4518' : '#ff9f1c';
    this.spawnBurst(pos, color, 2, 1.4, -2.5, 0.42, this.smokeGeo);
  }

  spawnTireSmoke(pos) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#cfd6de',
      transparent: true,
      opacity: 0.38,
    });
    const mesh = new THREE.Mesh(this.smokeGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.85);
    mesh.userData.isEffect = true;
    this.scene.add(mesh);

    this.particles.push({
      mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 1.4,
        0.75 + Math.random() * 0.6,
        (Math.random() - 0.5) * 1.4
      ),
      gravity: -0.35,
      ttl: 0.55,
      maxTtl: 0.55,
      sharedMat: null,
    });
  }

  spawnTurboFlame(pos, backwardDir) {
    const color = Math.random() < 0.45 ? '#38bdf8' : '#ff7b1c';
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
    });
    const mesh = new THREE.Mesh(this.smallBoxGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(1.35);
    mesh.userData.isEffect = true;
    this.scene.add(mesh);

    this.particles.push({
      mesh,
      vel: new THREE.Vector3(
        backwardDir.x * (6 + Math.random() * 3) + (Math.random() - 0.5) * 0.9,
        0.4 + (Math.random() - 0.5) * 0.5,
        backwardDir.z * (6 + Math.random() * 3) + (Math.random() - 0.5) * 0.9
      ),
      gravity: 0.5,
      ttl: 0.16,
      maxTtl: 0.16,
      sharedMat: null,
    });
  }

  spawnSkidMark(x, y, z, yaw) {
    if (this.skidMarks.length >= 90) {
      const oldest = this.skidMarks.shift();
      this.scene.remove(oldest.mesh);
      oldest.mesh.material.dispose();
    }
    const mat = new THREE.MeshBasicMaterial({
      color: '#111317',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.skidGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.userData.isEffect = true;
    this.scene.add(mesh);
    this.skidMarks.push({ mesh, ttl: 4.5, maxTtl: 4.5 });
  }

  spawnExplosion(pos) {
    // Expanding orange fireball
    const mat = new THREE.MeshBasicMaterial({
      color: '#ff6a1a',
      transparent: true,
      opacity: 0.92,
    });
    const ball = new THREE.Mesh(this.fireballGeo, mat);
    ball.position.copy(pos);
    ball.scale.setScalar(0.8);
    ball.userData.isEffect = true;
    this.scene.add(ball);

    this.fireballs.push({
      mesh: ball,
      ttl: 0.65,
      maxTtl: 0.65,
    });

    this.spawnBurst(pos, '#ff9a24', 24, 11, 12, 0.9, this.smokeGeo);
    this.spawnBurst(pos, '#ffdf5c', 18, 14, 15, 0.65, this.smallBoxGeo);
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.ttl -= dt;
      if (p.ttl <= 0) {
        this.scene.remove(p.mesh);
        if (!p.sharedMat) p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.06) {
        p.mesh.position.y = 0.06;
        p.vel.y *= -0.25;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
      }
    }

    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const fb = this.fireballs[i];
      fb.ttl -= dt;
      if (fb.ttl <= 0) {
        this.scene.remove(fb.mesh);
        fb.mesh.material.dispose();
        this.fireballs.splice(i, 1);
        continue;
      }
      const progress = 1 - fb.ttl / fb.maxTtl;
      const scale = 0.8 + progress * 4.6;
      fb.mesh.scale.setScalar(scale);
      fb.mesh.material.opacity = (1 - progress) * 0.9;
    }

    for (let i = this.skidMarks.length - 1; i >= 0; i--) {
      const sm = this.skidMarks[i];
      sm.ttl -= dt;
      if (sm.ttl <= 0) {
        this.scene.remove(sm.mesh);
        sm.mesh.material.dispose();
        this.skidMarks.splice(i, 1);
      } else {
        sm.mesh.material.opacity = (sm.ttl / sm.maxTtl) * 0.48;
      }
    }
  }
}
