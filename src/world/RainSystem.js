import * as THREE from 'three';

const RAIN_COUNT = 1800;
const RAIN_AREA = 110;
const RAIN_HEIGHT = 38;

export class RainSystem {
  /**
   * @param {THREE.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;

    const positions = new Float32Array(RAIN_COUNT * 2 * 3);
    this.velocities = new Float32Array(RAIN_COUNT);

    for (let i = 0; i < RAIN_COUNT; i++) {
      const x = (Math.random() - 0.5) * RAIN_AREA;
      const y = Math.random() * RAIN_HEIGHT;
      const z = (Math.random() - 0.5) * RAIN_AREA;
      const streakLen = 0.65 + Math.random() * 0.45;

      const idx = i * 6;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;

      positions[idx + 3] = x - 0.08;
      positions[idx + 4] = y - streakLen;
      positions[idx + 5] = z - 0.04;

      this.velocities[i] = 22 + Math.random() * 8;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.LineBasicMaterial({
      color: '#9bb4cc',
      transparent: true,
      opacity: 0.35,
    });

    this.lines = new THREE.LineSegments(geo, mat);
    this.scene.add(this.lines);
  }

  update(dt, centerX, centerZ) {
    const posAttr = this.lines.geometry.attributes.position;
    const arr = posAttr.array;
    const half = RAIN_AREA / 2;

    for (let i = 0; i < RAIN_COUNT; i++) {
      const idx = i * 6;
      const drop = this.velocities[i] * dt;
      arr[idx + 1] -= drop;
      arr[idx + 4] -= drop;

      if (arr[idx + 1] < 0) {
        const x = centerX + (Math.random() - 0.5) * RAIN_AREA;
        const z = centerZ + (Math.random() - 0.5) * RAIN_AREA;
        const y = RAIN_HEIGHT - Math.random() * 4;
        const streakLen = 0.75;

        arr[idx] = x;
        arr[idx + 1] = y;
        arr[idx + 2] = z;
        arr[idx + 3] = x - 0.08;
        arr[idx + 4] = y - streakLen;
        arr[idx + 5] = z - 0.04;
      } else {
        // Keep rain centered around player/camera horizontally
        if (arr[idx] - centerX > half) {
          arr[idx] -= RAIN_AREA;
          arr[idx + 3] -= RAIN_AREA;
        } else if (arr[idx] - centerX < -half) {
          arr[idx] += RAIN_AREA;
          arr[idx + 3] += RAIN_AREA;
        }
        if (arr[idx + 2] - centerZ > half) {
          arr[idx + 2] -= RAIN_AREA;
          arr[idx + 5] -= RAIN_AREA;
        } else if (arr[idx + 2] - centerZ < -half) {
          arr[idx + 2] += RAIN_AREA;
          arr[idx + 5] += RAIN_AREA;
        }
      }
    }

    posAttr.needsUpdate = true;
  }
}
