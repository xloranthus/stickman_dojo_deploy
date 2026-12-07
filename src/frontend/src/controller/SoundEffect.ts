import { EventBus } from '../eventBus.ts';
import { SoundEffects } from './SoundEffects.ts';

export interface SoundPlayer {
  ensureContext(): void;
  playHit(): void;
  playBlock(): void;
  playShoot(): void;
  playVictory(): void;
  playRoundStartSound(): void;
}

/** Observer from the P2 sequence diagram (SoundListener in the context document). */
export class SoundEffect {
  private readonly unsubscribe: (() => void)[];
  private readonly target: Window | undefined;
  private readonly unlock: () => void;

  constructor(
    bus: EventBus = EventBus.getInstance(),
    sounds: SoundPlayer = SoundEffects.getInstance(),
    target: Window | undefined = typeof window === 'undefined' ? undefined : window,
  ) {
    this.target = target;
    this.unlock = () => sounds.ensureContext();
    this.unsubscribe = [
      bus.subscribe('DAMAGE_DEALT', event => { if (event.damage > 0) sounds.playHit(); }),
      bus.subscribe('BLOCK_EXECUTED', () => sounds.playBlock()),
      bus.subscribe('PROJECTILE_SPAWNED', () => sounds.playShoot()),
      bus.subscribe('MATCH_ENDED', () => sounds.playVictory()),
      bus.subscribe('ROUND_STARTED', () => sounds.playRoundStartSound()),
    ];
    // Capture runs within the actual gesture, before the RAF-based round start.
    target?.addEventListener('keydown', this.unlock, { capture: true });
    target?.addEventListener('pointerdown', this.unlock, { capture: true });
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribe) unsubscribe();
    this.target?.removeEventListener('keydown', this.unlock, { capture: true });
    this.target?.removeEventListener('pointerdown', this.unlock, { capture: true });
  }
}
