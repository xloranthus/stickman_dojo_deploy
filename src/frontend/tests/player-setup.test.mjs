import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePlayers, describeAuthError, GUEST_NAMES } from '../src/view/PlayerSetupScreen.ts';
import { ApiError } from '../src/controller/BackendApiClient.ts';

const nobodyVerified = () => false;

test('két érvényes név és PIN esetén nincs hiba', () => {
  assert.deepEqual(validatePlayers({ name: 'Kristof', pin: '1234' }, { name: 'Bence', pin: '0000' }, nobodyVerified), {});
});

test('hiányzó név, túl hosszú név és foglalt "draw" név', () => {
  const errors = validatePlayers({ name: '  ', pin: '1234' }, { name: 'x'.repeat(21), pin: '1234' }, nobodyVerified);
  assert.match(errors.p1, /neved/);
  assert.match(errors.p2, /20 karakter/);
  assert.ok(validatePlayers({ name: 'Draw', pin: '1234' }, { name: 'B', pin: '1234' }, nobodyVerified).p1);
});

test('a PIN pontosan 4 számjegy', () => {
  for (const pin of ['', '123', '12345', '12a4']) {
    assert.ok(validatePlayers({ name: 'A', pin }, { name: 'B', pin: '1234' }, nobodyVerified).p1, pin);
  }
});

test('ezen a gépen már igazolt névnél a PIN üresen hagyható', () => {
  const verified = name => name.toLowerCase() === 'kristof';
  assert.deepEqual(validatePlayers({ name: 'Kristof', pin: '' }, { name: 'Bence', pin: '1111' }, verified), {});
});

test('a két név nem lehet ugyanaz (kis- és nagybetűtől függetlenül)', () => {
  const errors = validatePlayers({ name: 'Kristof', pin: '1234' }, { name: 'kristof', pin: '1234' }, nobodyVerified);
  assert.equal(errors.p1, undefined);
  assert.match(errors.p2, /ugyanaz/);
});

test('hibaüzenetek a backend válaszaiból', () => {
  assert.equal(describeAuthError(new ApiError(401, 'Hibás PIN.')), 'Hibás PIN.');
  assert.match(describeAuthError(new ApiError(409, 'Ez a név már foglalt.')), /foglalt/);
  assert.match(describeAuthError(new TypeError('Failed to fetch')), /nem érhető el/);
});

test('vendég nevek', () => {
  assert.deepEqual({ ...GUEST_NAMES }, { p1: 'P1', p2: 'P2', verified: false });
});
