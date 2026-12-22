'use strict';
// Settings as named profiles (renderer/profiles.js, SlotForgeRestyle.md "Profile Cards"): the Club default (the settings) and the profiles a race setup
// chooses; "Used by"; a copy holds only its own keys. No kind uses it yet (SlotForge Rally: the rulebooks come on it), so the test registers one.
const test = require('node:test'),
  assert = require('node:assert/strict');
const P = require('../renderer/profiles.js');

P.register('test', {
  entity: 'racesetups',
  field: 'testProfile',
  keys: ['testMode', 'testPercent', 'testList'],
  title: 'Test',
  one: 'Test profile',
  icon: 'cog',
  tone: '#123456',
  uses: (s: SF.RaceSetup) => s.sessionType !== 'practice'
});
P.register('plain', {
  entity: 'racesetups',
  field: 'plainProfile',
  keys: [],
  title: 'Plain',
  one: 'Plain profile',
  icon: 'cog',
  tone: '#123456'
});

test('a kind is added with register, under its own name', () => {
  assert.deepEqual(Object.keys(P.KINDS), ['test', 'plain']);
  assert.equal(P.KINDS.test.one, 'Test profile');
});

test('a profile holds the same keys as the settings, and a copy takes only those and shares nothing with its source', () => {
  const profile = { name: 'Club night', testMode: 'auto', testPercent: 12, testList: [1, 2], unrelated: 1 };
  const copy = P.copyOf('test', profile);
  assert.deepEqual(copy, { testMode: 'auto', testPercent: 12, testList: [1, 2] });
  copy.testList.push(3);
  assert.deepEqual(profile.testList, [1, 2]);
  assert.deepEqual(P.copyOf('test', null), {});
});

test('used by: the setups that choose a profile; the Club default for the rest (and for a profile that is gone)', () => {
  const setups = [
    { name: 'Club night', sessionType: 'race' },
    { name: 'Heats night', sessionType: 'heats', testProfile: 'p1' },
    { name: 'Old link', sessionType: 'race', testProfile: 'gone' },
    { name: 'Practice', sessionType: 'practice', testProfile: 'p1' },
    { sessionType: 'race', testProfile: 'p1' }
  ];
  assert.deepEqual(P.usedBy('test', setups, 'p1', ['p1']), ['Heats night', 'Race setup']);
  assert.deepEqual(P.usedBy('test', setups, '', ['p1']), ['Club night', 'Old link']);
  assert.equal(P.usedBy('plain', setups, '', []).length, 5, 'a kind that does not say which setups use it: all of them');
  assert.deepEqual(P.usedBy('test', null, 'p1', ['p1']), []);
});

test('a profile name', () => {
  assert.equal(P.nameError('', []), 'Give the profile a name.');
  assert.equal(P.nameError('club default', []), 'That name is kept for the Club default.');
  assert.equal(P.nameError('Endurance', ['endurance']), 'Another profile has that name.');
  assert.equal(P.nameError('x'.repeat(61), []), 'Use 60 letters or fewer.');
  assert.equal(P.nameError('Kids night', ['Endurance']), '');
});

test('the line above the editor says what is edited', () => {
  assert.equal(P.eyebrow('test', 'Test'), 'Club default · Test');
  P.editing.test = { id: 'p1', name: 'Club night' };
  assert.equal(P.eyebrow('test', 'Test'), 'Test profile · Club night');
  P.editing.test = null;
});
