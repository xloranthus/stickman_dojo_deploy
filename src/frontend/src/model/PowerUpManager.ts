import type { Fighter } from './Fighter.ts';
import type { PhysicsPlatform } from './PhysicsEngine.ts';

export type PowerUpKind = 'invulnerability' | 'doubleDamage' | 'heal' | 'largeHeal' | 'manaRegen';

export interface PowerUpState {
  readonly kind: PowerUpKind;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

interface FallingPowerUp extends PowerUpState {
  y: number;
  velocityY: number;
  age: number;
}

/** Pure model: fixed 60 Hz, random drops, platform landing and body pickup. */
export class PowerUpManager {
  private items: FallingPowerUp[] = [];
  private spawnTimer: number;
  private readonly width: number;
  private readonly height: number;
  private readonly random: () => number;

  constructor(width: number, height: number, random: () => number = Math.random) {
    if (!Number.isFinite(width) || width < 48 || !Number.isFinite(height) || height <= 0) {
      throw new RangeError('PowerUpManager requires an arena at least 48 pixels wide and a positive height.');
    }
    this.width = width;
    this.height = height;
    this.random = random;
    this.spawnTimer = this.nextSpawnDelay();
  }

  getAll(): readonly PowerUpState[] { return this.items; }

  reset(): void {
    this.items = [];
    this.spawnTimer = this.nextSpawnDelay();
  }

  update(fighters: readonly Fighter[], platforms: readonly PhysicsPlatform[]): void {
    if (--this.spawnTimer <= 0) {
      if (this.items.length < 3) {
        const roll = this.random();
        const kind: PowerUpKind = roll < 0.25 ? 'invulnerability' : roll < 0.5 ? 'doubleDamage'
          : roll < 0.7 ? 'manaRegen' : roll < 0.9 ? 'heal' : 'largeHeal';
        const radius = kind === 'largeHeal' ? 20 : 12;
        this.items.push({
          kind,
          x: 24 + this.random() * (this.width - 48),
          y: -radius, radius, velocityY: 0, age: 0,
        });
      }
      this.spawnTimer = this.nextSpawnDelay();
    }

    this.items = this.items.filter(item => {
      if (++item.age >= 1200) return false;
      const previousBottom = item.y + item.radius;
      item.velocityY = Math.min(item.velocityY + 0.3, 6);
      item.y += item.velocityY;
      // Pick the first surface crossed even when platforms are unsorted.
      let landingY = Infinity;
      for (const platform of platforms) {
        if (item.x + item.radius > platform.x &&
            item.x - item.radius < platform.x + platform.width &&
            previousBottom <= platform.y && item.y + item.radius >= platform.y) {
          landingY = Math.min(landingY, platform.y);
        }
      }
      if (Number.isFinite(landingY)) {
        item.y = landingY - item.radius;
        item.velocityY = 0;
      }
      if (item.y - item.radius > this.height) return false;
      for (const fighter of fighters) {
        if (fighter.hp <= 0) continue;
        const closestX = Math.max(fighter.x - fighter.width / 2,
          Math.min(item.x, fighter.x + fighter.width / 2));
        const closestY = Math.max(fighter.y - fighter.height, Math.min(item.y, fighter.y));
        if ((item.x - closestX) ** 2 + (item.y - closestY) ** 2 <= item.radius ** 2) {
          fighter.applyPowerUp(item.kind);
          return false;
        }
      }
      return true;
    });
  }

  private nextSpawnDelay(): number {
    return 300 + Math.floor(this.random() * 301); // 5–10 seconds of play.
  }
}
