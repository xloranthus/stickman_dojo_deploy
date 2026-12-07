import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/eventBus.ts';
import { SoundEffect } from '../src/controller/SoundEffect.ts';
import { SoundEffects } from '../src/controller/SoundEffects.ts';
import { MatchController } from '../src/controller/MatchController.ts';
import { Fighter } from '../src/model/Fighter.ts';

test('a real blocked hit deals 30% damage and triggers hit and block audio', () => {
  const bus = new EventBus();
  const played = [];
  const listener = new SoundEffect(bus, {
    ensureContext() {}, playHit() { played.push('hit'); },
    playBlock() { played.push('block'); }, playShoot() {},
    playVictory() {}, playRoundStartSound() {},
  });
  try {
    const attacker = new Fighter({ id: 1, name: 'P1', color: 'blue', startX: 100, startY: 300, eventBus: bus });
    const defender = new Fighter({ id: 2, name: 'P2', color: 'red', startX: 150, startY: 300, eventBus: bus });
    attacker.attack(defender);
    assert.equal(defender.hp, 90, 'an unblocked hit deals 10 damage');
    attacker.reset();
    defender.reset();
    played.length = 0;
    defender.setBlocking(true);
    attacker.attack(defender);
    assert.equal(defender.hp, 97, '70% reduction leaves 3 damage');
    assert.deepEqual(played, ['hit', 'block']);
  } finally {
    listener.dispose();
  }
});

test('SoundEffect maps game events and removes subscriptions and gesture handlers', () => {
  const bus = new EventBus();
  const target = new EventTarget();
  const played = [];
  const sounds = Object.fromEntries([
    'ensureContext', 'playHit', 'playBlock', 'playShoot', 'playVictory', 'playRoundStartSound',
  ].map(name => [name, () => played.push(name)]));
  const listener = new SoundEffect(bus, sounds, target);
  const emitEvents = () => {
    bus.emit({ type: 'ROUND_STARTED', matchId: 'round-1' });
    bus.emit({ type: 'DAMAGE_DEALT', attackerId: 1, damage: 10 });
    bus.emit({ type: 'DAMAGE_DEALT', attackerId: 1, damage: 0 });
    bus.emit({ type: 'BLOCK_EXECUTED', defenderId: 2 });
    bus.emit({ type: 'PROJECTILE_SPAWNED', ownerId: 1 });
    bus.emit({ type: 'MATCH_ENDED', winnerId: 1 });
    bus.emit({ type: 'MATCH_SAVE_FAILED', matchId: 'round-1', error: new Error('offline') });
    target.dispatchEvent(new Event('keydown'));
    target.dispatchEvent(new Event('pointerdown'));
  };
  emitEvents();
  assert.deepEqual(played, [
    'playRoundStartSound', 'playHit', 'playBlock', 'playShoot', 'playVictory',
    'ensureContext', 'ensureContext',
  ]);
  played.length = 0;
  listener.dispose();
  listener.dispose();
  emitEvents();
  assert.deepEqual(played, []);
});

test('MatchController attaches sound without changes to the shared bootstrap and disposes it', () => {
  const sounds = SoundEffects.getInstance();
  const original = sounds.playRoundStartSound;
  let starts = 0;
  sounds.playRoundStartSound = () => starts++;
  let match;
  try {
    const bus = new EventBus();
    match = new MatchController({
      fighters: [1, 2].map(id => ({ id, reset() {} })),
      stats: { reset() {} }, input: { clear() {} }, resetWorld() {},
      eventBus: bus, createMatchId: () => 'test-round',
    });
    match.startNewRound();
    assert.equal(starts, 1);
    match.dispose();
    bus.emit({ type: 'ROUND_STARTED', matchId: 'disposed-round' });
    assert.equal(starts, 1);
  } finally {
    match?.dispose();
    sounds.playRoundStartSound = original;
  }
});

test('audio unlock, synthesis, mute, cleanup and device failures', async () => {
  const previousWindow = globalThis.window;
  const contexts = [];
  class FakeContext {
    state = 'suspended';
    currentTime = 12;
    destination = {};
    sources = [];
    gains = [];
    resumes = 0;
    rejectResume = false;
    constructor() { contexts.push(this); }
    resume() {
      this.resumes++;
      if (this.rejectResume) return Promise.reject(new Error('denied'));
      this.state = 'running';
      return Promise.resolve();
    }
    createOscillator() {
      const source = {
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {}, disconnect() { this.disconnected = true; },
        start(time) { this.started = time; }, stop(time) { this.stopped = time; },
      };
      this.sources.push(source);
      return source;
    }
    createGain() {
      const gain = {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {}, disconnect() { this.disconnected = true; },
      };
      this.gains.push(gain);
      return gain;
    }
  }
  const sounds = SoundEffects.getInstance();
  try {
    // No browser/AudioContext: audio is optional, including during server-side tests.
    delete globalThis.window;
    assert.doesNotThrow(() => sounds.playHit());
    globalThis.window = { AudioContext: FakeContext };
    assert.equal(SoundEffects.getInstance(), sounds);
    assert.equal(contexts.length, 0);
    sounds.ensureContext();
    await new Promise(resolve => setImmediate(resolve));
    const context = contexts[0];
    assert.equal(context.resumes, 1);
    sounds.playSlash();
    sounds.playHit();
    sounds.playBlock();
    sounds.playShoot();
    sounds.playRoundStartSound();
    sounds.playVictory();
    assert.equal(contexts.length, 1);
    assert.equal(context.sources.length, 10);
    assert.deepEqual(context.sources.slice(0, 4).map(source => source.type),
      ['triangle', 'sawtooth', 'sine', 'sine']);
    for (const [index, source] of context.sources.entries()) {
      assert.ok(source.stopped > source.started);
      source.onended();
      assert.equal(source.disconnected, true);
      assert.equal(context.gains[index].disconnected, true);
    }
    sounds.enabled = false;
    sounds.playHit();
    sounds.playVictory();
    assert.equal(context.sources.length, 10);
    sounds.enabled = true;
    context.state = 'suspended';
    context.rejectResume = true;
    sounds.playHit();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(context.sources.length, 10, 'blocked sounds must not be queued');
    context.rejectResume = false;
    sounds.ensureContext();
    await new Promise(resolve => setImmediate(resolve));
    sounds.playHit();
    assert.equal(context.sources.length, 11, 'a later gesture can retry resume');
    context.createOscillator = () => { throw new Error('device unavailable'); };
    assert.doesNotThrow(() => sounds.playHit());
    context.state = 'closed';
    globalThis.window.AudioContext = class { constructor() { throw new Error('unavailable'); } };
    assert.doesNotThrow(() => sounds.playVictory());
  } finally {
    sounds.enabled = true;
    for (const context of contexts) context.state = 'closed';
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
