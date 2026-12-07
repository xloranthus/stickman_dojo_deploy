import type { PowerUpState } from '../model/PowerUpManager.ts';

/** Reads model snapshots without changing the simulation. */
export class PowerUpRenderer {
  draw(items: readonly PowerUpState[], ctx: CanvasRenderingContext2D): void {
    ctx.save();
    try {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 12px sans-serif';
      for (const item of items) {
        if (item.kind === 'manaRegen') {
          ctx.fillStyle = '#38bdf8';
          ctx.shadowColor = '#38bdf8';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.moveTo(item.x, item.y - item.radius);
          ctx.bezierCurveTo(item.x - item.radius * 1.5, item.y + 2,
            item.x - item.radius * 0.8, item.y + item.radius, item.x, item.y + item.radius);
          ctx.bezierCurveTo(item.x + item.radius * 0.8, item.y + item.radius,
            item.x + item.radius * 1.5, item.y + 2, item.x, item.y - item.radius);
          ctx.closePath();
          ctx.fill();
          ctx.shadowBlur = 0;
          continue;
        }
        if (item.kind === 'heal' || item.kind === 'largeHeal') {
          const arm = item.radius * 5 / 6;
          const halfThickness = item.radius / 4;
          ctx.fillStyle = '#22c55e';
          ctx.shadowColor = '#22c55e';
          ctx.shadowBlur = 12;
          ctx.fillRect(item.x - halfThickness, item.y - arm, halfThickness * 2, arm * 2);
          ctx.fillRect(item.x - arm, item.y - halfThickness, arm * 2, halfThickness * 2);
          ctx.shadowBlur = 0;
          continue;
        }
        ctx.fillStyle = item.kind === 'invulnerability' ? '#a855f7' : '#ef4444';
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(item.kind === 'invulnerability' ? 'S' : '2×', item.x, item.y);
      }
    } finally {
      ctx.restore();
    }
  }
}
