// Set times: reading a pasted lineup, and finding it in a recording, also past midnight and in another time zone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSets, localIn, momentIn, parseLineup, positionAt, zoneOffset } from '../public/js/lineup.js';

const HOUR = 3600;
const START = Date.UTC(2026, 6, 4, 19, 30); // a recording from 19:30, 9 hours long
const rec = { startedAt: START, duration: 9 * HOUR, zone: 'UTC' };
/** "Name 0.5-1.5" for each set, in hours. */
const found = (text, opts = {}, part = 0) => findSets(parseLineup(text)[part].sets, { ...rec, ...opts }).map((s) => (s.inside ? `${s.name} ${s.start / HOUR}-${s.end / HOUR}` : `${s.name} no`));

test('the ways people write set times', () => {
  const want = ['Mossy 0.5-1.5', 'Solara 1.5-3', 'Big Dipper 3-4.5'];
  for (const text of [
    '20:00 - 21:00 Mossy\n21:00-22:30 Solara\n22:30 – 00:00 Big Dipper',
    '8:00 PM Mossy\n9 pm - Solara\n10:30 p.m. - 12:00 a.m. | Big Dipper',
    'Mossy 8:00-9:00\nSolara 9:00-10:30\nBig Dipper 10:30-12:00',
    'Mossy (8pm to 9pm)\nSolara: 9pm\nBig Dipper • 10:30pm-12am',
    'Mossy\n8:00 PM - 9:00 PM\n\nSolara\n9:00 PM - 10:30 PM\nBig Dipper\n10:30 PM - 12:00 AM',
    '20.00\nMossy\n21.00\nSolara\n22.30 - 0.00\nBig Dipper',
    '1. 20h00 Mossy\n2. 21h00 Solara\n3. 22h30 - 00h00 Big Dipper',
    'Big Dipper 10:30PM - 12:00AM\nSolara 9:00PM - 10:30PM\nMossy 8:00 - 9:00PM',
  ]) assert.deepEqual(found(text), want, text);
});

test('numbers and letters in names aren\'t times', () => {
  assert.deepEqual(found('20:00 Studio 54\n21:00-22:15 A b2b B\n22:15 Channel 5 Live (90s Set)\n23:00 2manykicks'), ['Studio 54 0.5-1.5', 'A b2b B 1.5-2.75', 'Channel 5 Live (90s Set) 2.75-3.5', '2manykicks 3.5-9']);
  assert.deepEqual(parseLineup('Studio 54\nJust text\n\n'), []);
});

test('past midnight, breaks, and what isn\'t in the recording', () => {
  assert.deepEqual(found('11:00 PM - 12:15 AM Late\n12:45 AM - 2:00 AM Later\n2:00 AM Last'), ['Late 3.5-4.75', 'Later 5.25-6.5', 'Last 6.5-9']);
  assert.deepEqual(found('17:00-19:00 Early\n19:00-20:30 Cut Off\n20:30-22:00 Whole'), ['Early no', 'Cut Off 0-1', 'Whole 1-2.5']);
  assert.deepEqual(found('20:00 One\n21:00 Two', { showEnd: 3 * HOUR }), ['One 0.5-1.5', 'Two 1.5-3'], 'the last one ends with the show');
  assert.deepEqual(found('3:00 AM - 4:00 AM Dawn'), ['Dawn 7.5-8.5'], 'the next day');
});

test('a whole day in order stays in order', () => {
  assert.deepEqual(found('11:00 One\n13:00 Two\n18:00 Three\n22:00 Four', { startedAt: Date.UTC(2026, 6, 4, 11), duration: 12 * HOUR }), ['One 0-2', 'Two 2-7', 'Three 7-11', 'Four 11-12']);
});

test('several stages at once', () => {
  const text = 'MAIN STAGE:\n20:00 A\n21:00 B\nTent\n20:30 C';
  assert.deepEqual(parseLineup(text).map((g) => [g.stage, g.sets.length]), [['MAIN STAGE', 2], ['Tent', 1]]);
  assert.deepEqual(found(text, {}, 1), ['C 1-9']);
  assert.deepEqual(found('20:00 A\nIntermission\n21:30 B'), ['A 0.5-2', 'B 2-9'], 'a remark is no stage');
});

test('time that the stream was away isn\'t in the video', () => {
  const drops = [{ at: START + HOUR * 1000, seconds: 600 }];
  assert.equal(positionAt(START + 2 * HOUR * 1000, START, drops), 2 * HOUR - 600);
  assert.equal(positionAt(START + (HOUR + 300) * 1000, START, drops), HOUR, 'in the middle of it');
  assert.equal(positionAt(START + 1800 * 1000, START, drops), 1800, 'before it');
});

test('another time zone, also around the day the clocks change', () => {
  assert.deepEqual(found('10:00 PM Far Away', { zone: 'America/Los_Angeles', startedAt: momentIn('2026-07-04T21:00', 'America/Los_Angeles') }), ['Far Away 1-9']);
  assert.equal(new Date(momentIn('2026-07-04T22:30', 'America/Los_Angeles')).toISOString(), '2026-07-05T05:30:00.000Z');
  for (const zone of ['Europe/Amsterdam', 'America/New_York', 'Asia/Kolkata', 'UTC', '']) for (const t of ['2026-03-29T12:00', '2026-10-25T09:00', '2026-11-01T18:15', '2026-07-04T23:59']) assert.equal(localIn(momentIn(t, zone), zone), t, `${zone} ${t}`);
  assert.equal(zoneOffset(Date.UTC(2026, 6, 1), 'Asia/Kolkata'), 330);
  assert.ok(Number.isNaN(momentIn('')));
});
