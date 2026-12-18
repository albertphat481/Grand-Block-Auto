import * as THREE from 'three';

const _tempBox = new THREE.Box3();
const _tempCenter = new THREE.Vector3();
const _tempDir = new THREE.Vector3();
const _samplePoints = Array.from({ length: 9 }, () => new THREE.Vector3());

/**
 * Slab test for a ray/segment against an axis-aligned box.
 * `dir` must be normalized; `far` limits the segment length.
 */
export function rayIntersectsAABB(origin, dir, min, max, far = Infinity) {
  let tMin = 0;
  let tMax = far;

  for (let axis = 0; axis < 3; axis++) {
    const o = axis === 0 ? origin.x : axis === 1 ? origin.y : origin.z;
    const d = axis === 0 ? dir.x : axis === 1 ? dir.y : dir.z;
    const lo = axis === 0 ? min.x : axis === 1 ? min.y : min.z;
    const hi = axis === 0 ? max.x : axis === 1 ? max.y : max.z;

    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return false;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return false;
    }
  }

  return true;
}

function setSamplePoint(box, index, out) {
  const min = box.min;
  const max = box.max;
  switch (index) {
    case 0: out.set(min.x, min.y, min.z); break;
    case 1: out.set(max.x, min.y, min.z); break;
    case 2: out.set(min.x, max.y, min.z); break;
    case 3: out.set(max.x, max.y, min.z); break;
    case 4: out.set(min.x, min.y, max.z); break;
    case 5: out.set(max.x, min.y, max.z); break;
    case 6: out.set(min.x, max.y, max.z); break;
    case 7: out.set(max.x, max.y, max.z); break;
    default:
      out.set((min.x + max.x) * 0.5, (min.y + max.y) * 0.5, (min.z + max.z) * 0.5);
  }
}

/**
 * Conservative CPU occlusion culling.
 *
 * Each cullable has a local Box3 (updated by the owner when it moves/rotates)
 * and is hidden only when every corner/center sample is occluded by a static
 * occluder AABB. Visibility uses hysteresis: objects take a moment to be
 * hidden but appear as soon as any part becomes visible, so geometry does not
 * pop in and out. Occluders are stored in a uniform grid and rays traverse it
 * with a DDA, which keeps the cost proportional to nearby buildings instead
 * of the whole map.
 *
 * This is intentionally conservative: it can fail to cull (an object stays
 * visible when a sliver is observable) but should not hide a clearly visible
 * object. Static GTA III chunks are culled the same way using their chunk
 * Box3; the procedural city exposes its building boxes via CityBuilder.
 */
export class OcclusionCuller {
  constructor({
    cellSize = 32,
    updateInterval = 0.1,
    hideDelay = 0.22,
    showDelay = 0,
    margin = 1,
    minDistance = 12,
    maxOccluderSize = 400,
    enabled = true,
  } = {}) {
    this.cellSize = cellSize;
    this.enabled = enabled;
    this.updateInterval = updateInterval;
    this.hideDelay = hideDelay;
    this.showDelay = showDelay;
    this.margin = margin;
    this.minDistance = minDistance;
    this.maxOccluderSize = maxOccluderSize;

    /** @type {Map<object, {object: THREE.Object3D, localBox: THREE.Box3, alwaysVisible: boolean, category: string}>} */
    this.entries = new Map();
    /** @type {Map<object, {hidden:boolean, hiddenTimer:number, visibleTimer:number}>} */
    this.states = new Map();
    /** @type {Map<string, THREE.Box3[]>} */
    this.grid = new Map();
    this.accumulator = 0;
    this.paused = false;
  }

  /** Pause while the lobby/pause overlay is shown; reveal everything. */
  setPaused(paused) {
    this.paused = Boolean(paused);
    if (!this.paused) return;
    for (const [object, entry] of this.entries) {
      if (!entry.alwaysVisible) object.visible = true;
    }
    this.states.clear();
    this.accumulator = 0;
  }

  /** Replace the world-space occluder volumes and rebuild the spatial grid. */
  setOccluders(boxes) {
    this.grid.clear();
    const cellSize = this.cellSize;
    for (const box of boxes) {
      if (!box || box.isEmpty()) continue;
      if (![box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z]
        .every(Number.isFinite)) {
        continue;
      }
      const sizeX = box.max.x - box.min.x;
      const sizeY = box.max.y - box.min.y;
      const sizeZ = box.max.z - box.min.z;
      if (sizeX > this.maxOccluderSize || sizeY > this.maxOccluderSize || sizeZ > this.maxOccluderSize) {
        // Never let one huge volume explode the grid.
        continue;
      }
      const minX = Math.floor(box.min.x / cellSize);
      const minY = Math.floor(box.min.y / cellSize);
      const minZ = Math.floor(box.min.z / cellSize);
      const maxX = Math.floor(box.max.x / cellSize);
      const maxY = Math.floor(box.max.y / cellSize);
      const maxZ = Math.floor(box.max.z / cellSize);
      for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
          for (let z = minZ; z <= maxZ; z++) {
            const key = `${x},${y},${z}`;
            let list = this.grid.get(key);
            if (!list) {
              list = [];
              this.grid.set(key, list);
            }
            list.push(box);
          }
        }
      }
    }
  }

  addEntry(object, localBox, { alwaysVisible = false, category = 'dynamic' } = {}) {
    const existing = this.entries.get(object);
    if (existing) {
      existing.localBox = localBox;
      existing.alwaysVisible = alwaysVisible;
      existing.category = category;
      return;
    }
    this.entries.set(object, { object, localBox, alwaysVisible, category });
    this.states.delete(object);
  }

  removeEntry(object) {
    const entry = this.entries.get(object);
    if (!entry) return;
    this.entries.delete(object);
    this.states.delete(object);
    if (object) object.visible = true;
  }

  /** Replace static map-chunk entries (called when a region is streamed). */
  setChunks(entries) {
    const next = new Map(entries.map((entry) => [entry.object, entry]));
    for (const [object, entry] of this.entries) {
      if (entry.category === 'chunk' && !next.has(object)) this.removeEntry(object);
    }
    for (const entry of entries) {
      this.addEntry(entry.object, entry.localBox, { category: 'chunk' });
    }
  }

  /** Keep the player's vehicle visible; all other dynamic entries can cull. */
  setActiveVehicle(vehicle) {
    const mesh = vehicle ? vehicle.mesh : null;
    for (const entry of this.entries.values()) {
      if (entry.category === 'dynamic') entry.alwaysVisible = entry.object === mesh;
    }
  }

  update(camera, dt = 0) {
    if (!this.enabled || this.paused) return;
    this.accumulator += Math.min(Math.max(dt, 0), 0.25);
    if (this.updateInterval > 0 && this.accumulator < this.updateInterval) return;
    const step = this.accumulator > 0 ? this.accumulator : this.updateInterval;
    this.accumulator = 0;
    this._test(camera, step);
  }

  _getState(object) {
    let state = this.states.get(object);
    if (!state) {
      state = { hidden: false, hiddenTimer: 0, visibleTimer: 0 };
      this.states.set(object, state);
    }
    return state;
  }

  _show(object, state) {
    state.hidden = false;
    state.hiddenTimer = 0;
    state.visibleTimer = 0;
    object.visible = true;
  }

  _isPointOccluded(point, cameraPos, margin) {
    _tempDir.subVectors(point, cameraPos);
    const distance = _tempDir.length();
    if (distance <= margin) return false;
    _tempDir.divideScalar(distance);
    const maxT = distance - margin;

    const cs = this.cellSize;
    let cx = Math.floor(cameraPos.x / cs);
    let cy = Math.floor(cameraPos.y / cs);
    let cz = Math.floor(cameraPos.z / cs);
    const endCx = Math.floor((cameraPos.x + _tempDir.x * maxT) / cs);
    const endCy = Math.floor((cameraPos.y + _tempDir.y * maxT) / cs);
    const endCz = Math.floor((cameraPos.z + _tempDir.z * maxT) / cs);

    const stepX = _tempDir.x > 0 ? 1 : -1;
    const stepY = _tempDir.y > 0 ? 1 : -1;
    const stepZ = _tempDir.z > 0 ? 1 : -1;
    const tDeltaX = _tempDir.x === 0 ? Infinity : cs / Math.abs(_tempDir.x);
    const tDeltaY = _tempDir.y === 0 ? Infinity : cs / Math.abs(_tempDir.y);
    const tDeltaZ = _tempDir.z === 0 ? Infinity : cs / Math.abs(_tempDir.z);
    let tMaxX = _tempDir.x === 0
      ? Infinity
      : ((stepX > 0 ? (cx + 1) * cs - cameraPos.x : cx * cs - cameraPos.x) / _tempDir.x);
    let tMaxY = _tempDir.y === 0
      ? Infinity
      : ((stepY > 0 ? (cy + 1) * cs - cameraPos.y : cy * cs - cameraPos.y) / _tempDir.y);
    let tMaxZ = _tempDir.z === 0
      ? Infinity
      : ((stepZ > 0 ? (cz + 1) * cs - cameraPos.z : cz * cs - cameraPos.z) / _tempDir.z);

    // DDA voxel traversal: test occluders in every cell the segment touches.
    for (let guard = 0; guard < 100000; guard++) {
      const list = this.grid.get(`${cx},${cy},${cz}`);
      if (list) {
        for (let i = 0; i < list.length; i++) {
          const occluder = list[i];
          if (rayIntersectsAABB(cameraPos, _tempDir, occluder.min, occluder.max, maxT)) {
            return true;
          }
        }
      }
      if (cx === endCx && cy === endCy && cz === endCz) break;
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        cx += stepX;
        tMaxX += tDeltaX;
      } else if (tMaxY < tMaxZ) {
        cy += stepY;
        tMaxY += tDeltaY;
      } else {
        cz += stepZ;
        tMaxZ += tDeltaZ;
      }
    }
    return false;
  }

  _test(camera, step) {
    const cameraPos = camera.position;

    for (const [object, entry] of this.entries) {
      const state = this._getState(object);

      if (entry.alwaysVisible) {
        this._show(object, state);
        continue;
      }

      // Keep the object's world matrix current before measuring it.
      object.updateWorldMatrix(true, false);
      _tempBox.copy(entry.localBox).applyMatrix4(object.matrixWorld);
      if (_tempBox.isEmpty()) {
        this._show(object, state);
        continue;
      }

      _tempBox.getCenter(_tempCenter);
      const distance = cameraPos.distanceTo(_tempCenter);
      if (distance < this.minDistance) {
        this._show(object, state);
        continue;
      }

      let occludedSamples = 0;
      for (let i = 0; i < _samplePoints.length; i++) {
        setSamplePoint(_tempBox, i, _samplePoints[i]);
        if (this._isPointOccluded(_samplePoints[i], cameraPos, this.margin)) {
          occludedSamples++;
        }
      }

      if (occludedSamples === _samplePoints.length) {
        state.hiddenTimer += step;
        state.visibleTimer = 0;
        if (!state.hidden && state.hiddenTimer >= this.hideDelay) {
          state.hidden = true;
          object.visible = false;
        }
      } else {
        state.hiddenTimer = 0;
        if (state.hidden) {
          state.visibleTimer += step;
          if (state.visibleTimer >= this.showDelay) {
            state.hidden = false;
            state.visibleTimer = 0;
            object.visible = true;
          }
        } else {
          object.visible = true;
        }
      }
    }
  }
}