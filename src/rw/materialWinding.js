export function textureHasTransparentPixels(rgba) {
  if (!rgba) return false;
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] < 255) return true;
  }
  return false;
}

/**
 * Inspect one material group of a parsed RenderWare geometry and report how
 * many of its triangles wind opposite to their vertex normals.
 *
 * GTA III models are consistently wound outward, but a handful of groups
 * contain inverted triangles (bad normals/degenerate faces). Those need
 * DoubleSide to avoid holes; everything else can safely be backface-culled.
 *
 * @param {Float32Array|null|undefined} positions Vertex positions (xyz).
 * @param {Float32Array|null|undefined} normals Vertex normals (xyz).
 * @param {Map<number, number[]>|undefined} groups Material index -> triangle indices.
 * @param {number} materialIndex Material group to inspect.
 * @returns {{invertedTriangles:number, triangleCount:number, hasNormals:boolean}}
 */
export function analyzeMaterialWinding(
  positions,
  normals,
  groups,
  materialIndex
) {
  if (!positions || positions.length === 0) {
    return { invertedTriangles: 0, triangleCount: 0, hasNormals: Boolean(normals) };
  }
  const indices = groups?.get?.(materialIndex);
  if (!indices || indices.length === 0) {
    return { invertedTriangles: 0, triangleCount: 0, hasNormals: Boolean(normals) };
  }

  let invertedTriangles = 0;
  let triangleCount = 0;

  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;

    const ux = positions[b] - positions[a];
    const uy = positions[b + 1] - positions[a + 1];
    const uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a];
    const vy = positions[c + 1] - positions[a + 1];
    const vz = positions[c + 2] - positions[a + 2];

    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;

    let dot = 0;
    if (normals) {
      dot =
        (normals[a] * nx + normals[a + 1] * ny + normals[a + 2] * nz +
          normals[b] * nx + normals[b + 1] * ny + normals[b + 2] * nz +
          normals[c] * nx + normals[c + 1] * ny + normals[c + 2] * nz) / 3;
    }

    if (dot < 0) invertedTriangles++;
    triangleCount++;
  }

  return { invertedTriangles, triangleCount, hasNormals: Boolean(normals) };
}

/**
 * Decide whether a material must render both sides.
 *
 * - Textures with real transparent pixels need it for cutout/decal geometry.
 * - Groups with inverted winding need it to avoid holes.
 * - Missing normals mean we cannot verify winding, so stay conservative.
 * - Everything else (opaque texture, consistent outward winding) can use
 *   Three.js default FrontSide and get GPU backface culling.
 */
export function materialNeedsDoubleSide({
  hasTransparentPixels = false,
  hasNormals = true,
  invertedTriangles = 0,
  triangleCount = 0,
}) {
  if (hasTransparentPixels) return true;
  if (!hasNormals) return true;
  if (triangleCount === 0) return false;
  return invertedTriangles > 0;
}