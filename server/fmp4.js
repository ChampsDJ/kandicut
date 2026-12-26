// Some streams (Twitch's newer ones) don't arrive as MPEG-TS but as fragmented MP4: a header, and then thousands of little
// pieces ("moof" and "mdat"). They're saved in the same .ts file. ffmpeg reads those too, but it can't start in the middle
// without the header, and it doesn't notice that everything starts over after a drop. Both are taken care of here.
import fs from 'node:fs';

const HEAD = 65536; // bytes: the header is a lot smaller
const isBox = (type) => /^[a-zA-Z0-9 ]{4}$/.test(type);
const typeAt = (buf, at) => buf.toString('latin1', at + 4, at + 8);

function readAt(fd, at, length) {
  const buf = Buffer.alloc(length);
  return buf.subarray(0, fs.readSync(fd, buf, 0, length, at));
}

function withFile(file, fn) {
  const fd = fs.openSync(file, 'r');
  try { return fn(fd, fs.fstatSync(fd).size); } finally { fs.closeSync(fd); }
}

const startsLikeOne = (buf) => buf.length >= 8 && typeAt(buf, 0) === 'ftyp';
/** Is this .ts really a fragmented .mp4? */
export function isFmp4(file) {
  try { return withFile(file, (fd) => startsLikeOne(readAt(fd, 0, 8))); } catch { return false; }
}

/** Everything before the first piece: what a player needs to understand the rest. null if it isn't all there yet. */
function headerIn(buf, at = 0) {
  let moov = false;
  for (let p = at; p + 8 <= buf.length;) {
    const [size, type] = [buf.readUInt32BE(p), typeAt(buf, p)];
    if (moov && type !== 'free') return buf.subarray(at, p);
    if (size < 8 || !isBox(type)) return null;
    moov ||= type === 'moov';
    p += size;
    if (moov && p === buf.length) return buf.subarray(at, p);
  }
  return null;
}

/** Where the first whole piece in a part of a file starts, or -1. */
function firstPiece(buf) {
  for (let i = buf.indexOf('moof'); i >= 0; i = buf.indexOf('moof', i + 4)) {
    const at = i - 4;
    if (at < 0) continue;
    const next = at + buf.readUInt32BE(at);
    if (next > at + 8 && next + 8 <= buf.length && typeAt(buf, next) === 'mdat') return at;
  }
  return -1;
}

/** The header and the last `bytes` of a file that's still growing, from a whole piece on. null if there's nothing to see yet. */
export function endOf(file, bytes) {
  return withFile(file, (fd, size) => {
    const header = headerIn(readAt(fd, 0, Math.min(size, HEAD)));
    if (!header) return null;
    const from = Math.max(header.length, size - bytes);
    const tail = readAt(fd, from, size - from);
    const again = tail.lastIndexOf('ftyp'); // it dropped a moment ago, and this is the new stream's own header
    const newer = again >= 4 && tail.readUInt32BE(again - 4) < 200 ? headerIn(tail, again - 4) : null;
    if (newer) return tail.subarray(again - 4);
    const at = firstPiece(tail);
    return at < 0 ? null : Buffer.concat([header, tail.subarray(at)]);
  });
}

/** How long the file is up to its last whole box. What a stream added after half a box couldn't be read. */
export function wholeLength(file, look = 32e6) {
  return withFile(file, (fd, size) => {
    const from = Math.max(0, size - look);
    const tail = readAt(fd, from, size - from);
    let p = from ? firstPiece(tail) : 0;
    if (p < 0) return size;
    while (p + 8 <= tail.length) {
      const [length, type] = [tail.readUInt32BE(p), typeAt(tail, p)];
      if (length < 8 || !isBox(type) || p + length > tail.length) break;
      p += length;
    }
    return from + p;
  });
}

/** The streams in the file, one after the other: [{ start, end }] in bytes. More than one after a drop. */
export async function partsOf(file) {
  const handle = await fs.promises.open(file);
  try {
    const { size } = await handle.stat();
    const head = Buffer.alloc(16);
    const starts = [];
    for (let p = 0; p + 8 <= size;) {
      await handle.read(head, 0, 16, p);
      let length = head.readUInt32BE(0);
      if (length === 1) length = Number(head.readBigUInt64BE(8));
      const type = typeAt(head, 0);
      if (length < 8 || !isBox(type)) break;
      if (type === 'ftyp') starts.push(p);
      p += length;
    }
    return starts.map((start, i) => ({ start, end: starts[i + 1] ?? size }));
  } finally { await handle.close(); }
}

/** ffmpeg's name for one part of a file. */
export const partName = (file, { start, end }) => `subfile,,start,${start},end,${end},,:${file}`;

/** The list that ffmpeg joins the parts with. `seconds`: how long each is. */
export const joinList = (file, parts, seconds) => ['ffconcat version 1.0', ...parts.flatMap((p, i) => [`file '${partName(file, p).replace(/'/g, "'\\''")}'`, `duration ${seconds[i].toFixed(6)}`]), ''].join('\n');
