/**
 * Little-endian binary reader for RenderWare and GTA III formats.
 */
export class BinaryReader {
  constructor(arrayBuffer, byteOffset = 0, byteLength = arrayBuffer.byteLength) {
    this.buffer = arrayBuffer;
    this.view = new DataView(arrayBuffer, byteOffset, byteLength);
    this.offset = 0;
    this.length = byteLength;
  }

  seek(pos) {
    this.offset = pos;
  }

  skip(bytes) {
    this.offset += bytes;
  }

  remaining() {
    return this.length - this.offset;
  }

  readUint8() {
    const v = this.view.getUint8(this.offset);
    this.offset += 1;
    return v;
  }

  readUint16() {
    const v = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  readInt16() {
    const v = this.view.getInt16(this.offset, true);
    this.offset += 2;
    return v;
  }

  readUint32() {
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readInt32() {
    const v = this.view.getInt32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readFloat32() {
    const v = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readBytes(length) {
    const slice = new Uint8Array(this.buffer, this.view.byteOffset + this.offset, length);
    this.offset += length;
    return slice;
  }

  readString(length) {
    const bytes = this.readBytes(length);
    let end = bytes.indexOf(0);
    if (end === -1) end = length;
    let str = '';
    for (let i = 0; i < end; i++) {
      str += String.fromCharCode(bytes[i]);
    }
    return str;
  }

  readRwHeader() {
    if (this.remaining() < 12) return null;
    const type = this.readUint32();
    const size = this.readUint32();
    const libraryId = this.readUint32();
    return {
      type,
      size,
      libraryId,
      end: this.offset + size,
    };
  }
}

export const RW_CHUNK = {
  STRUCT: 0x0001,
  STRING: 0x0002,
  EXTENSION: 0x0003,
  TEXTURE: 0x0006,
  MATERIAL: 0x0007,
  MATERIAL_LIST: 0x0008,
  FRAME_LIST: 0x000e,
  GEOMETRY: 0x000f,
  CLUMP: 0x0010,
  ATOMIC: 0x0014,
  TEXTURE_NATIVE: 0x0015,
  TEX_DICTIONARY: 0x0016,
  GEOMETRY_LIST: 0x001a,
  BIN_MESH_PLG: 0x050e,
  FRAME_NAME_PLG: 0x0253f2fe,
};
