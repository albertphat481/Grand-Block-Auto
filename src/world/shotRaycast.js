import * as CANNON from 'cannon-es';
import * as THREE from 'three';

// Shared temps: shotRaycast is called per pellet and must not allocate
// cannon objects in the hot path.
const _from = new CANNON.Vec3();
const _to = new CANNON.Vec3();
const _result = new CANNON.RaycastResult();

/**
 * Entry distance along a normalized ray into a sphere, or null on miss.
 * origin/dir/center are any {x,y,z} vectors.
 */
export function raySphereT(origin, dir, center, radius) {
  const ox = origin.x - center.x;
  const oy = origin.y - center.y;
  const oz = origin.z - center.z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  let t = -b - sq;
  if (t < 0) t = -b + sq;
  return t >= 0 ? t : null;
}

/**
 * One gunshot ray: nearest hit among physics bodies (cannon broadphase +
 * octree, far cheaper than traversing the whole THREE scene) and optional
 * analytic character spheres ({center, radius, ref}) for actors that have
 * no physics body (NPCs, on-foot officers, remote players).
 *
 * @returns {null | {type:'body'|'character', body?, ref?, point:THREE.Vector3, distance:number}}
 */
export function shotRaycast(world, origin, dir, range, options = {}) {
  const { characters = [], filterMask } = options;
  let bestT = range;
  let best = null;

  _from.set(origin.x, origin.y, origin.z);
  _to.set(origin.x + dir.x * range, origin.y + dir.y * range, origin.z + dir.z * range);
  _result.reset();
  const opts = { skipBackfaces: true };
  if (filterMask !== undefined) opts.collisionFilterMask = filterMask;
  world.raycastClosest(_from, _to, opts, _result);
  if (_result.hasHit && _result.body && _result.distance <= range) {
    bestT = _result.distance;
    best = {
      type: 'body',
      body: _result.body,
      point: new THREE.Vector3(
        _result.hitPointWorld.x,
        _result.hitPointWorld.y,
        _result.hitPointWorld.z
      ),
      distance: _result.distance,
    };
  }

  for (const target of characters) {
    const t = raySphereT(origin, dir, target.center, target.radius);
    if (t !== null && t < bestT) {
      bestT = t;
      best = {
        type: 'character',
        ref: target.ref,
        kind: target.kind,
        point: new THREE.Vector3(
          origin.x + dir.x * t,
          origin.y + dir.y * t,
          origin.z + dir.z * t
        ),
        distance: t,
      };
    }
  }

  return best;
}
