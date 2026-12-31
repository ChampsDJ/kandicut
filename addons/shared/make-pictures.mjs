// The past sets' pictures, stored in the add-ons: node addons/shared/make-pictures.mjs <folder for the originals>
// Run it after a list has changed. It only fetches what the folder doesn't have, one at a time, and stops at the first sign that the site has had enough.
// One pack for each place and year (an add-on can't have more than 2,000 files): four bytes with the length of the list, the list { id: [start, length] }, the pictures.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = path.join(HOME, '..', '.ffmpeg', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
const from = path.resolve(process.argv[2]);
for (const d of ['raw', 'small']) fs.mkdirSync(path.join(from, d), { recursive: true });
const read = (id, f) => JSON.parse(fs.readFileSync(path.join(HOME, id, 'public', f), 'utf8'));

// What each pack has. A page with one large picture for a year gets that too, as <id>-big.
const packs = [], jobs = new Map();
const want = (video, big) => { const key = big ? `${video}-big` : video; jobs.set(key, { video, big, key }); return key; };
for (const id of ['coachella', 'luminosity', 'ultra-miami', 'tomorrowland', 'edc-las-vegas']) {
  const films = id === 'tomorrowland' ? JSON.parse(`{${/AFTERMOVIE = \{(.*?)\}/.exec(fs.readFileSync(path.join(HOME, id, 'public', 'page.js'), 'utf8'))[1].replace(/(\d{4}):/g, '"$1":').replaceAll("'", '"')}}`) : {};
  const sets = read(id, 'sets.json');
  for (const e of read(id, 'editions.json')) for (const y of e.years) {
    const list = sets[e.id]?.[y.year] || [];
    const keys = list.map((s) => want(s.id));
    const large = id === 'tomorrowland' ? (e.id === 'belgium' && films[y.year]) || list[0]?.id : y.film && list[0]?.id;
    if (large) keys.push(want(large, true));
    if (keys.length) packs.push({ id, name: `${e.id}-${y.year.toLowerCase().replaceAll(' ', '-')}.bin`, keys });
  }
}

const raw = (key) => path.join(from, 'raw', `${key}.jpg`), small = (key) => path.join(from, 'small', `${key}.avif`);
const gone = [];
for (const { video, big, key } of jobs.values()) {
  if (fs.existsSync(raw(key))) continue;
  const ask = (name) => fetch(`https://i.ytimg.com/vi/${video}/${name}.jpg`, { signal: AbortSignal.timeout(15000) });
  let res = await ask(big ? 'maxresdefault' : 'hqdefault');
  if (big && res.status === 404) res = await ask('hqdefault'); // not every video has a large one
  const data = Buffer.from(await res.arrayBuffer());
  if (res.status === 404) gone.push(key);
  else if (!res.ok || !/^image\/jpeg/.test(res.headers.get('content-type') || '')) { console.log(`Stopped: ${res.status} at ${key}`); process.exit(1); }
  else fs.writeFileSync(raw(key), data);
  await new Promise((r) => setTimeout(r, 250));
}

// The normal ones come as 4:3, with black bars above and below.
const todo = [...jobs.values()].filter(({ key }) => fs.existsSync(raw(key)) && !fs.existsSync(small(key)));
const shrink = ({ big, key }) => new Promise((ok, no) => {
  const tmp = `${small(key)}.tmp`;
  execFile(FFMPEG, ['-v', 'error', '-y', '-i', raw(key), '-vf', `crop=iw:trunc(iw*9/16/2)*2,scale=${big ? '800:450' : '400:225'}:flags=lanczos,format=yuv420p`, '-frames:v', '1', '-c:v', 'libaom-av1', '-still-picture', '1', '-cpu-used', '5', '-threads', '1', '-crf', '32', '-f', 'avif', tmp],
    (err) => { if (err) return no(new Error(`${key}: ${err.message}`)); fs.renameSync(tmp, small(key)); ok(); });
});
await Promise.all(Array.from({ length: Math.max(1, Math.floor(os.cpus().length / 2)) }, async () => { while (todo.length) await shrink(todo.pop()); }));

const total = {};
for (const id of new Set(packs.map((p) => p.id))) fs.rmSync(path.join(HOME, id, 'pictures'), { recursive: true, force: true });
for (const { id, name, keys } of packs) {
  const list = {}, parts = [];
  let at = 0;
  for (const key of [...new Set(keys)].sort()) {
    if (!fs.existsSync(small(key))) continue;
    const data = fs.readFileSync(small(key));
    list[key] = [at, data.length];
    parts.push(data);
    at += data.length;
  }
  if (!parts.length) continue;
  const head = Buffer.from(JSON.stringify(list)), size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  fs.mkdirSync(path.join(HOME, id, 'pictures'), { recursive: true });
  fs.writeFileSync(path.join(HOME, id, 'pictures', name), Buffer.concat([size, head, ...parts]));
  const t = total[id] ??= { packs: 0, pictures: 0, MB: 0 };
  t.packs++; t.pictures += parts.length; t.MB += (at + head.length) / 1e6;
}
for (const t of Object.values(total)) t.MB = Math.round(t.MB * 10) / 10;
console.table(total);
if (gone.length) console.log(`No picture (the video is probably gone): ${gone.join(' ')}`);
