import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCol } from '../src/rw/colParser.js';
import { parseGtaDat } from '../src/rw/mapParser.js';

function createCollChunk({
  name,
  vertices = [],
  faces = [],
  boxes = [],
  spheres = [],
}) {
  const size =
    8 + 24 + 40 + 4 + spheres.length * 20 + 4 + 4 +
    boxes.length * 28 +
    4 + vertices.length * 12 +
    4 + faces.length * 16;
  const buffer = new ArrayBuffer(size);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < 4; i++) bytes[i] = 'COLL'.charCodeAt(i);
  view.setUint32(4, size - 8, true);

  const writeString = (value, offset, length) => {
    for (let i = 0; i < Math.min(value.length, length); i++) {
      bytes[offset + i] = value.charCodeAt(i);
    }
  };
  writeString(name, 8, 22);

  let cursor = 72;
  view.setUint32(cursor, spheres.length, true);
  cursor += 4;
  for (const sphere of spheres) {
    view.setFloat32(cursor, sphere.radius, true);
    for (let i = 0; i < 3; i++) {
      view.setFloat32(cursor + 4 + i * 4, sphere.center[i], true);
    }
    view.setUint32(cursor + 16, 0, true);
    cursor += 20;
  }
  cursor += 4;
  view.setUint32(cursor, boxes.length, true);
  cursor += 4;
  for (const box of boxes) {
    for (const value of [...box.min, ...box.max]) {
      view.setFloat32(cursor, value, true);
      cursor += 4;
    }
    view.setUint32(cursor, 0, true);
    cursor += 4;
  }

  view.setUint32(cursor, vertices.length, true);
  cursor += 4;
  for (const vertex of vertices) {
    for (const value of vertex) {
      view.setFloat32(cursor, value, true);
      cursor += 4;
    }
  }

  view.setUint32(cursor, faces.length, true);
  cursor += 4;
  for (const face of faces) {
    for (const index of face) {
      view.setUint32(cursor, index, true);
      cursor += 4;
    }
    view.setUint32(cursor, 0, true);
    cursor += 4;
  }

  return buffer;
}

test('parses GTA III collision triangles and box bounds', () => {
  const buffer = createCollChunk({
    name: 'ROAD_TEST',
    vertices: [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]],
    faces: [[0, 1, 2], [0, 2, 3]],
    boxes: [{ min: [-1, -2, 0], max: [1, 2, 3] }],
    spheres: [{ center: [2, 3, 4], radius: 5 }],
  });

  const model = parseCol(buffer).get('road_test');
  assert.deepEqual([...model.vertices], [0, 0, 0, 4, 0, 0, 4, 4, 0, 0, 4, 0]);
  assert.deepEqual(model.faces, [0, 1, 2, 0, 2, 3]);
  assert.deepEqual(model.boxes, [{ min: [-1, -2, 0], max: [1, 2, 3] }]);
  assert.deepEqual(model.spheres, [{ center: [2, 3, 4], radius: 5 }]);
});

test('reads COLFILE paths from gta3.dat', () => {
  const parsed = parseGtaDat([
    'COLFILE 0 MODELS\\COLL\\GENERIC.COL',
    'IDE DATA\\MAPS\\generic.IDE',
    'IPL DATA\\MAPS\\PORTLAND.IPL',
  ].join('\n'));

  assert.deepEqual(parsed, {
    ides: ['DATA/MAPS/generic.IDE'],
    ipls: ['DATA/MAPS/PORTLAND.IPL'],
    colFiles: ['MODELS/COLL/GENERIC.COL'],
  });
});
