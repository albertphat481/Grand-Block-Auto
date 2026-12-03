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
    this.roadBitmap = null;
  }

  setRoads(roads) {
    this.roads = roads;
    this.roadBounds = roads.reduce(
      (bounds, road) => ({
        minX: Math.min(bounds.minX, road.minX),
        maxX: Math.max(bounds.maxX, road.maxX),
        minZ: Math.min(bounds.minZ, road.minZ),
        maxZ: Math.max(bounds.maxZ, road.maxZ),
      }),
      {
        minX: Infinity,
        maxX: -Infinity,
        minZ: Infinity,
        maxZ: -Infinity,
      }
    );
    if (roads.length === 0) {
      this.roadBounds = null;
      this.roadBitmap = null;
      return;
    }

    // Pre-render the entire Liberty City road network once into an offscreen bitmap
    // so per-frame radar rendering is a single drawImage() call (~300x faster).
    if (typeof document !== 'undefined') {
      const bitmapSize = 1024;
      const offscreen = document.createElement('canvas');
      offscreen.width = bitmapSize;
      offscreen.height = bitmapSize;
      const octx = offscreen.getContext('2d');
      const worldW = Math.max(1, this.roadBounds.maxX - this.roadBounds.minX);
      const worldH = Math.max(1, this.roadBounds.maxZ - this.roadBounds.minZ);
      const sx = bitmapSize / worldW;
      const sz = bitmapSize / worldH;

      octx.fillStyle = '#5c6872';
      octx.beginPath();
      for (const road of roads) {
        const p = road.points;
        octx.moveTo((p[0] - this.roadBounds.minX) * sx, (p[1] - this.roadBounds.minZ) * sz);
        octx.lineTo((p[2] - this.roadBounds.minX) * sx, (p[3] - this.roadBounds.minZ) * sz);
        octx.lineTo((p[4] - this.roadBounds.minX) * sx, (p[5] - this.roadBounds.minZ) * sz);
        octx.closePath();
      }
      octx.fill();
      this.roadBitmap = offscreen;
    }
  }

  /**
   * Renders the rotating radar centered on the current player or vehicle.
   * @param {number} centerX
   * @param {number} centerZ
   * @param {number} yaw
   * @param {Array<{x: number, z: number, color: string}>} blips
   */
  render(centerX, centerZ, yaw, blips) {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    const centerCanvasX = width / 2;
    const centerCanvasY = height / 2;
    const radius = Math.min(centerCanvasX, centerCanvasY) - 2;
    const worldRadius = radius / this.scale;

    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.arc(centerCanvasX, centerCanvasY, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#14212b';
    ctx.fillRect(0, 0, width, height);

    ctx.translate(centerCanvasX, centerCanvasY);
    ctx.rotate(yaw);
    ctx.scale(this.scale, this.scale);
    ctx.translate(-centerX, -centerZ);

    this._drawRoads(
      ctx,
      centerX - worldRadius,
      centerX + worldRadius,
      centerZ - worldRadius,
      centerZ + worldRadius
    );
    this._drawBlips(ctx, blips, 2.3 / this.scale);
    ctx.restore();

    const northDistance = radius - 10;
    const northX = centerCanvasX + Math.sin(yaw) * northDistance;
    const northY = centerCanvasY - Math.cos(yaw) * northDistance;
    ctx.fillStyle = '#0b0d10';
    ctx.beginPath();
    ctx.arc(northX, northY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8ecef';
    ctx.font = 'bold 10px "Anton", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', northX, northY + 0.5);

    ctx.save();
    ctx.translate(centerCanvasX, centerCanvasY);
    ctx.fillStyle = '#f2f4f7';
    ctx.strokeStyle = '#0b0d10';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Renders the whole streamed Liberty City road network in a fixed north-up view.
   * @param {number} playerX
   * @param {number} playerZ
   * @param {number} playerYaw
   * @param {Array<{x: number, z: number, color: string}>} blips
   */
  renderWorldMap(playerX, playerZ, playerYaw, blips) {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#14212b';
    ctx.fillRect(0, 0, width, height);

    if (!this.roadBounds) return;

    const worldWidth = Math.max(1, this.roadBounds.maxX - this.roadBounds.minX);
    const worldHeight = Math.max(1, this.roadBounds.maxZ - this.roadBounds.minZ);
    const scale = Math.min((width - 40) / worldWidth, (height - 40) / worldHeight);
    const centerX = (this.roadBounds.minX + this.roadBounds.maxX) / 2;
    const centerZ = (this.roadBounds.minZ + this.roadBounds.maxZ) / 2;

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(scale, scale);
    ctx.translate(-centerX, -centerZ);
    this._drawRoads(ctx);
    this._drawBlips(ctx, blips, 5 / scale);

    ctx.save();
    ctx.translate(playerX, playerZ);
    ctx.rotate(playerYaw);
    ctx.fillStyle = '#f2f4f7';
    ctx.strokeStyle = '#0b0d10';
    ctx.lineWidth = 1.5 / scale;
    ctx.beginPath();
    ctx.moveTo(0, -9 / scale);
    ctx.lineTo(6 / scale, 7 / scale);
    ctx.lineTo(0, 3 / scale);
    ctx.lineTo(-6 / scale, 7 / scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  _drawRoads(ctx, minX = -Infinity, maxX = Infinity, minZ = -Infinity, maxZ = Infinity) {
    if (this.roadBitmap && this.roadBounds) {
      ctx.drawImage(
        this.roadBitmap,
        this.roadBounds.minX,
        this.roadBounds.minZ,
        Math.max(1, this.roadBounds.maxX - this.roadBounds.minX),
        Math.max(1, this.roadBounds.maxZ - this.roadBounds.minZ)
      );
      return;
    }
    ctx.fillStyle = '#5c6872';
    ctx.beginPath();
    for (const road of this.roads) {
      if (
        road.maxX < minX ||
        road.minX > maxX ||
        road.maxZ < minZ ||
        road.minZ > maxZ
      ) {
        continue;
      }

      const points = road.points;
      ctx.moveTo(points[0], points[1]);
      ctx.lineTo(points[2], points[3]);
      ctx.lineTo(points[4], points[5]);
      ctx.closePath();
    }
    ctx.fill();
  }

  _drawBlips(ctx, blips, radius) {
    for (const blip of blips) {
      ctx.fillStyle = blip.color;
      ctx.beginPath();
      ctx.arc(blip.x, blip.z, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0d10';
      ctx.lineWidth = radius * 0.3;
      ctx.stroke();
    }
  }
}
