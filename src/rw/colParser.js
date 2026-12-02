function readString(view, offset, length) {
  let value = '';
  for (let i = 0; i < length; i++) {
    const code = view.getUint8(offset + i);
    if (code === 0) break;
    value += String.fromCharCode(code);
  }
  return value.trim();
}

function assertRange(offset, length, end) {
  if (offset < 0 || length < 0 || offset + length > end) {
    throw new Error('Invalid COL chunk bounds.');
  }
}

export function parseCol(arrayBuffer) {
  const bytes = arrayBuffer instanceof Uint8Array
    ? arrayBuffer
    : new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const models = new Map();
  let offset = 0;

  while (offset + 8 <= view.byteLength) {
    const tag = readString(view, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const end = offset + 8 + size;
    assertRange(offset + 8, size, view.byteLength);
    if (size === 0) throw new Error('Invalid empty COL chunk.');

    if (tag !== 'COLL') {
      offset = end;
      continue;
    }

    assertRange(offset, 72, end);
    const name = readString(view, offset + 8, 22).toLowerCase();
    let cursor = offset + 72;

    const sphereCount = view.getUint32(cursor, true);
    cursor += 4;
    assertRange(cursor, sphereCount * 20 + 4, end);
    const spheres = [];
    for (let i = 0; i < sphereCount; i++) {
      spheres.push({
        radius: view.getFloat32(cursor, true),
        center: [
          view.getFloat32(cursor + 4, true),
          view.getFloat32(cursor + 8, true),
          view.getFloat32(cursor + 12, true),
        ],
      });
      cursor += 20;
    }
    cursor += 4;

    const boxCount = view.getUint32(cursor, true);
    cursor += 4;
    assertRange(cursor, boxCount * 28 + 4, end);
    const boxes = [];
    for (let i = 0; i < boxCount; i++) {
      const min = [
        view.getFloat32(cursor, true),
        view.getFloat32(cursor + 4, true),
        view.getFloat32(cursor + 8, true),
      ];
      const max = [
        view.getFloat32(cursor + 12, true),
        view.getFloat32(cursor + 16, true),
        view.getFloat32(cursor + 20, true),
      ];
      boxes.push({ min, max });
      cursor += 28;
    }

    const vertexCount = view.getUint32(cursor, true);
    cursor += 4;
    assertRange(cursor, vertexCount * 12 + 4, end);
    const vertices = new Float32Array(vertexCount * 3);
    for (let i = 0; i < vertices.length; i++) {
      vertices[i] = view.getFloat32(cursor + i * 4, true);
    }
    cursor += vertexCount * 12;

    const faceCount = view.getUint32(cursor, true);
    cursor += 4;
    assertRange(cursor, faceCount * 16, end);
    const faces = [];
    for (let i = 0; i < faceCount; i++) {
      const a = view.getUint32(cursor, true);
      const b = view.getUint32(cursor + 4, true);
      const c = view.getUint32(cursor + 8, true);
      if (a < vertexCount && b < vertexCount && c < vertexCount) {
        faces.push(a, b, c);
      }
      cursor += 16;
    }

    if (name) models.set(name, { name, vertices, faces, boxes, spheres });
    offset = end;
  }

  return models;
}
