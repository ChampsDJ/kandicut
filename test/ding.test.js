import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DingDetector, classify } from '../server/ding.js';

const RATE = 8000;

/** Noisy "music" with tone bursts: [{ at, dur, freq, amp }] */
function synth(seconds, bursts) {
  const out = new Float64Array(seconds * RATE);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    // broadband noise plus a couple of low notes, like a mix
    out[i] = 0.05 * rnd() + 0.1 * Math.sin(2 * Math.PI * 110 * t) + 0.05 * Math.sin(2 * Math.PI * 440 * t);
    for (const b of bursts) {
      if (t >= b.at && t < b.at + b.dur) {
        out[i] = 0.002 * rnd() + b.amp * Math.sin(2 * Math.PI * b.freq * t) * Math.exp(-(t - b.at) * 2);
      }
    }
  }
  return out;
}

test('finds dings at the right pitch and time, ignores other tones', () => {
  const audio = synth(30, [
    { at: 5, dur: 0.8, freq: 3150, amp: 0.3 }, // loud ding
    { at: 12, dur: 0.7, freq: 3150, amp: 0.04 }, // quiet ding
    { at: 20, dur: 0.8, freq: 1000, amp: 0.3 }, // a different beep: not a ding
  ]);
  const d = new DingDetector(RATE, 3150);
  for (const v of audio) d.push(v);
  const dings = d.finish();
  assert.equal(dings.length, 2, JSON.stringify(dings));
  assert.ok(Math.abs(dings[0].t - 5) < 0.1);
  assert.ok(Math.abs(dings[1].t - 12) < 0.1);
  assert.equal(dings[0].loud, true);
  assert.equal(dings[1].loud, false);
});

test('classify splits loud and quiet only when there is a clear gap', () => {
  const mk = (level) => ({ t: 0, dur: 0.6, level, purity: -3 });
  assert.deepEqual(classify([mk(-28), mk(-20), mk(-29), mk(-19)]).map((x) => x.loud), [false, true, false, true]);
  assert.deepEqual(classify([mk(-20), mk(-21)]).map((x) => x.loud), [true, true]);
});
