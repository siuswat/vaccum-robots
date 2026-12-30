import { OccupancyGrid } from './occupancyGrid';
import { LidarHit, RobotPose } from './types';

/**
 * Casts a 360-degree virtual LDS LiDAR scan around the robot pose and marks
 * swept free cells (1) and hit wall/obstacle cells (2) into grid.discoveredGrid.
 */
export function scanLidar(
  grid: OccupancyGrid,
  pose: RobotPose,
  rayCount = 72,
  maxRange = 6.5,
): LidarHit[] {
  const hits: LidarHit[] = new Array(rayCount);
  const step = 0.05;

  for (let i = 0; i < rayCount; i++) {
    const angle = pose.yaw + (i / rayCount) * Math.PI * 2;
    const dirX = Math.sin(angle);
    const dirZ = Math.cos(angle);
    const res = grid.raycastRaw(pose.x, pose.z, dirX, dirZ, maxRange);

    // Mark scanned free cells along ray
    const freeDist = Math.max(0, res.distance - 0.03);
    for (let d = 0; d <= freeDist; d += step) {
      const fx = pose.x + dirX * d;
      const fz = pose.z + dirZ * d;
      const { cx, cz } = grid.worldToCell(fx, fz);
      if (grid.inBounds(cx, cz)) {
        const idx = cz * grid.cols + cx;
        if (grid.discoveredGrid[idx] === 0) {
          grid.discoveredGrid[idx] = 1;
        }
      }
    }

    if (res.hit) {
      const { cx, cz } = grid.worldToCell(res.x, res.z);
      if (grid.inBounds(cx, cz)) {
        grid.discoveredGrid[cz * grid.cols + cx] = 2;
      }
    }

    hits[i] = {
      angle,
      distance: res.distance,
      x: res.x,
      z: res.z,
      hit: res.hit,
    };
  }

  return hits;
}
