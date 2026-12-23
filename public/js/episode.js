// The Episode Page tab (only for the MNL preset): builds src/episodes/vol-NN.md for the website.
import { $, esc, api, toast, dialog } from './ui.js';
import { djArtists, eventNumber } from './time.js';

const LINK_LABELS = ['SoundCloud', 'Mixcloud', 'YouTube', 'Twitch', 'Main Set VOD', 'Afters VOD'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

let app = null; // { getState, recordingOf } from app.js
let info = null; // site info: nextVol, artists, ...
let E = blank(); // the episode being edited
let saveTimer = null;

function blank(vol = '') {
  return { vol, airDate: '', nextDate: '', edition: '', coverPath: '', excerpt: '', intro: '', excerptEdited: false, introEdited: false, djs: [] };
}

// ---- default texts (same rules as server/site.js) ----
function monthOf(iso) {
  const m = /^\d{4}-(\d{2})-\d{2}$/.exec(iso || '');
  return m ? MONTHS[Number(m[1]) - 1] : '';
}
function autoTexts() {
  const month = monthOf(E.airDate);
  const ed = E.edition.trim();
  const n = E.djs.length;
  // Without an air date yet, say "this month" (capitalized only at the start of a sentence).
  const Month = month || 'This month';
  return {
    excerpt: ed ? `${Month}'s ${ed} featuring ${n} exclusive DJ sets.` : `${Month}'s exclusive sets, live and ready to watch.`,
    intro: `We have ${month || 'this month'}'s ${ed ? `${ed} ` : ''}EDC Discord exclusive sets all available for you to watch and download at your leisure below. Each DJ's name links to their socials and/or music.`,
  };
}
function refreshAutoTexts() {
  const t = autoTexts();
  if (!E.excerptEdited) E.excerpt = t.excerpt;
  if (!E.introEdited) E.intro = t.intro;
  $('#ep-excerpt').value = E.excerpt;
  $('#ep-intro').value = E.intro;
  $('#ep-excerpt-reset').hidden = !E.excerptEdited;
  $('#ep-intro-reset').hidden = !E.introEdited;
}

// ---- artist lookup (newest link on a past episode) ----
function lookup(name) {
  const key = String(name || '').trim().toLowerCase();
  if (!key || !info) return null;
  const idx = info.artists;
  if (Object.hasOwn(idx, key)) return { ...idx[key], exact: true };
  const keys = Object.keys(idx);
  const hit = keys.find((k) => k.startsWith(key)) || keys.find((k) => k.includes(key));
  return hit ? { ...idx[hit], exact: false } : null;
}

/** Fill a DJ's profile link(s) from past episodes unless the user typed their own. */
function applyLookup(dj, { fixSpelling = true } = {}) {
  const parts = djArtists(dj.name, dj.artistsText);
  if (parts.length > 1) {
    dj.artistLinks ||= {};
    dj.artistFrom ||= {};
    for (const p of parts) {
      const hit = lookup(p);
      if (hit?.exact && !dj.artistLinks[p]) { dj.artistLinks[p] = hit.link || ''; dj.artistFrom[p] = hit.from; }
    }
    return;
  }
  const hit = lookup(dj.name);
  if (!hit?.exact) { if (!dj.linkEdited) { dj.link = ''; dj.linkFrom = null; } return; }
  if (fixSpelling) dj.name = hit.name; // spell it like past episodes (e.g. hxadcbl -> HXADCBL)
  if (!dj.linkEdited) { dj.link = hit.link || ''; dj.linkFrom = hit.from || 'past episodes (no link)'; }
}

// ---- loading ----
async function loadInfo() {
  const status = $('#ep-site-status');
  status.textContent = 'Reading the website…';
  try {
    info = await api('GET', '/api/site/info');
    const dirty = info.dirty.length ? ` · ${info.dirty.length} uncommitted change${info.dirty.length > 1 ? 's' : ''} in the site repo` : '';
    status.innerHTML = `<span class="ok-text">✓ Website found</span> at <code>${esc(info.sitePath)}</code> · newest page is Vol ${info.latestVol} · ${Object.keys(info.artists).length} artists known · branch ${esc(info.branch)}${esc(dirty)}`;
  } catch (err) {
    info = null;
    status.innerHTML = `<span class="bad-text">✗ ${esc(err.message)}</span>`;
  }
  // Nothing can be written or published until the website folder checks out.
  for (const id of ['#ep-preview', '#ep-write', '#ep-build', '#ep-publish']) {
    $(id).disabled = !info;
    $(id).title = info ? '' : 'Set the Website Folder in Settings first';
  }
}

function recordingDate(vol) {
  // The .ts is created when the capture starts. The .mp4 is made after the show
  // (often past midnight), so step back ~6 hours from it.
  const ts = app.recordingOf(vol, '.ts');
  const mp4 = app.recordingOf(vol, '.mp4');
  if (!ts && !mp4) return '';
  const d = new Date(ts ? ts.created || ts.mtime : (mp4.created || mp4.mtime) - 6 * 3600e3);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const setsForVol = async (vol) => namedSets(app.recordingOf(vol, '.mp4')?.name);

async function namedSets(file) {
  if (!file) return null;
  const { project } = await api('GET', `/api/project?source=${encodeURIComponent(file)}`).catch(() => ({}));
  if (!project?.segments?.length) return null;
  return [...project.segments].filter((s) => s.enabled !== false && s.name?.trim()).sort((a, b) => a.start - b.start).map((s) => s.name.trim());
}

let loadTurn = 0;
async function loadVol(vol) {
  vol = Number(vol);
  if (!vol) return;
  setStep(1);
  $('#ep-result').hidden = true;
  const turn = ++loadTurn;
  let draft;
  try { ({ draft } = await api('GET', `/api/site/draft?vol=${vol}`)); } catch (err) {
    // Starting an empty one would be saved over it.
    toast(err.message, 'error', 9000);
    return render();
  }
  if (turn !== loadTurn) return; // another Vol was chosen meanwhile
  if (draft) {
    E = { ...blank(vol), ...draft, vol };
  } else {
    const names = await setsForVol(vol);
    if (turn !== loadTurn) return;
    E = blank(vol);
    E.airDate = recordingDate(vol);
    if (names) E.djs = names.map((name) => ({ name, link: '', vod: '', extras: [] }));
    for (const dj of E.djs) applyLookup(dj);
  }
  render();
}

export async function showEpisode() {
  await loadInfo();
  if (!E.vol) {
    // Prefer the episode being cut; otherwise the next one the site doesn't have yet.
    const cutting = Number(app.getState().event);
    const vol = cutting && info && !info.existingVols.includes(cutting) ? cutting : info?.nextVol || cutting || '';
    await loadVol(vol);
  } else {
    for (const dj of E.djs) if (!dj.linkFrom && !dj.linkEdited) applyLookup(dj, { fixSpelling: false });
    render();
  }
}

// ---- rendering ----
function render() {
  $('#ep-vol').value = E.vol;
  const exists = info?.existingVols?.includes(Number(E.vol));
  $('#ep-vol-hint').textContent = exists ? `Vol ${E.vol} is already on the site; writing replaces it.` : info ? `New (site is at Vol ${info.latestVol})` : '';
  $('#ep-date').value = E.airDate;
  const rec = recordingDate(E.vol);
  $('#ep-date-hint').textContent = rec && rec === E.airDate ? 'From the recording date. Check it.' : 'From the flyer';
  $('#ep-next').value = E.nextDate;
  $('#ep-edition').value = E.edition;
  $('#ep-cover').value = E.coverPath;
  const img = $('#ep-cover-img');
  img.hidden = !E.coverPath;
  if (E.coverPath) img.src = `/api/site/image?path=${encodeURIComponent(E.coverPath)}`;
  refreshAutoTexts();
  renderDjs();
}

/** How many MEGA links are still to paste. */
function renderProgress() {
  const left = E.djs.filter((d) => !d.vod.trim()).length;
  $('#ep-progress').innerHTML = !E.djs.length ? '' : left ? `<b>${E.djs.length - left} of ${E.djs.length} MEGA links added.</b>` : '<b class="ok-text">✓ All MEGA links added.</b>';
}

/** Which publishing step is next; the ones before it are done. */
function setStep(next) {
  for (const el of document.querySelectorAll('.step')) {
    const n = Number(el.dataset.step);
    el.classList.toggle('done', n < next);
    el.classList.toggle('next', n === next);
    el.querySelector('.bead').textContent = n < next ? '✓' : n;
    el.querySelector('button').classList.toggle('primary', n === next);
  }
}

let building = new Set(); // the build's jobs that aren't done yet
export function siteJob(job) {
  if (!building.has(job.id)) return;
  if (job.status === 'done') {
    building.delete(job.id);
    if (building.size) return;
    setStep(3);
    showResult('<b>The site builds and its links work.</b> Next: Publish.');
  } else {
    building = new Set();
    showResult(`${esc(job.label)}: ${esc(job.error || job.status)}. The log is in Jobs.`, true);
  }
}

/** A link's name. Green when it came from a past episode; the tip says which. */
const from = (episode, name, title) => (episode ? `<span class="found" title="${esc(title)}, from ${esc(episode)}">✓ ${esc(name)}</span>` : `<span title="${esc(title)}">${esc(name)}</span>`);

function renderDjs() {
  renderProgress();
  const list = $('#ep-djs');
  if (!E.djs.length) {
    list.innerHTML = '<li class="hint">No DJs yet. Use “Load From Cut Sets” or “+ Add DJ”.</li>';
    return;
  }
  if (!$('#ep-link-labels')) document.body.insertAdjacentHTML('beforeend', `<datalist id="ep-link-labels">${LINK_LABELS.map((l) => `<option value="${l}">`).join('')}</datalist>`);
  list.innerHTML = E.djs.map((dj, i) => {
    const parts = djArtists(dj.name, dj.artistsText);
    const group = parts.length > 1 || dj.group;
    const artistsRow = group ? `
      <label class="row"><span>Artists</span><input data-f="artists" value="${esc(dj.artistsText || (parts.length > 1 ? parts.join(', ') : ''))}" placeholder="BlueDimension, J.A.R., Floorpocket" title="Comma-separated. Each artist gets their own link on the page."></label>` : '';
    const linkRows = parts.length > 1
      ? parts.map((p) => `
        <label class="row">${from(dj.artistFrom?.[p], p, `${p}'s profile link`)}<input data-f="artist" data-artist="${esc(p)}" value="${esc(dj.artistLinks?.[p] || '')}" placeholder="https://soundcloud.com/…"></label>`).join('')
      : `<label class="row">${from(!dj.linkEdited && dj.linkFrom, 'Profile', 'Profile link')}<input data-f="link" value="${esc(dj.link)}" placeholder="${dj.name ? 'Not on a past episode' : 'https://soundcloud.com/…'}"></label>`;
    const extras = (dj.extras || []).map((x, j) => `
      <div class="extra" data-j="${j}">
        <input data-f="x-label" list="ep-link-labels" value="${esc(x.label)}" title="Label: pick one or type your own, like Afters VOD">
        <input data-f="x-url" value="${esc(x.url)}" placeholder="https://…">
        <button type="button" class="ic" data-act="x-del" title="Remove this link">✕</button>
      </div>`).join('');
    return `<li class="ep-dj" data-i="${i}">
      <div class="ep-dj-head">
        <span class="num">${i + 1}</span>
        <input data-f="name" value="${esc(dj.name)}" placeholder="DJ Name, as on Past Episodes">
        <button type="button" class="ic add-link" data-act="x-add" title="Add a SoundCloud, Mixcloud or YouTube link">+ Link</button>
        <button type="button" class="ic ${group ? 'on' : ''}" data-act="group" title="Group set: list each artist separately (b2b names do this automatically)">Group</button>
        <button type="button" class="ic" data-act="up" title="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="ic" data-act="down" title="Move down" ${i === E.djs.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="ic" data-act="del" title="Remove DJ">✕</button>
      </div>
      <div class="links">
        ${artistsRow}
        ${linkRows}
        <label class="row"><span>MEGA</span><input data-f="vod" value="${esc(dj.vod)}" placeholder="https://mega.nz/file/…"></label>
      </div>
      ${extras}
    </li>`;
  }).join('');
}

// ---- saving ----
function changed({ rerender = false } = {}) {
  renderProgress();
  setStep(1); // what's written isn't what's here any more
  if (rerender) renderDjs();
  refreshAutoTexts();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveDraft, 600);
}
function saveDraft() {
  saveTimer = null;
  if (!Number(E.vol)) return;
  api('PUT', '/api/site/draft', E).catch((err) => toast(`Couldn't save the draft: ${err.message}`, 'error'));
}
function flush() {
  if (saveTimer) { clearTimeout(saveTimer); saveDraft(); }
}

function payload() {
  return {
    vol: Number(E.vol),
    airDate: E.airDate,
    nextDate: E.nextDate,
    coverPath: E.coverPath.trim(),
    excerpt: E.excerpt,
    intro: E.intro,
    djs: E.djs.map((d) => ({ name: d.name.trim(), link: d.link.trim(), vod: d.vod.trim(), extras: d.extras || [], artistLinks: d.artistLinks || {}, artists: d.artistsText || '' })),
  };
}

function showResult(html, error = false) {
  const el = $('#ep-result');
  el.hidden = false;
  el.className = `ep-result${error ? ' error' : ''}`;
  el.innerHTML = html;
}

// ---- events ----
export function initEpisode(appApi) {
  app = appApi;

  $('#ep-vol').addEventListener('change', async (e) => { flush(); await loadVol(e.target.value); });
  $('#ep-date').addEventListener('input', (e) => { E.airDate = e.target.value; changed(); });
  $('#ep-next').addEventListener('input', (e) => { E.nextDate = e.target.value; changed(); });
  $('#ep-edition').addEventListener('input', (e) => { E.edition = e.target.value; changed(); });
  $('#ep-cover').addEventListener('change', async (e) => {
    E.coverPath = e.target.value.trim();
    // Save first: the preview only shows a cover that's in a saved draft.
    clearTimeout(saveTimer);
    saveTimer = null;
    await api('PUT', '/api/site/draft', E).catch(() => {});
    render();
    refreshAutoTexts();
  });
  $('#ep-cover-browse').addEventListener('click', async () => {
    try {
      toast('Choose the flyer in the window that just opened.', 'info', 3000);
      const start = E.coverPath ? E.coverPath.replace(/[\\/][^\\/]*$/, '') : '';
      const { path } = await api('POST', '/api/pick-image', { start });
      if (!path) return;
      E.coverPath = path;
      render();
      changed();
    } catch (err) { toast(err.message, 'error'); }
  });
  $('#ep-excerpt').addEventListener('input', (e) => { E.excerpt = e.target.value; E.excerptEdited = true; $('#ep-excerpt-reset').hidden = false; changed(); });
  $('#ep-intro').addEventListener('input', (e) => { E.intro = e.target.value; E.introEdited = true; $('#ep-intro-reset').hidden = false; changed(); });
  $('#ep-excerpt-reset').addEventListener('click', (e) => { e.preventDefault(); E.excerptEdited = false; changed(); });
  $('#ep-intro-reset').addEventListener('click', (e) => { e.preventDefault(); E.introEdited = false; changed(); });

  $('#ep-add-dj').addEventListener('click', () => {
    E.djs.push({ name: '', link: '', vod: '', extras: [] });
    changed({ rerender: true });
    setTimeout(() => $(`.ep-dj[data-i="${E.djs.length - 1}"] [data-f="name"]`)?.focus(), 0);
  });

  $('#ep-from-sets').addEventListener('click', async () => {
    let names = await setsForVol(E.vol);
    if (!names) {
      // The Vol # above may not be the one on the Cut Sets tab: offer what's open there.
      const { source, event } = app.getState();
      names = await namedSets(source);
      if (!names) return toast(`Vol ${E.vol} has no named sets yet. Open its recording on the Cut Sets tab and name the sets, or change the Vol # here.`, 'error', 7000);
      const vol = Number(eventNumber(event));
      const other = vol && vol !== Number(E.vol);
      const ok = await dialog({
        title: other ? `Switch to Vol ${vol}?` : 'Use the Sets You Have Open?',
        html: `<p>This page is on Vol ${esc(E.vol)}, which has no named sets. Cut Sets has <b>${esc(source)}</b> open, with ${names.length} named set${names.length > 1 ? 's' : ''}.</p>`,
        ok: other ? `Switch to Vol ${vol}` : 'Use Them', slim: true,
      });
      if (!ok) return;
      if (other) {
        flush();
        await loadVol(vol);
        if (E.djs.length === names.length && E.djs.every((d, i) => d.name.trim().toLowerCase() === names[i].toLowerCase())) return; // it filled itself in
      }
    }
    if (E.djs.some((d) => d.name || d.vod)) {
      const ok = await dialog({ title: 'Replace the DJ List?', html: `<p>Use the ${names.length} sets from the Cut Sets tab, in set order? MEGA links you've already pasted stay with the DJ they belong to.</p>`, ok: 'Replace' });
      if (!ok) return;
    }
    const old = new Map(E.djs.map((d) => [d.name.trim().toLowerCase(), d]));
    E.djs = names.map((name) => {
      const dj = { name, link: '', vod: '', extras: [] };
      applyLookup(dj);
      const prev = old.get(dj.name.toLowerCase()) || old.get(name.toLowerCase());
      return prev ? { ...dj, vod: prev.vod, extras: prev.extras, ...(prev.linkEdited ? { link: prev.link, linkEdited: true } : {}) } : dj;
    });
    changed({ rerender: true });
  });

  const list = $('#ep-djs');
  list.addEventListener('input', (e) => {
    const li = e.target.closest('.ep-dj');
    if (!li) return;
    const dj = E.djs[Number(li.dataset.i)];
    const f = e.target.dataset.f;
    if (f === 'name') dj.name = e.target.value;
    if (f === 'link') { dj.link = e.target.value; dj.linkEdited = true; }
    if (f === 'vod') dj.vod = e.target.value;
    if (f === 'artists') dj.artistsText = e.target.value;
    if (f === 'artist') { (dj.artistLinks ||= {})[e.target.dataset.artist] = e.target.value; }
    if (f === 'x-url' || f === 'x-label') {
      const x = dj.extras[Number(e.target.closest('.extra').dataset.j)];
      if (f === 'x-url') x.url = e.target.value; else x.label = e.target.value;
    }
    changed();
  });
  list.addEventListener('change', (e) => {
    const f = e.target.dataset.f;
    if (f !== 'name' && f !== 'artists') return;
    const dj = E.djs[Number(e.target.closest('.ep-dj').dataset.i)];
    if (f === 'artists') { applyLookup(dj); return changed({ rerender: true }); }
    if (!dj.linkEdited) { dj.link = ''; dj.linkFrom = null; }
    applyLookup(dj);
    changed({ rerender: true });
  });
  list.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const i = Number(e.target.closest('.ep-dj').dataset.i);
    const dj = E.djs[i];
    if (act === 'up' && i > 0) [E.djs[i - 1], E.djs[i]] = [E.djs[i], E.djs[i - 1]];
    if (act === 'down' && i < E.djs.length - 1) [E.djs[i + 1], E.djs[i]] = [E.djs[i], E.djs[i + 1]];
    if (act === 'del') E.djs.splice(i, 1);
    if (act === 'group') { dj.group = !dj.group; if (!dj.group) dj.artistsText = ''; }
    if (act === 'x-add') (dj.extras ||= []).push({ label: 'SoundCloud', url: '' });
    if (act === 'x-del') dj.extras.splice(Number(e.target.closest('.extra').dataset.j), 1);
    changed({ rerender: true });
  });

  // ---- publish steps ----
  $('#ep-preview').addEventListener('click', async () => {
    try {
      const plan = await api('POST', '/api/site/preview', payload());
      renderWarnings(plan.warnings);
      const text = plan.changes.map((c) => `===== ${c.kind.toUpperCase()}: ${c.path} =====\n${c.copyFrom ? `(copy of ${c.copyFrom})` : c.content}`).join('\n\n');
      await dialog({ title: 'Files That “Write Files” Will Create or Change', text, ok: 'Close', cancel: '' });
    } catch (err) { toast(err.message, 'error', 8000); }
  });

  $('#ep-write').addEventListener('click', async () => {
    flush();
    try {
      const plan = await api('POST', '/api/site/preview', payload());
      renderWarnings(plan.warnings);
      const placeholders = E.djs.filter((d) => !d.vod.trim()).length;
      if (placeholders) {
        const ok = await dialog({ title: 'Some MEGA Links Are Missing', html: `<p>${placeholders} DJ${placeholders > 1 ? 's have' : ' has'} no MEGA link yet. The page will say <code>MEGA_LINK_PLACEHOLDER</code> until you add ${placeholders > 1 ? 'them' : 'it'} and write again.</p>`, ok: 'Write Anyway' });
        if (!ok) return;
      }
      let r;
      try {
        r = await api('POST', '/api/site/write', { episode: payload() });
      } catch (err) {
        if (err.status !== 409) throw err;
        const ok = await dialog({ title: 'Replace Existing Files?', html: `<p>${esc(err.message)}</p>`, ok: 'Replace' });
        if (!ok) return;
        r = await api('POST', '/api/site/write', { episode: payload(), overwrite: true });
      }
      showResult(`<b>Files written.</b><ul>${r.written.map((w) => `<li>${esc(w)}</li>`).join('')}</ul><p class="hint">Next: Build &amp; Check Links.</p>`);
      setStep(2);
      await loadInfo();
    } catch (err) {
      showResult(esc(err.message), true);
    }
  });

  $('#ep-build').addEventListener('click', async () => {
    try {
      building = new Set((await api('POST', '/api/site/build', { vol: Number(E.vol) })).map((j) => j.id));
      $('#jobs').classList.add('open');
      toast('Building the site and checking links. Watch the Jobs bar.', 'info');
    } catch (err) { toast(err.message, 'error', 8000); }
  });

  $('#ep-publish').addEventListener('click', async () => {
    flush();
    let plan;
    try {
      plan = await api('POST', '/api/site/preview', payload());
    } catch (err) { return toast(err.message, 'error', 8000); }
    const placeholders = E.djs.filter((d) => !d.vod.trim()).length;
    const ok = await dialog({
      title: `Publish Vol ${E.vol} to the Website?`,
      html: `<p>This commits these files in the website repo and pushes them. The page goes live at <b>edcdiscordmusicnight.live/episodes/vol-${esc(E.vol)}/</b> in about a minute.</p>
        <ul><li><code>src/episodes/vol-${esc(E.vol)}.md</code> and its cover image</li><li><code>src/episodes/vol-${esc(E.vol - 1)}.md</code> (its next-show link) and <code>README.md</code>, if changed</li></ul>
        ${placeholders ? `<p class="bad-text">${placeholders} MEGA link${placeholders > 1 ? 's are' : ' is'} still missing.</p>` : ''}
        <p class="hint">Run “Build &amp; Check Links” first if you haven't.</p>`,
      ok: 'Publish',
    });
    if (!ok) return;
    try {
      const r = await api('POST', '/api/site/publish', { episode: payload() });
      showResult(`<b>Published</b> ${r.files.length} file${r.files.length > 1 ? 's' : ''}. Commit: “${esc(r.message)}”. The page will be live in about a minute at <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a>.`);
      setStep(4);
      await loadInfo();
    } catch (err) {
      showResult(esc(err.message), true);
    }
  });

  window.addEventListener('beforeunload', flush);
}

function renderWarnings(list) {
  $('#ep-warnings').innerHTML = (list || []).map((t) => `<div>⚠ ${esc(t)}</div>`).join('');
}
