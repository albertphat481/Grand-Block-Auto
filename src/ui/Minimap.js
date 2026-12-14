/**
 * High-resolution multi-layered Liberty City Radar & Interactive Tactical World Atlas.
 * Pre-renders ocean, coastal shoreline, island landmasses, parks, building blocks,
 * complete roads/bridges, and district names once into a shared 2048x2048 offscreen
 * canvas so live radar & interactive zoom/pan stay butter-smooth.
 */
export class Minimap {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scale = 1.25;
    this.roads = [];
    this.roadBounds = null;
    this.atlasBitmap = null;
    this.districts = [];

    // Interactive World Map viewport state (zoom & pan in world units)
    this.zoom = 1.0;
    this.panX = 0;
    this.panZ = 0;
    this._lastView = null;
  }

  /**
   * Shares an already rasterized offscreen atlas bitmap from another Minimap instance
   * so radar and world map use zero duplicate memory or rasterization time.
   * @param {Minimap} source
   */
  shareAtlasFrom(source) {
    this.roadBounds = source.roadBounds;
    this.atlasBitmap = source.atlasBitmap;
    this.districts = source.districts;
  }

  /**
   * Pre-renders the full 5-layer Liberty City atlas onto a 2048x2048 offscreen canvas.
   * @param {{ land: Float32Array, parks: Float32Array, buildings: Float32Array, roads: Float32Array, districts: Array<{name:string,x:number,z:number}> }} atlas
   */
  setAtlasData(atlas) {
    this.districts = atlas.districts || [];
    const bounds = {
      minX: Infinity,
      maxX: -Infinity,
      minZ: Infinity,
      maxZ: -Infinity,
    };

    const expandFrom = (arr) => {
      for (let i = 0; i + 1 < arr.length; i += 2) {
        const x = arr[i];
        const z = arr[i + 1];
        if (x < bounds.minX) bounds.minX = x;
        if (x > bounds.maxX) bounds.maxX = x;
        if (z < bounds.minZ) bounds.minZ = z;
        if (z > bounds.maxZ) bounds.maxZ = z;
      }
    };
    expandFrom(atlas.land);
    expandFrom(atlas.roads);
    expandFrom(atlas.buildings);

    if (!Number.isFinite(bounds.minX)) {
      this.roadBounds = null;
      this.atlasBitmap = null;
      return;
    }

    // Add coastal ocean margin around the 3 islands
    const margin = 160;
    bounds.minX -= margin;
    bounds.maxX += margin;
    bounds.minZ -= margin;
    bounds.maxZ += margin;
    this.roadBounds = bounds;

    if (typeof document === 'undefined') return;

    const size = 2048;
    const offscreen = document.createElement('canvas');
    offscreen.width = size;
    offscreen.height = size;
    const octx = offscreen.getContext('2d');

    const worldW = Math.max(1, bounds.maxX - bounds.minX);
    const worldH = Math.max(1, bounds.maxZ - bounds.minZ);
    // Uniform aspect ratio so islands are never stretched
    const worldSpan = Math.max(worldW, worldH);
    const padX = (worldSpan - worldW) * 0.5;
    const padZ = (worldSpan - worldH) * 0.5;
    bounds.minX -= padX;
    bounds.maxX += padX;
    bounds.minZ -= padZ;
    bounds.maxZ += padZ;

    const scale = size / worldSpan;
    const toX = (x) => (x - bounds.minX) * scale;
    const toZ = (z) => (z - bounds.minZ) * scale;

    // Layer 0: Deep Liberty Harbor Ocean gradient + subtle nautical grid
    const oceanGrad = octx.createRadialGradient(
      size * 0.52,
      size * 0.48,
      size * 0.1,
      size * 0.5,
      size * 0.5,
      size * 0.72
    );
    oceanGrad.addColorStop(0, '#123045');
    oceanGrad.addColorStop(0.6, '#0d2232');
    oceanGrad.addColorStop(1, '#081622');
    octx.fillStyle = oceanGrad;
    octx.fillRect(0, 0, size, size);

    // Subtle tactical grid lines
    octx.strokeStyle = 'rgba(130, 195, 235, 0.065)';
    octx.lineWidth = 1.5;
    const gridStep = size / 16;
    octx.beginPath();
    for (let g = gridStep; g < size; g += gridStep) {
      octx.moveTo(g, 0);
      octx.lineTo(g, size);
      octx.moveTo(0, g);
      octx.lineTo(size, g);
    }
    octx.stroke();

    const traceTriangles = (arr) => {
      octx.beginPath();
      for (let i = 0; i + 5 < arr.length; i += 6) {
        octx.moveTo(toX(arr[i]), toZ(arr[i + 1]));
        octx.lineTo(toX(arr[i + 2]), toZ(arr[i + 3]));
        octx.lineTo(toX(arr[i + 4]), toZ(arr[i + 5]));
        octx.closePath();
      }
    };

    // Layer 1: Coastal shallow-water halo + Solid Island Landmass fill
    octx.lineJoin = 'round';
    octx.lineCap = 'round';
    if (atlas.land.length > 0) {
      traceTriangles(atlas.land);
      octx.strokeStyle = 'rgba(56, 118, 152, 0.45)';
      octx.lineWidth = 18;
      octx.stroke();

      octx.strokeStyle = '#192630';
      octx.lineWidth = 5;
      octx.stroke();

      octx.fillStyle = '#273640';
      octx.fill();
    }

    // Fill road & building footprints into base land silhouette so islands look 100% solid
    if (atlas.buildings.length > 0) {
      traceTriangles(atlas.buildings);
      octx.strokeStyle = 'rgba(42, 84, 112, 0.35)';
      octx.lineWidth = 14;
      octx.stroke();
      octx.fillStyle = '#2a3944';
      octx.fill();
    }

    // Layer 2: Parks & Green Hills (Belleville Park, Harwood, Shoreside greenery)
    if (atlas.parks.length > 0) {
      traceTriangles(atlas.parks);
      octx.fillStyle = '#2c543c';
      octx.fill();
      octx.strokeStyle = '#20402d';
      octx.lineWidth = 2;
      octx.stroke();
    }

    // Layer 3: Architectural Building Blocks
    if (atlas.buildings.length > 0) {
      traceTriangles(atlas.buildings);
      octx.fillStyle = '#3a4a58';
      octx.fill();
      octx.strokeStyle = '#1e2831';
      octx.lineWidth = 1.6;
      octx.stroke();
    }

    // Layer 4: Complete Road & Bridge Network (dark casing + crisp light asphalt)
    if (atlas.roads.length > 0) {
      traceTriangles(atlas.roads);
      octx.strokeStyle = '#151f27';
      octx.lineWidth = 5.5;
      octx.stroke();

      octx.fillStyle = '#9aa8b6';
      octx.fill();
      octx.strokeStyle = '#8b99a8';
      octx.lineWidth = 1.8;
      octx.stroke();
    }

    // Layer 5: Crisp District Labels
    octx.font = '700 32px "Anton", sans-serif';
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    for (const dist of this.districts) {
      const dx = toX(dist.x);
      const dz = toZ(dist.z);
      octx.lineWidth = 6;
      octx.strokeStyle = 'rgba(7, 13, 19, 0.85)';
      octx.strokeText(dist.name, dx, dz);
      octx.fillStyle = 'rgba(240, 206, 122, 0.88)';
      octx.fillText(dist.name, dx, dz);
    }

    this.atlasBitmap = offscreen;
  }

  /**
   * Legacy fallback if only road triangles are provided (keeps unit tests compatible).
   */
  setRoads(roads) {
    this.roads = roads;
    if (this.atlasBitmap) return;
    const flat = new Float32Array(roads.length * 6);
    for (let i = 0; i < roads.length; i++) {
      const p = roads[i].points;
      flat[i * 6] = p[0];
      flat[i * 6 + 1] = p[1];
      flat[i * 6 + 2] = p[2];
      flat[i * 6 + 3] = p[3];
      flat[i * 6 + 4] = p[4];
      flat[i * 6 + 5] = p[5];
    }
    this.setAtlasData({
      land: new Float32Array(0),
      parks: new Float32Array(0),
      buildings: new Float32Array(0),
      roads: flat,
      districts: [],
    });
  }

  zoomBy(factor) {
    this.zoom = Math.max(1.0, Math.min(5.5, this.zoom * factor));
    if (this.zoom <= 1.01) {
      this.panX = 0;
      this.panZ = 0;
    }
  }

  resetView() {
    this.zoom = 1.0;
    this.panX = 0;
    this.panZ = 0;
  }

  centerOn(worldX, worldZ) {
    if (!this.roadBounds) return;
    const baseCenterX = (this.roadBounds.minX + this.roadBounds.maxX) * 0.5;
    const baseCenterZ = (this.roadBounds.minZ + this.roadBounds.maxZ) * 0.5;
    this.zoom = Math.max(this.zoom, 2.4);
    this.panX = worldX - baseCenterX;
    this.panZ = worldZ - baseCenterZ;
  }

  panByScreenDelta(dxPx, dyPx) {
    if (!this._lastView || this._lastView.scale <= 0) return;
    this.panX -= dxPx / this._lastView.scale;
    this.panZ -= dyPx / this._lastView.scale;
  }

  screenToWorld(clientX, clientY) {
    if (!this._lastView) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const cx = ((clientX - rect.left) / rect.width) * this.canvas.width;
    const cy = ((clientY - rect.top) / rect.height) * this.canvas.height;
    const { scale, centerX, centerZ, width, height } = this._lastView;
    return {
      x: (cx - width * 0.5) / scale + centerX,
      z: (cy - height * 0.5) / scale + centerZ,
    };
  }

  /**
   * Renders the rotating circular GTA radar centered on the current player/vehicle.
   */
  render(centerX, centerZ, yaw, blips, gpsWaypoint = null) {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    const centerCanvasX = width / 2;
    const centerCanvasY = height / 2;
    const radius = Math.min(centerCanvasX, centerCanvasY) - 2;

    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.arc(centerCanvasX, centerCanvasY, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#0c2030';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(centerCanvasX, centerCanvasY);
    ctx.rotate(yaw);
    ctx.scale(this.scale, this.scale);
    ctx.translate(-centerX, -centerZ);

    this._drawAtlasBitmap(ctx);

    // Draw dashed GPS guidance line on radar
    if (gpsWaypoint) {
      ctx.save();
      ctx.strokeStyle = 'rgba(104, 216, 220, 0.96)';
      ctx.lineWidth = 2.6 / this.scale;
      ctx.setLineDash([5 / this.scale, 4 / this.scale]);
      ctx.beginPath();
      ctx.moveTo(centerX, centerZ);
      ctx.lineTo(gpsWaypoint.x, gpsWaypoint.z);
      ctx.stroke();
      ctx.restore();
    }

    this._drawBlips(ctx, blips, 1 / this.scale, false, -yaw);

    if (gpsWaypoint) {
      this._drawGpsMarker(ctx, gpsWaypoint.x, gpsWaypoint.z, 1 / this.scale, false);
    }
    ctx.restore();

    // Subtle concentric radar range rings
    ctx.strokeStyle = 'rgba(220, 238, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(centerCanvasX, centerCanvasY, radius * 0.52, 0, Math.PI * 2);
    ctx.stroke();

    // If GPS waypoint is outside the radar circle, show a glowing edge pointer
    if (gpsWaypoint) {
      const dx = gpsWaypoint.x - centerX;
      const dz = gpsWaypoint.z - centerZ;
      const worldDist = Math.hypot(dx, dz);
      const worldRadius = radius / this.scale;
      if (worldDist > worldRadius * 0.92) {
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const rx = dx * cos - dz * sin;
        const rz = dx * sin + dz * cos;
        const ang = Math.atan2(rz, rx);
        const edgeR = radius - 8;
        const ex = centerCanvasX + Math.cos(ang) * edgeR;
        const ey = centerCanvasY + Math.sin(ang) * edgeR;
        ctx.fillStyle = '#68d8dc';
        ctx.strokeStyle = '#0b0d10';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();

    // Crisp North badge on radar rim
    const northDistance = radius - 10;
    const northX = centerCanvasX + Math.sin(yaw) * northDistance;
    const northY = centerCanvasY - Math.cos(yaw) * northDistance;
    ctx.fillStyle = '#0b0d10';
    ctx.strokeStyle = '#d99b26';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(northX, northY, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f5e1a4';
    ctx.font = 'bold 10px "Anton", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', northX, northY + 0.5);

    // Center Player directional chevron
    ctx.save();
    ctx.translate(centerCanvasX, centerCanvasY);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0b0d10';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.2, 5.5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5.2, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Renders the full interactive Liberty City Tactical Atlas with zoom, pan, GPS & icons.
   */
  renderWorldMap(playerX, playerZ, playerYaw, blips, gpsWaypoint = null) {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#081622';
    ctx.fillRect(0, 0, width, height);

    if (!this.roadBounds) return;

    const worldWidth = Math.max(1, this.roadBounds.maxX - this.roadBounds.minX);
    const worldHeight = Math.max(1, this.roadBounds.maxZ - this.roadBounds.minZ);
    const baseScale = Math.min((width - 24) / worldWidth, (height - 24) / worldHeight);
    const scale = baseScale * this.zoom;

    const baseCenterX = (this.roadBounds.minX + this.roadBounds.maxX) * 0.5;
    const baseCenterZ = (this.roadBounds.minZ + this.roadBounds.maxZ) * 0.5;
    const maxPan = worldWidth * 0.45;
    this.panX = Math.max(-maxPan, Math.min(maxPan, this.panX));
    this.panZ = Math.max(-maxPan, Math.min(maxPan, this.panZ));

    const centerX = baseCenterX + this.panX;
    const centerZ = baseCenterZ + this.panZ;
    this._lastView = { scale, centerX, centerZ, width, height };

    ctx.save();
    ctx.translate(width * 0.5, height * 0.5);
    ctx.scale(scale, scale);
    ctx.translate(-centerX, -centerZ);

    this._drawAtlasBitmap(ctx);

    // Draw GPS Waypoint guidance line
    if (gpsWaypoint) {
      ctx.save();
      ctx.strokeStyle = '#68d8dc';
      ctx.lineWidth = 3.2 / scale;
      ctx.setLineDash([10 / scale, 6 / scale]);
      ctx.beginPath();
      ctx.moveTo(playerX, playerZ);
      ctx.lineTo(gpsWaypoint.x, gpsWaypoint.z);
      ctx.stroke();
      ctx.restore();
    }

    this._drawBlips(ctx, blips, 1 / scale, true, 0);

    if (gpsWaypoint) {
      this._drawGpsMarker(ctx, gpsWaypoint.x, gpsWaypoint.z, 1 / scale, true);
    }

    // Crisp glowing Player arrow
    ctx.save();
    ctx.translate(playerX, playerZ);
    ctx.rotate(-playerYaw);
    ctx.fillStyle = 'rgba(240, 185, 73, 0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, 16 / scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#090c10';
    ctx.lineWidth = 2.2 / scale;
    ctx.beginPath();
    ctx.moveTo(0, -11 / scale);
    ctx.lineTo(7.5 / scale, 8.5 / scale);
    ctx.lineTo(0, 4 / scale);
    ctx.lineTo(-7.5 / scale, 8.5 / scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // Subtle North compass indicator in top-right corner of World Map
    ctx.save();
    ctx.translate(width - 34, 34);
    ctx.fillStyle = 'rgba(9, 14, 20, 0.84)';
    ctx.strokeStyle = '#d99b26';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f5c344';
    ctx.font = 'bold 14px "Anton", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 0, 1);
    ctx.restore();
  }

  _drawAtlasBitmap(ctx) {
    if (!this.atlasBitmap || !this.roadBounds) return;
    ctx.drawImage(
      this.atlasBitmap,
      this.roadBounds.minX,
      this.roadBounds.minZ,
      Math.max(1, this.roadBounds.maxX - this.roadBounds.minX),
      Math.max(1, this.roadBounds.maxZ - this.roadBounds.minZ)
    );
  }

  _drawGpsMarker(ctx, x, z, invScale, isWorldMap) {
    const r = (isWorldMap ? 10 : 5.5) * invScale;
    const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.22;
    ctx.save();
    ctx.translate(x, z);
    ctx.strokeStyle = 'rgba(232, 92, 255, 0.65)';
    ctx.lineWidth = (isWorldMap ? 2.4 : 1.6) * invScale;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45 * pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#68d8dc';
    ctx.strokeStyle = '#0b0d10';
    ctx.lineWidth = (isWorldMap ? 2.0 : 1.3) * invScale;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawBlips(ctx, blips, invScale, isWorldMap, uprightAngle) {
    for (const blip of blips) {
      if (blip.icon) {
        const r = (isWorldMap ? 10.5 : 6.8) * invScale;
        ctx.save();
        ctx.translate(blip.x, blip.z);
        if (uprightAngle) ctx.rotate(uprightAngle);

        ctx.fillStyle = blip.color;
        ctx.strokeStyle = '#090c10';
        ctx.lineWidth = (isWorldMap ? 2.2 : 1.5) * invScale;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0b0d10';
        ctx.font = `900 ${Math.round(r * 1.28)}px "Roboto Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(blip.icon, 0, r * 0.06);
        ctx.restore();
      } else {
        const r = (isWorldMap ? 4.2 : 2.8) * invScale;
        ctx.fillStyle = blip.color;
        ctx.beginPath();
        ctx.arc(blip.x, blip.z, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090c10';
        ctx.lineWidth = r * 0.35;
        ctx.stroke();
      }
    }
  }
}
