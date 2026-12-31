// Settings → Add-Ons → Available: the add-ons this project offers as downloads of their own. The list is in a release on GitHub
// that only has add-ons, so they can change without a new KandiCUT. It's read when somebody opens Add-Ons, and one is only
// downloaded when they press Get. It has to match its checksum, and then goes the same way as one you add yourself (addon-files.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ADDON_API } from './addons.js';
import { isAddonId, readAddon } from './addon-files.js';
import { sitesFrom } from './app-update.js';
import { download, get } from './updates.js';

const RELEASE = 'ChampsDJ/kandicut/releases/download/add-ons';
export const ADDON_LIST = 'add-ons.json';
export const addonZip = (id) => `kandicut-add-on-${id}.zip`;
const FRESH = 10 * 60000; // how long a list is used before it's asked for again

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

/** Only what makes sense in the list, whatever a site answers. */
export function cleanList(answer) {
  const line = (s, most) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, most) : '');
  const seen = new Set();
  return (Array.isArray(answer?.addOns) ? answer.addOns : []).slice(0, 200)
    .filter((a) => isAddonId(a?.id) && a.id.length <= 40 && !seen.has(a.id) && seen.add(a.id) && line(a.name, 60) && /^[0-9a-f]{64}$/.test(a.sha256) && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(a.version) && a.size > 0 && a.size <= 100 * 1024 * 1024)
    .map((a) => ({ id: a.id, name: line(a.name, 60), about: line(a.about, 200), api: a.api, version: a.version, size: a.size, sha256: a.sha256 }));
}

export class AddonShop {
  /** `files`: the AddonFiles. `onChange` hears how far a download is. */
  constructor({ files, onChange = () => {}, sites = sitesFrom({ KANDI_UPDATE_SITE: process.env.KANDI_ADDON_SITE || process.env.KANDI_UPDATE_SITE }) }) {
    Object.assign(this, { files, onChange, web: `${sites.web}/${RELEASE}`, list: [], at: 0, getting: null, asking: null });
  }

  /** What can be had now: [{ id, name, about, size, state }]. state: new, update, or old (it needs a newer KandiCUT). */
  available() {
    return this.list.flatMap(({ id, name, about, size, version, api }) => {
      const have = this.files.has(id);
      const mine = have ? this.files.version(id) : '';
      if (have && !(mine && version > mine)) return []; // one without a version is somebody's own: that's left alone
      return [{ id, name, about, size, state: api !== ADDON_API ? 'old' : have ? 'update' : 'new' }];
    });
  }

  status() { return { list: this.available(), getting: this.getting }; }

  async look() {
    if (Date.now() - this.at > FRESH) {
      this.asking ||= (async () => {
        const text = await (await get(`${this.web}/${ADDON_LIST}`, { minutes: 0.5 })).text();
        let answer;
        try { answer = JSON.parse(text); } catch { throw new Error("GitHub's list of add-ons can't be read. Try again later."); }
        this.list = cleanList(answer);
        this.at = Date.now();
      })().finally(() => { this.asking = null; });
      await this.asking;
    }
    return this.status();
  }

  /** Download one, check it, and put it in its place. It's used after a restart. */
  async get(id) {
    if (this.getting) fail(409, 'Another add-on is being downloaded. Wait until it\'s done.');
    const it = this.available().find((a) => a.id === id);
    if (!it) fail(404, "That add-on isn't in the list.");
    if (it.state === 'old') fail(409, `${it.name} needs a newer KandiCUT.`);
    this.files.mayChange(id);
    const { size, sha256 } = this.list.find((a) => a.id === id);
    let work;
    const show = (progress) => { this.getting = { id, progress }; this.onChange(this.getting); };
    show(0);
    try {
      work = fs.mkdtempSync(path.join(os.tmpdir(), 'kandicut-add-on-'));
      const zip = path.join(work, addonZip(id));
      let got = 0;
      // The address is made here and not taken from the list, so it's always this project's own.
      await download({ name: addonZip(id), url: `${this.web}/${addonZip(id)}`, sha256, size }, zip, (n) => {
        const now = Math.min(99, Math.floor((100 * (got += n)) / size));
        if (now > this.getting.progress) show(now);
      }).catch((err) => { this.at = 0; throw err; }); // a new one may just have been published: ask again
      if (readAddon(zip).id !== id) fail(502, `What came isn't ${it.name}, so it isn't used.`);
      this.files.add(zip, { replace: it.state === 'update' });
    } finally {
      this.getting = null;
      this.onChange(null);
      if (work) try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* the system's own folder for such files */ }
    }
    return this.status();
  }
}
