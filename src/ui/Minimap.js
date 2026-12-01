const BLOCK_CENTERS = [-138, -92, -46, 0, 46, 92, 138];
const BLOCK_SIZE = 32;
const CITY_EXTENT = 168;

export class Minimap {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scale = 1.25; // pixels per meter
  }

  /**
   * Renders the rotating circular radar centered on the player/vehicle.
   * @param {number} centerX
   * @param {number} centerZ
   * @param {number} yaw cameraYaw (0 = looking -Z / North)
   * @param {Array<{x: number, z: number, color: string}>} vehicleBlips
   */
  render(centerX, centerZ, yaw, vehicleBlips) {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const radius = cx - 2;

    ctx.clearRect(0, 0, w, h);

    ctx.save();
    // Clip to circular radar
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    // Road background
    ctx.fillStyle = '#181c22';
    ctx.fillRect(0, 0, w, h);

    // Transform to player-centered & rotated coordinates
    ctx.translate(cx, cy);
    ctx.rotate(yaw);
    ctx.scale(this.scale, this.scale);
    ctx.translate(-centerX, -centerZ);

    // Outer city boundary
    ctx.strokeStyle = '#30363f';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(
      -CITY_EXTENT,
      -CITY_EXTENT,
      CITY_EXTENT * 2,
      CITY_EXTENT * 2
    );

    // 3x3 City blocks
    ctx.fillStyle = '#3a414a';
    for (const bx of BLOCK_CENTERS) {
      for (const bz of BLOCK_CENTERS) {
        ctx.fillRect(
          bx - BLOCK_SIZE / 2,
          bz - BLOCK_SIZE / 2,
          BLOCK_SIZE,
          BLOCK_SIZE
        );
      }
    }

    // Vehicle blips
    for (const blip of vehicleBlips) {
      ctx.fillStyle = blip.color;
      ctx.beginPath();
      ctx.arc(blip.x, blip.z, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0d10';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    ctx.restore();

    // North ("N") marker on the rotating outer rim
    const nDist = radius - 10;
    const nx = cx + Math.sin(yaw) * nDist;
    const ny = cy - Math.cos(yaw) * nDist;
    ctx.fillStyle = '#0b0d10';
    ctx.beginPath();
    ctx.arc(nx, ny, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8ecef';
    ctx.font = 'bold 10px "Anton", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);

    // Player arrow at center (always pointing up)
    ctx.save();
    ctx.translate(cx, cy);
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
}
