import type { ControlledFighter } from '../controller/contracts.ts';

export interface FighterRenderState extends ControlledFighter {
  /** Horizontal center and ground-level baseline in canvas coordinates. */
  readonly x: number;
  readonly y: number;
  readonly facing: 'left' | 'right' | -1 | 1;
  readonly currentState: string;
  readonly width?: number;
  readonly height?: number;
  readonly attackProgress?: number;
  readonly invulnerabilitySeconds?: number;
  readonly doubleDamageSeconds?: number;
  readonly manaRegenSeconds?: number;
}

export type SpriteKey = 'head' | 'head2' | 'body'  | 'standing'| 'w1' | 'w2' | 'jumping' | 'slash' | 'block';

const DEFAULT_SPRITE_PATHS: Record<SpriteKey, string> = {
  head: new URL('./assets/fighter/head.png', import.meta.url).href,
  head2: new URL('./assets/fighter/head2.png', import.meta.url).href,
  body: new URL('./assets/fighter/body.png', import.meta.url).href,
  standing: new URL('./assets/fighter/standing.png', import.meta.url).href,
  w1: new URL('./assets/fighter/w1.png', import.meta.url).href,
  w2: new URL('./assets/fighter/w2.png', import.meta.url).href,
  jumping: new URL('./assets/fighter/jumping.png', import.meta.url).href,
  slash: new URL('./assets/fighter/slash.png', import.meta.url).href,
  block: new URL('./assets/fighter/block.png', import.meta.url).href,
};

const DEFAULT_WIDTH = 34;
const DEFAULT_HEIGHT = 76;
const WALK_FRAME_DURATION_MS = 140;

export class FighterRenderer {
  private static readonly INSTANCE = new FighterRenderer();
  public static get instance(): FighterRenderer {
    return FighterRenderer.INSTANCE;
  }

  private readonly images = new Map<SpriteKey, HTMLImageElement>();
  private readonly walkingStartedAt = new WeakMap<object, number>();

  private constructor() {}

public preload(): Promise<void[]> {
  const entries = Object.entries(DEFAULT_SPRITE_PATHS) as [SpriteKey, string][];
  return Promise.all(
    entries.map(([key, src]) => new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.images.set(key, img);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = src;
    })),
  );
}

  draw(fighter: ControlledFighter, ctx: CanvasRenderingContext2D): void {
    if (!this.hasRenderState(fighter)) {
      throw new Error(
        'FighterRenderer requires x, y, facing, and currentState; provide a view adapter for this fighter.',
      );
    }

    const width = fighter.width ?? DEFAULT_WIDTH;
    const height = fighter.height ?? DEFAULT_HEIGHT;
    if (![fighter.x, fighter.y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
      throw new RangeError('Fighter render coordinates and dimensions must be finite and positive.');
    }
    if (fighter.attackProgress !== undefined && !Number.isFinite(fighter.attackProgress)) {
      throw new RangeError('Fighter attack progress must be finite.');
    }

    const facing = fighter.facing === 'left' || fighter.facing === -1 ? -1 : 1;
    const state = fighter.currentState.toLowerCase();
    const attacking = state.includes('attack') || state.includes('slash');
    const blocking = state.includes('block');
    const walking = state.includes('walk');
    const jumping = state.includes('jump');

    ctx.save();
    try {
      ctx.translate(fighter.x, fighter.y);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.font = '12px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(fighter.name, 0, -height - 12);

      const effects = [
        { seconds: fighter.invulnerabilitySeconds ?? 0, color: '#a855f7', label: 'SHIELD' },
        { seconds: fighter.doubleDamageSeconds ?? 0, color: '#ef4444', label: '2× DMG' },
        { seconds: fighter.manaRegenSeconds ?? 0, color: '#38bdf8', label: 'MANA' },
      ].filter(effect => effect.seconds > 0);
      effects.forEach((effect, index) => {
        ctx.fillStyle = effect.color;
        ctx.fillText(`${effect.label} ${effect.seconds.toFixed(1)}s`, 0, -height - 28 - index * 15);
        ctx.strokeStyle = effect.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(-width / 2 - 5 - index * 4, -height - 5 - index * 4,
          width + 10 + index * 8, height + 10 + index * 8);
      });

      ctx.scale(facing, 1);
      
      const attackProgress = fighter.attackProgress ?? 0.5;
      const lungeX = attacking
        ? Math.max(0, Math.min(1, attackProgress)) * 10
        : 0;

      if (walking && !blocking && !attacking) {
        this.drawHead(ctx, height, fighter.id, 0);
        this.drawBody(ctx, height, 0);
        this.drawWalkingAnimation(ctx, height, fighter);
      } else {
        this.walkingStartedAt.delete(fighter);
        this.drawHead(ctx, height, fighter.id, lungeX);
        this.drawBody(ctx, height, lungeX);
        if (blocking) {
          this.drawBlockPose(ctx, height);
        } else if (attacking) {
          this.drawSlashAnimation(ctx, height, attackProgress);
        } else if (jumping) {
          this.drawJumpingPose(ctx, height);
        } else {
          this.drawStandingPose(ctx, height);
        }
      }
    } finally {
      ctx.restore();
    }
  }

  private drawSprite(
    ctx: CanvasRenderingContext2D,
    key: SpriteKey,
    centerX: number,
    bottomY: number,
    targetHeight: number,
  ): boolean {
    const img = this.images.get(key);
    if (!img || !img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) {
      return false;
    }

    const aspect = img.naturalWidth / img.naturalHeight;
    const drawHeight = targetHeight;
    const drawWidth = targetHeight * aspect;

    ctx.drawImage(
      img,
      centerX - drawWidth / 2,
      bottomY - drawHeight,
      drawWidth,
      drawHeight,
    );
    return true;
  }

  private drawHead(
    ctx: CanvasRenderingContext2D,
    height: number,
    fighterId: number,
    lungeX: number,
  ): void {
    const headHeight = height * 0.25;
    const headBottomY = -height + headHeight;
    const headKey: SpriteKey = fighterId === 2 ? 'head2' : 'head';
    if (this.drawSprite(ctx, headKey, lungeX, headBottomY, headHeight)) {
      return;
    }

  }

  private drawBody(ctx: CanvasRenderingContext2D, height: number, lungeX: number): void {
    const bodyHeight = height * 0.35;
    const hipY = -height * 0.43;
    if (this.drawSprite(ctx, 'body', lungeX, hipY, bodyHeight)) {
      return;
    }
  }

  private drawStandingPose(ctx: CanvasRenderingContext2D, height: number): void {
    if (this.drawSprite(ctx, 'standing', 0, 0, height)) {
      return;
    }
  }

  private drawJumpingPose(ctx: CanvasRenderingContext2D, height: number): void {
    if (this.drawSprite(ctx, 'jumping', 0, 0, height)) {
      return;
    }
    this.drawStandingPose(ctx, height);
  }

  private drawWalkingAnimation(
    ctx: CanvasRenderingContext2D,
    height: number,
    fighter: FighterRenderState,
  ): void {
    let startedAt = this.walkingStartedAt.get(fighter);
    if (startedAt === undefined) {
      startedAt = performance.now();
      this.walkingStartedAt.set(fighter, startedAt);
    }

    const frames: readonly SpriteKey[] = ['standing', 'w1', 'w2'];
    const frameIndex = Math.floor((performance.now() - startedAt) / WALK_FRAME_DURATION_MS) % frames.length;
    if (!this.drawSprite(ctx, frames[frameIndex], 0, 0, height)) {
      this.drawStandingPose(ctx, height);
    }
  }

  private drawSlashAnimation(ctx: CanvasRenderingContext2D, height: number, progress: number): void {
    const amount = Math.max(0, Math.min(1, progress));
    const lungeX = amount * 10;
    if (this.drawSprite(ctx, 'slash', lungeX, 0, height)) {
      return;
    }
  }

  private drawBlockPose(ctx: CanvasRenderingContext2D, height: number): void {
    if (this.drawSprite(ctx, 'block', 0, 0, height)) {
      return;
    }
  }

  private hasRenderState(fighter: ControlledFighter): fighter is FighterRenderState {
    return 'x' in fighter
      && typeof fighter.x === 'number'
      && 'y' in fighter
      && typeof fighter.y === 'number'
      && 'facing' in fighter
      && (fighter.facing === 'left' || fighter.facing === 'right' || fighter.facing === -1 || fighter.facing === 1)
      && 'currentState' in fighter
      && typeof fighter.currentState === 'string';
  }
}
