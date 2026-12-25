// Reads a .zip without unpacking it to disk, keeping permissions and links.
// Mac apps have links inside, which Windows can't create without admin rights.
import fs from 'node:fs';
import zlib from 'node:zlib';

/** [{ name, mode, data }] or [{ name, link }]. Folders are left out: their files imply them. `most`: bytes it may be, unpacked. */
export function readZip(file, { most = Infinity, mostFiles = Infinity } = {}) {
  const tooMuch = () => { throw Object.assign(new Error(`${file} is too large`), { tooMuch: true }); };
  let total = 0;
  const buf = fs.readFileSync(file);
  const end = buf.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new Error(`${file} isn't a zip file`);
  const entries = [];
  if (buf.readUInt16LE(end + 10) > mostFiles) tooMuch();
  let at = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error(`${file} is damaged`);
    const [method, crc, packed, size] = [buf.readUInt16LE(at + 10), buf.readUInt32LE(at + 16), buf.readUInt32LE(at + 20), buf.readUInt32LE(at + 24)];
    const [nameLen, extraLen, commentLen] = [28, 30, 32].map((o) => buf.readUInt16LE(at + o));
    const unix = buf.readUInt32LE(at + 38) >>> 16;
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    at += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    // Checked before unpacking: a small .zip can say it's small and still unpack to a full disk.
    if ((total += size) > most) tooMuch();
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + packed);
    if (method !== 0 && method !== 8) throw new Error(`${name}: unknown compression`);
    const data = method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, size) }) : raw;
    if (data.length !== size || zlib.crc32(data) !== crc) throw new Error(`${name} is damaged`);
    if ((unix & 0o170000) === 0o120000) entries.push({ name, link: data.toString('utf8') });
    else entries.push({ name, mode: unix & 0o111 ? 0o755 : 0o644, data });
  }
  return entries;
}
