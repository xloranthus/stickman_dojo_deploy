import assert from 'node:assert/strict';
import test from 'node:test';
import { Arena } from '../src/model/Arena.ts';
import { loadMaps, pickInitialMap } from '../src/view/MapSelectScreen.ts';
import { ApiClient, PlayerSession } from '../src/controller/BackendApiClient.ts';

const ERDO = {
  id: 'erdo', name: 'Erdő', theme: { background: '#1f3b2c' },
  canvas: { width: 800, height: 450 },
  platforms: [
    { x: 0, y: 420, width: 800, height: 30 },
    { x: 40, y: 300, width: 180, height: 16 },
    { x: 330, y: 130, width: 140, height: 16 },
  ],
  spawn: { p1: { x: 160, y: 420 }, p2: { x: 640, y: 420 } },
};

test('az Arena alapból a beépített Dojo-elrendezést adja', () => {
  const arena = new Arena();
  assert.equal(arena.platforms.length, 4);
  assert.equal(arena.groundY, 420);
});

test('useLayout lecseréli a platformokat', () => {
  const arena = new Arena();
  arena.useLayout(ERDO.platforms);
  assert.equal(arena.platforms.length, 3);
  assert.deepEqual(
    arena.platforms.map(p => [p.x, p.y, p.width, p.height]),
    ERDO.platforms.map(p => [p.x, p.y, p.width, p.height]),
  );
});

test('talaj nélküli vagy hibás pálya esetén marad a régi elrendezés', () => {
  const arena = new Arena();
  assert.throws(() => arena.useLayout([{ x: 40, y: 300, width: 180, height: 16 }]), RangeError);
  assert.throws(() => arena.useLayout([{ x: 0, y: 420, width: -5, height: 30 }]), RangeError);
  assert.equal(arena.platforms.length, 4);
});

test('loadMaps kihagyja a hibás pályát', async () => {
  const api = {
    getMaps: async () => [{ id: 'erdo', name: 'Erdő', theme: {} }, { id: 'rossz', name: 'X', theme: {} }],
    getMap: async id => { if (id === 'erdo') return ERDO; throw new Error('404'); },
  };
  const maps = await loadMaps(api);
  assert.deepEqual(maps.map(m => m.id), ['erdo']);
});

test('pickInitialMap: az előző választás, ha még létezik', () => {
  const maps = [{ ...ERDO, id: 'dojo' }, ERDO];
  assert.equal(pickInitialMap(maps, 'erdo'), 'erdo');
  assert.equal(pickInitialMap(maps, 'nincs'), 'dojo');
  assert.equal(pickInitialMap([], 'erdo'), null);
});

test('a meccsmentés elküldi a kiválasztott pályát', async () => {
  const bodies = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => { bodies.push(JSON.parse(init.body)); return Response.json({}, { status: 201 }); };
  try {
    const api = new ApiClient('http://test', new PlayerSession());
    api.mapId = 'erdo';
    await api.submitMatch({ p1Name: 'A', p2Name: 'B', rounds: [] });
    await api.submitMatch({ p1Name: 'A', p2Name: 'B', rounds: [], mapId: 'lava' });
    assert.equal(bodies[0].mapId, 'erdo');
    assert.equal(bodies[1].mapId, 'lava');
  } finally {
    globalThis.fetch = realFetch;
  }
});
