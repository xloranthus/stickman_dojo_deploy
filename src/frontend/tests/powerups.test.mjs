import assert from 'node:assert/strict';
import test from 'node:test';
import { Fighter } from '../src/model/Fighter.ts';
import { PowerUpManager } from '../src/model/PowerUpManager.ts';
import { EventBus } from '../src/eventBus.ts';

function fighters() {
  const bus = new EventBus();
  const p1 = new Fighter({ id: 1, name: 'P1', color: 'green', startX: 100, startY: 300, eventBus: bus });
  const p2 = new Fighter({ id: 2, name: 'P2', color: 'red', startX: 150, startY: 300, eventBus: bus });
  return { p1, p2, bus };
}

test('large health drop has a larger radius and heals 40 once without exceeding max HP', () => {
  const { p1, p2 } = fighters();
  const manager = new PowerUpManager(800, 450, () => 0.9);
  for (let i = 0; i < 570; i++) manager.update([], []);
  assert.equal(manager.getAll()[0].kind, 'largeHeal');
  assert.equal(manager.getAll()[0].radius, 20);
  p1.x = manager.getAll()[0].x;
  p1.y = 100;
  p1.hp = 30;
  for (let i = 0; i < 80; i++) manager.update([p1], []);
  assert.equal(p1.hp, 70);
  assert.equal(manager.getAll().length, 0);
  p1.applyPowerUp('largeHeal');
  assert.equal(p1.hp, 100);
  p1.applyPowerUp('largeHeal');
  assert.equal(p1.hp, 100);
  p2.hp = 0;
  p2.applyPowerUp('largeHeal');
  assert.equal(p2.hp, 0);
});

test('mana drop grants five seconds of faster regen, then normal regen resumes', () => {
  const { p1, p2 } = fighters();
  const manager = new PowerUpManager(800, 450, () => 0.6);
  p1.x = 24 + 0.6 * (800 - 48);
  p1.y = 100;
  p1.energy = 0;
  for (let i = 0; i < 510; i++) manager.update([p1], []);
  assert.equal(manager.getAll().length, 0);
  assert.equal(p1.manaRegenSeconds, 5);
  assert.equal(p1.energy, 0, 'pickup boosts regeneration instead of instantly filling mana');
  for (let i = 0; i < 299; i++) p1.update(p2);
  assert.ok(p1.manaRegenSeconds > 0);
  p1.update(p2);
  assert.equal(p1.energy, 50);
  assert.equal(p1.manaRegenSeconds, 0);
  for (let i = 0; i < 60; i++) p1.update(p2);
  assert.equal(p1.energy, 52);
});

test('mana boost refreshes without stacking, respects max mana and resets each round', () => {
  const { p1, p2 } = fighters();
  p1.energy = 20;
  p1.applyPowerUp('manaRegen');
  for (let i = 0; i < 60; i++) p1.update(p2);
  assert.equal(p1.energy, 30);
  p1.applyPowerUp('manaRegen');
  p1.applyPowerUp('manaRegen');
  p1.applyPowerUp('invulnerability');
  p1.applyPowerUp('doubleDamage');
  assert.equal(p1.manaRegenSeconds, 5);
  for (let i = 0; i < 60; i++) p1.update(p2);
  assert.equal(p1.energy, 40);
  assert.equal(p1.invulnerabilitySeconds, 4);
  assert.equal(p1.doubleDamageSeconds, 4);
  p1.energy = 99;
  for (let i = 0; i < 30; i++) p1.update(p2);
  assert.equal(p1.energy, 100);
  p1.reset();
  assert.equal(p1.manaRegenSeconds, 0);
  p1.energy = 0;
  for (let i = 0; i < 60; i++) p1.update(p2);
  assert.equal(p1.energy, 2);
  p2.hp = 0;
  p2.applyPowerUp('manaRegen');
  assert.equal(p2.manaRegenSeconds, 0);
});

test('shield prevents damage and combat events, expires after 300 steps', () => {
  const { p1, p2, bus } = fighters();
  const events = [];
  for (const type of ['DAMAGE_DEALT', 'BLOCK_EXECUTED', 'MATCH_ENDED']) {
    bus.subscribe(type, e => events.push(e));
  }
  p2.applyPowerUp('invulnerability');
  p2.setBlocking(true);
  p1.attack(p2);
  assert.equal(p2.hp, 100);
  assert.deepEqual(events, []);
  for (let i = 0; i < 299; i++) p2.update(p1);
  assert.ok(p2.invulnerabilitySeconds > 0);
  p2.update(p1);
  assert.equal(p2.invulnerabilitySeconds, 0);
  p1.reset();
  p1.attack(p2);
  assert.equal(p2.hp, 97);
});

test('double damage respects blocking, refreshes without stacking, and expires', () => {
  const { p1, p2, bus } = fighters();
  const damage = [];
  bus.subscribe('DAMAGE_DEALT', e => damage.push(e.damage));
  p1.applyPowerUp('doubleDamage');
  p1.applyPowerUp('doubleDamage');
  p1.attack(p2);
  assert.equal(p2.hp, 80);
  for (let i = 0; i < 30; i++) p1.update(p2);
  p2.setBlocking(true);
  p1.attack(p2);
  assert.equal(p2.hp, 74);
  assert.deepEqual(damage, [20, 6]);
  for (let i = 0; i < 270; i++) p1.update(p2);
  p1.attack(p2);
  assert.equal(p2.hp, 71);
  p1.applyPowerUp('invulnerability');
  p1.applyPowerUp('doubleDamage');
  p1.reset();
  assert.equal(p1.invulnerabilitySeconds, 0);
  assert.equal(p1.doubleDamageSeconds, 0);
});

test('all random drop types fall, land on the highest crossed platform, and reset', () => {
  for (const [randomValue, kind] of [[0, 'invulnerability'], [0.249, 'invulnerability'],
    [0.25, 'doubleDamage'], [0.499, 'doubleDamage'], [0.5, 'manaRegen'],
    [0.699, 'manaRegen'], [0.7, 'heal'], [0.899, 'heal'],
    [0.9, 'largeHeal'], [0.999, 'largeHeal']]) {
    const manager = new PowerUpManager(800, 450, () => randomValue);
    const delay = 300 + Math.floor(randomValue * 301);
    for (let i = 0; i < delay - 1; i++) manager.update([], []);
    assert.equal(manager.getAll().length, 0);
    manager.update([], []);
    assert.equal(manager.getAll()[0].kind, kind);
    assert.ok(manager.getAll()[0].y < 0);
    const platforms = [
      { x: 0, y: 103, width: 800, height: 10 },
      { x: 0, y: 100, width: 800, height: 2 },
    ];
    for (let i = 0; i < 100; i++) manager.update([], platforms);
    assert.equal(manager.getAll()[0].y, 100 - manager.getAll()[0].radius);
    manager.reset();
    assert.equal(manager.getAll().length, 0);
    manager.update([], platforms);
    assert.equal(manager.getAll().length, 0);
  }
});

test('heal pickup restores 20 HP once, caps at max HP and does not revive', () => {
  const { p1, p2 } = fighters();
  const manager = new PowerUpManager(800, 450, () => 0.8);
  p1.x = 24 + 0.8 * (800 - 48);
  p1.y = 100;
  p1.hp = 40;
  p1.applyPowerUp('invulnerability');
  p1.applyPowerUp('doubleDamage');
  for (let i = 0; i < 570; i++) manager.update([p1], []);
  assert.equal(p1.hp, 60);
  assert.equal(manager.getAll().length, 0);
  assert.equal(p1.invulnerabilitySeconds, 5);
  assert.equal(p1.doubleDamageSeconds, 5);
  p1.hp = 90;
  p1.applyPowerUp('heal');
  assert.equal(p1.hp, 100);
  p1.applyPowerUp('heal');
  assert.equal(p1.hp, 100);
  p2.hp = 0;
  p2.applyPowerUp('heal');
  assert.equal(p2.hp, 0);
});

test('a pickup affects one living fighter once; independent effects coexist', () => {
  const { p1, p2, bus } = fighters();
  const manager = new PowerUpManager(800, 450, () => 0);
  p1.x = p2.x = 24;
  p1.y = p2.y = 100;
  p1.hp = 0;
  p2.applyPowerUp('doubleDamage');
  const collected = [];
  bus.subscribe('PICKUP_COLLECTED', e => collected.push(e.playerId));
  for (let i = 0; i < 340; i++) manager.update([p1, p2], []);
  assert.equal(manager.getAll().length, 0);
  assert.equal(p1.invulnerabilitySeconds, 0);
  assert.equal(p2.invulnerabilitySeconds, 5);
  assert.equal(p2.doubleDamageSeconds, 5);
  assert.deepEqual(collected, [2], 'only the living collector is counted, once');
});

test('uncollected drops expire and active drops are bounded', () => {
  const manager = new PowerUpManager(800, 450, () => 0);
  const platforms = [{ x: 0, y: 420, width: 800, height: 30 }];
  for (let i = 0; i < 300; i++) manager.update([], platforms);
  const first = manager.getAll()[0];
  for (let i = 0; i < 1200; i++) {
    manager.update([], platforms);
    assert.ok(manager.getAll().length <= 3);
  }
  assert.ok(!manager.getAll().includes(first));
});
