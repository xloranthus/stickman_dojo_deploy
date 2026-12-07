import type { ProjectileState } from '../model/ProjectileManager.ts';

export class ProjectileRenderer {
  draw(shots: readonly ProjectileState[], ctx: CanvasRenderingContext2D): void {
    ctx.save();
    try {
      for (const shot of shots) {
        ctx.fillStyle = shot.ownerId === 1 ? '#38bdf8' : '#c084fc';
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(shot.x, shot.y, shot.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    } finally { ctx.restore(); }
  }
}
