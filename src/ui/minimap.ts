import { DOCK_CONFIG, RUGS } from '../simulation/apartmentLayout';
import { OccupancyGrid } from '../simulation/occupancyGrid';
import {
  APARTMENT_DEPTH,
  APARTMENT_WIDTH,
  HEAVY_DIRT_LOAD,
  SimSnapshot,
} from '../simulation/types';

export class MiniMapRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly grid: OccupancyGrid;
  private readonly mapImage: ImageData;
  private readonly offscreen: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement, grid: OccupancyGrid) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.grid = grid;

    this.offscreen = document.createElement('canvas');
    this.offscreen.width = grid.cols;
    this.offscreen.height = grid.rows;
    this.offCtx = this.offscreen.getContext('2d')!;
    this.mapImage = this.offCtx.createImageData(grid.cols, grid.rows);
  }

  public render(snapshot: SimSnapshot): void {
    const {
      cols,
      rows,
      discoveredGrid,
      cleanGrid,
      rugGrid,
      heavyDirtZoneGrid,
      dirtGrid,
    } = this.grid;
    const data = this.mapImage.data;

    for (let i = 0; i < cols * rows; i++) {
      const p = i * 4;
      const disc = discoveredGrid[i];

      if (disc === 2) {
        // Discovered wall / obstacle (crisp slate)
        data[p] = 51;
        data[p + 1] = 65;
        data[p + 2] = 85;
        data[p + 3] = 255;
      } else if (disc === 1 && heavyDirtZoneGrid[i] >= 0 && dirtGrid[i] > 0) {
        // Heavy dirt patch: blend from clean mint-teal (#ccf0e8) toward dirty brown-amber (#b47b4c)
        const ratio = Math.min(1, dirtGrid[i] / HEAVY_DIRT_LOAD);
        const r = Math.round(204 + (180 - 204) * ratio);
        const g = Math.round(240 + (123 - 240) * ratio);
        const b = Math.round(232 + (76 - 232) * ratio);
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
        data[p + 3] = 255;
      } else if (cleanGrid[i]) {
        // Cleaned floor (soft mint-teal)
        if (rugGrid[i]) {
          data[p] = 174;
          data[p + 1] = 216;
          data[p + 2] = 205;
        } else {
          data[p] = 204;
          data[p + 1] = 240;
          data[p + 2] = 232;
        }
        data[p + 3] = 255;
      } else if (disc === 1) {
        // Scanned uncleaned floor
        if (rugGrid[i]) {
          data[p] = 229;
          data[p + 1] = 222;
          data[p + 2] = 208;
        } else {
          data[p] = 246;
          data[p + 1] = 249;
          data[p + 2] = 252;
        }
        data[p + 3] = 255;
      } else {
        // Undiscovered fog
        data[p] = 219;
        data[p + 1] = 227;
        data[p + 2] = 236;
        data[p + 3] = 255;
      }
    }

    this.offCtx.putImageData(this.mapImage, 0, 0);

    const w = this.canvas.width;
    const h = this.canvas.height;
    const sx = w / APARTMENT_WIDTH;
    const sy = h / APARTMENT_DEPTH;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.offscreen, 0, 0, w, h);
    ctx.imageSmoothingEnabled = true;

    // Subtle dashed rug outlines (only after LiDAR discovers part of the rug)
    ctx.save();
    ctx.strokeStyle = 'rgba(130, 120, 102, 0.45)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 2]);
    for (const rug of RUGS) {
      const minCell = this.grid.worldToCell(rug.rect.minX, rug.rect.minZ);
      const maxCell = this.grid.worldToCell(rug.rect.maxX, rug.rect.maxZ);
      let seen = false;
      for (let cz = minCell.cz; cz <= maxCell.cz && !seen; cz++) {
        for (let cx = minCell.cx; cx <= maxCell.cx; cx++) {
          if (this.grid.inBounds(cx, cz) && discoveredGrid[cz * cols + cx] > 0) {
            seen = true;
            break;
          }
        }
      }
      if (!seen) continue;
      ctx.strokeRect(
        rug.rect.minX * sx,
        rug.rect.minZ * sy,
        (rug.rect.maxX - rug.rect.minX) * sx,
        (rug.rect.maxZ - rug.rect.minZ) * sy,
      );
    }
    ctx.restore();

    // Subtle live LiDAR scan fan dots
    if (snapshot.state !== 'DOCKED_IDLE' && snapshot.lidarHits.length > 0) {
      ctx.fillStyle = 'rgba(15, 118, 110, 0.28)';
      for (let i = 0; i < snapshot.lidarHits.length; i += 2) {
        const hit = snapshot.lidarHits[i];
        ctx.fillRect(hit.x * sx - 1, hit.z * sy - 1, 2, 2);
      }
    }

    // Robot path trail
    if (snapshot.trail.length >= 2) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(15, 118, 110, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      ctx.moveTo(snapshot.trail[0].x * sx, snapshot.trail[0].z * sy);
      for (let i = 1; i < snapshot.trail.length; i++) {
        ctx.lineTo(snapshot.trail[i].x * sx, snapshot.trail[i].z * sy);
      }
      ctx.stroke();
    }

    // PowerDock icon
    const dx = DOCK_CONFIG.x * sx;
    const dz = 0.28 * sy;
    ctx.fillStyle = '#0f766e';
    ctx.fillRect(dx - 5, dz - 3, 10, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(dx - 3, dz - 1.5, 6, 3);

    // Robot pose marker with heading notch
    const rx = snapshot.pose.x * sx;
    const rz = snapshot.pose.z * sy;
    ctx.save();
    ctx.translate(rx, rz);
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    const hx = Math.sin(snapshot.pose.yaw) * 4.2;
    const hz = Math.cos(snapshot.pose.yaw) * 4.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(hx, hz);
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}
