/** One audio context for the application; sounds are synthesized without asset downloads. */
export class SoundEffects {
  private static instance: SoundEffects | undefined;
  private context: AudioContext | undefined;
  private resuming: Promise<void> | undefined;
  enabled = true;

  private constructor() {}

  static getInstance(): SoundEffects {
    return this.instance ??= new SoundEffects();
  }

  /** Call from a user gesture so the browser can unlock playback before the game loop. */
  ensureContext(): void {
    if (!this.enabled) return;
    try {
      if (!this.context || this.context.state === 'closed') {
        const audioWindow = typeof window === 'undefined' ? undefined : window as Window & {
          AudioContext?: typeof AudioContext;
          webkitAudioContext?: typeof AudioContext;
        };
        const Context = audioWindow?.AudioContext ?? audioWindow?.webkitAudioContext;
        if (!Context) return;
        this.context = new Context();
      }
      if (this.context.state === 'suspended' && !this.resuming) {
        this.resuming = this.context.resume().catch(() => undefined).finally(() => {
          this.resuming = undefined;
        });
      }
    } catch {
      // Missing audio devices or denied playback must not interrupt a match.
    }
  }

  playSlash(): void { this.tone('triangle', 320, 80, 0.12, 0.3); }
  playHit(): void { this.tone('sawtooth', 140, 40, 0.18, 0.5); }
  playBlock(): void { this.tone('sine', 800, 500, 0.08, 0.35); }
  playShoot(): void { this.tone('sine', 600, 1200, 0.15, 0.25); }

  playRoundStartSound(): void {
    this.tone('square', 440, 440, 0.09, 0.12);
    this.tone('square', 880, 880, 0.18, 0.12, 0.12);
  }

  playVictory(): void {
    for (const [index, frequency] of [523.25, 659.25, 783.99, 1046.5].entries()) {
      this.tone('triangle', frequency, frequency, 0.25, 0.2, index * 0.13);
    }
  }

  private tone(type: OscillatorType, from: number, to: number, duration: number, volume: number, delay = 0): void {
    if (!this.enabled) return;
    this.ensureContext();
    const context = this.context;
    // Do not queue stale game sounds while autoplay is blocked or the tab is suspended.
    if (!context || context.state !== 'running') return;
    let oscillator: OscillatorNode | undefined;
    let gain: GainNode | undefined;
    try {
      oscillator = context.createOscillator();
      gain = context.createGain();
      const start = context.currentTime + delay;
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(from, start);
      oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      const source = oscillator;
      const envelope = gain;
      source.onended = () => {
        source.disconnect();
        envelope.disconnect();
      };
      source.start(start);
      source.stop(start + duration);
    } catch {
      oscillator?.disconnect();
      gain?.disconnect();
    }
  }
}
