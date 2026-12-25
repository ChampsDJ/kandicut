import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventFromFile, eventNumber, fillTemplate } from '../public/js/time.js';

test('names for any show: readable, and allowed on every system', () => {
  const t = '{artist} - {event}.mp4';
  assert.equal(fillTemplate(t, { artist: 'Tiësto', event: 'Festival Day 2' }), 'Tiësto - Festival Day 2.mp4');
  assert.equal(fillTemplate(t, { artist: 'AC/DC: "Live"?', event: '../x' }), 'AC_DC_ _Live_ - .._x.mp4');
  assert.equal(fillTemplate(t, { artist: '', event: 'X.' }), 'Set - X.mp4');
  assert.equal(fillTemplate('{event_slug}-{artist_slug}', { artist: 'Ünï Cödé', event: 'Day 2!' }), 'day_2-uni_code');
  assert.equal(fillTemplate(t, { artist: '{event} $& {number}', event: 'B' }), '{event} $& {number} - B.mp4', 'names are never filled in themselves');
});

test('the number of an event, and the event of a recording', () => {
  for (const [event, n] of [['51', '51'], ['Vol 51', '51'], ['Festival Day 2', '2'], ['2026 Finale', '2026'], ['Closing', 'Closing']]) assert.equal(eventNumber(event), n);
  assert.equal(eventFromFile('Neon-{number}', 'Neon-51.mp4'), '51');
  assert.equal(eventFromFile('Neon-{number}', 'mossy_mix_vol51.mp4'), '');
  assert.equal(eventFromFile('{event}', 'Festival Day 2.ts'), 'Festival Day 2');
  assert.equal(eventFromFile('rec (a+b) {event}', 'rec (a+b) Night.mp4'), 'Night');
  assert.equal(eventFromFile('always the same', 'always the same.mp4'), '');
});
