import { Arena } from './model/Arena.ts';
import { Fighter } from './model/Fighter.ts';
import { ProjectileManager } from './model/ProjectileManager.ts';
import { ProjectileRenderer } from './view/ProjectileRenderer.ts';
import { PowerUpManager } from './model/PowerUpManager.ts';
import { PowerUpRenderer } from './view/PowerUpRenderer.ts';
import { PhysicsEngine } from './model/PhysicsEngine.ts';
import { ArenaRenderer } from './view/ArenaRenderer.ts';
import { FighterRenderer } from './view/FighterRenderer.ts';
import { HUDRenderer } from './view/HUDRenderer.ts';
import { InputManager, DEFAULT_KEY_BINDINGS_P1, DEFAULT_KEY_BINDINGS_P2 } from './controller/InputManager.ts';
import { Router } from './view/Router.ts';
import { SettingsPage } from './view/SettingsPage.ts';
import { LeaderboardPage } from './view/LeaderboardPage.ts';
import { PlayerController } from './controller/PlayerController.ts';
import { MatchController } from './controller/MatchController.ts';
import { GameLoop } from './controller/GameLoop.ts';
import { EventBus } from './eventBus.ts';
import type { MatchStats } from './controller/contracts.ts';
import type { ControlledFighter } from './controller/contracts.ts';
import { ApiClient } from './controller/BackendApiClient.ts';
import { PlayerSetupScreen, type PlayerNames } from './view/PlayerSetupScreen.ts';
import { MapSelectScreen } from './view/MapSelectScreen.ts';
import type { GameMapData } from './controller/BackendApiClient.ts';

// ── Canvas ──────────────────────────────────────────────────────────────────
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

// ── Arena (layout + spawn points) ───────────────────────────────────────────
const arena = new Arena({ canvasWidth: canvas.width, canvasHeight: canvas.height });
const defaultPlatforms = arena.platforms;
const projectiles = new ProjectileManager(arena.canvasWidth);
const projectileRenderer = new ProjectileRenderer();

// ── Fighters ─────────────────────────────────────────────────────────────────
const p1 = new Fighter({
  id: 1, name: 'P1', color: '#4caf50',
  projectiles,
  startX: arena.p1StartX, startY: arena.groundY,
});
const p2 = new Fighter({
  id: 2, name: 'P2', color: '#f44336',
  projectiles,
  startX: arena.p2StartX, startY: arena.groundY,
});

// ── Physics ───────────────────────────────────────────────────────────────────
const physics = new PhysicsEngine(arena.canvasWidth, arena.canvasHeight);
const powerUps = new PowerUpManager(arena.canvasWidth, arena.canvasHeight);
const powerUpRenderer = new PowerUpRenderer();

// ── Renderers ─────────────────────────────────────────────────────────────────
let mapTheme: GameMapData['theme'] | undefined;
const arenaRenderer   = ArenaRenderer.instance;
const fighterRenderer = FighterRenderer.instance;
const hud             = new HUDRenderer(document);

// ── Input ─────────────────────────────────────────────────────────────────────
const input = new InputManager(window);

const backendApiClient = new ApiClient();
void backendApiClient.health(); // felébreszti a Render backendet

// ── Stats tracker ─────────────────────────────────────────────────────────────
const bus = EventBus.getInstance();

const stats: MatchStats = (() => {
  let p1DamageDealt = 0, p1Hits = 0, p1Blocks = 0;
  let p2DamageDealt = 0, p2Hits = 0, p2Blocks = 0;
  let p1Pickups = 0, p2Pickups = 0;

  bus.subscribe('DAMAGE_DEALT', e => {
    if (e.attackerId === 1) { p1DamageDealt += e.damage; p1Hits++; }
    else                    { p2DamageDealt += e.damage; p2Hits++; }
  });
  bus.subscribe('BLOCK_EXECUTED', e => {
    if (e.defenderId === 1) p1Blocks++;
    else                    p2Blocks++;
  });
  bus.subscribe('PICKUP_COLLECTED', e => {
    if (e.playerId === 1) p1Pickups++;
    else p2Pickups++;
  });

  return {
    get p1DamageDealt() { return p1DamageDealt; },
    get p1Hits()        { return p1Hits; },
    get p1Blocks()      { return p1Blocks; },
    get p2DamageDealt() { return p2DamageDealt; },
    get p2Hits()        { return p2Hits; },
    get p2Blocks()      { return p2Blocks; },
    get p1Pickups()     { return p1Pickups; },
    get p2Pickups()     { return p2Pickups; },
    reset() {
      p1DamageDealt = p1Hits = p1Blocks = 0;
      p2DamageDealt = p2Hits = p2Blocks = 0;
      p1Pickups = p2Pickups = 0;
    },
  };
})();

// ── Player controllers ────────────────────────────────────────────────────────
const pc1 = new PlayerController(p1, input, DEFAULT_KEY_BINDINGS_P1);
const pc2 = new PlayerController(p2, input, DEFAULT_KEY_BINDINGS_P2);

// ── Overlay helper ────────────────────────────────────────────────────────────
const overlay      = document.getElementById('overlay')!;
const overlayTitle = document.getElementById('overlay-title')!;
const overlaySub   = document.getElementById('overlay-sub')!;

function showOverlay(title: string, sub: string): void {
  overlayTitle.textContent = title;
  overlaySub.textContent   = sub;
  overlay.classList.remove('hidden');
}
function hideOverlay(): void {
  overlay.classList.add('hidden');
}

// ── Match controller ─────────────────────────────────────────────────────────
const match = new MatchController({
  fighters:    [p1, p2],
  stats,
  input,
  resetWorld:  () => { arena.reset(); powerUps.reset(); projectiles.clear(); },
  hud,
  eventBus:    bus,
  api:         backendApiClient,
});

// ── Game loop ─────────────────────────────────────────────────────────────────
const loop = new GameLoop({
  controllers:       [pc1, pc2],
  input,
  matchController:   match,
  stats,

  updatePowerUps: () => powerUps.update([p1, p2], arena.platforms),
  drawPowerUps: () => powerUpRenderer.draw(powerUps.getAll(), ctx),

  updatePhysics: (fighter: ControlledFighter) =>
    physics.update(fighter, arena.platforms),

  updateProjectiles: () => projectiles.update([p1, p2], arena.platforms),

  drawArena: () =>
    arenaRenderer.draw(ctx, arena.platforms, mapTheme, backendApiClient.mapId),

  drawProjectiles: () => projectileRenderer.draw(projectiles.getAll(), ctx),

  drawFighter: (fighter: ControlledFighter) =>
    fighterRenderer.draw(fighter, ctx),

  updateHUD: (fighters: readonly ControlledFighter[], elapsed: number, s: MatchStats) => {
    for (const f of fighters) { hud.updateHP(f); hud.updateEnergy(f); }
    hud.updateTimer(elapsed);
    hud.updateStats(s);

    if (match.isMatchOver) {
      const result = match.lastMatchPayload;
      const winnerName = result?.winner ?? 'Draw';
      showOverlay(winnerName === 'draw' ? 'DRAW!' : `${winnerName} wins!`, 'Press SPACE for next round');
    }
  },
});


// The GameLoop itself consumes SPACE to start the next round while running.
// Before the very first round we poll for SPACE here.
function waitForStart(): void {
  if (input.consume(' ')) {
    hideOverlay();
    match.startNewRound();
    loop.start();
    fightActions.classList.remove('hidden');
    return;
  }
  requestAnimationFrame(waitForStart);
}

// ── Boot: show start overlay, wait for SPACE to begin ────────────────────────
// A Fighter neve a modellben readonly; a meccs előtt egyszer, itt állítjuk be a választott nevet.
function applyPlayerNames(names: PlayerNames): void {
  (p1 as { name: string }).name = names.p1;
  (p2 as { name: string }).name = names.p2;
  match.saveEnabled = names.verified; // vendég meccs nem megy a statisztikába
  const label1 = document.querySelector('.player-hud.p1 .player-name');
  const label2 = document.querySelector('.player-hud.p2 .player-name');
  if (label1) label1.textContent = names.p1;
  if (label2) label2.textContent = names.p2;
}

// A kiválasztott pálya elrendezése; null vagy hibás pálya esetén marad a beépített Dojo-elrendezés.
function applyMap(map: GameMapData | null): void {
  backendApiClient.mapId = 'dojo';
  arena.useLayout(defaultPlatforms);
  mapTheme = undefined;
  p1.setSpawn(arena.p1StartX, arena.groundY);
  p2.setSpawn(arena.p2StartX, arena.groundY);
  if (!map) return;
  try {
    arena.useLayout(map.platforms);
    p1.setSpawn(map.spawn.p1.x, map.spawn.p1.y);
    p2.setSpawn(map.spawn.p2.x, map.spawn.p2.y);
    mapTheme = map.theme;
    backendApiClient.mapId = map.id;
  } catch (error) {
    console.warn(`A(z) ${map.id} pálya nem tölthető be, marad az alap pálya.`, error);
  }
}

/**
 * startGame – called when the user clicks "Start Game" in the main menu.
 * Shows the player setup screen, map selection, then begins the first round.
 */
async function startGame(): Promise<void> {
  showOverlay('STICKMAN DOJO', 'Loading...');
  await FighterRenderer.instance.preload();
  hideOverlay();
  applyPlayerNames(await new PlayerSetupScreen(document, backendApiClient).show());
  applyMap(await new MapSelectScreen(document, backendApiClient).show());
  showOverlay('STICKMAN DOJO', 'Press SPACE to start');
  requestAnimationFrame(waitForStart);
}

// ── Routing & menu wiring ─────────────────────────────────────────────────────
const router = new Router();
const gameMenuButton = document.getElementById('btn-game-menu')!;
const fightActions = document.getElementById('fight-actions')!;
const pauseButton = document.getElementById('btn-pause') as HTMLButtonElement;
function updatePauseButton(): void {
  const label = match.isPaused ? 'Folytatás' : 'Szünet';
  pauseButton.textContent = match.isPaused ? '▶︎' : '⏸︎';
  pauseButton.setAttribute('aria-label', label);
  pauseButton.title = label;
}

bus.subscribe('ROUND_STARTED', () => {
  hideOverlay();
  pauseButton.disabled = false;
  updatePauseButton();
});
bus.subscribe('MATCH_ENDED', () => { pauseButton.disabled = true; });
pauseButton.addEventListener('click', event => {
  if (match.isPlaying) {
    match.pause();
    loop.stop();
    hud.updateTimer(match.getElapsedSeconds());
    updatePauseButton();
    showOverlay('SZÜNET', '');
  } else if (match.isPaused) {
    input.clear();
    match.resume();
    hideOverlay();
    updatePauseButton();
    loop.start();
    if (event.detail > 0) pauseButton.blur();
  }
});
fightActions.addEventListener('keydown', event => {
  if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
});
gameMenuButton.addEventListener('click', () => {
  loop.stop();
  match.leaveMatch();
  hideOverlay();
  fightActions.classList.add('hidden');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  stats.reset();
  hud.updateStats(stats);
  hud.updateTimer(0);
  for (const fighter of [p1, p2]) {
    fighter.reset();
    hud.updateHP(fighter);
    hud.updateEnergy(fighter);
  }
  router.navigateToMainMenu();
  document.getElementById('btn-start-game')!.focus();
});

// Settings page – collect the 12 input elements from the DOM table
const p1Inputs = Array.from(
  document.querySelectorAll<HTMLInputElement>('#settings-table .p1-key'),
);
const p2Inputs = Array.from(
  document.querySelectorAll<HTMLInputElement>('#settings-table .p2-key'),
);
const settingsPage = new SettingsPage(pc1, pc2, p1Inputs, p2Inputs);

// Leaderboard page
const leaderboardTbody = document.querySelector<HTMLTableSectionElement>('#leaderboard-table tbody')!;
const leaderboardPage = new LeaderboardPage(leaderboardTbody, backendApiClient);

// Main menu buttons
document.getElementById('btn-start-game')!.addEventListener('click', () => {
  router.navigateToGame();
  void startGame();
});
document.getElementById('btn-settings')!.addEventListener('click', () => {
  settingsPage.fillInputs();
  router.navigateToSettings();
});
document.getElementById('btn-leaderboard')!.addEventListener('click', () => {
  void leaderboardPage.load();
  router.navigateToLeaderboard();
});

// Settings page buttons
document.getElementById('btn-settings-back')!.addEventListener('click', () => {
  router.navigateToMainMenu();
});
document.getElementById('btn-settings-restore')!.addEventListener('click', () => {
  settingsPage.restoreDefaults();
});
document.getElementById('btn-settings-save')!.addEventListener('click', () => {
  if (settingsPage.saveSettings()) {
    router.navigateToMainMenu();
  }
});

// Leaderboard page buttons
document.getElementById('btn-leaderboard-back')!.addEventListener('click', () => {
  router.navigateToMainMenu();
});

// ── Start at main menu on page load ──────────────────────────────────────────
router.navigateToMainMenu();
