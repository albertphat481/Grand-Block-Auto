import * as THREE from 'three';

/**
 * Subdivides a Three.js BufferGeometry (with material groups) using
 * Phong / PN-Triangle curved tessellation so low-poly GTA III meshes
 * gain 4x polygons per level with smooth silhouettes and preserved UVs.
 */
export function subdivideGeometry(geometry, levels = 1, curvature = 0.6) {
  if (levels <= 0) return geometry;

  let current = geometry;
  for (let lvl = 0; lvl < levels; lvl++) {
    current = subdivideOnce(current, curvature);
  }
  return current;
}

function subdivideOnce(geom, curvature) {
  const posAttr = geom.getAttribute('position');
  if (!posAttr) return geom;

  if (!geom.getAttribute('normal')) {
    geom.computeVertexNormals();
  }
  const nrmAttr = geom.getAttribute('normal');
  const uvAttr = geom.getAttribute('uv');
  const colAttr = geom.getAttribute('color');
  const indexAttr = geom.getIndex();

  const positions = Array.from(posAttr.array);
  const normals = Array.from(nrmAttr.array);
  const uvs = uvAttr ? Array.from(uvAttr.array) : null;
  const colors = colAttr ? Array.from(colAttr.array) : null;

  const edgeCache = new Map();

  function projectOntoPlane(p, pPlane, nPlane) {
    const dx = p[0] - pPlane[0];
    const dy = p[1] - pPlane[1];
    const dz = p[2] - pPlane[2];
    const dot = dx * nPlane[0] + dy * nPlane[1] + dz * nPlane[2];
    return [
      p[0] - dot * nPlane[0],
      p[1] - dot * nPlane[1],
      p[2] - dot * nPlane[2],
    ];
  }

  function getMidpoint(i0, i1) {
    const a = Math.min(i0, i1);
    const b = Math.max(i0, i1);
    const key = `${a}_${b}`;
    const cached = edgeCache.get(key);
    if (cached !== undefined) return cached;

    const p0 = [positions[a * 3], positions[a * 3 + 1], positions[a * 3 + 2]];
    const p1 = [positions[b * 3], positions[b * 3 + 1], positions[b * 3 + 2]];
    const n0 = [normals[a * 3], normals[a * 3 + 1], normals[a * 3 + 2]];
    const n1 = [normals[b * 3], normals[b * 3 + 1], normals[b * 3 + 2]];

    const mid = [
      (p0[0] + p1[0]) * 0.5,
      (p0[1] + p1[1]) * 0.5,
      (p0[2] + p1[2]) * 0.5,
    ];

    // Check normal continuity: only curve smooth edges, keep hard architectural edges sharp
    const dotN = n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2];
    if (dotN > 0.35 && curvature > 0) {
      const proj0 = projectOntoPlane(mid, p0, n0);
      const proj1 = projectOntoPlane(mid, p1, n1);
      const phongPos = [
        (proj0[0] + proj1[0]) * 0.5,
        (proj0[1] + proj1[1]) * 0.5,
        (proj0[2] + proj1[2]) * 0.5,
      ];
      mid[0] = mid[0] * (1 - curvature) + phongPos[0] * curvature;
      mid[1] = mid[1] * (1 - curvature) + phongPos[1] * curvature;
      mid[2] = mid[2] * (1 - curvature) + phongPos[2] * curvature;
    }

    const newIdx = positions.length / 3;
    positions.push(mid[0], mid[1], mid[2]);

    // Interpolate and normalize normal
    let nx = n0[0] + n1[0];
    let ny = n0[1] + n1[1];
    let nz = n0[2] + n1[2];
    const len = Math.hypot(nx, ny, nz) || 1;
    normals.push(nx / len, ny / len, nz / len);

    if (uvs) {
      uvs.push(
        (uvs[a * 2] + uvs[b * 2]) * 0.5,
        (uvs[a * 2 + 1] + uvs[b * 2 + 1]) * 0.5
      );
    }
    if (colors) {
      colors.push(
        (colors[a * 4] + colors[b * 4]) * 0.5,
        (colors[a * 4 + 1] + colors[b * 4 + 1]) * 0.5,
        (colors[a * 4 + 2] + colors[b * 4 + 2]) * 0.5,
        (colors[a * 4 + 3] + colors[b * 4 + 3]) * 0.5
      );
    }

    edgeCache.set(key, newIdx);
    return newIdx;
  }

  const srcIndices = indexAttr ? indexAttr.array : null;
  const totalTris = srcIndices ? srcIndices.length / 3 : posAttr.count / 3;
  const groups = geom.groups && geom.groups.length > 0
    ? geom.groups
    : [{ start: 0, count: totalTris * 3, materialIndex: 0 }];

  const newIndices = [];
  const newGroups = [];

  for (const grp of groups) {
    const startTri = Math.floor(grp.start / 3);
    const triCount = Math.floor(grp.count / 3);
    const outStart = newIndices.length;

    for (let t = 0; t < triCount; t++) {
      const base = (startTri + t) * 3;
      const v0 = srcIndices ? srcIndices[base] : base;
      const v1 = srcIndices ? srcIndices[base + 1] : base + 1;
      const v2 = srcIndices ? srcIndices[base + 2] : base + 2;

      const m01 = getMidpoint(v0, v1);
      const m12 = getMidpoint(v1, v2);
      const m20 = getMidpoint(v2, v0);

      newIndices.push(
        v0, m01, m20,
        m01, v1, m12,
        m20, m12, v2,
        m01, m12, m20
      );
    }

    newGroups.push({
      start: outStart,
      count: newIndices.length - outStart,
      materialIndex: grp.materialIndex,
    });
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  if (uvs) out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colors) out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  out.setIndex(newIndices);
  for (const g of newGroups) {
    out.addGroup(g.start, g.count, g.materialIndex);
  }
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/**
 * Generates a tangent-space normal map DataTexture from an RGBA diffuse texture
 * using a Sobel luminance gradient filter.
 */
export function generateNormalMap(rgba, width, height, strength = 1.6) {
  const out = new Uint8Array(width * height * 4);

  const lum = (x, y) => {
    const cx = (x + width) % width;
    const cy = (y + height) % height;
    const i = (cy * width + cx) * 4;
    return (rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114) / 255;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tl = lum(x - 1, y - 1);
      const t = lum(x, y - 1);
      const tr = lum(x + 1, y - 1);
      const l = lum(x - 1, y);
      const r = lum(x + 1, y);
      const bl = lum(x - 1, y + 1);
      const b = lum(x, y + 1);
      const br = lum(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * width + x) * 4;
      out[idx] = ((nx * 0.5 + 0.5) * 255) | 0;
      out[idx + 1] = ((ny * 0.5 + 0.5) * 255) | 0;
      out[idx + 2] = ((nz * 0.5 + 0.5) * 255) | 0;
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, width, height, THREE.RGBAFormat);
  tex.flipY = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
