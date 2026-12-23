import { execFile } from 'node:child_process';
import { toolCommand } from './jobs.js';
import path from 'node:path';
import { getConfig, updateConfig } from './config.js';
import { cardsFor, tryArgs } from './encode.js';
import { findOnPath } from './platform.js';

function run(bin, args) {
  return new Promise((resolve) => {
    execFile(...toolCommand(bin, args), { windowsHide: true, timeout: 60000, // the first run of a new program can be slow: virus scanners check it first
      maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: `${stdout || ''}${stderr || ''}`, error: err?.message });
    });
  });
}

async function inspectFfmpeg(bin) {
  const v = await run(bin, ['-hide_banner', '-version']);
  if (!v.ok) return { bin, ok: false, error: v.error };
  const enc = await run(bin, ['-hide_banner', '-encoders']);
  return {
    bin,
    ok: true,
    version: /ffmpeg version (\S+)/.exec(v.out)?.[1] || 'unknown',
    libx264: /\blibx264\b/.test(enc.out),
  };
}

/** The graphics card that encodes, and in which formats: { name, encoders }. ffmpeg lists what it could do anywhere, so try it. */
export async function findCard(bin, os = process.platform) {
  const listed = (await run(bin, ['-hide_banner', '-encoders'])).out;
  for (const { name, encoders } of cardsFor(os)) {
    const found = await Promise.all(Object.entries(encoders).filter(([, e]) => listed.includes(` ${e} `)).map(async ([codec, e]) => ((await run(bin, tryArgs(e, codec))).ok ? [codec, e] : null)));
    const works = found.filter(Boolean);
    if (works.length) return { name, encoders: Object.fromEntries(works) };
  }
  return null;
}

/**
 * Check streamlink/ffmpeg/ffprobe. Some apps ship a cut-down ffmpeg (no libx264)
 * and put it first on PATH; if the configured ffmpeg is one of those and a full
 * build exists elsewhere on PATH, switch to the full build automatically.
 */
export async function checkTools({ autoFix = true } = {}) {
  let cfg = getConfig();
  let ffmpeg = await inspectFfmpeg(cfg.ffmpegPath);
  const notes = [];

  if (autoFix && (!ffmpeg.ok || !ffmpeg.libx264)) {
    for (const cand of findOnPath('ffmpeg')) {
      if (path.resolve(cand) === path.resolve(ffmpeg.bin)) continue;
      const info = await inspectFfmpeg(cand);
      if (info.ok && info.libx264) {
        const probe = path.join(path.dirname(cand), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
        const probeOk = (await run(probe, ['-version'])).ok;
        notes.push(`Switched ffmpeg to ${cand}: the one configured (${ffmpeg.bin}) ${ffmpeg.ok ? 'is a cut-down build' : "didn't run"}.`);
        cfg = updateConfig({ ffmpegPath: cand, ...(probeOk ? { ffprobePath: probe } : {}) });
        ffmpeg = info;
        break;
      }
    }
  }

  const probeRun = await run(cfg.ffprobePath, ['-hide_banner', '-version']);
  const [slRun, ytRun] = await Promise.all([run(cfg.streamlinkPath, ['--version']), run(cfg.ytdlpPath, ['--ignore-config', '--version'])]);
  return {
    ffmpeg,
    ffprobe: { bin: cfg.ffprobePath, ok: probeRun.ok, version: /ffprobe version (\S+)/.exec(probeRun.out)?.[1], error: probeRun.error },
    streamlink: { bin: cfg.streamlinkPath, ok: slRun.ok, version: /streamlink (\S+)/.exec(slRun.out)?.[1], error: slRun.error },
    ytdlp: { bin: cfg.ytdlpPath, ok: ytRun.ok, version: ytRun.ok ? ytRun.out.trim().split(/\s+/)[0] : undefined, error: ytRun.error },
    notes,
  };
}
