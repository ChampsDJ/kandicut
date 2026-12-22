// Finds the host's "ding" in the stream audio: a short, almost pure tone
// (about 3150 Hz on MNL streams). During a ding nearly all of the sound
// energy sits at that one pitch, which music and talking almost never do,
// so measuring "how much of this 50 ms frame is that tone" picks it out.

const FRAME_SEC = 0.05;
const MIN_PURITY_DB = -9; // share of frame energy at the ding pitch
const MIN_LEVEL_DB = -60; // ignore near-silence
const MIN_FRAMES = 6; // tone must last at least 0.3 s
const MERGE_SEC = 2; // runs closer than this are one ding

export class DingDetector {
  constructor(sampleRate, freq = 3150) {
    this.n = Math.round(sampleRate * FRAME_SEC);
    this.coef = 2 * Math.cos((2 * Math.PI * freq) / sampleRate);
    this.win = Float64Array.from({ length: this.n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / this.n));
    this.frame = new Float64Array(this.n);
    this.fill = 0;
    this.index = 0;
    this.run = null;
    this.dings = [];
  }

  /** Feed one sample in the range -1..1. */
  push(v) {
    this.frame[this.fill++] = v;
    if (this.fill === this.n) {
      this.fill = 0;
      this.analyzeFrame();
    }
  }

  analyzeFrame() {
    const { n, coef, win, frame } = this;
    let s1 = 0;
    let s2 = 0;
    let total = 0;
    for (let i = 0; i < n; i++) {
      const x = frame[i] * win[i];
      total += x * x;
      const s = x + coef * s1 - s2;
      s2 = s1;
      s1 = s;
    }
    const tone = s1 * s1 + s2 * s2 - coef * s1 * s2;
    const purity = 10 * Math.log10(tone / ((total * n) / 2 + 1e-12) + 1e-12);
    const level = 10 * Math.log10(total / n + 1e-12);
    const t = this.index++ * FRAME_SEC;
    if (purity > MIN_PURITY_DB && level > MIN_LEVEL_DB) {
      if (!this.run) this.run = { t, frames: 0, level: -Infinity, puritySum: 0 };
      this.run.frames++;
      this.run.level = Math.max(this.run.level, level);
      this.run.puritySum += purity;
    } else {
      this.endRun();
    }
  }

  endRun() {
    const r = this.run;
    this.run = null;
    if (!r || r.frames < MIN_FRAMES) return;
    const ding = {
      t: round(r.t, 2),
      dur: round(r.frames * FRAME_SEC, 2),
      level: round(r.level, 1),
      purity: round(r.puritySum / r.frames, 1),
    };
    const prev = this.dings.at(-1);
    if (prev && ding.t - (prev.t + prev.dur) < MERGE_SEC) {
      prev.dur = round(ding.t + ding.dur - prev.t, 2);
      prev.level = Math.max(prev.level, ding.level);
      return;
    }
    this.dings.push(ding);
  }

  finish() {
    this.endRun();
    return classify(this.dings);
  }
}

/**
 * MNL streams have two kinds of ding: a loud one at each set change and a
 * quieter one (time warnings). Split them at the biggest gap in loudness,
 * if there is a clear one.
 */
export function classify(dings) {
  const levels = [...new Set(dings.map((d) => d.level))].sort((a, b) => a - b);
  let split = -Infinity;
  let gap = 0;
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] - levels[i - 1] > gap) {
      gap = levels[i] - levels[i - 1];
      split = (levels[i] + levels[i - 1]) / 2;
    }
  }
  if (gap < 4) split = -Infinity; // no clear split: treat them all as loud
  return dings.map((d) => ({ ...d, loud: d.level > split }));
}

function round(v, digits) {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
