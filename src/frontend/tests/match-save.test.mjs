import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../src/eventBus.ts';
import { MatchController } from '../src/controller/MatchController.ts';

function setup() {
  const bus = new EventBus();
  const posted = [];
  const fighter = (id, name) => ({
    id, name, color: 'blue', hp: 100,
    moveLeft() {}, moveRight() {}, jump() {}, setBlocking() {}, attack() {}, update() {}, reset() {},
  });
  const match = new MatchController({
    fighters: [fighter(1, 'P1'), fighter(2, 'P2')],
    stats: {
      p1DamageDealt: 0, p1Hits: 0, p1Blocks: 0, p2DamageDealt: 0, p2Hits: 0, p2Blocks: 0, reset() {},
    },
    input: { isDown: () => false, consume: () => false, clear() {} },
    resetWorld() {},
    eventBus: bus,
    api: { postMatch: async payload => { posted.push(payload); } },
    now: () => 0,
  });
  return { bus, match, posted };
}

test('a guest match is not sent to the backend', async () => {
  const { bus, match, posted } = setup();
  try {
    match.saveEnabled = false;
    match.startNewRound();
    bus.emit({ type: 'MATCH_ENDED', winnerId: 1 });
    await match.saveCompleted;
    assert.equal(posted.length, 0);
    assert.deepEqual(match.roundScores, { p1: 1, p2: 0 }, 'the local score still counts');
  } finally {
    match.dispose();
  }
});

test('a verified match is still saved', async () => {
  const { bus, match, posted } = setup();
  try {
    match.startNewRound();
    bus.emit({ type: 'MATCH_ENDED', winnerId: 2 });
    await match.saveCompleted;
    assert.equal(posted.length, 1);
    assert.equal(posted[0].winner, 'P2');
  } finally {
    match.dispose();
  }
});
