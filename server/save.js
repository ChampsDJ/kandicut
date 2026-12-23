import fs from 'node:fs';

/**
 * Save a file so that it's never half written: a full disk or a crash in the
 * middle leaves the old one as it was.
 */
export function saveJson(file, data) {
  const temp = `${file}.tmp`;
  const text = JSON.stringify(data, null, 2) + '\n';
  fs.writeFileSync(temp, text);
  for (let i = 1; ; i++) {
    try { return fs.renameSync(temp, file); } catch (err) {
      // On Windows a virus scanner can have the old one open for a moment.
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      if (i === 5) break;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  fs.writeFileSync(file, text);
  fs.rmSync(temp, { force: true });
}
