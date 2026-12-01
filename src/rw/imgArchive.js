import { BinaryReader } from './binaryReader.js';

const SECTOR_SIZE = 2048;

/**
 * Reads GTA III IMG v1 archives (paired .dir + .img) using HTTP Range requests.
 */
export class ImgArchive {
  constructor(dirUrl, imgUrl) {
    this.dirUrl = dirUrl;
    this.imgUrl = imgUrl;
    this.entries = new Map(); // lowercase name -> { name, offset, size }
    this.cache = new Map();   // lowercase name -> Promise<ArrayBuffer>
  }

  async init() {
    const res = await fetch(this.dirUrl);
    if (!res.ok) throw new Error(`Failed to load DIR: ${this.dirUrl} (${res.status})`);
    const buf = await res.arrayBuffer();
    const reader = new BinaryReader(buf);
    const count = Math.floor(buf.byteLength / 32);

    for (let i = 0; i < count; i++) {
      const offsetSectors = reader.readUint32();
      const sizeSectors = reader.readUint32();
      const name = reader.readString(24).trim();
      if (!name) continue;
      const key = name.toLowerCase();
      this.entries.set(key, {
        name,
        offset: offsetSectors * SECTOR_SIZE,
        size: sizeSectors * SECTOR_SIZE,
      });
    }
    return this.entries.size;
  }

  has(filename) {
    return this.entries.has(filename.toLowerCase());
  }

  listByExtension(ext) {
    const suffix = ext.toLowerCase();
    const out = [];
    for (const [key, entry] of this.entries) {
      if (key.endsWith(suffix)) out.push(entry.name);
    }
    return out.sort();
  }

  async getFile(filename) {
    const key = filename.toLowerCase();
    if (this.cache.has(key)) return this.cache.get(key);

    const entry = this.entries.get(key);
    if (!entry) return null;

    const promise = (async () => {
      const end = entry.offset + entry.size - 1;
      const res = await fetch(this.imgUrl, {
        headers: { Range: `bytes=${entry.offset}-${end}` },
      });
      if (!res.ok && res.status !== 206) {
        throw new Error(`Range fetch failed for ${entry.name}: ${res.status}`);
      }
      return res.arrayBuffer();
    })();

    this.cache.set(key, promise);
    return promise;
  }
}
