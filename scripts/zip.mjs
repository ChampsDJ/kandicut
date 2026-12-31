// Writes a .zip that any program can open. The same files always give the same .zip.
import zlib from 'node:zlib';

/** [{ name, data }] as a .zip. */
export function zipOf(entries) {
  const parts = [], central = [];
  let at = 0;
  for (const { name, data } of entries) {
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const small = packed.length < data.length;
    const body = small ? packed : data;
    const n = Buffer.from(name);
    // What both headers have: version 2.0, UTF-8 names, how it's packed, January 1, 1980.
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0);
    head.writeUInt16LE(0x800, 2);
    head.writeUInt16LE(small ? 8 : 0, 4);
    head.writeUInt16LE(0x21, 8);
    head.writeUInt32LE(zlib.crc32(data), 10);
    head.writeUInt32LE(body.length, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(n.length, 22);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(0x0314, 4); // made on Unix, so it has permissions
    head.copy(c, 6);
    c.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    c.writeUInt32LE(at, 42);
    central.push(c, n);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), head, n, body);
    at += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}
