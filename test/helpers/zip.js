// Writes small .zip files, also ones no honest program would make.
import fs from 'node:fs';
import zlib from 'node:zlib';

/** A small zip: [{ name, data, mode, link }]. */
export function makeZip(file, entries) {
  const locals = [];
  const central = [];
  let at = 0;
  for (const { name, data = '', mode = 0o644, link, size } of entries) {
    const body = Buffer.from(link ?? data);
    const packed = link ? body : zlib.deflateRawSync(body);
    const n = Buffer.from(name);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(link ? 0 : 8, 10);
    c.writeUInt32LE(zlib.crc32(body), 16);
    c.writeUInt32LE(packed.length, 20);
    c.writeUInt32LE(size ?? body.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE((((link ? 0o120000 : 0o100000) | mode) << 16) >>> 0, 38);
    c.writeUInt32LE(at, 42);
    locals.push(l, n, packed);
    central.push(c, n);
    at += 30 + n.length + packed.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  fs.writeFileSync(file, Buffer.concat([...locals, dir, end]));
}
