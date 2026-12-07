import assert from 'node:assert/strict';
import test from 'node:test';
import { Fighter } from '../src/model/Fighter.ts';
import { ProjectileManager } from '../src/model/ProjectileManager.ts';
import { PlayerController } from '../src/controller/PlayerController.ts';
import { InputManager, PLAYER_ONE_BINDINGS } from '../src/controller/InputManager.ts';
import { HUDRenderer } from '../src/view/HUDRenderer.ts';
import { EventBus } from '../src/eventBus.ts';

function setup() {
  const bus = new EventBus();
  const projectiles = new ProjectileManager(800);
  const p1 = new Fighter({ id: 1, name: 'P1', color: 'green', startX: 100, startY: 300, eventBus: bus, projectiles });
  const p2 = new Fighter({ id: 2, name: 'P2', color: 'red', startX: 300, startY: 300, eventBus: bus, projectiles });
  const advance = (frames, platforms = []) => {
    for (let i = 0; i < frames; i++) {
      p1.update(p2); p2.update(p1);
      projectiles.update([p1, p2], platforms);
    }
  };
  return { p1, p2, bus, projectiles, advance };
}

test('mana pickup reduces the current and subsequent firing cooldown to 18 frames', () => {
  const { p1, p2, projectiles, advance } = setup();
  p2.y = 100;
  p1.shootSpecial(p2);
  advance(17);
  p1.applyPowerUp('manaRegen');
  p1.shootSpecial(p2);
  assert.equal(projectiles.getAll().length, 1);
  advance(1);
  p1.shootSpecial(p2);
  assert.equal(projectiles.getAll().length, 2);
  assert.equal(p1.energy, 50, 'boost does not reduce mana cost');
  advance(17);
  p1.shootSpecial(p2);
  assert.equal(projectiles.getAll().length, 2);
  advance(1);
  p1.shootSpecial(p2);
  assert.equal(projectiles.getAll().length, 3);
});

test('expiry restores the 45-frame cooldown even for a shot fired during the boost', () => {
  const { p1, p2, projectiles, advance } = setup();
  p2.y = 100;
  p1.applyPowerUp('manaRegen');
  advance(299);
  p1.shootSpecial(p2);
  advance(18);
  assert.equal(p1.manaRegenSeconds, 0);
  p1.shootSpecial(p2);
  assert.equal(projectiles.getAll().length, 1);
  advance(26);
  p1.shootSpecial(p2);
  assert.equal(projectiles.getAll().length, 1);
  advance(1);
  p1.shootSpecial(p2);
  assert.equal(projectiles.getAll().length, 2);
});

test('ranged hit travels before dealing 10 damage, emits shot and hit once', () => {
  const { p1, p2, projectiles, bus, advance } = setup();
  const events = [];
  bus.subscribe('PROJECTILE_SPAWNED', e => events.push(e.type));
  bus.subscribe('DAMAGE_DEALT', e => events.push(e.damage));
  p1.shootSpecial(p2);
  assert.equal(p1.energy, 75);
  assert.equal(p2.hp, 100);
  advance(40);
  assert.equal(p2.hp, 90);
  assert.deepEqual(events, ['PROJECTILE_SPAWNED', 10]);
  assert.equal(projectiles.getAll().length, 0);
});

test('cooldown stops rapid presses; mana runs out and regenerates slowly with a cap', () => {
  const { p1, p2, projectiles, advance } = setup();
  p2.y = 100; // Keep shots from hitting while checking resource limits.
  p1.shootSpecial(p2);
  for (let i = 0; i < 10; i++) p1.shootSpecial(p2);
  assert.equal(projectiles.getAll().length, 1);
  advance(44);
  p1.shootSpecial(p2);
  assert.equal(p1.energy, 76);
  advance(1);
  p1.shootSpecial(p2);
  assert.equal(p1.energy, 51);
  advance(45); p1.shootSpecial(p2);
  advance(45); p1.shootSpecial(p2);
  assert.equal(p1.energy, 4);
  advance(45);
  const count = projectiles.getAll().length;
  p1.shootSpecial(p2);
  assert.equal(p1.energy, 6);
  assert.equal(projectiles.getAll().length, count);
  advance(600);
  assert.equal(p1.energy, 26, '10 seconds restores 20 mana');
  advance(3000);
  assert.equal(p1.energy, 100);
});

test('ranged blocks and powerups use the same damage rules as melee', () => {
  for (const [boost, shield, blocking, expectedHp] of [
    [false, false, true, 97], [true, false, false, 80],
    [true, false, true, 94], [true, true, true, 100],
  ]) {
    const { p1, p2, bus, advance } = setup();
    const events = [];
    bus.subscribe('DAMAGE_DEALT', e => events.push(e.type));
    bus.subscribe('BLOCK_EXECUTED', e => events.push(e.type));
    if (boost) p1.applyPowerUp('doubleDamage');
    if (shield) p2.applyPowerUp('invulnerability');
    p2.setBlocking(blocking);
    p1.shootSpecial(p2);
    advance(40);
    assert.equal(p2.hp, expectedHp);
    assert.equal(events.length, shield ? 0 : blocking ? 2 : 1);
  }
});

test('damage boost is captured at firing, shield and block are checked at impact', () => {
  const { p1, p2, advance } = setup();
  p1.applyPowerUp('doubleDamage');
  for (let i = 0; i < 299; i++) p1.update(p2);
  p1.shootSpecial(p2);
  p2.setBlocking(true);
  advance(40);
  assert.equal(p1.doubleDamageSeconds, 0);
  assert.equal(p2.hp, 94);
});

test('shots work leftwards and do not damage their owner', () => {
  const { p1, p2, advance } = setup();
  p2.shootSpecial(p1);
  advance(40);
  assert.equal(p1.hp, 90);
  assert.equal(p2.hp, 100);
});

test('thin platforms absorb shots before a fighter; missed shots leave the arena', () => {
  const { p1, p2, projectiles, advance } = setup();
  p1.shootSpecial(p2);
  advance(40, [{ x: 201, y: 200, width: 1, height: 100 }]);
  assert.equal(p2.hp, 100);
  assert.equal(projectiles.getAll().length, 0);
  advance(5);
  p2.y = 100;
  p1.shootSpecial(p2);
  advance(110);
  assert.equal(p2.hp, 100);
  assert.equal(projectiles.getAll().length, 0);
});

test('lethal projectile emits stats before round end and stops remaining shots', () => {
  const { p1, p2, projectiles, bus, advance } = setup();
  p2.hp = 5;
  const events = [];
  bus.subscribe('DAMAGE_DEALT', () => events.push('damage'));
  bus.subscribe('MATCH_ENDED', e => {
    events.push(e.winnerId);
    assert.equal(p2.hp, 0);
  });
  p1.shootSpecial(p2);
  advance(21); // shot reaches x=268, just short of the target
  p2.shootSpecial(p1);
  projectiles.update([p1, p2], []);
  projectiles.update([p1, p2], []);
  assert.deepEqual(events, ['damage', 1]);
  assert.equal(p1.hp, 100);
});

test('reset restores mana and shot cooldown and clears all projectiles', () => {
  const { p1, p2, projectiles } = setup();
  p1.shootSpecial(p2);
  p1.reset(); p2.reset(); projectiles.clear();
  assert.equal(p1.energy, 100);
  assert.equal(projectiles.getAll().length, 0);
  p1.shootSpecial(p2);
  assert.equal(p1.energy, 75);
  assert.equal(projectiles.getAll().length, 1);
});

test('special input fires once per press and consumes blocked presses', () => {
  const { p1, p2, projectiles, advance } = setup();
  const input = new InputManager();
  const controller = new PlayerController(p1, input, PLAYER_ONE_BINDINGS);
  const press = key => input.onKeyDown({ key, repeat: false, preventDefault() {} });
  press('g'); controller.processInput(p2);
  advance(60);
  controller.processInput(p2);
  assert.equal(p1.energy, 77, 'holding G must not fire repeatedly');
  input.onKeyUp({ key: 'g' });
  press('s'); press('g'); controller.processInput(p2);
  input.onKeyUp({ key: 's' }); controller.processInput(p2);
  assert.equal(p1.energy, 77, 'blocked shot is not queued');
  input.onKeyUp({ key: 'g' }); press('g'); controller.processInput(p2);
  assert.equal(projectiles.getAll().length, 1);
  assert.equal(p1.energy, 52);
});

test('dead or blocking fighters cannot shoot and HUD shows real mana', () => {
  const { p1, p2, projectiles } = setup();
  p1.setBlocking(true); p1.shootSpecial(p2);
  assert.equal(p1.energy, 100);
  p1.setBlocking(false); p1.hp = 0; p1.shootSpecial(p2);
  assert.equal(projectiles.getAll().length, 0);
  p1.reset(); p1.shootSpecial(p2);
  const elements = new Map();
  const hud = new HUDRenderer({ querySelector(selector) {
    const element = { style: {}, attributes: {}, setAttribute(k, v) { this.attributes[k] = v; } };
    elements.set(selector, element);
    return element;
  } });
  hud.updateEnergy(p1);
  const bar = elements.get('[data-player="1"][data-hud="energy-bar"]');
  assert.equal(bar.style.width, '75%');
  assert.equal(bar.attributes['aria-valuenow'], '75');
  assert.equal(elements.get('[data-player="1"][data-hud="energy-value"]').textContent, '75 / 100');
  const stats = { p1DamageDealt: 0, p1Hits: 0, p1Blocks: 0,
    p2DamageDealt: 0, p2Hits: 0, p2Blocks: 0, p1Pickups: 3, p2Pickups: 1 };
  hud.updateStats(stats);
  assert.equal(elements.get('[data-player="1"][data-stat="pickups"]').textContent, '3');
  assert.equal(elements.get('[data-player="2"][data-stat="pickups"]').textContent, '1');
  stats.p1Pickups = stats.p2Pickups = 0;
  hud.updateStats(stats);
  assert.equal(elements.get('[data-player="1"][data-stat="pickups"]').textContent, '0');
  assert.equal(elements.get('[data-player="2"][data-stat="pickups"]').textContent, '0');
});
