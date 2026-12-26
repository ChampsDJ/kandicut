// A hard disk is quick at reading one big file, and very slow at jumping around in it. Starting the app does the second:
// half a minute the first time, measured on one. So there, the big files are read in one go before anything else starts,
// which leaves them in the system's memory. On an SSD, or when they're in memory already, this is over in a moment.
import fs from 'node:fs';
import path from 'node:path';

const MB = 1024 * 1024;
export const SLOW_MS = 40; // for 12 small pieces: under 5 ms from memory or an SSD, 100 and more from a hard disk

/** The big files every start needs: the program itself, and what's next to it. Not the ones for rare graphics cards. */
export function bigFiles(program) {
  const dir = path.dirname(program);
  const others = fs.readdirSync(dir).filter((n) => /\.(dll|so|pak|dat|bin)$/i.test(n) && !/dxcompiler|dxil|swiftshader|vulkan|200_percent/i.test(n)).map((n) => path.join(dir, n));
  return [program, ...others.filter((f) => f !== program)];
}

/** How long it takes to read 12 small pieces from all over a file, in ms. */
export function jumpTime(file, now = () => performance.now()) {
  const fd = fs.openSync(file, 'r');
  try {
    const { size } = fs.fstatSync(fd);
    const piece = Buffer.alloc(64 * 1024);
    const from = now();
    for (let i = 1; i <= 12; i++) fs.readSync(fd, piece, 0, piece.length, Math.floor((size * i) / 13));
    return now() - from;
  } finally { fs.closeSync(fd); }
}

/** Read the app's files in one go, if the disk needs that. `onSlow` is called first. Never fails. Resolves with whether it did. */
export async function warmUp(program, { onSlow = () => {}, slow = SLOW_MS, time = jumpTime } = {}) {
  try {
    if (time(program) < slow) return false;
    onSlow();
    const piece = Buffer.alloc(4 * MB);
    for (const file of bigFiles(program)) {
      const f = await fs.promises.open(file, 'r');
      try { while ((await f.read(piece, 0, piece.length)).bytesRead); } finally { await f.close(); }
    }
    return true;
  } catch { return false; } // then it just starts the slow way
}

/** What the small window shows until the app is there. */
export const startPage = ({ colors, logo }) => `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><title>KandiCUT</title>
<style>html{height:100%;background:${colors.bg};color:${colors.ink};font:600 15px system-ui,sans-serif}body{height:100%;margin:0;display:grid;place-content:center;justify-items:center;gap:18px}img{width:360px}</style>
<img alt="KandiCUT" src="data:image/svg+xml;base64,${Buffer.from(logo).toString('base64')}"><div>Loading KandiCUT. Hang on…</div>`)}`;
