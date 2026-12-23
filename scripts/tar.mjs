// Writes a .tar.gz with chosen file permissions. Windows has no "executable"
// permission, so its own tar would pack programs that macOS and Linux can't run.
import fs from 'node:fs';
import { createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';

function header({ name, mode, size, mtime }) {
  let prefix = '';
  let base = name;
  if (Buffer.byteLength(base) > 100) { // long paths are split at a slash
    const cut = [...name.matchAll(/\//g)].map((m) => m.index).find((i) => Buffer.byteLength(name.slice(i + 1)) <= 100);
    if (cut === undefined || Buffer.byteLength(name.slice(0, cut)) > 155) throw new Error(`Path too long: ${name}`);
    prefix = name.slice(0, cut);
    base = name.slice(cut + 1);
  }
  const h = Buffer.alloc(512);
  const octal = (n, at, len) => h.write(`${n.toString(8).padStart(len - 1, '0')}\0`, at, 'latin1');
  h.write(base, 0);
  octal(mode, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(size, 124, 12);
  octal(Math.floor(mtime / 1000), 136, 12);
  h.write('        ', 148);
  h.write('0', 156);
  h.write('ustar\x0000', 257, 'latin1');
  h.write(prefix, 345);
  h.write(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148, 'latin1');
  return h;
}

/** entries: [{ name, file, mode }] */
export async function writeTarGz(out, entries) {
  async function* parts() {
    for (const { name, file, mode } of entries) {
      const { size, mtimeMs } = fs.statSync(file);
      yield header({ name, mode, size, mtime: mtimeMs });
      yield* fs.createReadStream(file);
      if (size % 512) yield Buffer.alloc(512 - (size % 512));
    }
    yield Buffer.alloc(1024);
  }
  await pipeline(parts, createGzip(), fs.createWriteStream(out));
}
