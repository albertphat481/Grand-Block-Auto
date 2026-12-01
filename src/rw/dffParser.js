import { BinaryReader, RW_CHUNK } from './binaryReader.js';

const GEOM_TRISTRIP = 0x01;
const GEOM_TEXTURED = 0x04;
const GEOM_PRELIT = 0x08;
const GEOM_NORMALS = 0x10;
const GEOM_TEXTURED2 = 0x80;

function unpackRwVersion(libId) {
  if ((libId & 0xffff0000) !== 0) {
    return (((libId >> 14) & 0x3ff00) + 0x30000) | ((libId >> 16) & 0x3f);
  }
  return libId << 8;
}

/**
 * Parses a RenderWare .dff (Clump) file.
 * Returns { frames, geometries, atomics }
 */
export function parseDff(arrayBuffer) {
  const reader = new BinaryReader(arrayBuffer);
  const root = reader.readRwHeader();
  if (!root || root.type !== RW_CHUNK.CLUMP) {
    throw new Error('Invalid DFF file (expected CLUMP)');
  }

  let frames = [];
  let geometries = [];
  const atomics = [];

  while (reader.offset < root.end) {
    const chunk = reader.readRwHeader();
    if (!chunk) break;

    if (chunk.type === RW_CHUNK.STRUCT) {
      reader.seek(chunk.end);
    } else if (chunk.type === RW_CHUNK.FRAME_LIST) {
      frames = parseFrameList(reader, chunk.end);
    } else if (chunk.type === RW_CHUNK.GEOMETRY_LIST) {
      geometries = parseGeometryList(reader, chunk.end);
    } else if (chunk.type === RW_CHUNK.ATOMIC) {
      const atomic = parseAtomic(reader, chunk.end);
      if (atomic) atomics.push(atomic);
    } else {
      reader.seek(chunk.end);
    }
  }

  return { frames, geometries, atomics };
}

function parseFrameList(reader, chunkEnd) {
  const frames = [];
  const structHdr = reader.readRwHeader();
  if (structHdr && structHdr.type === RW_CHUNK.STRUCT) {
    const count = reader.readUint32();
    for (let i = 0; i < count; i++) {
      // 3x3 rotation matrix (column-major or row-major RW right/up/at)
      const m = new Float32Array(9);
      for (let j = 0; j < 9; j++) m[j] = reader.readFloat32();
      const pos = [reader.readFloat32(), reader.readFloat32(), reader.readFloat32()];
      const parent = reader.readInt32();
      const flags = reader.readUint32();
      frames.push({ matrix: m, position: pos, parent, flags, name: `frame_${i}` });
    }
    reader.seek(structHdr.end);
  }

  let frameIdx = 0;
  while (reader.offset < chunkEnd) {
    const extHdr = reader.readRwHeader();
    if (!extHdr) break;
    if (extHdr.type === RW_CHUNK.EXTENSION && frameIdx < frames.length) {
      while (reader.offset < extHdr.end) {
        const sub = reader.readRwHeader();
        if (!sub) break;
        if (sub.type === RW_CHUNK.FRAME_NAME_PLG) {
          frames[frameIdx].name = reader.readString(sub.size).trim();
        }
        reader.seek(sub.end);
      }
      frameIdx++;
    }
    reader.seek(extHdr.end);
  }

  return frames;
}

function parseGeometryList(reader, chunkEnd) {
  const geometries = [];
  while (reader.offset < chunkEnd) {
    const chunk = reader.readRwHeader();
    if (!chunk) break;
    if (chunk.type === RW_CHUNK.GEOMETRY) {
      geometries.push(parseGeometry(reader, chunk.end));
    }
    reader.seek(chunk.end);
  }
  return geometries;
}

function parseGeometry(reader, chunkEnd) {
  const structHdr = reader.readRwHeader();
  if (!structHdr || structHdr.type !== RW_CHUNK.STRUCT) {
    reader.seek(chunkEnd);
    return null;
  }

  const rwVersion = unpackRwVersion(structHdr.libraryId);
  const flags = reader.readUint32();
  const numTriangles = reader.readUint32();
  const numVertices = reader.readUint32();
  const numMorphTargets = reader.readUint32();

  if (rwVersion < 0x34000) {
    // Surface properties (ambient, specular, diffuse)
    reader.skip(12);
  }

  let colors = null;
  if (flags & GEOM_PRELIT) {
    colors = new Uint8Array(numVertices * 4);
    const raw = reader.readBytes(numVertices * 4);
    colors.set(raw);
  }

  let uvs = null;
  let texCoordSets = (flags >> 16) & 0xff;
  if (texCoordSets === 0 && (flags & (GEOM_TEXTURED | GEOM_TEXTURED2))) {
    texCoordSets = (flags & GEOM_TEXTURED2) ? 2 : 1;
  }
  if (texCoordSets > 0) {
    uvs = new Float32Array(numVertices * 2);
    for (let i = 0; i < numVertices; i++) {
      uvs[i * 2] = reader.readFloat32();
      uvs[i * 2 + 1] = reader.readFloat32();
    }
    // Skip extra UV sets if any
    if (texCoordSets > 1) {
      reader.skip((texCoordSets - 1) * numVertices * 8);
    }
  }

  // Fallback triangles from geometry struct
  const structTris = [];
  for (let i = 0; i < numTriangles; i++) {
    const v2 = reader.readUint16();
    const v1 = reader.readUint16();
    const matId = reader.readUint16();
    const v3 = reader.readUint16();
    structTris.push({ a: v1, b: v2, c: v3, matId });
  }

  let positions = null;
  let normals = null;

  for (let m = 0; m < numMorphTargets; m++) {
    reader.skip(16); // bounding sphere (x, y, z, r)
    const hasVertices = reader.readUint32();
    const hasNormals = reader.readUint32();

    if (hasVertices) {
      const pos = new Float32Array(numVertices * 3);
      for (let i = 0; i < numVertices * 3; i++) {
        pos[i] = reader.readFloat32();
      }
      if (m === 0) positions = pos;
    }
    if (hasNormals) {
      const nrm = new Float32Array(numVertices * 3);
      for (let i = 0; i < numVertices * 3; i++) {
        nrm[i] = reader.readFloat32();
      }
      if (m === 0) normals = nrm;
    }
  }

  reader.seek(structHdr.end);

  let materials = [];
  let binMeshSplits = null;

  while (reader.offset < chunkEnd) {
    const sub = reader.readRwHeader();
    if (!sub) break;
    if (sub.type === RW_CHUNK.MATERIAL_LIST) {
      materials = parseMaterialList(reader, sub.end);
    } else if (sub.type === RW_CHUNK.EXTENSION) {
      while (reader.offset < sub.end) {
        const extSub = reader.readRwHeader();
        if (!extSub) break;
        if (extSub.type === RW_CHUNK.BIN_MESH_PLG) {
          binMeshSplits = parseBinMeshPlg(reader);
        }
        reader.seek(extSub.end);
      }
    }
    reader.seek(sub.end);
  }

  // Build per-material triangle index arrays
  const groups = new Map(); // matIndex -> number[]
  if (binMeshSplits && binMeshSplits.splits.length > 0) {
    const isStrip = binMeshSplits.faceType === 1 || (flags & GEOM_TRISTRIP) !== 0;
    for (const split of binMeshSplits.splits) {
      let arr = groups.get(split.matIndex);
      if (!arr) {
        arr = [];
        groups.set(split.matIndex, arr);
      }
      const idx = split.indices;
      if (isStrip) {
        for (let i = 0; i + 2 < idx.length; i++) {
          const a = idx[i];
          const b = idx[i + 1];
          const c = idx[i + 2];
          if (a === b || b === c || a === c) continue;
          if ((i & 1) === 0) {
            arr.push(a, b, c);
          } else {
            arr.push(b, a, c);
          }
        }
      } else {
        for (let i = 0; i + 2 < idx.length; i += 3) {
          arr.push(idx[i], idx[i + 1], idx[i + 2]);
        }
      }
    }
  } else {
    for (const t of structTris) {
      let arr = groups.get(t.matId);
      if (!arr) {
        arr = [];
        groups.set(t.matId, arr);
      }
      arr.push(t.a, t.b, t.c);
    }
  }

  return {
    positions,
    normals,
    uvs,
    colors,
    materials,
    groups,
    numVertices,
  };
}

function parseBinMeshPlg(reader) {
  const faceType = reader.readUint32();
  const numSplits = reader.readUint32();
  reader.readUint32(); // totalIndices
  const splits = [];
  for (let i = 0; i < numSplits; i++) {
    const numIndices = reader.readUint32();
    const matIndex = reader.readUint32();
    const indices = new Uint32Array(numIndices);
    for (let j = 0; j < numIndices; j++) {
      indices[j] = reader.readUint32();
    }
    splits.push({ matIndex, indices });
  }
  return { faceType, splits };
}

function parseMaterialList(reader, chunkEnd) {
  const materials = [];
  while (reader.offset < chunkEnd) {
    const sub = reader.readRwHeader();
    if (!sub) break;
    if (sub.type === RW_CHUNK.MATERIAL) {
      materials.push(parseMaterial(reader, sub.end));
    }
    reader.seek(sub.end);
  }
  return materials;
}

function parseMaterial(reader, chunkEnd) {
  const structHdr = reader.readRwHeader();
  let color = [255, 255, 255, 255];
  let isTextured = 0;
  let surface = { ambient: 1, specular: 0, diffuse: 1 };

  if (structHdr && structHdr.type === RW_CHUNK.STRUCT) {
    reader.readUint32(); // flags
    color = [reader.readUint8(), reader.readUint8(), reader.readUint8(), reader.readUint8()];
    reader.readUint32(); // unused
    isTextured = reader.readUint32();
    surface = {
      ambient: reader.readFloat32(),
      specular: reader.readFloat32(),
      diffuse: reader.readFloat32(),
    };
    reader.seek(structHdr.end);
  }

  let textureName = null;
  let maskName = null;

  if (isTextured) {
    while (reader.offset < chunkEnd) {
      const sub = reader.readRwHeader();
      if (!sub) break;
      if (sub.type === RW_CHUNK.TEXTURE) {
        const texInfo = parseTextureRef(reader, sub.end);
        textureName = texInfo.textureName;
        maskName = texInfo.maskName;
      }
      reader.seek(sub.end);
    }
  }

  return { color, surface, textureName, maskName };
}

function parseTextureRef(reader, chunkEnd) {
  let textureName = null;
  let maskName = null;
  let stringCount = 0;
  while (reader.offset < chunkEnd) {
    const sub = reader.readRwHeader();
    if (!sub) break;
    if (sub.type === RW_CHUNK.STRING) {
      const s = reader.readString(sub.size).trim();
      if (stringCount === 0) textureName = s;
      else if (stringCount === 1) maskName = s;
      stringCount++;
    }
    reader.seek(sub.end);
  }
  return { textureName, maskName };
}

function parseAtomic(reader, chunkEnd) {
  const structHdr = reader.readRwHeader();
  if (!structHdr || structHdr.type !== RW_CHUNK.STRUCT) {
    reader.seek(chunkEnd);
    return null;
  }
  const frameIndex = reader.readUint32();
  const geomIndex = reader.readUint32();
  const flags = reader.readUint32();
  reader.seek(chunkEnd);
  return { frameIndex, geomIndex, flags };
}
