// A made-up MNL show for the tests and the README screenshots: waiting-room
// music, a louder show with the host's 3150 Hz dings at known times, and a
// silent end screen.

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

/**
 * show: { length, start, end, dings: [s], quietDings: [s], beeps: [s], breaks: [s] } (seconds)
 * A break is 25 s of somebody talking quietly between two sets.
 * Writes 8 kHz mono 16-bit WAV.
 */
export function writeShowWav(file, show, rate = 8000) {
  const n = show.length * rate;
  const pcm = Buffer.alloc(44 + n * 2);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const bursts = [
    ...(show.dings || []).map((at) => ({ at, freq: 3150, amp: 0.3 })),
    ...(show.quietDings || []).map((at) => ({ at, freq: 3150, amp: 0.04 })),
    ...(show.beeps || []).map((at) => ({ at, freq: 1000, amp: 0.3 })),
  ];
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let v;
    if (t >= show.end) v = 0; // end screen: no sound
    else if (t < show.start) v = 0.02 * rnd() + 0.015 * Math.sin(2 * Math.PI * 220 * t); // waiting room
    else {
      // the show: louder, with a slow swell so the timeline isn't flat
      const swell = 0.75 + 0.25 * Math.sin((2 * Math.PI * t) / 47);
      v = swell * (0.12 * rnd() + 0.2 * Math.sin(2 * Math.PI * 110 * t) + 0.08 * Math.sin(2 * Math.PI * 440 * t));
    }
    if (show.breaks?.some((at) => t >= at && t < at + 25)) v = t % 1 < 0.6 ? 0.01 * rnd() : 0;
    for (const b of bursts) {
      if (t >= b.at && t < b.at + 0.8) v = 0.002 * rnd() + b.amp * Math.sin(2 * Math.PI * b.freq * t) * Math.exp(-(t - b.at) * 2);
    }
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2);
  }
  pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + n * 2, 4); pcm.write('WAVE', 8);
  pcm.write('fmt ', 12); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(rate, 24); pcm.writeUInt32LE(rate * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36); pcm.writeUInt32LE(n * 2, 40);
  fs.writeFileSync(file, pcm);
}

/** A video like a capture (H.264 + 48 kHz AAC) with `wav` as its sound and a still `image` (or black) as its picture. */
export function makeShowVideo(ffmpeg, wav, out, { image = null, size = '160x120', fps = 5 } = {}) {
  const [w, h] = size.split('x');
  // The video gets the sound's exact length. Don't rely on -shortest alone:
  // some ffmpeg builds keep encoding an endless picture source.
  const head = fs.readFileSync(wav).subarray(0, 44);
  const seconds = (fs.statSync(wav).size - 44) / head.readUInt32LE(28);
  const video = image
    ? ['-loop', '1', '-framerate', String(fps), '-i', image]
    : ['-f', 'lavfi', '-i', `color=c=black:s=${size}:r=${fps}:d=${seconds}`];
  const filter = image ? ['-filter_complex', `color=c=0x1b1c21:s=${size}:r=${fps}:d=${seconds}[back];[0:v]scale=-2:${Math.round(h * 0.6)}[front];[back][front]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]`, '-map', '[v]', '-map', '1:a'] : [];
  execFileSync(ffmpeg, ['-v', 'error', '-y', ...video, '-i', wav, ...filter,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'stillimage', '-c:a', 'aac', '-ar', '48000', '-b:a', '128k', '-t', String(seconds), '-shortest', out]);
}
