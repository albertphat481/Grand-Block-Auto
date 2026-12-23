import * as THREE from 'three';
import { ImgArchive } from './imgArchive.js';
import { parseTxd } from './txdParser.js';
import { parseDff } from './dffParser.js';
import { subdivideGeometry, generateNormalMap } from './meshEnhancer.js';
import { analyzeMaterialWinding, materialNeedsDoubleSide, textureHasTransparentPixels } from './materialWinding.js';

export class AssetManager {
  constructor(gameBaseUrl = '/game') {
    this.gameBaseUrl = gameBaseUrl;
    this.gta3Img = new ImgArchive(`${gameBaseUrl}/models/gta3.dir`, `${gameBaseUrl}/models/gta3.img`);
    this.txdImg = new ImgArchive(`${gameBaseUrl}/models/txd.dir`, `${gameBaseUrl}/models/txd.img`);
    this.txdCache = new Map();     // txdNameLower -> Promise<Map<texNameLower, TexBundle>>
    this.dffCache = new Map();     // dffNameLower -> Promise<ParsedDff>
    // Resolved TXD bundles, kept separate from the promise cache so the map
    // loader can release bundles (and their GPU/CPU textures) that are no
    // longer referenced by the streamed region instead of retaining every
    // texture ever loaded forever.
    this.txdBundles = new Map();  // txdNameLower -> Map<texNameLower, TexBundle>
    this.txdPending = new Set();  // txdNameLower with an in-flight getTxd
    this.genericTextures = new Map();
    this.maxAnisotropy = 8;
  }

  async init() {
    await Promise.all([
      this.gta3Img.init(),
      this.txdImg.init(),
      this._loadGenericTxd(),
    ]);
  }

  async _loadGenericTxd() {
    try {
      const res = await fetch(`${this.gameBaseUrl}/models/generic.txd`);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      const parsed = parseTxd(buf);
      for (const [k, v] of parsed) {
        this.genericTextures.set(k, this._createThreeTexBundle(v));
      }
    } catch (e) {
      console.warn('Could not load generic.txd:', e);
    }
  }

  _createThreeTexBundle(texData) {
    const tex = new THREE.DataTexture(
      texData.rgba,
      texData.width,
      texData.height,
      THREE.RGBAFormat
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;

    let normalMap = null;
    let hasTransparentPixels = null;
    const bundle = {
      map: tex,
      hasAlpha: texData.hasAlpha,
      _normalMap: null,
      get hasTransparentPixels() {
        if (hasTransparentPixels === null) {
          hasTransparentPixels = textureHasTransparentPixels(texData.rgba);
        }
        return hasTransparentPixels;
      },
    };
    Object.defineProperty(bundle, 'normalMap', {
      get: () => {
        if (!normalMap) {
          normalMap = generateNormalMap(
            texData.rgba,
            texData.width,
            texData.height,
            1.4
          );
          normalMap.flipY = true;
          normalMap.anisotropy = this.maxAnisotropy;
          bundle._normalMap = normalMap;
        }
        return normalMap;
      },
    });
    return bundle;
  }

  async getTxd(txdName) {
    if (!txdName) return new Map();
    const key = txdName.toLowerCase();
    if (this.txdCache.has(key)) return this.txdCache.get(key);

    this.txdPending.add(key);
    const promise = (async () => {
      try {
        const filename = `${key}.txd`;
        let buf = await this.txdImg.getFile(filename);
        if (!buf) buf = await this.gta3Img.getFile(filename);
        if (!buf) return new Map();

        try {
          const parsed = parseTxd(buf);
          const out = new Map();
          for (const [texKey, texData] of parsed) {
            out.set(texKey, this._createThreeTexBundle(texData));
          }
          // Keep the resolved bundles so evictTexturesNotUsed() can release
          // textures once no streamed model references them.
          this.txdBundles.set(key, out);
          return out;
        } catch (e) {
          console.warn(`Failed to parse TXD ${filename}:`, e);
          return new Map();
        }
      } finally {
        this.txdPending.delete(key);
      }
    })();

    this.txdCache.set(key, promise);
    return promise;
  }

  async getDff(modelName) {
    const key = modelName.toLowerCase();
    if (this.dffCache.has(key)) return this.dffCache.get(key);

    const promise = (async () => {
      const buf = await this.gta3Img.getFile(`${key}.dff`);
      if (!buf) return null;
      try {
        return parseDff(buf);
      } catch (e) {
        console.warn(`Failed to parse DFF ${key}.dff:`, e);
        return null;
      }
    })();

    this.dffCache.set(key, promise);
    return promise;
  }

  /**
   * Releases TXD bundles whose textures are not referenced by `usedTextures`.
   * Call this after building/replacing the streamed map root so textures of
   * regions the player left can be freed instead of accumulating forever.
   * @param {Set<import('three').Texture>} usedTextures
   * @returns {number} number of evicted TXD bundles
   */
  evictTexturesNotUsed(usedTextures) {
    let evicted = 0;
    for (const [key, bundles] of this.txdBundles) {
      // A build may still be awaiting this TXD; leave it untouched.
      if (this.txdPending.has(key)) continue;

      let used = false;
      for (const bundle of bundles.values()) {
        if (usedTextures.has(bundle.map)) { used = true; break; }
        if (bundle._normalMap && usedTextures.has(bundle._normalMap)) {
          used = true;
          break;
        }
      }
      if (used) continue;

      for (const bundle of bundles.values()) {
        bundle.map?.dispose?.();
        if (bundle._normalMap) {
          bundle._normalMap.dispose?.();
          bundle._normalMap = null;
        }
      }
      this.txdBundles.delete(key);
      this.txdCache.delete(key);
      evicted++;
    }
    return evicted;
  }

  _computeFrameWorldMatrices(frames) {
    const world = new Array(frames.length);
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const m = f.matrix;
      const local = new THREE.Matrix4().set(
        m[0], m[3], m[6], f.position[0],
        m[1], m[4], m[7], f.position[1],
        m[2], m[5], m[8], f.position[2],
        0, 0, 0, 1
      );
      if (f.parent >= 0 && f.parent < i && world[f.parent]) {
        world[i] = new THREE.Matrix4().multiplyMatrices(world[f.parent], local);
      } else {
        world[i] = local;
      }
    }
    return world;
  }

  /**
   * Builds a Three.js Group for a GTA III model with optional polygon subdivision and PBR materials.
   */
  async buildModel(modelName, txdName, options = {}) {
    const {
      subdivision = 0,
      curvature = 0.6,
      useNormalMaps = true,
      isVehicle = false,
      isMap = false,
      castShadow = true,
      receiveShadow = true,
      vehicleColor = null,
    } = options;

    const [dff, txdMap] = await Promise.all([
      this.getDff(modelName),
      this.getTxd(txdName),
    ]);

    if (!dff || dff.geometries.length === 0) return null;

    const frameMatrices = this._computeFrameWorldMatrices(dff.frames);
    const group = new THREE.Group();
    group.name = modelName;

    let baseTriangles = 0;
    let renderedTriangles = 0;

    for (const atomic of dff.atomics) {
      const frame = dff.frames[atomic.frameIndex];
      const frameName = (frame?.name || '').toLowerCase();

      // Skip damaged / very-low-LOD vehicle parts
      if (isVehicle && (frameName.endsWith('_dam') || frameName.endsWith('_vlo'))) {
        continue;
      }

      const geomData = dff.geometries[atomic.geomIndex];
      if (!geomData || !geomData.positions || geomData.groups.size === 0) continue;

      const bufferGeom = new THREE.BufferGeometry();
      bufferGeom.setAttribute('position', new THREE.BufferAttribute(geomData.positions, 3));
      if (geomData.normals) {
        bufferGeom.setAttribute('normal', new THREE.BufferAttribute(geomData.normals, 3));
      }
      if (geomData.uvs) {
        bufferGeom.setAttribute('uv', new THREE.BufferAttribute(geomData.uvs, 2));
      }
      if (geomData.colors) {
        // Normalize RGBA uint8 to float32 0..1
        const floatCols = new Float32Array(geomData.colors.length);
        for (let i = 0; i < geomData.colors.length; i++) {
          floatCols[i] = geomData.colors[i] / 255;
        }
        bufferGeom.setAttribute('color', new THREE.BufferAttribute(floatCols, 4));
      }

      const indices = [];
      const matList = [];
      let matSlot = 0;

      for (const [matIdx, triIndices] of geomData.groups) {
        if (triIndices.length === 0) continue;
        const start = indices.length;
        for (let i = 0; i < triIndices.length; i++) {
          indices.push(triIndices[i]);
        }
        bufferGeom.addGroup(start, triIndices.length, matSlot);
        baseTriangles += triIndices.length / 3;

        const rwMat = geomData.materials[matIdx] || {
          color: [255, 255, 255, 255],
          textureName: null,
        };
        const winding = analyzeMaterialWinding(
          geomData.positions,
          geomData.normals,
          geomData.groups,
          matIdx
        );
        const texKey = rwMat.textureName ? rwMat.textureName.toLowerCase() : null;
        const texBundle = texKey ? txdMap.get(texKey) : null;
        // Opaque, consistently wound geometry gets FrontSide and GPU
        // backface culling. Transparent cutouts and inverted-winding groups
        // keep DoubleSide so they cannot develop holes.
        const forceDoubleSide = texBundle
          ? materialNeedsDoubleSide({
              hasTransparentPixels: texBundle.hasTransparentPixels === true,
              hasNormals: winding.hasNormals,
              invertedTriangles: winding.invertedTriangles,
              triangleCount: winding.triangleCount,
            })
          : false;
        matList.push(
          this._buildThreeMaterial(rwMat, txdMap, {
            useNormalMaps,
            isVehicle,
            hasVertexColors: !!geomData.colors,
            vehicleColor,
            forceDoubleSide,
          })
        );
        matSlot++;
      }

      if (indices.length === 0) continue;
      bufferGeom.setIndex(indices);
      if (!geomData.normals) {
        bufferGeom.computeVertexNormals();
      }

      const finalGeom = subdivision > 0
        ? subdivideGeometry(bufferGeom, subdivision, curvature)
        : bufferGeom;

      const idxCount = finalGeom.getIndex() ? finalGeom.getIndex().count : finalGeom.getAttribute('position').count;
      renderedTriangles += idxCount / 3;

      const mesh = new THREE.Mesh(finalGeom, matList.length === 1 ? matList[0] : matList);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;

      if (frameMatrices[atomic.frameIndex]) {
        mesh.applyMatrix4(frameMatrices[atomic.frameIndex]);
      }

      group.add(mesh);
    }

    group.userData = { baseTriangles, renderedTriangles };
    return group;
  }

  _buildThreeMaterial(rwMat, txdMap, opts) {
    const forceDoubleSide = opts.forceDoubleSide === true;
    const texKey = rwMat.textureName ? rwMat.textureName.toLowerCase() : null;
    let texBundle = texKey ? txdMap.get(texKey) : null;
    if (!texBundle && texKey) {
      texBundle = this.genericTextures.get(texKey) || null;
    }

    const [r, g, b, a] = rwMat.color;
    // GTA III vehicle primary/secondary paint colors are encoded as specific RGB keys:
    // (60, 255, 0) = primary carcol, (255, 0, 175) = secondary carcol
    let colorHex = (r << 16) | (g << 8) | b;
    let isCarPaint = false;
    if (opts.isVehicle && opts.vehicleColor) {
      if ((r === 60 && g === 255 && b === 0) || (r === 255 && g === 0 && b === 175)) {
        colorHex = opts.vehicleColor;
        isCarPaint = true;
      }
    }

    const isGlass = !isCarPaint && a < 210;
    if (opts.isVehicle) {
      const matParams = {
        color: new THREE.Color(colorHex),
        roughness: isCarPaint ? 0.12 : 0.38,
        metalness: isCarPaint ? 0.55 : 0.35,
        clearcoat: isCarPaint ? 1.0 : 0.25,
        clearcoatRoughness: isCarPaint ? 0.05 : 0.2,
        envMapIntensity: isCarPaint ? 2.0 : 1.3,
        vertexColors: false,
      };
      if (texBundle) {
        matParams.map = texBundle.map;
        if (opts.useNormalMaps && !isCarPaint) {
          matParams.normalMap = texBundle.normalMap;
          matParams.normalScale = new THREE.Vector2(0.65, 0.65);
        }
        const textureHasAlpha = texBundle.hasTransparentPixels === true;
        if (textureHasAlpha) {
          matParams.alphaTest = 0.45;
        }
        if (textureHasAlpha || forceDoubleSide) {
          matParams.side = THREE.DoubleSide;
        }
      }
      if (isGlass) {
        matParams.transparent = true;
        matParams.opacity = Math.max(0.28, a / 255);
        matParams.roughness = 0.04;
        matParams.metalness = 0.2;
        matParams.clearcoat = 1.0;
        matParams.envMapIntensity = 2.4;
      }
      const mat = new THREE.MeshPhysicalMaterial(matParams);
      mat.userData.isCarPaint = isCarPaint;
      return mat;
    }

    const matParams = {
      color: new THREE.Color(colorHex),
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 1.15,
      vertexColors: false,
    };

    if (texBundle) {
      matParams.map = texBundle.map;
      if (opts.useNormalMaps) {
        matParams.normalMap = texBundle.normalMap;
        matParams.normalScale = new THREE.Vector2(0.85, 0.85);
      }
      const textureHasAlpha = texBundle.hasTransparentPixels === true;
      if (textureHasAlpha) {
        matParams.alphaTest = 0.45;
      }
      if (textureHasAlpha || forceDoubleSide) {
        matParams.side = THREE.DoubleSide;
      }
    }

    if (isGlass) {
      matParams.transparent = true;
      matParams.opacity = a / 255;
      matParams.roughness = 0.06;
      matParams.metalness = 0.15;
    }

    return new THREE.MeshStandardMaterial(matParams);
  }
}
