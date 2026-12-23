import { BinaryReader } from './binaryReader.js';

const SECTOR_SIZE = 2048;

// Multiple IMG archives (gta3/txd) fall back to the same loose manifest.
// Share the in-flight request so initializing every archive cannot download
// and parse the manifest more than once per page load.
const looseManifestPromises = new Map(); // url -> Promise<Record<string, string>>

function fetchLooseManifest(url) {
  const pending = looseManifestPromises.get(url);
  if (pending) return pending;
  const promise = fetch(url)
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Failed to load loose asset manifest (${response.status})`);
      }
      return response.json();
    })
    .catch((error) => {
      looseManifestPromises.delete(url);
      throw error;
    });
  looseManifestPromises.set(url, promise);
  return promise;
}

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
    if (import.meta.env?.PROD) {
      await this._loadManifest();
      if (Object.keys(this.manifest).length > 0) {
        this.useLooseFallback = true;
        return Object.keys(this.manifest).length;
      }
    }

    try {
      const res = await fetch(this.dirUrl);
      if (!res.ok) {
        this.useLooseFallback = true;
        await this._loadManifest();
        return 0;
      }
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
    } catch {
      this.useLooseFallback = true;
      await this._loadManifest();
      return 0;
    }
  }

  async _loadManifest() {
    if (this.manifest) return;
    try {
      this.manifest = await fetchLooseManifest('/game/models/loose_manifest.json');
    } catch (error) {
      console.warn('Loose GTA III asset fallback is unavailable:', error);
      this.manifest = {};
    }
  }

  has(filename) {
    const key = filename.toLowerCase();
    return this.entries.has(key) || Boolean(this.manifest?.[key]);
  }

  listByExtension(ext) {
    const suffix = ext.toLowerCase();
    const names = new Set();
    for (const [key, entry] of this.entries) {
      if (key.endsWith(suffix)) names.add(entry.name);
    }
    for (const key of Object.keys(this.manifest || {})) {
      if (key.endsWith(suffix)) names.add(key);
    }
    return [...names].sort();
  }

  async getFile(filename) {
    const key = filename.toLowerCase();
    if (this.cache.has(key)) return this.cache.get(key);

    const entry = this.entries.get(key);
    const promise = (async () => {
      if (entry && !this.useLooseFallback) {
        const end = entry.offset + entry.size - 1;
        const res = await fetch(this.imgUrl, {
          headers: { Range: `bytes=${entry.offset}-${end}` },
        });
        if (res.status === 206) {
          return res.arrayBuffer();
        }
        if (!res.ok) {
          throw new Error(`Range fetch failed for ${entry.name}: ${res.status}`);
        }
        await res.body?.cancel();
      }

      await this._loadManifest();
      const url = this.manifest[key];
      if (!url) return null;
      const looseRes = await fetch(url);
      if (!looseRes.ok) return null;
      return looseRes.arrayBuffer();
    })();

    this.cache.set(key, promise);
    return promise;
  }
}
