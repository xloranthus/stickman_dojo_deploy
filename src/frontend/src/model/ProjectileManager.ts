import type { Fighter } from './Fighter.ts';
import type { PhysicsPlatform } from './PhysicsEngine.ts';
import type { PlayerId } from '../types.ts';

export interface ProjectileState {
  readonly ownerId: PlayerId;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly velocityX: number;
  readonly damage: number;
}

interface Projectile extends ProjectileState { x: number }

/** Straight, non-homing shots. Swept collision prevents passing through thin walls. */
export class ProjectileManager {
  private items: Projectile[] = [];
  private readonly width: number;

  constructor(width: number) { this.width = width; }

  getAll(): readonly ProjectileState[] { return this.items; }
  clear(): void { this.items = []; }

  spawn(owner: Fighter, damage: number): void {
    const direction = owner.facing === 'right' ? 1 : -1;
    this.items.push({ ownerId: owner.id, x: owner.x, y: owner.y - owner.height / 2,
      radius: 6, velocityX: direction * 8, damage });
  }

  update(fighters: readonly Fighter[], platforms: readonly PhysicsPlatform[]): void {
    for (const shot of [...this.items]) {
      const direction = Math.sign(shot.velocityX);
      let nearest = Infinity;
      let target: Fighter | undefined;
      const distanceTo = (left: number, top: number, width: number, height: number): number => {
        if (shot.y + shot.radius < top || shot.y - shot.radius > top + height) return Infinity;
        if (shot.x >= left - shot.radius && shot.x <= left + width + shot.radius) return 0;
        const distance = direction > 0 ? left - shot.radius - shot.x : shot.x - left - width - shot.radius;
        return distance >= 0 && distance <= Math.abs(shot.velocityX) ? distance : Infinity;
      };
      // Walls win ties: a fighter behind a platform cannot be hit through it.
      for (const platform of platforms) {
        nearest = Math.min(nearest, distanceTo(platform.x, platform.y, platform.width, platform.height));
      }
      for (const fighter of fighters) {
        if (fighter.id === shot.ownerId || fighter.hp <= 0) continue;
        const distance = distanceTo(fighter.x - fighter.width / 2,
          fighter.y - fighter.height, fighter.width, fighter.height);
        if (distance < nearest) { nearest = distance; target = fighter; }
      }
      shot.x += shot.velocityX;
      if (Number.isFinite(nearest) || shot.x + shot.radius < 0 || shot.x - shot.radius > this.width) {
        this.items = this.items.filter(item => item !== shot);
      }
      if (target) {
        target.receiveHit(shot.ownerId, shot.damage);
        if (target.hp <= 0) return; // No more hits after synchronous MATCH_ENDED.
      }
    }
  }
}
