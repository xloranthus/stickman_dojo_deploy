import type { ControlledFighter } from '../controller/contracts.ts';

// Forward declaration — Fighter imports this file, so we use an interface
// instead of importing the Fighter class directly to avoid a circular dependency.
// All state methods receive the Fighter instance as a parameter because the
// states are Singletons and must not store per-instance data themselves.
export interface FighterContext {
  // Position / physics
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  isGrounded: boolean;
  readonly width: number;
  readonly height: number;
  readonly id: import('../types.ts').PlayerId;

  // Visual / animation string (read by FighterRenderer)
  currentState: FighterAnimState;
  facing: 'left' | 'right';

  // Timers exposed to states
  attackCooldownTimer: number;
  attackDurationTimer: number;
  attackProgress: number;
  movedThisFrame: boolean;

  // State machine hook
  setState(state: IFighterState): void;

  // Shared combat helpers that states delegate back to Fighter
  executeAttack(enemy: ControlledFighter): void;
  executeShootSpecial(enemy: ControlledFighter): void;
  isDead(): boolean;
}

/**
 * String values used by FighterRenderer to pick the correct sprite.
 * Renamed from the old `FighterState` alias to avoid a name clash with
 * the new IFighterState interface.
 */
export type FighterAnimState = 'idle' | 'walking' | 'jumping' | 'blocking' | 'attacking';

/**
 * State interface — every concrete state must implement all six actions.
 * Receives the owning Fighter (typed as FighterContext) so that the
 * Singleton states remain free of per-instance data.
 */
export interface IFighterState {
  moveLeft(fighter: FighterContext): void;
  moveRight(fighter: FighterContext): void;
  jump(fighter: FighterContext): void;
  /** Called every frame with the current held/released state of the block key. */
  block(fighter: FighterContext, blocking: boolean): void;
  attack(fighter: FighterContext, enemy: ControlledFighter): void;
  shootSpecial(fighter: FighterContext, enemy: ControlledFighter): void;
  /** Per-frame update — handles auto-transitions after PhysicsEngine runs. */
  update(fighter: FighterContext, enemy: ControlledFighter): void;
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared private helpers (module-level, not exported)
// ─────────────────────────────────────────────────────────────────────────────

const MOVE_SPEED      = 4;
const JUMP_VELOCITY   = -15;
const ATTACK_DURATION = 20; // frames — must stay in sync with Fighter.ts

/** Reads .x off any object that has it (ControlledFighter doesn't declare x). */
function enemyX(enemy: ControlledFighter): number | undefined {
  return (enemy as unknown as { x?: number }).x;
}

/** Runs the standard attack wind-down logic shared by IdleState and MidAirState. */
function tickAttackDuration(fighter: FighterContext, landedState: FighterAnimState): void {
  if (fighter.attackDurationTimer > 0) {
    fighter.attackDurationTimer--;
    fighter.attackProgress = 1 - fighter.attackDurationTimer / ATTACK_DURATION;
    if (fighter.attackDurationTimer === 0) {
      fighter.attackProgress = 0;
      fighter.currentState = landedState;
    }
  }
}

/** Updates facing direction toward the enemy. */
function faceEnemy(fighter: FighterContext, enemy: ControlledFighter): void {
  const ex = enemyX(enemy);
  if (typeof ex === 'number') {
    fighter.facing = ex >= fighter.x ? 'right' : 'left';
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// IdleState
// ─────────────────────────────────────────────────────────────────────────────

/**
 * IdleState — the baseline grounded state.
 * Covers both the 'idle' and 'walking' animation sub-states.
 * Transitions out: → MidAirState (jump), → BlockingState (block pressed).
 */
export class IdleState implements IFighterState {
  private static INSTANCE: IdleState | null = null;

  private constructor() {}

  static getInstance(): IdleState {
    if (IdleState.INSTANCE === null) {
      IdleState.INSTANCE = IdleState.createInstance();
    }
    return IdleState.INSTANCE;
  }

  private static createInstance(): IdleState {
    return new IdleState();
  }

  moveLeft(fighter: FighterContext): void {
    fighter.velocityX = -MOVE_SPEED;
    fighter.movedThisFrame = true;
    fighter.currentState = 'walking';
  }

  moveRight(fighter: FighterContext): void {
    fighter.velocityX = MOVE_SPEED;
    fighter.movedThisFrame = true;
    fighter.currentState = 'walking';
  }

  jump(fighter: FighterContext): void {
    fighter.velocityY = JUMP_VELOCITY;
    fighter.isGrounded = false;
    fighter.currentState = 'jumping';
    fighter.setState(MidAirState.getInstance());
  }

  block(fighter: FighterContext, blocking: boolean): void {
    if (blocking) {
      fighter.velocityX = 0;
      fighter.currentState = 'blocking';
      fighter.setState(BlockingState.getInstance());
    }
    // blocking === false while in IdleState → already unblocked, nothing to do.
  }

  attack(fighter: FighterContext, enemy: ControlledFighter): void {
    fighter.executeAttack(enemy);
  }

  shootSpecial(fighter: FighterContext, enemy: ControlledFighter): void {
    fighter.executeShootSpecial(enemy);
  }

  update(fighter: FighterContext, enemy: ControlledFighter): void {
    // Auto-stop: walking → idle when no move key was held this frame.
    if (fighter.currentState === 'walking' && !fighter.movedThisFrame) {
      fighter.currentState = 'idle';
    }
    tickAttackDuration(fighter, 'idle');
    faceEnemy(fighter, enemy);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MidAirState
// ─────────────────────────────────────────────────────────────────────────────

/**
 * MidAirState — active while the fighter is airborne.
 * The fighter can move horizontally and attack but cannot block or jump again.
 * Transitions out: → IdleState (lands — PhysicsEngine sets isGrounded = true).
 */
export class MidAirState implements IFighterState {
  private static INSTANCE: MidAirState | null = null;

  private constructor() {}

  static getInstance(): MidAirState {
    if (MidAirState.INSTANCE === null) {
      MidAirState.INSTANCE = MidAirState.createInstance();
    }
    return MidAirState.INSTANCE;
  }

  private static createInstance(): MidAirState {
    return new MidAirState();
  }

  moveLeft(fighter: FighterContext): void {
    fighter.velocityX = -MOVE_SPEED;
    fighter.movedThisFrame = true;
    // Do NOT switch currentState to 'walking' — keep 'jumping' for the renderer.
  }

  moveRight(fighter: FighterContext): void {
    fighter.velocityX = MOVE_SPEED;
    fighter.movedThisFrame = true;
  }

  /** Cannot double-jump. */
  jump(_fighter: FighterContext): void { /* no-op */ }

  /** Cannot block while airborne. */
  block(_fighter: FighterContext, _blocking: boolean): void { /* no-op */ }

  attack(fighter: FighterContext, enemy: ControlledFighter): void {
    fighter.executeAttack(enemy);
  }

  shootSpecial(fighter: FighterContext, enemy: ControlledFighter): void {
    fighter.executeShootSpecial(enemy);
  }

  update(fighter: FighterContext, enemy: ControlledFighter): void {
    // Attack wind-down — after finishing, revert to 'jumping' if still airborne.
    tickAttackDuration(fighter, 'jumping');

    // Landing detection — PhysicsEngine sets isGrounded = true when the
    // fighter touches a platform or the floor safety net.
    if (fighter.isGrounded) {
      fighter.currentState = 'idle';
      fighter.setState(IdleState.getInstance());
      faceEnemy(fighter, enemy);
      return;
    }

    // Keep the jumping animation while airborne (unless mid-attack animation).
    if (fighter.currentState !== 'attacking') {
      fighter.currentState = 'jumping';
    }

    faceEnemy(fighter, enemy);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// BlockingState
// ─────────────────────────────────────────────────────────────────────────────

/**
 * BlockingState — active while the block key is held.
 * The fighter cannot move, jump, or attack while blocking.
 * Transitions out: → IdleState  (block released + grounded),
 *                  → MidAirState (block released + airborne, e.g. pushed off ledge).
 */
export class BlockingState implements IFighterState {
  private static INSTANCE: BlockingState | null = null;

  private constructor() {}

  static getInstance(): BlockingState {
    if (BlockingState.INSTANCE === null) {
      BlockingState.INSTANCE = BlockingState.createInstance();
    }
    return BlockingState.INSTANCE;
  }

  private static createInstance(): BlockingState {
    return new BlockingState();
  }

  /** Cannot move while blocking. */
  moveLeft(_fighter: FighterContext): void  { /* no-op */ }
  moveRight(_fighter: FighterContext): void { /* no-op */ }

  /** Cannot jump while blocking. */
  jump(_fighter: FighterContext): void { /* no-op */ }

  block(fighter: FighterContext, blocking: boolean): void {
    if (!blocking) {
      // Unblock — return to the correct state based on whether we are grounded.
      if (fighter.isGrounded) {
        fighter.currentState = 'idle';
        fighter.setState(IdleState.getInstance());
      } else {
        fighter.currentState = 'jumping';
        fighter.setState(MidAirState.getInstance());
      }
    }
    // blocking === true while already in BlockingState → nothing to do.
  }

  /** Cannot attack while blocking. */
  attack(_fighter: FighterContext, _enemy: ControlledFighter): void      { /* no-op */ }
  shootSpecial(_fighter: FighterContext, _enemy: ControlledFighter): void { /* no-op */ }

  update(fighter: FighterContext, enemy: ControlledFighter): void {
    // Edge case: the fighter was pushed off a ledge while blocking.
    if (!fighter.isGrounded) {
      fighter.currentState = 'jumping';
      fighter.setState(MidAirState.getInstance());
      faceEnemy(fighter, enemy);
      return;
    }
    // Always face the enemy even while blocking.
    faceEnemy(fighter, enemy);
  }
}
