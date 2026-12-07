import { EventBus } from '../eventBus.ts';
import type { ControlledFighter } from '../controller/contracts.ts';
import type { PlayerId } from '../types.ts';
import type { PowerUpKind } from './PowerUpManager.ts';
import type { ProjectileManager } from './ProjectileManager.ts';
import {
  type FighterAnimState,
  type IFighterState,
  type FighterContext,
  IdleState,
  MidAirState,
} from './FighterState.ts';

// Re-export so external consumers that imported FighterState from here still compile.
export type { FighterAnimState };

// Game-balance constants (all values are per-frame at 60 fps)
const ATTACK_DAMAGE    = 10;
const ATTACK_COOLDOWN  = 30;   // frames (~0.5 s)
const ATTACK_DURATION  = 20;   // frames the attacking state is shown
const BLOCK_REDUCTION  = 0.3;  // damage multiplier while blocking (70% damage reduction)
const SHOT_COST = 25;
const SHOT_COOLDOWN = 45; // 0.75 seconds
const BOOSTED_SHOT_COOLDOWN = 18; // 0.3 seconds during mana boost
const ENERGY_REGEN_INTERVAL = 30; // 1 mana every 0.5 seconds

// Hitbox: the rectangle projected in front of the attacker.
const HITBOX_WIDTH     = 60;   // px, reach of the swing
const HITBOX_HEIGHT    = 50;   // px, vertical coverage of the swing
const HITBOX_OFFSET_Y  = 30;   // px, upward offset from feet (mid-body level)

export interface FighterOptions {
  id: PlayerId;
  name: string;
  color: string;
  startX: number;
  startY: number;
  eventBus?: EventBus;
  projectiles?: ProjectileManager;
}

/**
 * Core game entity. Implements ControlledFighter (Controller contract) and
 * also exposes the extra fields required by FighterRenderState so that no
 * View adapter is needed.
 *
 * Auto-stop: moveLeft/moveRight set velocityX for ONE frame only.
 * PhysicsEngine resets velocityX = 0 before applying motion each frame,
 * so the fighter stops naturally when no move key is held.
 */
export class Fighter implements ControlledFighter, FighterContext {
  // ControlledFighter contract
  readonly id: PlayerId;
  readonly name: string;
  readonly color: string;
  hp: number;
  readonly maxHp: number = 100;
  readonly maxEnergy = 100;
  energy = this.maxEnergy;
  private shotCooldownTimer = 0;
  private energyRegenTimer = 0;
  private readonly projectiles?: ProjectileManager;

  // FighterRenderState extras (read by FighterRenderer)
  x: number;
  y: number;
  facing: 'left' | 'right';
  currentState: FighterAnimState;
  readonly width  = 34;
  readonly height = 76;
  attackProgress  = 0;

  // ── State machine ──────────────────────────────────────────────────────────
  /** The currently active state object. Starts in IdleState. */
  private state: IFighterState = IdleState.getInstance();

  /** Called by state objects to trigger a transition. */
  setState(newState: IFighterState): void {
    this.state = newState;
  }

  // Physics state (read/written by PhysicsEngine)
  velocityX = 0;
  velocityY = 0;
  isGrounded = false;

  // These four timers must be accessible to FighterContext (state objects).
  attackCooldownTimer = 0;
  attackDurationTimer = 0;
  movedThisFrame = false;
  private invulnerabilityTimer = 0;
  private doubleDamageTimer = 0;
  private manaRegenBoostTimer = 0;

  get invulnerabilitySeconds(): number { return this.invulnerabilityTimer / 60; }
  get doubleDamageSeconds(): number { return this.doubleDamageTimer / 60; }
  get manaRegenSeconds(): number { return this.manaRegenBoostTimer / 60; }

  /** Healing is immediate; repeated timed pickups refresh without stacking. */
  applyPowerUp(kind: PowerUpKind): void {
    if (this.isDead()) return;
    if (kind === 'invulnerability') this.invulnerabilityTimer = 300;
    else if (kind === 'doubleDamage') this.doubleDamageTimer = 300;
    else if (kind === 'manaRegen') this.manaRegenBoostTimer = 300;
    else this.hp = Math.min(this.maxHp, this.hp + (kind === 'largeHeal' ? 40 : 20));
    this.bus.emit({ type: 'PICKUP_COLLECTED', playerId: this.id });
  }
  private startX: number;
  private startY: number;
  private readonly bus: EventBus;

  constructor(options: FighterOptions) {
    this.id     = options.id;
    this.name   = options.name;
    this.color  = options.color;
    this.x      = options.startX;
    this.y      = options.startY;
    this.startX = options.startX;
    this.startY = options.startY;
    this.hp     = this.maxHp;
    this.facing = options.id === 1 ? 'right' : 'left';
    this.currentState = 'idle';
    this.bus    = options.eventBus ?? EventBus.getInstance();
    this.projectiles = options.projectiles;
  }

  // --- movement (delegated to current state) ---

  /** Sets velocity leftward for this frame. PhysicsEngine resets it next frame. */
  moveLeft(): void {
    if (this.isDead()) return;
    this.state.moveLeft(this);
  }

  /** Sets velocity rightward for this frame. PhysicsEngine resets it next frame. */
  moveRight(): void {
    if (this.isDead()) return;
    this.state.moveRight(this);
  }

  /**
   * Sets or clears the blocking state. Called every frame by PlayerController
   * to mirror the held/released state of the block key.
   */
  setBlocking(blocking: boolean): void {
    if (this.isDead()) return;
    this.state.block(this, blocking);
  }

  jump(): void {
    if (this.isDead() || !this.isGrounded) return;
    this.state.jump(this);
  }

  // --- combat (delegated to current state) ---

  attack(enemy: ControlledFighter): void {
    if (this.isDead()) return;
    this.state.attack(this, enemy);
  }

  shootSpecial(enemy: ControlledFighter): void {
    if (this.isDead()) return;
    this.state.shootSpecial(this, enemy);
  }

  // --- FighterContext combat helpers (called back by state objects) ---

  /**
   * Executes the actual melee attack logic.
   * Called by IdleState.attack() and MidAirState.attack() — both allow attacking.
   */
  executeAttack(enemy: ControlledFighter): void {
    if (this.attackCooldownTimer > 0) return;

    this.currentState = 'attacking';
    this.attackDurationTimer = ATTACK_DURATION;
    this.attackCooldownTimer = ATTACK_COOLDOWN;
    this.attackProgress = 0;

    const enemyFighter = enemy as Fighter;
    if (this.hitboxOverlapsHurtbox(enemyFighter) && enemy.hp > 0) {
      enemyFighter.receiveHit(this.id, ATTACK_DAMAGE * (this.doubleDamageTimer > 0 ? 2 : 1));
    }
  }

  /**
   * Executes the actual ranged attack logic.
   * Called by IdleState.shootSpecial() and MidAirState.shootSpecial().
   */
  executeShootSpecial(enemy: ControlledFighter): void {
    const cooldownRemaining = this.shotCooldownTimer - (this.manaRegenBoostTimer > 0
      ? SHOT_COOLDOWN - BOOSTED_SHOT_COOLDOWN : 0);
    if (!this.projectiles || enemy.hp <= 0 ||
        cooldownRemaining > 0 || this.energy < SHOT_COST) return;
    const target = enemy as Fighter;
    this.facing = target.x >= this.x ? 'right' : 'left';
    this.energy -= SHOT_COST;
    this.shotCooldownTimer = SHOT_COOLDOWN;
    this.projectiles.spawn(this, ATTACK_DAMAGE * (this.doubleDamageTimer > 0 ? 2 : 1));
    this.bus.emit({ type: 'PROJECTILE_SPAWNED', ownerId: this.id });
  }

  /** Shared melee/projectile resolution; combat events precede match completion. */
  receiveHit(attackerId: PlayerId, baseDamage: number): void {
    if (this.isDead() || this.invulnerabilityTimer > 0) return;
    const blocking = this.currentState === 'blocking';
    const damage = baseDamage * (blocking ? BLOCK_REDUCTION : 1);
    this.hp = Math.max(0, this.hp - damage);
    this.bus.emit({ type: 'DAMAGE_DEALT', attackerId, damage });
    if (blocking) this.bus.emit({ type: 'BLOCK_EXECUTED', defenderId: this.id });
    if (this.isDead()) this.bus.emit({ type: 'MATCH_ENDED', winnerId: attackerId });
  }

  // --- per-frame update ---

  /**
   * Advances timers, then delegates state transitions to the active state.
   * Called by GameLoop after PhysicsEngine.update().
   */
  update(enemy: ControlledFighter): void {
    if (this.isDead()) return;

    // ── Tick all timers ────────────────────────────────────────────────────
    if (this.shotCooldownTimer > 0) this.shotCooldownTimer--;
    if (++this.energyRegenTimer >= ENERGY_REGEN_INTERVAL) {
      this.energy = Math.min(this.maxEnergy, this.energy + (this.manaRegenBoostTimer > 0 ? 5 : 1));
      this.energyRegenTimer = 0;
    }
    if (this.manaRegenBoostTimer > 0) this.manaRegenBoostTimer--;
    if (this.invulnerabilityTimer > 0) this.invulnerabilityTimer--;
    if (this.doubleDamageTimer > 0) this.doubleDamageTimer--;
    if (this.attackCooldownTimer > 0) this.attackCooldownTimer--;

    // ── Delegate state transitions / per-frame logic to the active state ──
    this.state.update(this, enemy);

    // ── Reset per-frame flag after state.update() has read it ─────────────
    this.movedThisFrame = false;
  }

  // --- round reset ---

  /** Restores the fighter to full health and starting position for a new round. */
  setSpawn(x: number, y: number): void {
    this.startX = x;
    this.startY = y;
  }

  reset(): void {
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
    this.shotCooldownTimer = 0;
    this.energyRegenTimer = 0;
    this.manaRegenBoostTimer = 0;
    this.x  = this.startX;
    this.y  = this.startY;
    this.velocityX = 0;
    this.velocityY = 0;
    this.isGrounded = false;
    this.attackCooldownTimer = 0;
    this.invulnerabilityTimer = 0;
    this.doubleDamageTimer = 0;
    this.attackDurationTimer = 0;
    this.movedThisFrame = false;
    this.attackProgress = 0;
    this.facing = this.id === 1 ? 'right' : 'left';
    this.currentState = 'idle';
    this.state = IdleState.getInstance();
  }

  // --- private helpers ---

  /** Used internally and exposed to FighterContext so states can guard on it. */
  isDead(): boolean {
    return this.hp <= 0;
  }

  /**
   * Returns true when the attacker's hitbox (a rectangle projected in front of
   * the attacker) overlaps the enemy's hurtbox (the enemy's body rectangle).
   *
   * Hitbox: anchored to the attacker's front edge, covers the mid-body area.
   * Hurtbox: the full body AABB of the enemy fighter.
   */
  private hitboxOverlapsHurtbox(enemy: Fighter): boolean {
    // Attacker hitbox
    const hitLeft   = this.facing === 'right'
      ? this.x + this.width / 2
      : this.x - this.width / 2 - HITBOX_WIDTH;
    const hitRight  = hitLeft + HITBOX_WIDTH;
    const hitBottom = this.y - HITBOX_OFFSET_Y;
    const hitTop    = hitBottom - HITBOX_HEIGHT;

    // Enemy hurtbox (full body)
    const hurtLeft   = enemy.x - enemy.width / 2;
    const hurtRight  = enemy.x + enemy.width / 2;
    const hurtBottom = enemy.y;
    const hurtTop    = enemy.y - enemy.height;

    return hitRight > hurtLeft &&
           hitLeft  < hurtRight &&
           hitBottom > hurtTop  &&
           hitTop    < hurtBottom;
  }
}
