import { parseTime, formatTime, fileSafe, fillTemplate, eventFromFile, formatBytes } from './time.js';
import { describe, extOf, sizeOf, withExt, withoutExt } from './formats.js';
import { describeExtras } from './extras.js';
import { askFormat, sourceRate } from './export-format.js';
import { askExtras, showTracklist } from './export-extras.js';
import { askClip } from './clip.js';
import { askExport } from './export-window.js';
import { createHistory } from './undo.js';
import { watchPanel } from './watch-list.js';
import { toolUpdates } from './tool-updates.js';
import { looksOutdated } from './trouble.js';
import { appUpdate } from './app-update.js';
import { askLineup, shortWhen } from './set-times.js';
import { THEMES } from './themes.js';
import { COLORS, createTimeline, readWave } from './timeline.js';
import { icon } from './icons.js';
import { findShowStart, findShowEnd } from './show.js';
import { $, $$, esc, api, toast, hint, doneWith, dlg, dialog, copyText, newsCard, once, setRows } from './ui.js';
import { closeMenu, dropDown, menuIsOpen, niceSelect, popMenu } from './menu.js';
import { about, colorFrame, initDesktop, sizePage } from './desktop.js';
import { openVideoWindow } from './open-video.js';
import { sourceView } from './source.js';
import { dayOf, filesView, loadStills, stillUrl } from './files.js';
import { settingsWindow } from './settings.js';
import { addOns } from './addons.js';
import { addonList } from './addon-list.js';
import { BAR, ENDING, fillJob } from './job-row.js';
import { downloadVideos } from './downloads.js';

// ---------------------------------------------------------------------------
// state & helpers
// ---------------------------------------------------------------------------

const S = {
  config: null,
  platform: { os: 'win32', sep: '\\', trash: 'Recycle Bin', install: '' }, // the computer the app runs on (server/platform.js)
  version: '',
  captures: [], // running now, or ended since the last time nothing ran
  streams: [], // the tiles in Source: { stage, url, tool, quality, spare }. A spare one is empty, ready for a link
  watching: [], // the watch list, and what's up with each channel
  updates: {}, // which tools the app can update: { mine, builtIn, version, downloaded }
  jobs: new Map(),
  files: [],
  dir: '',
  setFiles: [], // exported sets (the Exports Folder, or the recordings folder)
  setsDir: '',
  setsSeparate: false,
  space: { recordings: null, sets: null, full: null }, // free bytes on their disks, and how much of the recordings' one is used (0 to 1)
  // cutter
  source: '',
  loading: false, // its saved sets aren't here yet
  duration: 0,
  info: null, // what ffprobe says about it
  event: '',
  segments: [],
  selected: null,
  loudness: null, // how loud each second is
  wave: null, // the same, much finer: for the timeline
  showEnd: null, // seconds: where the audio stops for good (end screen)
  showStart: null, // seconds: where the waiting-room music gives way to the show
};

let segSeq = 0;
const history = createHistory();

// ---------------------------------------------------------------------------
// tabs
// ---------------------------------------------------------------------------

/** Open Video is a window over whatever is there. Add-ons know it by the name of the tab it once was. */
function showWay(way) { if (way === 'open') openVideo.show(); else openVideo.hide(); }

/** The screen that's open. Settings (`settings`) and Open Video (`open`) are windows on top of one. */
let view = '';
function showView(name) {
  if (name === 'settings' || name === 'open') {
    if (!view) showView('capture');
    if (name === 'open') openVideo.show(); else settings.show();
    return;
  }
  if (!$(`#view-${name}`) || !addons.allows(name)) name = 'capture';
  settings.hide();
  if (view !== name) doneWith('typing');
  view = name;
  for (const b of $$('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.view === name));
  document.documentElement.dataset.view = name;
  for (const v of $$('.view')) v.hidden = v.id !== `view-${name}`;
  if (location.hash !== `#${name}`) window.history.replaceState(null, '', `#${name}`);
  if (name === 'files') { refreshFiles(); files.learn({ again: true }); }
  if (name === 'cut') { renderSourceSelect(); requestDraw(); }
  if (name === 'capture') source.renderStreams();
  if ($(`#view-${name}`).dataset.addon) addons.now().show?.(name);
  if (S.config && S.config.resume && S.config.lastView !== name) {
    S.config.lastView = name;
    api('PUT', '/api/config', { lastView: name }).catch(() => {}); // not worth a word
  }
}
for (const b of $$('.rail [data-view]')) b.addEventListener('click', () => {
  if (b.id === 'gear' && settings.isOpen()) settings.hide(); else showView(b.dataset.view);
});

// ---------------------------------------------------------------------------
// live updates
// ---------------------------------------------------------------------------

function connect() {
  const es = new EventSource('/api/events');
  es.addEventListener('hello', () => {
    $('#conn').textContent = 'Connected';
    $('#conn').hidden = true; // only worth saying when it's not
    loadState();
  });
  es.addEventListener('job', (e) => onJob(JSON.parse(e.data)));
  es.addEventListener('jobs', (e) => { S.jobs = new Map(JSON.parse(e.data).map((j) => [j.id, j])); renderJobs(); fitJobs(); });
  es.addEventListener('capture', (e) => {
    const c = JSON.parse(e.data);
    const i = S.captures.findIndex((x) => x.id === c.id);
    if (i < 0) S.captures.push(c); else S.captures[i] = c;
    source.render();
  });
  es.addEventListener('captures', (e) => { S.captures = JSON.parse(e.data); source.render(); });
  es.addEventListener('tools', (e) => {
    S.tools = JSON.parse(e.data);
    for (const n of S.tools.notes) toast(n, 'info', 10000);
    if (S.tools.notes.length) loadState(); else renderTools();
  });
  es.addEventListener('watch', (e) => { S.watching = JSON.parse(e.data); watchList.render(); });
  es.addEventListener('update', (e) => updates.progress(JSON.parse(e.data)));
  es.addEventListener('addon', (e) => addonsHere.getting(JSON.parse(e.data)));
  es.addEventListener('app', (e) => app.take(JSON.parse(e.data)));
  es.addEventListener('notify', (e) => { const n = JSON.parse(e.data); newsCard({ ...n, action: fixFor(n.fix) }); });
  es.addEventListener('notice', (e) => { const n = JSON.parse(e.data); toast(n.text, n.level); });
  es.onerror = () => {
    $('#conn').textContent = 'Not Responding';
    $('#conn').hidden = false;
  };
}

/** `fresh`: another show or other folders, so the forms start over. Otherwise what somebody is typing stays (this also runs after a reconnect). */
async function loadState({ fresh = false } = {}) {
  let st = await api('GET', '/api/state');
  if (st.platform) S.platform = st.platform;
  if (!S.config && st.addons.length) { // once, before anything is shown
    await addons.start(st.addons);
    st = await api('GET', '/api/state');
  }
  const was = fresh ? null : S.config;
  S.config = st.config;
  renderPlatform();
  S.tools = st.tools;
  S.captures = st.captures;
  S.watching = st.watching;
  S.updates = st.updates;
  S.addonFiles = st.addonFiles;
  S.version = st.version;
  S.jobs = new Map(st.jobs.map((j) => [j.id, j]));
  takeFiles(st);
  source.fill(was);
  fillSettings(was);
  renderPreset();
  renderTheme();
  sizePanels();
  source.render();
  files.render();
  renderJobs();
  renderSourceSelect();
  renderTools();
  updates.render();
  addonsHere.render();
  app.take(st.app);
  renderNotify();
  renderFolders();
  const own = $('.view[data-addon]:not([hidden])');
  if (opened !== null) { // the first time: an add-on's screen wasn't there yet when the page opened
    const at = opened || (S.config.resume && S.config.lastView) || '';
    opened = null;
    if (at && at !== view && !['open', 'settings'].includes(at) && $(`#view-${at}`)) showView(at);
  } else if (own && addons.now()) addons.now().show?.(own.id.slice(5));
  source.loadSpace();
  if (!S.config.foldersConfirmed) firstStart();
}

/** Key names that depend on the computer. */
function renderPlatform() {
  if (S.platform.os === 'darwin') {
    $('#alt-key').textContent = 'Option';
    for (const el of $$('.ctrl-key')) el.textContent = '⌘';
    for (const el of $$('[title*="Alt+"], [title*="Ctrl+"]')) el.title = el.title.replace('Alt+', 'Option+').replace('Ctrl+', '⌘');
  }
}

function takeFiles(st) {
  S.files = st.files;
  S.dir = st.dir;
  S.setFiles = st.setFiles || [];
  S.setsDir = st.setsDir || '';
  S.setsSeparate = Boolean(st.setsSeparate);
  renderSetsTarget();
}

/** The format and "Sets are saved to …" above Export. */
function renderSetsTarget() {
  if (S.config) $('#format-now').textContent = [describe(S.config.exportAs), describeExtras(S.config.extras, S.config.exportAs)].filter(Boolean).join(' · ');
  $('#export-dir').innerHTML = shortPath(S.setsDir || '…');
  $('#export-browse').title = `${S.setsDir}\nChange Exports Folder`;
  const note = folderNote();
  $('#folder-note').hidden = !note;
  $('#folder-note').innerHTML = note;
}

/** A long path in two parts: the first gives way, the folder at the end is always there. */
function shortPath(dir) {
  const [, head, tail] = /^(.*?)([\\/]?[^\\/]*[\\/]?)$/s.exec(dir);
  return `<span>${esc(head)}</span><b>${esc(tail)}</b>`;
}

/** An add-on may want the Exports Folder checked before an export. */
const folderNote = () => (S.setsDir && S.source && addons.now()?.folderNote?.()) || '';

async function refreshFiles() {
  if (!S.config) return; // still starting: loadState shows them, once everything they need is here
  takeFiles(await api('GET', '/api/files'));
  files.render();
  renderSourceSelect();
}

/** Folder paths shown around the app. */
function renderFolders() {
  if (!S.config) return;
  renderSetsTarget();
  source.renderPath();
}

const folderField = (id, label, value, { placeholder = '', hint = '', required = false } = {}) => `<div class="field span-4"><label class="field-label" for="${id}">${label}</label>
    <span class="input-with-button"><input id="${id}" value="${esc(value)}" placeholder="${placeholder}" ${required ? 'required' : ''}><button type="button" data-pick="${id}">Browse…</button></span>
    ${hint ? `<span class="field-hint">${hint}</span>` : ''}</div>`;

/** The Browse… buttons of folderField() in the open dialog. */
function pickInDialog(changed) {
  for (const b of $$('#dlg-body [data-pick]')) {
    b.addEventListener('click', async () => {
      const dir = await browseFolder($(`#${b.dataset.pick}`).value.trim() || S.config.outputDir);
      const input = $(`#${b.dataset.pick}`);
      if (dir && input) { input.value = dir; changed?.(); }
    });
  }
}

let firstStarting = false;
/** The first start: a question for the two folders. Nothing else works until they're set. */
async function firstStart() {
  if (firstStarting) return;
  firstStarting = true;
  const { outputDir } = S.config;
  let [out, sets, problem] = [outputDir, S.config.setsDir || `${outputDir.replace(/[\\/]+$/, '')}${S.platform.sep}Sets`, ''];
  while (!S.config.foldersConfirmed) {
    const ok = await dialog({
      title: 'First, Choose Your Folders',
      html: `<p class="section-sub">You can change them later in Settings.</p>
        <div class="fields">${folderField('fs-out', 'Recordings Folder', out, { required: true, hint: 'A few GB per hour.' })}
        ${folderField('fs-sets', 'Exports Folder', sets, { required: true })}</div>
        ${problem ? `<p class="bad-text">${esc(problem)}</p>` : ''}`,
      ok: 'Save Folders',
      cancel: '',
      slim: true,
      must: true,
      onShow: pickInDialog,
    });
    if ($('#fs-out')) [out, sets] = [$('#fs-out').value.trim(), $('#fs-sets').value.trim()];
    if (!ok) { await new Promise((r) => setTimeout(r, 50)); continue; }
    if (!out || !sets) { problem = 'Choose both folders.'; continue; }
    try {
      S.config = await api('PUT', '/api/config', { outputDir: out, setsDir: sets, foldersConfirmed: true });
    } catch (err) { problem = err.message; }
  }
  firstStarting = false;
  await loadState({ fresh: true });
  toast('Your folders are set. Paste the link of a stream to start.', 'ok', 8000);
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-goto-settings]')) { e.preventDefault(); settings.show('folders'); }
});

function onJob(job) {
  const prev = S.jobs.get(job.id);
  S.jobs.set(job.id, job);
  // New jobs open the drawer, except the audio analysis the cutter starts on its own (it shows its own progress). When all are done it closes.
  const wasOpen = $('#jobs').classList.contains('open');
  if (!prev && job.type !== 'loudness') $('#jobs').classList.add('open');
  if (job.type !== 'loudness') tuckJobs();
  if (prev?.status !== job.status && ['done', 'failed'].includes(job.status)) {
    if (job.status === 'done') { if (job.type !== 'loudness') toast(`Done: ${job.label}`, 'ok', 5000, { id: 'done' }); } // the cutter shows that one itself
    else { const [why, ...more] = (job.error || '').split(' | '); toast(`Failed: ${job.label}\n${why}${more.length ? '. Jobs has the rest.' : ''}`, 'error', 9000, { action: job.type === 'download' && looksOutdated([job.error, ...(job.log || []).filter((l) => /^ERROR/.test(l))].join('\n')) ? fixFor('yt-dlp') : null }); }
    if (job.type !== 'loudness') refreshFiles();
    addons.job(job);
    if (job.type === 'loudness' && job.status === 'done' && job.file === S.source) loadLoudness();
  }
  if (job.type === 'loudness' && job.file === S.source) renderLoudStatus();
  if (job.type === 'open') openVideo.onJob(job);
  if (job.type === 'cut' && view === 'files') { if (['done', 'failed'].includes(job.status)) files.learn({ again: true }); files.renderChosen(); }
  renderJobs();
  if (job.type !== 'loudness') fitJobs({ grow: wasOpen });
}

// ---------------------------------------------------------------------------
// source and files (source.js, files.js)
// ---------------------------------------------------------------------------

/** For a message about a streamlink or yt-dlp that may be too old: the button that helps. Nothing for the ones that aren't KandiCUT's. */
const fixFor = (tool) => (tool && updates.can(tool) ? { label: 'Get Fixes', run: () => { settings.show('updates'); updates.get(); } } : null);
const source = sourceView({ S, fixFor, onChange: () => { renderBusy(); watchList.render(); } });
const { running } = source;
const files = filesView({
  S,
  refresh: refreshFiles,
  open: (name) => { selectSource(name); showView('cut'); },
  closing: (name) => { if (name.toLowerCase() === S.source.toLowerCase()) closeSource(); },
  isWritten: (name) => running().some((c) => c.file === name),
});

const browseFolder = once(async (start) => {
  try {
    toast('Choose a folder in the window that just opened.', 'info', 4000);
    const { path } = await api('POST', '/api/pick-folder', { start });
    return path;
  } catch (err) {
    toast(err.message, 'error');
    return null;
  }
});

// ---------------------------------------------------------------------------
// settings
// ---------------------------------------------------------------------------

/** What was changed in Settings is saved right away, and this says so. */
const saved = () => toast('Settings saved', 'ok', 2500, { id: 'saved' });
const settings = settingsWindow({ S, browseFolder, about: () => about(S), save: saveSettings, turned: (name) => { if (name === 'addons') addonsHere.visit(); } });
const { fill: fillSettings } = settings;

/** The preset in use, and what only shows for some presets. */
function renderPreset() {
  const { presets, preset } = S.config;
  const bead = (p) => `--c:${COLORS[presets.indexOf(p) % COLORS.length]}`;
  const link = (p) => (p.name === preset ? S.config.channelUrl : p.settings.channelUrl || '').replace(/^https?:\/\/(www\.)?/, '');
  const now = presets.find((p) => p.name === preset);
  $('#preset').innerHTML = `<span class="bead" style="${bead(now)}">${esc([...preset][0].toUpperCase())}</span><span class="name${preset.split(/\s+/).some((w) => w.length > 9) ? ' long' : ''}">${esc(preset)}</span>`;
  $('#preset').setAttribute('aria-label', `Preset: ${preset}`);
  const tag = (p) => (p === presets[0] ? ' <span class="tag">Default</span>' : '');
  $('#preset-menu').innerHTML = presets.map((p) => `<button type="button" role="menuitemradio" aria-checked="${p === now}" data-preset="${esc(p.name)}" style="${bead(p)}">
      <span class="bead"></span><span class="text"><b>${esc(p.name)}${tag(p)}</b><span class="hint">${esc(link(p)) || 'No stream link yet'}</span></span>${p === now ? '<span class="ok-text">✓</span>' : ''}</button>`).join('')
    + '<hr><button type="button" role="menuitem" class="plain" data-preset-new>+ New Preset…</button><button type="button" role="menuitem" class="plain" data-preset-edit>Edit This Preset</button>';
  $('#preset-name').textContent = preset;
  setRows($('#preset-list'), presets.map((p) => `<li class="${p === now ? 'on' : ''}" style="${bead(p)}"><span class="bead"></span><b>${esc(p.name)}${tag(p)}</b>
    <span class="hint">${esc(link(p))}</span>
    ${p === now ? '<span class="ok-text">In use</span>' : `<button type="button" class="small" data-preset-use="${esc(p.name)}">Use</button>`}
    <button type="button" class="small" data-preset-delete="${esc(p.name)}" ${p === presets[0] ? 'disabled title="The default preset always stays"' : 'title="Delete this preset"'}>✕</button></li>`));
  addons.render();
  if (!addons.allows(view)) showView('capture');
  openVideo.render();
  watchList.render();
}

async function changePreset(action, name, own = {}) {
  const old = S.config.preset;
  try {
    S.config = await api('POST', '/api/preset', { action, name, ...own });
    if (action !== 'delete') toast(action === 'add' ? `${name} is ready, with plain file names. Change anything else here in Settings.` : `Now using ${name}`, 'ok', action === 'add' ? 6000 : 3000);
    const fresh = S.config.preset !== old; // not when another preset was deleted
    await loadState({ fresh });
    refreshAutoFilenames();
    if (S.source) loadLoudness(true);
    return true;
  } catch (err) {
    toast(err.message, 'error');
    renderPreset();
    return false;
  }
}

/** A new show: its name, link and folders. Starts with the folders in use, and says so. */
async function newPreset(was = {}) {
  const old = S.config.preset;
  const v = { name: '', channelUrl: '', outputDir: S.config.outputDir, setsDir: S.config.setsDir, ...was };
  const val = (id) => $(`#${id}`).value.trim();
  const note = () => {
    const same = [['recordings', val('np-out') === S.config.outputDir], ['exports', val('np-sets') === S.config.setsDir]].filter(([, s]) => s).map(([n]) => n);
    $('#np-note').hidden = !same.length;
    $('#np-note').innerHTML = `<b>Same ${same.join(' and ')} folder${same.length > 1 ? 's' : ''} as ${esc(old)}.</b> Choose others, unless you want both shows' files together.`;
  };
  const ok = await dialog({
    title: 'New Preset',
    html: `<div class="fields">
      <label class="field span-4"><span class="field-label">Name</span><input id="np-name" maxlength="60" placeholder="Neon Picnic" value="${esc(v.name)}"></label>
      <label class="field span-4"><span class="field-label">Stream Link (Optional)</span><input id="np-url" placeholder="https://www.twitch.tv/…" value="${esc(v.channelUrl)}"></label>
      ${folderField('np-out', 'Recordings Folder', v.outputDir)}
      ${folderField('np-sets', 'Exports Folder', v.setsDir, { placeholder: 'Same as the recordings folder' })}
      <div id="np-note" class="folder-note span-4"></div></div>`,
    ok: 'Create Preset',
    slim: true,
    onShow: () => {
      note();
      $('#dlg-body').oninput = note;
      pickInDialog(note);
      $('#np-name').focus();
    },
  });
  $('#dlg-body').oninput = null;
  if (!ok) return;
  const own = { channelUrl: val('np-url'), outputDir: val('np-out'), setsDir: val('np-sets') };
  const name = val('np-name');
  if (await changePreset('add', name, own)) settings.show('presets');
  else newPreset({ name, ...own }); // what was typed is still there
}
dropDown($('#preset'), $('#preset-menu'));
$('#preset-menu').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  closeMenu();
  if (b.dataset.preset && b.dataset.preset !== S.config.preset) changePreset('use', b.dataset.preset);
  if ('presetNew' in b.dataset) newPreset();
  if ('presetEdit' in b.dataset) settings.show('folders');
});
$('#preset-add').addEventListener('click', () => newPreset());

/** The colors: a small picture of each, used the moment you click it. */
function renderTheme() {
  const { theme } = S.config;
  document.documentElement.dataset.theme = theme;
  $('#themes').innerHTML = THEMES.map((t) => `<label class="theme"><input type="radio" name="theme" value="${t.id}" ${t.id === theme ? 'checked' : ''}>
    <span class="look" style="--t-bg:${t.colors.bg};--t-panel:${t.colors.panel};--t-line:${t.colors.line};--t-accent:${t.colors.accent}"><i></i><b></b></span>
    <span>${t.name}</span></label>`).join('');
  for (const el of $$('[name="size"]')) el.checked = el.value === S.config.size;
  $('#resume').checked = S.config.resume;
  tl.recolor();
  colorFrame();
  sizePage(S.config.size);
}
$('#resume').addEventListener('change', async (e) => {
  try { S.config = await api('PUT', '/api/config', { resume: e.target.checked, lastView: view }); saved(); } catch (err) { toast(err.message, 'error'); }
});
$('#size').addEventListener('change', async (e) => {
  sizePage(e.target.value);
  try { S.config = await api('PUT', '/api/config', { size: e.target.value }); saved(); } catch (err) { toast(err.message, 'error'); }
});
$('#themes').addEventListener('change', async (e) => {
  const theme = e.target.value;
  document.documentElement.dataset.theme = theme;
  tl.recolor();
  colorFrame();
  try { S.config = await api('PUT', '/api/config', { theme }); saved(); } catch (err) { toast(err.message, 'error'); }
});
$('#preset-list').addEventListener('click', async (e) => {
  const use = e.target.closest('[data-preset-use]');
  const del = e.target.closest('[data-preset-delete]');
  if (use) changePreset('use', use.dataset.presetUse);
  if (del && await dialog({ title: `Delete the Preset ${del.dataset.presetDelete}?`, html: '<p>Only its settings are deleted. Recordings and sets stay.</p>', ok: 'Delete', danger: true })) changePreset('delete', del.dataset.presetDelete);
});
/** A folder or file name from Settings. True if it was saved. */
async function saveSettings(patch) {
  try {
    S.config = await api('PUT', '/api/config', patch);
    fillSettings(patch); // as they were saved, like ~ written out
    saved();
    renderFolders();
    renderPreset();
    refreshFiles();
    refreshAutoFilenames();
    return true;
  } catch (err) {
    toast(err.message, 'error');
    return false;
  }
}

function renderTools() {
  const t = S.tools;
  if (!t) return;
  $('#ytdlp-missing').hidden = t.ytdlp.ok || !S.streams.some((s) => s.tool === 'yt-dlp');
  $('#ytdlp-missing').textContent = `yt-dlp isn't working on this computer. ${S.platform.install}`;
  source.renderStreams();
  const problems = [];
  if (!t.streamlink.ok) problems.push('streamlink isn\'t working, so capture won\'t start.');
  if (!t.ffmpeg.ok) problems.push('ffmpeg isn\'t working, so converting and cutting won\'t work.');
  if (!t.ffprobe.ok) problems.push('ffprobe isn\'t working, so the cutter can\'t read video lengths.');
  if (problems.length && S.platform.install) problems.push(S.platform.install);
  const warn = $('#tool-warn');
  warn.hidden = !problems.length;
  warn.innerHTML = problems.map(esc).join(' ') + (problems.length ? ' <button class="small" id="tools-check">Check Again</button>' : '');
}
const addons = addOns({ S, kit: { getState: () => S, recordingOf, exportable: () => exportable(), showView, showWay, fillStreams: (x) => source.fillStreams(x), download: (videos) => downloadVideos(videos, { quality: S.config.videoQuality, free: S.space.recordings, fixFor }) } });
const updates = toolUpdates({ S });
const addonsHere = addonList({ S });
const app = appUpdate({ S });
const watchList = watchPanel({ S });

// ---- notifications: a message in here, and the app's icon blinks (desktop/main.mjs) ----
function renderNotify() {
  $('#notify-on').checked = S.config.notify;
  $('#notify-try').hidden = !S.config.notify;
}
$('#notify-on').addEventListener('change', async (e) => {
  try { S.config = await api('PUT', '/api/config', { notify: e.target.checked }); saved(); } catch (err) { toast(err.message, 'error'); }
  renderNotify();
});
$('#notify-try').addEventListener('click', () => api('POST', '/api/notify/try').catch((err) => toast(err.message, 'error')));

$('#tool-warn').addEventListener('click', async (e) => {
  if (e.target.id !== 'tools-check') return;
  e.target.disabled = true; // the answer draws it again
  try {
    await api('POST', '/api/tools/check', { autoFix: true });
    if (S.source) loadLoudness(true); // it may work now
  } catch (err) { toast(err.message, 'error'); }
});

// ---------------------------------------------------------------------------
// cutter: source
// ---------------------------------------------------------------------------

const video = $('#video');

const openVideo = openVideoWindow({
  S,
  open: async (file) => {
    if (file === S.source) closeSource(); // there was another one by that name
    await refreshFiles();
    const loaded = selectSource(file);
    showView('cut');
    await loaded;
  },
});

/** An add-on for one show may have no Open Video: then it hides the button in Source. */
const canOpen = () => getComputedStyle($('#open-video')).display !== 'none';
$('#open-video').addEventListener('click', () => openVideo.show({ choose: true }));

// ---- a video dropped anywhere on the window ----
const hasFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
for (const type of ['dragenter', 'dragover']) window.addEventListener(type, (e) => {
  if (!hasFile(e)) return;
  e.preventDefault();
  const may = window.kandi?.pathOf && S.config && !dlg.open && canOpen();
  e.dataTransfer.dropEffect = may ? 'copy' : 'none';
  document.documentElement.classList.toggle('dropping', Boolean(may));
});
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.documentElement.classList.remove('dropping'); });
window.addEventListener('drop', (e) => {
  if (!hasFile(e)) return;
  e.preventDefault(); // or the window would open it by itself
  document.documentElement.classList.remove('dropping');
  const path = window.kandi?.pathOf?.(e.dataTransfer.files[0]);
  if (!path || !S.config || dlg.open || !canOpen()) return;
  openVideo.show();
  openVideo.take(path);
});

function sourceFiles() {
  return S.files.filter((f) => /\.(mp4|mkv)$/i.test(f.name));
}

/** The recording of a numbered event. */
function recordingOf(number, ext) {
  return S.files.find((f) => f.name.toLowerCase().endsWith(ext) && Number(eventFromFile(S.config.captureName, f.name)) === Number(number));
}

/** The videos to choose from. Nothing ever opens by itself: not at the start, and not after another one was closed or deleted. */
function renderSourceSelect() {
  if (!S.config) return; // still loading
  const files = sourceFiles();
  $('#cut-empty').hidden = Boolean(S.source);
  $('#cut-main').hidden = !S.source;
  const sel = $('#cut-source');
  // Full recordings first, then everything else (exported sets).
  const full = files.filter((f) => S.files.some((ts) => ts.name === f.name.replace(/\.[^.]+$/, '.ts')) || eventFromFile(S.config.captureName.replace('{event}', ''), f.name));
  const other = files.filter((f) => !full.includes(f));
  const opt = (f) => `<option value="${esc(f.name)}">${esc(f.name.replace(/\.mp4$/i, ''))}</option>`;
  const html = (S.source ? '' : '<option value="">Choose a Video…</option>') + (full.length ? `<optgroup label="Full Recordings">${full.map(opt).join('')}</optgroup>` : '')
    + (other.length ? `<optgroup label="Other Videos">${other.map(opt).join('')}</optgroup>` : '');
  if (sel.dataset.html !== html) { sel.innerHTML = html; sel.dataset.html = html; } // an open list would jump
  if (S.source && files.some((f) => f.name === S.source)) sel.value = S.source;
  // The newest three, to start with.
  const recent = [...full, ...other].sort((a, b) => b.mtime - a.mtime).slice(0, 3);
  $('#cut-open').hidden = !canOpen();
  $('#cut-title').textContent = canOpen() ? 'Drop a Video Here' : recent.length ? 'Pick a Recording' : 'No Recordings Yet';
  $('#cut-recent-label').hidden = !recent.length || !canOpen();
  if ($('#view-cut').hidden || S.source) return; // their pictures are only made when somebody looks
  setRows($('#cut-recent'), recent.map((f) => `<li><button type="button" data-recent="${esc(f.name)}"><img data-still="${stillUrl(f)}" alt=""><b>${esc(f.name.replace(/\.[^.]+$/, ''))}</b><span>${dayOf(f.mtime)} · ${formatBytes(f.size)}</span></button></li>`));
  loadStills();
}
$('#cut-recent').addEventListener('click', (e) => { const b = e.target.closest('[data-recent]'); if (b) selectSource(b.dataset.recent); });
$('#cut-recent').addEventListener('error', (e) => { const none = document.createElement('i'); none.className = 'no-pic'; e.target.replaceWith(none); }, true); // no picture in it, but as much room
$('#cut-recent').addEventListener('contextmenu', (e) => {
  const b = e.target.closest('[data-recent]');
  if (!b) return;
  e.preventDefault();
  files.menu(b, b.dataset.recent, { x: e.clientX, y: e.clientY });
});
$('#cut-open').addEventListener('click', () => openVideo.show({ choose: true }));
$('#cut-all').addEventListener('click', () => showView('files'));

$('#cut-source').addEventListener('change', (e) => selectSource(e.target.value));

$('#cut-close').addEventListener('click', async () => {
  const copy = S.files.find((f) => f.name === S.source && f.copyOf);
  closeSource();
  if (!copy || [...S.jobs.values()].some((j) => j.file === copy.name && ['queued', 'running'].includes(j.status))) return;
  const ok = await dialog({
    title: 'Delete the Working Copy?',
    html: `<p>To cut this video, KandiCUT copied it from another disk. The copy takes <b>${formatBytes(copy.size)}</b>.</p><p>Your original stays where it is: <code>${esc(copy.copyOf)}</code>. Your sets are saved too, and come back when you open it again with the same event name.</p>`,
    ok: 'Delete the Copy', cancel: 'Keep It', slim: true,
  });
  if (!ok) return;
  try { await api('POST', '/api/files/delete-copy', { name: copy.name }); toast(`Deleted the copy. ${formatBytes(copy.size)} is free again.`, 'ok'); } catch (err) { toast(err.message, 'error', 8000); }
  await refreshFiles().catch(() => {});
});

/** Put the open video away. Its sets are saved first. */
function closeSource() {
  flushSave();
  S.source = '';
  S.loading = S.opening = false;
  S.duration = 0;
  S.info = null;
  S.loudness = S.wave = null;
  S.silent = false;
  S.showEnd = null;
  S.showStart = null;
  S.segments = [];
  S.selected = null;
  doneWith('typing', 'video');
  history.reset();
  renderHistory();
  video.removeAttribute('src');
  video.load();
  wanted = null;
  $('#timecode').value = formatTime(0);
  sayFormat('');
  $('#cut-saved').textContent = '';
  $('#cut-close').disabled = $('#cut-event').disabled = $('#play').disabled = true;
  S.event = $('#cut-event').value = '';
  $('#duration').textContent = '';
  renderSets();
  renderSetsTarget();
  renderWarnings();
  renderLoudStatus();
  renderSourceSelect();
  requestDraw();
}

function sayFormat(text) {
  $('#src-info').textContent = text;
  $('#src-box').hidden = !text;
}

async function selectSource(name) {
  if (!S.config || !name || name === S.source) return;
  flushSave();
  const first = !S.source;
  S.source = name;
  if (first) renderSourceSelect(); // the editor, and no Choose a Video in its list
  $('#cut-source').value = name;
  $('#cut-close').disabled = $('#cut-event').disabled = $('#play').disabled = false;
  S.duration = 0;
  S.info = null;
  S.loudness = S.wave = null;
  S.silent = false;
  S.showEnd = null;
  S.showStart = null;
  S.segments = [];
  S.selected = null;
  S.unreadable = S.cantPlay = false;
  doneWith('typing', 'video');
  history.reset();
  renderHistory();
  wanted = null;
  $('#timecode').value = formatTime(0);
  video.src = `/media/${encodeURIComponent(name)}`;
  sayFormat('Loading…');
  renderSets();
  requestDraw();

  // The saved sets first: reading a big video can take a while, and nothing may be saved over them before they're here.
  S.loading = S.opening = true;
  const probing = api('GET', `/api/probe?file=${encodeURIComponent(name)}`).catch((err) => { if (S.source === name) toast(err.message, 'error', 8000, { until: 'video' }); return null; });
  const proj = await api('GET', `/api/project?source=${encodeURIComponent(name)}`).catch((err) => { toast(`Couldn't read the saved sets, so changes aren't saved: ${err.message}`, 'error', 9000); return null; });
  if (S.source !== name) return;
  S.loading = !proj;
  S.opening = false;
  const p = proj?.project;
  S.event = p?.event || eventFromFile(S.config.captureName, name) || name.replace(/\.[^.]+$/, '');
  $('#cut-event').value = S.event;
  renderSetsTarget();
  // Names nobody typed follow the pattern in use now, not the one of when they were saved.
  S.segments = (p?.segments || []).map((s) => ({ ...s, id: ++segSeq, filename: s.customFile ? withExt(s.filename, setExt()) : autoName(s) }));
  S.selected = S.segments[0]?.id ?? null;
  history.reset(snapshot());
  sayStored(p?.savedAt);
  renderSets();
  requestDraw();
  const info = await probing;
  if (S.source !== name) return;
  if (info) {
    S.duration = info.duration;
    S.info = info;
    const v = info.video ? `${info.video.width}×${info.video.height} ${info.video.codec}` : 'no video';
    sayFormat(`${v} · ${info.audio?.codec ?? 'no audio'}`);
    $('#duration').textContent = `/ ${formatTime(info.duration)}`;
    renderWarnings();
  } else { S.unreadable = true; sayFormat(''); }
  sayCantPlay();
  S.silent = Boolean(info && !info.audio);
  loadLoudness(Boolean(info?.audio)); // nothing to read without sound, or in a video that can't be read
}

async function loadLoudness(startIfMissing = false) {
  const name = S.source;
  const { data } = await api('GET', `/api/loudness?file=${encodeURIComponent(name)}`).catch(() => ({}));
  if (S.source !== name) return;
  S.loudness = data?.levels || null;
  S.wave = readWave(data || {});
  S.showEnd = findShowEnd(S.loudness);
  S.showStart = findShowStart(S.loudness);
  renderWarnings();
  if (!S.wave && startIfMissing && !loudJob()) {
    await api('POST', '/api/loudness', { file: name }).catch((err) => toast(`Audio analysis: ${err.message}`, 'error'));
  }
  renderLoudStatus();
  requestDraw();
}

function loudJob() {
  return [...S.jobs.values()].find((j) => j.type === 'loudness' && j.file === S.source && ['queued', 'running'].includes(j.status));
}

function renderLoudStatus() {
  const j = loudJob();
  const el = $('#loud-status');
  el.dataset.state = S.wave ? 'done' : j ? 'busy' : S.silent ? 'none' : 'missing';
  if (!S.source || S.wave || S.silent) el.textContent = '';
  else if (j) el.textContent = j.status === 'queued' ? 'Reading the Sound Next…' : `Reading the Sound… ${Math.round(j.progress * 100)}%`;
  else el.innerHTML = '<button class="link" id="loud-run">Read the Sound</button>';
  $('#loud-run')?.addEventListener('click', () => api('POST', '/api/loudness', { file: S.source }).catch((err) => toast(err.message, 'error')));
}

$('#cut-event').addEventListener('input', (e) => {
  S.event = e.target.value.trim();
  renderSetsTarget();
  refreshAutoFilenames();
  scheduleSave();
});

// ---------------------------------------------------------------------------
// cutter: sets
// ---------------------------------------------------------------------------

/** Set files end in what the export format makes. */
const setExt = () => (S.config ? extOf(S.config.exportAs) : 'mp4');

function autoName(seg) {
  return withExt(fillTemplate(S.config?.setTemplate || '{artist}.mp4', { artist: seg.name, event: S.event }), setExt());
}

function refreshAutoFilenames() {
  for (const s of S.segments) s.filename = s.customFile ? withExt(s.filename, setExt()) : autoName(s);
  renderSets();
}

function sortSegments() {
  S.segments.sort((a, b) => a.start - b.start || a.end - b.end);
}

function selectedSeg() {
  return S.segments.find((s) => s.id === S.selected);
}

/** Says so when no video is open, and what to do about it. `then` is what the button is for. */
function noVideo(then) {
  if (S.source) return false;
  hint(`No video is open. Open one first, then ${then}.`);
  return true;
}
const stillReading = () => hint('The video is still being read. Try again in a moment.');

const labelOf = (s) => s.name.trim() || `Set ${S.segments.indexOf(s) + 1}`;

/** New set at the playhead. If the playhead is inside a set, that set now ends here. */
function addSetAtPlayhead() {
  if (noVideo('add your sets')) return;
  if (S.opening) return toast('The saved sets are still being read. Try again in a moment.', 'info');
  if (S.unreadable && !S.duration) return toast("This video can't be read, so there's nothing to cut.", 'error', 7000, { until: 'video' });
  const t = Math.round(playhead() * 10) / 10;
  const dur = S.duration || video.duration || t + 3600;
  const here = S.segments.find((s) => s.enabled !== false && Math.abs(s.start - t) < 0.1);
  if (here) return choose(here); // the second click of a double-click, or N once more
  if (dur - t < 0.5) return hint('This is the end of the video. Go to where the set starts first.');
  const containing = S.segments.find((s) => s.enabled !== false && s.start < t && s.end > t);
  const nextStart = Math.min(dur, ...S.segments.filter((s) => s.start > t).map((s) => s.start));
  const seg = { id: ++segSeq, name: '', start: t, end: containing ? containing.end : nextStart, enabled: true, customFile: false };
  if (containing) containing.end = t;
  seg.filename = autoName(seg);
  S.segments.push(seg);
  sortSegments();
  changed();
  choose(seg);
}
/** Select a set, with the cursor in its name. */
function choose(seg) {
  S.selected = seg.id;
  renderSets();
  requestDraw();
  setTimeout(() => $(`.set[data-id="${seg.id}"] input.name`)?.focus(), 0);
}
$('#set-add').addEventListener('click', addSetAtPlayhead);

/** Sets from a lineup that somebody posted: the app knows when the recording started. */
$('#lineup').addEventListener('click', once(async () => {
  if (noVideo('paste your set times')) return;
  const name = S.source;
  if (!S.duration || S.loading) return stillReading();
  const start = await api('GET', `/api/recording?file=${encodeURIComponent(name)}`).catch(() => ({ startedAt: null, endedAt: null, drops: [] }));
  const known = await addons.now()?.timesFor?.(name, start, S.duration).catch(() => null); // a festival's add-on may know them
  if (S.source !== name) return;
  const answer = await askLineup({ text: known?.text || '', start, duration: S.duration, zone: known?.zone || S.config.timeZone, showEnd: S.showEnd, stageHint: name, replaces: S.segments.length });
  if (!answer || S.source !== name) return;
  S.segments = answer.sets.map((s) => {
    const seg = { id: ++segSeq, name: s.name, start: Math.round(s.start * 10) / 10, end: Math.round(s.end * 10) / 10, enabled: true, customFile: false };
    seg.filename = autoName(seg);
    return seg;
  });
  sortSegments();
  S.selected = S.segments[0]?.id ?? null;
  changed();
  toast(`Made ${answer.sets.length} set${answer.sets.length > 1 ? 's' : ''}.${answer.missed ? ` ${answer.missed} ${answer.missed > 1 ? "aren't" : "isn't"} in this recording.` : ''} Artists rarely start on the minute, so check each cut.`, 'ok', 8000);
  source.saveZone(answer.zone);
}));

function setEdge(seg, edge, t) {
  if (noVideo('add your sets')) return;
  if (!seg) return hint('Select a set first (or press N to add one)', 'info', 2500);
  t = Math.max(0, Math.min(S.duration || t, Math.round(t * 1000) / 1000));
  if (edge === 'start') seg.start = t; else seg.end = t;
  sortSegments();
  changed();
}

function changed() {
  renderSets();
  requestDraw();
  scheduleSave();
}

/** One set. What depends on its place or its choices is filled in by renderSets(). */
const setRow = (id) => `<li class="set" data-id="${id}">
      <div class="set-row">
        <span class="num bead"></span>
        <input class="name" data-f="name" placeholder="Artist">
        <span class="from"></span><span class="to"></span><span class="len" title="Length of the set"></span>
        <input type="checkbox" class="sw" data-f="enabled" title="Export this set" aria-label="Export this set">
      </div>
      <div class="set-more">
        <div class="edge">
          <input class="t" data-f="start" title="Start" aria-label="Start">
          <span class="seek-group"><button data-act="set-start" title="Move the start to the playhead (I)" aria-label="Use Playhead">${icon('pin', 15)}</button><button data-act="go-start" title="Go to the start" aria-label="Go">${icon('play', 13)}</button></span>
        </div>
        <div class="edge">
          <input class="t" data-f="end" title="End" aria-label="End">
          <span class="seek-group"><button data-act="set-end" title="Move the end to the playhead (O)" aria-label="Use Playhead">${icon('pin', 15)}</button><button data-act="go-end" title="Go to 10 seconds before the end" aria-label="Go">${icon('play', 13)}</button></span>
        </div>
        <input class="fn" data-f="filename" title="File Name" aria-label="File Name">
        <button class="ic" data-act="more" title="More" aria-label="More" aria-haspopup="menu">${icon('more')}</button>
      </div>
    </li>`;

/** Rows are changed in place, never made again: leaving a time box draws the list, and the button you left it for has to be there still when the click ends. */
function renderSets() {
  const list = $('#sets');
  renderExport();
  if (!S.segments.length) {
    list.innerHTML = `<li class="hint">Go to where the first artist starts and press <kbd>N</kbd>.</li>`;
    renderWarnings();
    return;
  }
  const focused = document.activeElement;
  const old = new Map([...list.children].map((li) => [li.dataset.id, li]));
  S.segments.forEach((s, i) => {
    s.color = COLORS[i % COLORS.length];
    let li = old.get(String(s.id));
    old.delete(String(s.id));
    if (!li) {
      const box = document.createElement('template');
      box.innerHTML = setRow(s.id);
      li = box.content.firstElementChild;
    }
    const off = s.enabled === false;
    li.classList.toggle('selected', s.id === S.selected);
    li.classList.toggle('off', off);
    li.style.setProperty('--c', s.color);
    $('.num', li).textContent = i + 1;
    for (const [f, value] of Object.entries({ name: s.name, start: formatTime(s.start, true), end: formatTime(s.end, true), filename: s.filename })) {
      const el = $(`[data-f="${f}"]`, li);
      if (el.value !== value) el.value = value;
    }
    $('[data-f="enabled"]', li).checked = !off;
    li.style.setProperty('--next', COLORS[(i + 1) % COLORS.length]);
    const texts = { '.from': formatTime(s.start), '.to': formatTime(s.end), '.len': formatTime(Math.max(0, s.end - s.start)).replace(/^(00:0?|0)/, '') };
    for (const [q, text] of Object.entries(texts)) if ($(q, li).textContent !== text) $(q, li).textContent = text;
    if (list.children[i] !== li) list.insertBefore(li, list.children[i] || null);
  });
  for (const li of old.values()) li.remove();
  if (focused !== document.activeElement && focused.isConnected) focused.focus(); // its row moved
  renderWarnings();
}

/** Export says how many sets it makes. */
function renderExport() {
  const n = exportable().length;
  $('#export').textContent = !n || (n === S.segments.length && n > 1) ? 'Export All Sets' : `Export ${n} Set${n > 1 ? 's' : ''}`;
}

const setsEl = $('#sets');
setsEl.addEventListener('click', (e) => {
  const li = e.target.closest('.set');
  if (!li) return;
  const seg = S.segments.find((s) => s.id === Number(li.dataset.id));
  if (S.selected !== seg.id && !e.target.matches('.sw')) { // a switch is only switched: its row would move away from the mouse
    S.selected = seg.id;
    for (const el of $$('.set', setsEl)) el.classList.toggle('selected', el === li);
    requestDraw();
  }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'more') { const b = e.target.closest('button'); openSetMenu(b, seg, { under: b, end: true }, { focus: e.detail === 0 }); }
  if (act === 'set-start') setEdge(seg, 'start', playhead());
  if (act === 'set-end') setEdge(seg, 'end', playhead());
  if (act === 'go-start') seek(seg.start);
  if (act === 'go-end') seek(Math.max(seg.start, seg.end - 10));
});

// ---- what else can be done with a set: behind its … and on a right-click ----
const setActs = {
  merge(seg) {
    const prev = S.segments[S.segments.indexOf(seg) - 1];
    if (!prev) return;
    prev.end = Math.max(prev.end, seg.end);
    if (!prev.name.trim() && seg.name.trim()) {
      prev.name = seg.name;
      if (!prev.customFile) prev.filename = autoName(prev);
    }
    S.segments = S.segments.filter((s) => s !== seg);
    S.selected = prev.id;
    changed();
  },
  'auto-fn'(seg) { seg.customFile = false; seg.filename = autoName(seg); changed(); },
  del(seg) { S.segments = S.segments.filter((s) => s !== seg); S.selected = null; changed(); },
};
function openSetMenu(button, seg, at, opts) {
  const item = (act, text, more) => ({ act, text, ...more, run: () => { if (S.segments.includes(seg)) setActs[act](seg); } });
  popMenu(button, [S.segments.indexOf(seg) > 0 && item('merge', 'Merge Up'), seg.customFile && item('auto-fn', 'Automatic File Name'), item('del', 'Delete Set', { danger: true })], at, opts);
}
setsEl.addEventListener('contextmenu', (e) => {
  const li = e.target.closest('.set');
  if (!li || isText(e.target) && e.target.selectionStart !== e.target.selectionEnd) return;
  e.preventDefault();
  openSetMenu($('[data-act="more"]', li), S.segments.find((s) => s.id === Number(li.dataset.id)), { x: e.clientX, y: e.clientY });
});
setsEl.addEventListener('scroll', () => closeMenu());
dropDown($('#export-more'), $('#export-menu'));
$('#export-menu').addEventListener('click', () => closeMenu());
dropDown($('#keys'), $('#keys-menu'));
niceSelect($('#cut-source'));
niceSelect($('#rate'), { end: true });

setsEl.addEventListener('input', (e) => {
  const li = e.target.closest('.set');
  const seg = S.segments.find((s) => s.id === Number(li?.dataset.id));
  if (!seg) return;
  const f = e.target.dataset.f;
  if (f === 'name') {
    seg.name = e.target.value;
    if (!seg.customFile) {
      seg.filename = autoName(seg);
      $('[data-f="filename"]', li).value = seg.filename;
    }
    renderWarnings();
    requestDraw();
    scheduleSave();
  } else if (f === 'filename') {
    seg.filename = e.target.value;
    seg.customFile = true;
    renderWarnings();
    scheduleSave();
  } else if (f === 'enabled') {
    seg.enabled = e.target.checked;
    li.classList.toggle('off', !seg.enabled);
    renderExport();
    renderWarnings();
    requestDraw();
    scheduleSave();
  }
});

setsEl.addEventListener('change', (e) => {
  const f = e.target.dataset.f;
  if (f !== 'start' && f !== 'end') { if (f === 'filename') refreshAutoFilenames(); return; }
  const seg = S.segments.find((s) => s.id === Number(e.target.closest('.set').dataset.id));
  const t = parseTime(e.target.value);
  if (!Number.isFinite(t)) { hint('Use a time like 01:06:00 or 1:06:00.5', 'error'); renderSets(); return; }
  setEdge(seg, f, t);
});

setsEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('input')) e.target.blur();
});

function renderWarnings() {
  const w = [];
  const on = S.segments.filter((s) => s.enabled !== false);
  const seen = new Map();
  on.forEach((s, i) => {
    const label = labelOf(s);
    if (!s.name.trim()) w.push(`${label} has no artist name.`);
    if (s.end <= s.start) w.push(`${label} ${s.end < s.start ? 'ends before it starts' : 'ends where it starts'}.`);
    if (S.showStart !== null && i === 0 && s.start < S.showStart - 5) w.push(`${label} includes ${formatTime(S.showStart - s.start)} of waiting-room music (the show starts at ${formatTime(S.showStart)}).`);
    if (S.showEnd !== null && i === on.length - 1 && s.end > S.showEnd + 5) w.push(`${label} runs ${formatTime(s.end - S.showEnd)} past the end of the show (the audio stops at ${formatTime(S.showEnd)}).`);
    if (S.duration && s.end > S.duration + 0.5) w.push(`${label} ends after the video does (${formatTime(S.duration)}). It will stop at the end of the video.`);
    const key = s.filename.trim().toLowerCase();
    if (!s.name.trim()) { /* already warned: its file name is a placeholder */ } else if (seen.has(key)) w.push(`${label} and ${seen.get(key)} both export to ${s.filename}. The second would overwrite the first.`);
    else seen.set(key, label);
    if (!S.setsSeparate && key === S.source.toLowerCase()) w.push(`${label} would overwrite the source video.`);
    const next = on[i + 1];
    if (next) {
      const nextLabel = labelOf(next);
      if (next.start < s.end - 0.05) w.push(`${label} overlaps ${nextLabel} by ${formatTime(s.end - next.start)}.`);
      else if (next.start - s.end > 1) w.push(`${formatTime(next.start - s.end)} between ${label} and ${nextLabel} isn't in any set.`);
    }
  });
  $('#warnings').innerHTML = w.map((t) => `<div>⚠ ${esc(t)}</div>`).join('');
}

// ---- undo and redo ----
/** The sets as text. Automatic file names aren't in it, nor the ending of typed ones: they follow from the rest. */
const snapshot = () => JSON.stringify({ event: S.event, segments: S.segments.map(({ color, filename, ...s }) => (s.customFile ? { ...s, filename: withoutExt(filename) } : s)) });
function renderHistory() {
  $('#undo').disabled = !history.canUndo;
  $('#redo').disabled = !history.canRedo;
}
function goBack(state) {
  if (!state || S.loading) return;
  const { event, segments } = JSON.parse(state);
  S.event = event;
  $('#cut-event').value = event;
  S.segments = segments.map((s) => ({ ...s, filename: s.customFile ? withExt(s.filename, setExt()) : autoName(s) }));
  if (!selectedSeg()) S.selected = null;
  renderSetsTarget();
  changed();
}
const undo = () => goBack(history.undo());
const redo = () => goBack(history.redo());
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
const isText = (el) => el?.matches?.('textarea, input:not([type="checkbox"], [type="radio"], [type="range"])');

// ---- saving ----
let saveTimer = null;
function scheduleSave() {
  if (S.loading || !S.source) return; // without a video there's nothing to save, or to undo
  const box = isText(document.activeElement) ? document.activeElement : null;
  const field = box?.id === 'cut-event' ? 'event' : box?.closest('.set') ? `${box.closest('.set').dataset.id}:${box.dataset.f}` : null;
  history.record(snapshot(), field);
  renderHistory();
  clearTimeout(saveTimer);
  $('#cut-saved').textContent = 'Saving…';
  saveTimer = setTimeout(flushSave, 700);
}
function sayStored(at) {
  $('#cut-saved').textContent = at ? 'Saved' : '';
  $('#cut-saved').title = at ? new Date(at).toLocaleString() : '';
}
function flushSave() {
  if (!saveTimer || !S.source) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  const segments = S.segments.map(({ id, color, ...s }) => s);
  api('PUT', '/api/project', { source: S.source, event: S.event, segments })
    .then((r) => sayStored(r.savedAt))
    .catch((err) => toast(`Couldn't save: ${err.message}`, 'error'));
}
window.addEventListener('beforeunload', flushSave);

// ---- export ----
$('#extras-change').addEventListener('click', async () => {
  const extras = await askExtras({ now: S.config.extras, exportAs: S.config.exportAs });
  if (!extras) return;
  try { S.config = await api('PUT', '/api/config', { extras }); } catch (err) { return toast(err.message, 'error'); }
  renderSetsTarget();
  renderSets();
});

$('#copy-tracklist').addEventListener('click', () => {
  if (noVideo('add your sets')) return;
  const sets = exportable();
  if (!sets.length) return hint('Add at least one set first', 'error');
  showTracklist({ sets });
});

// ---- clips ----
const makeClip = once(async () => {
  if (noVideo('make a clip')) return;
  if (!S.duration) return stillReading();
  const [source, event] = [S.source, S.event];
  video.pause();
  await refreshFiles().catch(() => {});
  const artistAt = (t) => S.segments.find((s) => s.start <= t && s.end > t)?.name.trim() || '';
  const taken = (name) => S.setFiles.some((f) => f.name.toLowerCase() === name.toLowerCase()) || [...S.jobs.values()].some((j) => ['queued', 'running'].includes(j.status) && j.target?.toLowerCase().endsWith(name.toLowerCase()));
  const nameFor = (t) => {
    const base = fileSafe([artistAt(t), event].filter(Boolean).join(' - ')) || 'Clip';
    for (let i = 1; ; i++) if (!taken(`${base} - Clip ${i}.mp4`)) return `${base} - Clip ${i}`;
  };
  const clip = await askClip({ video, start: playhead(), duration: S.duration, seek, nameFor, artistAt, dir: S.setsDir });
  if (!clip) return;
  const file = withExt(fileSafe(clip.name).replace(/^\.+/, ''), 'mp4'); // as the server calls it
  const overwrite = taken(file) && await dialog({ title: 'Replace That File?', html: `<p><b>${esc(file)}</b> is already in the Exports Folder.</p>`, ok: 'Replace', danger: true, slim: true });
  if (taken(file) && !overwrite) return;
  try {
    await api('POST', '/api/clip', { ...clip, source, event, artist: artistAt(clip.start), overwrite });
    toast(`Making ${file}. Jobs shows when it's done.`, 'ok');
  } catch (err) { toast(err.message, 'error', 9000); }
});
$('#clip').addEventListener('click', makeClip);

async function changeFormat() {
  let [now, problem] = [S.config.exportAs, ''];
  for (;;) {
    now = await askFormat({ now, problem, info: recordingInfo(), sets: exportable(), card: S.tools?.gpu });
    if (!now) return;
    try {
      S.config = await api('PUT', '/api/config', { exportAs: now });
      break;
    } catch (err) { problem = err.message; }
  }
  renderSetsTarget();
  refreshAutoFilenames();
  scheduleSave();
}
$('#format-change').addEventListener('click', changeFormat);
const recordingInfo = () => ({ video: S.info?.video || null, source: sourceRate(S.files.find((f) => f.name === S.source), S.duration) });

/** A set without any length can't be made. Says which one, and goes there. */
function badTimes() {
  const bad = S.segments.find((s) => s.enabled !== false && s.end <= s.start);
  if (!bad) return false;
  S.selected = bad.id;
  renderSets();
  requestDraw();
  $(`.set[data-id="${bad.id}"]`)?.scrollIntoView({ block: 'nearest' });
  hint(`${labelOf(bad)} ${bad.end < bad.start ? 'ends before it starts' : 'ends where it starts'}. Fix its times first, or turn it off.`, 'error', 8000);
  return true;
}

function exportable() {
  return S.segments.filter((s) => s.enabled !== false).map(({ name, start, end, filename }) => ({ name, start, end, filename }));
}

$('#export').addEventListener('click', once(async () => {
  if (noVideo('add your sets')) return;
  if (!exportable().length) return hint('Add at least one set first', 'error');
  if (badTimes()) return;
  flushSave();
  // The format, the folder and the loudness can be changed right there, and then it asks again.
  for (let answer = 'again'; answer; ) {
    const now = await lookBeforeExport();
    answer = await askExport({ ...now, setLevel });
    if (answer === 'format') await changeFormat();
    if (answer === 'folder') await changeSetsDir();
    if (answer !== true) continue;
    try {
      await api('POST', '/api/export', { source: S.source, event: S.event, segments: now.segments, overwrite: now.files.some((f) => f.replaces) });
      $('#jobs').classList.add('open');
      fitJobs();
    } catch (err) { toast(err.message, 'error', 9000); }
    return;
  }
}));

async function setLevel(level) {
  try { S.config = await api('PUT', '/api/config', { extras: { ...S.config.extras, level } }); } catch (err) { toast(err.message, 'error'); }
  renderSetsTarget();
}

/** Everything the question before an export says. */
async function lookBeforeExport() {
  await Promise.all([refreshFiles().catch(() => {}), source.loadSpace()]); // look at the folder right now, so "replaces" is accurate
  const segments = exportable();
  const { extras, exportAs } = S.config;
  const existing = new Set(S.setFiles.map((f) => f.name.toLowerCase()));
  const files = segments.map((f) => ({ ...f, color: S.segments.find((s) => s.start === f.start && s.end === f.end)?.color || COLORS[0], replaces: existing.has(f.filename.toLowerCase()) }));
  return { segments, files, extras, exportAs, dir: S.setsDir, note: folderNote(), warnings: $('#warnings').children.length, size: sizeOf(exportAs, files, recordingInfo()), free: S.space.sets };
}

/** Another Exports Folder, right where you export. */
async function changeSetsDir() {
  const dir = await browseFolder(S.setsDir);
  if (!dir) return;
  try {
    S.config = await api('PUT', '/api/config', { setsDir: dir });
    fillSettings({ setsDir: S.config.setsDir });
    await refreshFiles();
  } catch (err) { toast(err.message, 'error'); }
}
$('#export-browse').addEventListener('click', changeSetsDir);

$('#copy-cmds').addEventListener('click', async () => {
  if (noVideo('add your sets')) return;
  const segments = exportable();
  if (!segments.length) return hint('Add at least one set first', 'error');
  if (badTimes()) return;
  try {
    const { script, left } = await api('POST', '/api/export/preview', { source: S.source, event: S.event, segments });
    if (left.length) toast(`These commands leave out ${left.join(' and ')}. The Export button does that.`, 'info', 9000);
    copyText(`ffmpeg Commands${S.platform.terminal ? ` (for ${S.platform.terminal})` : ''}`, script);
  } catch (err) {
    toast(err.message, 'error');
  }
});

// ---------------------------------------------------------------------------
// player & transport
// ---------------------------------------------------------------------------

// While the player is still finding one place, only the newest other one waits its
// turn. Dragging then follows the mouse, instead of working through every spot on the way.
let wanted = null;
let rough = false; // while dragging far: the picture only has to be about right, the playhead is exact
const playhead = () => wanted ?? video.currentTime;

function seek(t, { roughly = false } = {}) {
  if (!S.source) return;
  const dur = S.duration || video.duration || 0;
  wanted = Math.max(0, Math.min(dur || t, t));
  rough = roughly;
  nextSeek();
  showTime();
  requestDraw();
}
function nextSeek() {
  if (video.seeking || wanted === null) return;
  // Streams have a whole picture every two seconds, and the player has to work through everything after the last one.
  const t = rough ? Math.max(0, Math.round(wanted / 2) * 2 + 0.05) : wanted;
  if (!rough) wanted = null;
  else if (Math.abs(video.currentTime - t) < 0.01) return; // it shows that one already
  video.currentTime = t;
}
video.addEventListener('seeked', nextSeek);
/** The dragging is over: now exactly there. */
function settle() { if (rough && wanted !== null) seek(wanted); }

function showTime() {
  if (document.activeElement !== $('#timecode')) $('#timecode').value = formatTime(playhead(), true).replace(/(\.\d)\d*$/, '$1');
}

$('#play').addEventListener('click', togglePlay);
function togglePlay() {
  if (!S.source) return; // the button is off then, but there's also Space
  if (video.paused) video.play().catch((err) => toast(err.message, 'error'));
  else video.pause();
}
video.addEventListener('click', togglePlay);
/** What the player really does. Another video, or none, stops it without a "pause". */
function showPlay() {
  $('#play').innerHTML = icon(video.paused ? 'play' : 'pause', 25);
  $('#play').setAttribute('aria-label', video.paused ? 'Play' : 'Pause');
}
for (const type of ['play', 'pause', 'playing', 'emptied', 'ended', 'error']) video.addEventListener(type, () => { showPlay(); requestDraw(); });
showPlay();
video.addEventListener('timeupdate', () => {
  showTime();
  requestDraw();
});
video.addEventListener('loadedmetadata', () => {
  if (!S.duration) { S.duration = video.duration; $('#duration').textContent = `/ ${formatTime(video.duration)}`; }
  video.playbackRate = Number($('#rate').value);
  requestDraw();
});
video.addEventListener('error', () => {
  if (video.src) { S.cantPlay = true; sayCantPlay(); }
});
/** Only for a video that can still be cut: about any other one there's a message already. */
function sayCantPlay() {
  if (S.cantPlay && S.info) toast("This video can't be played here, but you can cut it. Type the times by hand.", 'error', 8000, { until: 'video' });
}
for (const b of $$('[data-seek]')) b.addEventListener('click', () => seek(playhead() + Number(b.dataset.seek)));
$('#timecode').addEventListener('change', (e) => {
  const t = parseTime(e.target.value);
  if (Number.isFinite(t)) seek(t); else hint('Use a time like 01:06:00', 'error');
  e.target.blur();
});
$('#timecode').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
$('#rate').addEventListener('change', (e) => { video.playbackRate = Number(e.target.value); });
$('#volume').addEventListener('input', (e) => { video.volume = Number(e.target.value); video.muted = false; });
$('#mute').addEventListener('click', () => { video.muted = !video.muted; });
video.addEventListener('volumechange', () => {
  const v = video.muted ? 0 : video.volume;
  $('#volume').value = v;
  $('#mute').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/>${v ? `<path d="M15.5 9a4.2 4.2 0 0 1 0 6"/>${v > 0.5 ? '<path d="M18.2 6.3a8 8 0 0 1 0 11.4"/>' : ''}` : '<path d="M16 9.5l5 5m0-5l-5 5"/>'}</svg>`;
  $('#mute').setAttribute('aria-label', v ? 'Mute' : 'Turn the sound on');
});
video.volume = 0.7;

document.addEventListener('keydown', (e) => {
  if (view !== 'cut' || $('dialog[open]') || settings.isOpen() || menuIsOpen()) return;
  if (e.target.matches('input, select, textarea')) {
    if (e.key === 'Escape') e.target.blur();
    if (isText(e.target) || !(e.ctrlKey || e.metaKey)) return; // a text box has its own undo
  }
  if (e.ctrlKey || e.metaKey) {
    const key = e.key.toLowerCase();
    if (e.altKey || !['z', 'y'].includes(key)) return;
    e.preventDefault();
    if (key === 'y' || e.shiftKey) redo(); else undo();
    return;
  }
  if (e.repeat && !e.key.startsWith('Arrow')) return e.preventDefault(); // held down: once is enough
  const step = e.shiftKey ? 10 : e.altKey ? 1 : 5;
  const keys = {
    ' ': togglePlay,
    ArrowLeft: () => seek(playhead() - step),
    ArrowRight: () => seek(playhead() + step),
    ArrowUp: () => seek(playhead() + 60),
    ArrowDown: () => seek(playhead() - 60),
    i: () => setEdge(selectedSeg(), 'start', playhead()),
    o: () => setEdge(selectedSeg(), 'end', playhead()),
    n: addSetAtPlayhead,
    c: makeClip,
  };
  const fn = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (fn) { e.preventDefault(); fn(); }
});

// ---------------------------------------------------------------------------
// timelines
// ---------------------------------------------------------------------------

/** The slider goes from an hour to a minute, each step the same bit closer. */
const zoomSeconds = () => Math.round((3600 / 60 ** (Number($('#zoom').value) / 100)) / 10) * 10;
const ov = $('#tl-overview');
const dt = $('#tl-detail');
const tl = createTimeline({ overview: ov, detail: dt, video, playhead, state: S, zoom: { get value() { return zoomSeconds(); } }, hidden: () => $('#view-cut').hidden });
const { requestDraw, zoomSpan, detailStart } = tl;
let drag = null;
$('#zoom').addEventListener('input', requestDraw);
dt.addEventListener('wheel', (e) => {
  if (!e.deltaY) return;
  e.preventDefault();
  $('#zoom').value = Number($('#zoom').value) - Math.sign(e.deltaY) * 4;
  requestDraw();
}, { passive: false });

// ---- the panels, as large as you like ----
const PANELS = { sets: { css: '--sets-w', size: () => $('.sets-col').offsetWidth }, timeline: { css: '--tl-h', size: () => $('.timeline-block').offsetHeight } };
function sizePanels() {
  for (const [k, p] of Object.entries(PANELS)) if (S.config.panels[k]) $('#cut-main').style.setProperty(p.css, `${S.config.panels[k]}px`); else $('#cut-main').style.removeProperty(p.css);
}
async function keepPanel(k, px) {
  S.config.panels = { ...S.config.panels, [k]: px };
  sizePanels();
  await api('PUT', '/api/config', { panels: S.config.panels }).catch((err) => toast(err.message, 'error'));
}
for (const el of $$('[data-split]')) {
  const k = el.dataset.split;
  let from = null;
  el.addEventListener('pointerdown', (e) => { if (e.button) return; el.setPointerCapture(e.pointerId); from = { at: k === 'sets' ? e.clientX : e.clientY, size: PANELS[k].size(), moved: false }; });
  el.addEventListener('pointermove', (e) => {
    if (!from) return;
    from.moved = true;
    $('#cut-main').style.setProperty(PANELS[k].css, `${Math.max(1, from.size + (from.at - (k === 'sets' ? e.clientX : e.clientY)) / (el.currentCSSZoom || 1))}px`);
  });
  const done = () => { if (from?.moved) keepPanel(k, PANELS[k].size()); from = null; }; // as it came out, not as far as the mouse went
  el.addEventListener('pointerup', done);
  el.addEventListener('pointercancel', done);
  el.addEventListener('dblclick', () => keepPanel(k, 0));
}
const sized = new ResizeObserver(requestDraw);
for (const el of $$('.tl-box')) sized.observe(el);

// ---- timeline mouse ----
function timeAt(canvas, clientX, from, to) {
  const r = canvas.getBoundingClientRect();
  return from + ((clientX - r.left) / r.width) * (to - from);
}

function edgeNear(clientX) {
  const span = zoomSpan();
  const left = detailStart();
  const r = dt.getBoundingClientRect();
  const pxPerSec = r.width / span;
  let best = null;
  for (const s of S.segments) {
    for (const edge of ['start', 'end']) {
      const ex = r.left + (s[edge] - left) * pxPerSec;
      const d = Math.abs(ex - clientX);
      if (d <= 6 && (!best || d < best.d)) best = { seg: s, edge, d };
    }
  }
  return best;
}

const onBead = (e) => { const r = dt.getBoundingClientRect(); const z = r.width / dt.clientWidth; return tl.onBead((e.clientX - r.left) / z, (e.clientY - r.top) / z); };
dt.addEventListener('pointermove', (e) => {
  if (drag) return;
  dt.style.cursor = onBead(e) ? 'grab' : edgeNear(e.clientX) ? 'ew-resize' : 'pointer';
});

dt.addEventListener('pointerdown', (e) => {
  if (!S.duration || e.button) return; // only the left button goes somewhere or moves an edge
  const held = onBead(e); // it's on top, also of an edge
  const hit = held ? null : edgeNear(e.clientX);
  dt.setPointerCapture(e.pointerId);
  const from = detailStart();
  const to = from + zoomSpan();
  tl.hold(true); // the view stays put while dragging
  if (hit) {
    // Edges shared by back-to-back sets move together so no gap opens up.
    const val = hit.seg[hit.edge];
    const linked = [];
    for (const s of S.segments) for (const edge of ['start', 'end']) if (Math.abs(s[edge] - val) < 0.01) linked.push({ seg: s, edge });
    drag = { kind: 'edge', linked };
    S.selected = hit.seg.id;
  } else {
    // Taken by its bead, the playhead doesn't jump to the mouse first.
    const r = dt.getBoundingClientRect();
    drag = { kind: 'seek', off: held ? r.left + ((playhead() - from) / (to - from)) * r.width - e.clientX : 0 };
    if (held) dt.style.cursor = 'grabbing'; else seek(timeAt(dt, e.clientX, from, to));
  }
  requestDraw();
});

dt.addEventListener('pointermove', (e) => {
  if (!drag) return;
  drag.x = e.clientX + (drag.off || 0);
  dragTo();
  if (!drag.along) { drag.along = performance.now(); requestAnimationFrame(goAlong); }
});

const SNAP = 7; // px around a cut line where the playhead holds on to it
/** What's dragged goes to the mouse, but never out of the view. */
function dragTo() {
  const r = dt.getBoundingClientRect();
  const span = zoomSpan();
  const t = Math.max(0, Math.min(S.duration, detailStart() + (Math.max(0, Math.min(r.width, drag.x - r.left)) / r.width) * span));
  if (drag.kind === 'seek') {
    const near = S.segments.flatMap((s) => [s.start, s.end]).map((c) => [Math.abs(c - t), c]).sort((a, b) => a[0] - b[0])[0];
    return seek(near && (near[0] / span) * r.width <= SNAP ? near[1] : t);
  }
  const rt = Math.round(t * 10) / 10;
  for (const l of drag.linked) l.seg[l.edge] = rt;
  drag.moved = true;
  seek(rt); // preview the frame at the edge
}

const EDGE = 28; // px from the end of the view where it starts to go along; the further out the mouse, the faster
function goAlong(now) {
  if (!drag) return;
  const r = dt.getBoundingClientRect();
  const past = Math.min(0, drag.x - r.left - EDGE) || Math.max(0, drag.x - r.right + EDGE);
  const secs = Math.min(0.1, (now - drag.along) / 1000);
  drag.along = now;
  if (past) {
    const before = detailStart();
    tl.scroll(zoomSpan() * Math.max(-2.5, Math.min(2.5, (past / EDGE) * 0.5)) * secs);
    if (detailStart() !== before) dragTo();
  }
  requestAnimationFrame(goAlong);
}

function endDrag() {
  if (drag?.kind === 'edge' && drag.moved) { sortSegments(); changed(); }
  else if (drag?.kind === 'edge') renderSets();
  drag = null;
  tl.hold(false);
  requestDraw();
}
dt.addEventListener('pointerup', endDrag);
dt.addEventListener('pointercancel', endDrag);

let ovDrag = false;
ov.addEventListener('pointerdown', (e) => {
  if (!S.duration || e.button) return;
  ovDrag = true;
  ov.setPointerCapture(e.pointerId);
  seek(timeAt(ov, e.clientX, 0, S.duration), { roughly: true });
});
ov.addEventListener('pointermove', (e) => { if (ovDrag) seek(timeAt(ov, e.clientX, 0, S.duration), { roughly: true }); });
for (const type of ['pointerup', 'pointercancel']) ov.addEventListener(type, () => { ovDrag = false; settle(); });

// A right-click on a set here has the same menu as in the list.
for (const [el, span] of [[dt, () => [detailStart(), detailStart() + zoomSpan()]], [ov, () => [0, S.duration]]]) {
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!S.duration || drag || ovDrag) return;
    const t = timeAt(el, e.clientX, ...span());
    const seg = S.segments.find((s) => t >= s.start && t <= s.end);
    const more = seg && $(`.set[data-id="${seg.id}"] [data-act="more"]`, setsEl);
    if (more) openSetMenu(more, seg, { x: e.clientX, y: e.clientY });
  });
}

// ---------------------------------------------------------------------------
// jobs drawer
// ---------------------------------------------------------------------------

/**
 * The open drawer keeps its height when a job ends or the audio analysis starts by itself. Otherwise the page above it moves, and a click
 * lands next to what you meant. `grow`: only make room for more.
 */
function fitJobs({ grow = false } = {}) {
  const body = $('.jobs-body');
  const was = body.offsetHeight;
  body.style.height = '';
  body.style.height = `${grow ? Math.max(was, body.offsetHeight) : body.offsetHeight}px`;
}
$('#jobs-toggle').addEventListener('click', () => { $('#jobs').classList.toggle('open'); fitJobs(); });

const isBusy = () => [...S.jobs.values()].some((j) => j.type !== 'loudness' && ['queued', 'running'].includes(j.status));
let tucking = null;
let used = 0; // when the mouse last moved or clicked, anywhere
for (const type of ['pointerdown', 'pointermove']) document.addEventListener(type, (e) => { if (type === 'pointerdown' || e.movementX || e.movementY) used = Date.now(); }, true);
let moved = 0; // when the mouse last moved inside the drawer
$('#jobs').addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) moved = Date.now(); });
/** The mouse may only be there because the drawer opened under it, like after a click on Export. */
const reading = () => $('#jobs').matches(':hover') && (Date.now() - moved < 4000 || Boolean($('#jobs-list details[open]')));
/** Once nothing runs anymore the drawer closes by itself, and the bar says how it went. Not while you're in it, or on your way to a button: closing moves the page. */
function tuckJobs() {
  clearInterval(tucking);
  if (isBusy() || !$('#jobs').classList.contains('open')) return;
  tucking = setInterval(() => {
    if (isBusy()) return clearInterval(tucking); // the next one is here
    if (reading() || Date.now() - used < 1500) return;
    clearInterval(tucking);
    $('#jobs').classList.remove('open');
    fitJobs();
  }, 1500);
}
$('#jobs-list').addEventListener('click', (e) => { if (e.target.closest('summary')) setTimeout(fitJobs); }); // a log opens or closes
new ResizeObserver(() => {
  $('#jobs-toggle').setAttribute('aria-expanded', $('#jobs').classList.contains('open'));
}).observe($('#jobs'));
$('#jobs-clear').addEventListener('click', () => api('POST', '/api/jobs/clear').catch((err) => toast(err.message, 'error')));

/** The Jobs bar says what's going on. The rainbow lines only flow while something really records or a job runs, not while it waits. */
function renderBusy() {
  const jobs = [...S.jobs.values()];
  const count = (status) => jobs.filter((j) => j.status === status).length;
  const now = jobs.find((j) => j.status === 'running');
  const parts = [];
  const say = (status, words) => {
    const list = running().filter((c) => c.status === status);
    if (list.length) parts.push(`${words} ${list.length > 1 ? `${list.length} streams` : status === 'recording' ? list[0].file : list[0].stage || 'the stream'}`);
    return list.length;
  };
  const recording = say('recording', '● Recording');
  say('reconnecting', 'Reconnecting to');
  say('waiting', 'Waiting for');
  const later = running().filter((c) => c.status === 'scheduled');
  if (later.length) parts.push(`${later.length > 1 ? `${later.length} captures start` : 'A capture starts'} ${shortWhen(Math.min(...later.map((c) => c.startAt)))}`);
  say('stopping', 'Stopping');
  if (now) parts.push(`${now.label} ${now.progress >= ENDING ? 'Finishing…' : `${Math.round(now.progress * 100)}%`}`);
  if (count('running') > 1) parts.push(`${count('running') - 1} more running`);
  if (count('queued')) parts.push(`${count('queued')} queued`);
  if (!now && !count('queued')) {
    const own = (status) => jobs.filter((j) => j.status === status && j.type !== 'loudness').length;
    for (const [status, word] of [['done', 'finished'], ['canceled', 'canceled'], ['failed', 'failed']]) if (own(status)) parts.push(`${own(status)} job${own(status) > 1 ? 's' : ''} ${word}`);
  } else if (count('failed')) parts.push(`${count('failed')} failed`);
  const mine = jobs.filter((j) => j.type !== 'loudness');
  const [on, off] = ['running', 'queued'].map((status) => mine.filter((j) => j.status === status).length);
  $('#jobs-count').textContent = [on && `${on} running`, off && `${off} waiting`].filter(Boolean).join(', ');
  $('#jobs-cancel').hidden = on + off < 2;
  $('#jobs-summary').textContent = parts.join(' · ') || 'Ready';
  document.body.classList.toggle('busy', Boolean(recording || now));
}

/** Only what changed is drawn again: a list that's rebuilt twice a second loses clicks and selected text. */
function renderJobs() {
  renderBusy();
  const list = $('#jobs-list');
  for (const li of [...list.children]) if (!S.jobs.has(Number(li.dataset.job))) li.remove();
  for (const j of [...S.jobs.values()].sort((a, b) => a.id - b.id)) {
    let li = $(`[data-job="${j.id}"]`, list);
    if (!li) {
      li = document.createElement('li');
      li.className = 'job';
      li.dataset.job = j.id;
      list.prepend(li);
    }
    const now = JSON.stringify([j.status, j.label, j.error, j.command]);
    if (li.dataset.now !== now) {
      const open = Boolean($('details[open]', li));
      li.dataset.now = now;
      li.innerHTML = `
      <div class="job-head">
        <span class="job-status ${j.status}">${j.status}</span>
        <span class="job-label" title="${esc(j.label)}">${esc(j.label)}</span>
        <span class="hint"></span>
        ${['queued', 'running'].includes(j.status) ? `<button class="small" data-cancel="${j.id}">Cancel</button>` : ''}
      </div>
      ${['queued', 'running'].includes(j.status) ? `<div class="job-bar">${BAR}<span class="job-far"></span></div>` : ''}
      ${j.error ? `<div class="err">${esc(j.error)}</div>` : ''}
      <details ${open ? 'open' : ''}><summary>Command &amp; Log</summary><pre></pre></details>`;
    }
    fillJob(li, j, [...S.jobs.values()]);
    const log = `${j.command}\n\n${j.log.join('\n')}`;
    if ($('pre', li).textContent !== log) $('pre', li).textContent = log;
  }
}
$('#jobs-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cancel]');
  if (b) api('POST', `/api/jobs/${b.dataset.cancel}/cancel`).catch((err) => toast(err.message, 'error'));
});
setInterval(() => { if ([...S.jobs.values()].some((j) => j.status === 'running' || j.startsAt)) renderJobs(); }, 1000); // the time left, and the pause between two downloads
$('#jobs-cancel').addEventListener('click', once(async () => {
  const n = [...S.jobs.values()].filter((j) => j.type !== 'loudness' && ['queued', 'running'].includes(j.status)).length;
  if (await dialog({ title: `Cancel All ${n} Jobs?`, html: '<p>What\'s done already stays.</p>', ok: 'Cancel All', cancel: 'Keep Going', danger: true, slim: true })) api('POST', '/api/jobs/cancel-all').catch((err) => toast(err.message, 'error'));
}));

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------

initDesktop({
  getState: () => S,
  update: app.go,
  /** Undo and Redo in the Edit menu: a text box has its own, everything else is about the sets. */
  edit: (what) => { if (isText(document.activeElement) || view !== 'cut' || $('dialog[open]') || settings.isOpen()) document.execCommand(what); else (what === 'undo' ? undo : redo)(); },
});
connect();
let opened = location.hash.slice(1); // may be an add-on's page. null once it was looked at
showView(opened || 'capture');
