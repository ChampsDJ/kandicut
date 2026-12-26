import { parseTime, formatTime, fileSafe, fillTemplate, eventFromFile, formatBytes, linkKey } from './time.js';
import { QUALITIES, QUALITY_KEYS, qualityLabel } from './quality.js';
import { describe, extOf, sizeOf, withExt, withoutExt } from './formats.js';
import { asOneFile, describeExtras, fullShowName } from './extras.js';
import { askFormat, sourceRate } from './export-format.js';
import { askExtras, showTracklist } from './export-extras.js';
import { askClip } from './clip.js';
import { createHistory } from './undo.js';
import { watchPanel } from './watch-list.js';
import { toolUpdates } from './tool-updates.js';
import { appUpdate } from './app-update.js';
import { askLineup, askSchedule, shortWhen } from './set-times.js';
import { FULL, hoursLeft, hoursText, TIGHT, usualRate } from './space.js';
import { THEMES } from './themes.js';
import { COLORS, createTimeline, readWave } from './timeline.js';
import { icon } from './icons.js';
import { findShowStart, findShowEnd } from './show.js';
import { $, $$, esc, api, toast, dlg, dialog, copyText, newsCard, once, setRows } from './ui.js';
import { closeMenu, dropDown, menuIsOpen, openMenu } from './menu.js';
import { about, colorFrame, initDesktop, sizePage } from './desktop.js';
import { openVideoTab } from './open-video.js';
import { addOns } from './addons.js';
import { addonList } from './addon-list.js';

// ---------------------------------------------------------------------------
// state & helpers
// ---------------------------------------------------------------------------

const S = {
  config: null,
  platform: { os: 'win32', sep: '\\', trash: 'Recycle Bin', install: '' }, // the computer the app runs on (server/platform.js)
  version: '',
  captures: [], // running now, or ended since the last time nothing ran
  streams: [], // the rows of the capture form: { stage, url, tool, spare }. A spare one is an empty box, ready for a link
  watching: [], // the watch list, and what's up with each channel
  updates: {}, // which tools the app can update: { mine, builtIn, version, downloaded }
  jobs: new Map(),
  files: [],
  dir: '',
  setFiles: [], // exported sets (the Exports Folder, or the recordings folder)
  setsDir: '',
  setsSeparate: false,
  space: { recordings: null, sets: null }, // free bytes on their disks
  schedule: { startAt: null, stopAt: null }, // for the next capture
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

/** The Source tab (`capture`) has two tabs of its own: Capture and Open Video (`open`). It stays on the one you used last. */
function showWay(way) {
  for (const b of $$('#ways button')) b.setAttribute('aria-selected', String(b.dataset.way === way));
  $('#way-capture').hidden = way !== 'capture';
  $('#way-open').hidden = way !== 'open';
  if (!$('#view-capture').hidden) window.history.replaceState(null, '', `#${way}`);
}
for (const b of $$('#ways button')) b.addEventListener('click', () => showWay(b.dataset.way));

function showView(name) {
  if (name === 'open') { showWay('open'); name = 'capture'; }
  if (!$(`#view-${name}`) || !addons.allows(name)) name = 'capture';
  for (const b of $$('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.view === name));
  $('#gear').setAttribute('aria-current', name === 'settings' ? 'page' : 'false');
  document.documentElement.dataset.view = name;
  for (const v of $$('.view')) v.hidden = v.id !== `view-${name}`;
  if (name === 'capture') showWay($('#way-open').hidden ? 'capture' : 'open');
  else if (location.hash !== `#${name}`) window.history.replaceState(null, '', `#${name}`);
  if (name === 'files') refreshFiles();
  if (name === 'cut') { renderSourceSelect(); requestDraw(); }
  if ($(`#view-${name}`).dataset.addon) addons.now().show?.(name);
}
for (const b of $$('.rail [data-view]')) b.addEventListener('click', () => showView(b.dataset.view));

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
    renderCaptures();
  });
  es.addEventListener('captures', (e) => { S.captures = JSON.parse(e.data); renderCaptures(); });
  es.addEventListener('tools', (e) => {
    S.tools = JSON.parse(e.data);
    for (const n of S.tools.notes) toast(n, 'info', 10000);
    if (S.tools.notes.length) loadState(); else renderTools();
  });
  es.addEventListener('watch', (e) => { S.watching = JSON.parse(e.data); watchList.render(); });
  es.addEventListener('update', (e) => updates.progress(JSON.parse(e.data)));
  es.addEventListener('app', (e) => app.take(JSON.parse(e.data)));
  es.addEventListener('notify', (e) => newsCard(JSON.parse(e.data)));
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
  fillCaptureForm(was);
  fillSettings(was);
  renderPreset();
  renderTheme();
  sizePanels();
  renderCaptures();
  renderFiles();
  renderJobs();
  renderSourceSelect();
  renderTools();
  updates.render();
  addonsHere.render();
  app.take(st.app);
  renderNotify();
  renderFolders();
  if (opened) { const view = opened; opened = ''; if ($(`#view-${view}`)?.dataset.addon) showView(view); } // its tab wasn't there yet when the page opened
  else { const own = $('.view[data-addon]:not([hidden])'); if (own && addons.now()) addons.now().show?.(own.id.slice(5)); }
  loadSpace();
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
  $('#export-dir').textContent = S.setsDir || '…';
  const note = folderNote();
  $('#folder-note').hidden = !note;
  $('#folder-note').innerHTML = note;
}

/** An add-on may want the Exports Folder checked before an export. */
const folderNote = () => (S.setsDir && S.source && addons.now()?.folderNote?.()) || '';

async function refreshFiles() {
  if (!S.config) return; // still starting: loadState shows them, once everything they need is here
  takeFiles(await api('GET', '/api/files'));
  renderFiles();
  renderSourceSelect();
}

/** Folder paths shown around the app. */
function renderFolders() {
  if (!S.config) return;
  renderSetsTarget();
  updateCapturePath();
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
/** The first start: Settings, and a question for the two folders. Nothing else works until they're set. */
async function firstStart() {
  if (firstStarting) return;
  firstStarting = true;
  showView('settings');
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
  toast('Your folders are set. Paste a stream\'s link on the Source tab to start.', 'ok', 8000);
}

function gotoSettings() {
  showView('settings');
  $('#folders-panel').scrollIntoView({ block: 'start' });
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-goto-settings]')) { e.preventDefault(); gotoSettings(); }
});

function onJob(job) {
  const prev = S.jobs.get(job.id);
  S.jobs.set(job.id, job);
  // New jobs open the drawer, except the audio analysis the cutter starts on its own (it shows its own progress).
  const wasOpen = $('#jobs').classList.contains('open');
  if (!prev && job.type !== 'loudness') $('#jobs').classList.add('open');
  if (prev?.status !== job.status && ['done', 'failed'].includes(job.status)) {
    if (job.status === 'done') { if (job.type !== 'loudness') toast(`Done: ${job.label}`, 'ok'); } // the cutter shows that one itself
    else { const [why, ...more] = (job.error || '').split(' | '); toast(`Failed: ${job.label}\n${why}${more.length ? '. Jobs has the rest.' : ''}`, 'error', 9000); }
    if (job.type !== 'loudness') refreshFiles();
    addons.job(job);
    if (job.type === 'loudness' && job.status === 'done' && job.file === S.source) loadLoudness();
  }
  if (job.type === 'loudness' && job.file === S.source) renderLoudStatus();
  if (job.type === 'open') openVideo.onJob(job);
  renderJobs();
  if (job.type !== 'loudness') fitJobs({ grow: wasOpen });
}

// ---------------------------------------------------------------------------
// capture
// ---------------------------------------------------------------------------

const capForm = $('#capture-form');

/** For numbered shows: the one after the newest recording. */
function guessNextEvent() {
  if (!S.config.captureName.includes('{number}')) return '';
  const max = Math.max(0, ...S.files.map((f) => Number(eventFromFile(S.config.captureName, f.name)) || 0));
  return max ? String(max + 1) : '';
}

for (const [tool, key] of Object.entries(QUALITY_KEYS)) {
  capForm[key].innerHTML = QUALITIES[tool].map((q) => `<option value="${q}">${qualityLabel(q)}</option>`).join('');
  capForm[key].addEventListener('change', async () => {
    try { S.config = await api('PUT', '/api/config', { [key]: capForm[key].value }); } catch (err) { toast(err.message, 'error'); }
  });
}

/** The streams as they're saved, to compare: an empty box doesn't count, unless you just added it. */
const streamsText = (list) => JSON.stringify(list.map((s) => [s.tool, s.stage.trim(), s.url.trim()]));
const savedStreams = (c) => streamsText(c.streams.filter((s) => s.url || s.stage));

/** With `was`, the settings from before, only what nobody changed since is filled in. */
function fillCaptureForm(was) {
  const c = S.config;
  for (const key of Object.values(QUALITY_KEYS)) capForm[key].value = c[key];
  if (!capForm.event.value) capForm.event.value = guessNextEvent();
  // Making the boxes again would take the cursor out of them, so only when there's something else to show.
  if (!was || (streamsText(used()) === savedStreams(was) && savedStreams(was) !== savedStreams(c))) {
    S.streams = c.streams.map((s) => ({ ...s, spare: !s.url && !s.stage }));
    renderStreams();
  }
  if (!was || capForm.retrySeconds.value === String(was.retrySeconds)) capForm.retrySeconds.value = c.retrySeconds;
  if (!was || capForm.autoRemux.checked === was.autoRemux) capForm.autoRemux.checked = c.autoRemux;
  updateCapturePath();
}

const running = () => S.captures.filter((c) => c.status !== 'idle');
const sameLink = (a, b) => linkKey(a) === linkKey(b);
const isRecording = (s) => s.url.trim() && running().some((c) => sameLink(c.url, s.url));

/** The rows that count. */
const used = () => S.streams.filter((s) => !s.spare);

/** One row per stream, and an empty box where there's none yet. With one stream there's no stage to name. */
function renderStreams() {
  for (const tool of ['streamlink', 'yt-dlp']) {
    const own = S.streams.filter((s) => s.tool === tool);
    if (!own.length) S.streams.push({ stage: '', url: '', tool, spare: true });
    if (own.length > 1) S.streams = S.streams.filter((s) => s.tool !== tool || !s.spare);
  }
  S.streams = [...used(), ...S.streams.filter((s) => s.spare)]; // so the numbers of the others don't change
  const many = used().length > 1;
  const heads = '<div class="stream-heads field-hint" aria-hidden="true"><span>Stage Name</span><span>Link</span></div>';
  const rows = S.streams.map((s, i) => {
    const live = isRecording(s);
    const named = many && !s.spare;
    return `<div class="stream" data-i="${i}">
      ${named ? `<input name="stage" maxlength="60" placeholder="Stage ${used().indexOf(s) + 1}" aria-label="Stage" value="${esc(s.stage)}" ${live ? 'disabled' : ''}>` : ''}
      <input name="channelUrl" placeholder="${s.tool === 'yt-dlp' ? 'https://www.youtube.com/…' : 'https://www.twitch.tv/…'}" aria-label="Stream link" value="${esc(s.url)}" ${live ? 'disabled' : ''}>
      ${!named ? '' : live ? '<span class="live" title="Being recorded"></span>' : '<button type="button" data-remove title="Remove this stream">✕</button>'}
    </div>`;
  });
  for (const space of $$('.space')) {
    const own = rows.filter((_, i) => S.streams[i].tool === space.dataset.tool);
    const named = many && used().some((s) => s.tool === space.dataset.tool);
    const list = $('.streams', space);
    list.className = `streams${named ? ' many' : ''}`;
    list.innerHTML = (named ? heads : '') + own.join('');
  }
  renderStart();
  updateCapturePath();
}

function renderStart() {
  const left = used().filter((s) => !isRecording(s)).length;
  $('#capture-start').disabled = (!left && used().length > 0) || S.starting;
  const verb = S.schedule.startAt ? 'Schedule' : 'Start';
  $('#capture-start').textContent = S.starting ? 'Looking at the Link…' : left > 1 ? `● ${verb} ${left} Captures` : S.schedule.startAt ? '● Schedule' : '● Start Capture';
  const { startAt, stopAt } = S.schedule;
  $('#capture-when').textContent = startAt || stopAt ? `Starts ${startAt ? shortWhen(startAt) : 'right away'}, stops ${stopAt ? shortWhen(stopAt) : 'when the stream ends'}.` : '';
  renderSpace();
}

$('#schedule').addEventListener('click', async () => {
  let ask = { ...S.schedule, zone: S.config.timeZone };
  for (;;) {
    ask = await askSchedule({ ...ask, inApp: Boolean(window.kandi) });
    if (!ask) return;
    const { startAt, stopAt } = ask;
    if (stopAt && stopAt <= Math.max(Date.now(), startAt || 0)) ask.problem = startAt && stopAt <= startAt ? 'The stop time has to be after the start time.' : 'The stop time is already over.';
    else if (startAt && startAt <= Date.now()) ask.problem = 'The start time is already over. Leave it empty to start right away.';
    else break;
  }
  S.schedule = { startAt: ask.startAt, stopAt: ask.stopAt };
  renderStart();
  saveZone(ask.zone);
});

/** The time zone belongs to the preset: a show is always in the same place. */
async function saveZone(timeZone) {
  if (timeZone === S.config.timeZone) return;
  try { S.config = await api('PUT', '/api/config', { timeZone }); } catch (err) { toast(err.message, 'error'); }
}

async function loadSpace() {
  S.space = await api('GET', '/api/space').catch(() => S.space);
  renderSpace();
}
setInterval(loadSpace, 30000);

let toldFull = false;
/** How much still fits, next to "Saves To". */
function renderSpace() {
  const el = $('#capture-space');
  const free = S.space.recordings;
  $('#strip-space').textContent = free === null ? '' : `${formatBytes(free)} Free`;
  if (!S.config || free === null) { el.textContent = ''; return; }
  const recording = running().filter((c) => c.status === 'recording');
  // What a running capture really takes, once it has run for a minute.
  const measured = (c) => { const s = (Date.now() - c.recordingSince) / 1000; return s > 60 ? c.bytes / s : usualRate(S.config.streamQuality); };
  const plan = used().filter((s) => !isRecording(s)).map((s) => usualRate(S.config[QUALITY_KEYS[s.tool]]));
  const rate = [...running().map((c) => (recording.includes(c) ? measured(c) : usualRate(S.config.streamQuality))), ...(running().length ? [] : plan)].reduce((a, b) => a + b, 0) || usualRate(S.config.streamQuality);
  const hours = hoursLeft({ free, rate, recorded: recording.reduce((n, c) => n + c.bytes, 0), convert: S.config.autoRemux });
  const ends = Math.max(S.schedule.stopAt || 0, ...running().map((c) => c.stopAt || 0));
  const begins = running().length ? Date.now() : S.schedule.startAt || Date.now();
  const short = ends > 0 && (ends - begins) / 3600000 > hours;
  el.textContent = `${formatBytes(free)} free: ${hoursText(hours)}${short ? ', not enough for this schedule' : ''}`;
  const streams = Math.max(1, running().length || plan.length);
  el.title = `An estimate for ${streams} stream${streams > 1 ? 's' : ''}${S.config.autoRemux ? ', with room to convert to .mp4' : ''}`;
  el.className = `space-left ${short || hours < TIGHT ? 'low' : ''}`;
  if (hours >= FULL || !recording.length) toldFull = toldFull && hours < FULL;
  else if (!toldFull) { toldFull = true; toast(`The disk is nearly full. Room for ${hoursText(hours)}. Delete something, or the recording stops.`, 'error', 20000); }
}

$('#streams').addEventListener('input', (e) => {
  const s = S.streams[Number(e.target.closest('.stream').dataset.i)];
  if (e.target.name === 'stage') s.stage = e.target.value; else s.url = e.target.value;
  if (!s.spare || !s.url.trim()) return updateCapturePath();
  // The first letter in an empty box makes it a stream, and a second stream means they all need names.
  s.spare = false;
  if (used().length === 1) { renderStart(); return updateCapturePath(); }
  const at = e.target.selectionStart;
  renderStreams();
  const box = $(`.stream[data-i="${S.streams.indexOf(s)}"] [name="channelUrl"]`);
  box.focus();
  box.setSelectionRange(at, at);
});
$('#streams').addEventListener('change', () => {
  // The only box, emptied again, is just an empty box.
  const [only, ...more] = used();
  if (only && !more.length && !only.url.trim() && !only.stage.trim()) { only.spare = true; renderStart(); updateCapturePath(); }
  saveStreams();
});
$('#streams').addEventListener('click', (e) => {
  if (!e.target.closest('[data-remove]')) return;
  S.streams.splice(Number(e.target.closest('.stream').dataset.i), 1);
  renderStreams();
  saveStreams();
});
/** One more box in this space. */
function addStream(tool) {
  for (const s of S.streams) if (s.tool === tool) s.spare = false;
  const added = { stage: '', url: '', tool };
  S.streams.push(added);
  renderStreams();
  const [first] = used();
  const next = used().length === 2 && !first.stage.trim() ? first : added; // the first one needs a name now too
  $(`.stream[data-i="${S.streams.indexOf(next)}"] input`).focus();
}
$('#stream-add').addEventListener('click', () => addStream('streamlink'));
$('#video-add').addEventListener('click', () => addStream('yt-dlp'));

/** The streams belong to the preset, so they're there again next time. */
async function saveStreams() {
  try { S.config = await api('PUT', '/api/config', { streams: used() }); } catch (err) { toast(err.message, 'error'); }
}
function updateCapturePath() {
  if (!S.config) return;
  const dir = S.config.outputDir.replace(/[\\/]+$/, '');
  $('#capture-path').textContent = dir;
  $('#capture-path').title = dir;
  // Every file this will make, as you type. One that's being recorded keeps the name it started with.
  const rows = used().length ? used() : [{ stage: '', url: '', tool: 'streamlink' }];
  const many = rows.length > 1;
  const event = capForm.event.value.trim();
  const stages = rows.map((s) => fileSafe(s.stage).slice(0, 60));
  const html = rows.map((s, i) => {
    const live = s.url.trim() && running().find((c) => sameLink(c.url, s.url));
    if (live) return `<li><code>${esc(live.file)}</code><span class="now ${captureClass(live)}">${LABELS[live.status]}</span></li>`;
    const twice = many && stages[i] && stages.some((n, j) => j !== i && n.toLowerCase() === stages[i].toLowerCase());
    const note = twice ? 'Needs a different stage name' : many && !s.url.trim() ? 'No link yet' : '';
    const part = (kind, text, missing) => `<span class="part-${kind}${text ? '' : ' missing'}">${esc(text || missing)}</span>`;
    const name = part('event', event && fillTemplate(S.config.captureName, { event }), 'event name');
    return `<li><code>${name}${many ? ` - ${part('stage', stages[i], `stage ${i + 1} name`)}` : ''}.ts</code>${s.tool === 'yt-dlp' && !note ? '<span class="hint">or .mp4 for a finished video</span>' : ''}${note ? `<span class="note">${note}</span>` : ''}</li>`;
  }).join('');
  const list = $('#capture-files');
  if (list.innerHTML !== html) list.innerHTML = html;
}
capForm.event.addEventListener('input', updateCapturePath);

async function browseFolder(start) {
  try {
    toast('Choose a folder in the window that just opened.', 'info', 4000);
    const { path } = await api('POST', '/api/pick-folder', { start });
    return path;
  } catch (err) {
    toast(err.message, 'error');
    return null;
  }
}

// Browse… buttons in Settings fill their box; "Save Settings" saves them.
$('#settings-form').addEventListener('click', async (e) => {
  const key = e.target.closest('[data-browse]')?.dataset.browse;
  if (!key) return;
  const input = setForm[key];
  const dir = await browseFolder(input.value || S.config?.outputDir);
  if (dir) { input.value = dir; $('#settings-saved').textContent = 'Not saved yet'; }
});

capForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const event = capForm.event.value.trim();
  const retrySeconds = Number(capForm.retrySeconds.value) || 30;
  const many = used().length > 1;
  const start = used().filter((s) => !isRecording(s) && (s.url.trim() || !many)).map((s) => ({ event, stage: many ? s.stage.trim() : '', channelUrl: s.url.trim(), tool: s.tool, retrySeconds, ...S.schedule }));
  if (!start.length) return toast('Enter the link of a stream first', 'error');
  // Two stages with one name would want the same file: say so before anything starts.
  const names = start.map((s) => s.stage.toLowerCase());
  if (many && names.some((n, i) => !n || names.indexOf(n) !== i)) return toast('Give every stream a stage name of its own. The files are named after them.', 'error', 7000);
  try {
    S.config = await api('PUT', '/api/config', { streams: used(), streamQuality: capForm.streamQuality.value, videoQuality: capForm.videoQuality.value, retrySeconds, autoRemux: capForm.autoRemux.checked });
  } catch (err) { return toast(err.message, 'error'); }
  const begin = async (body) => {
    const { download } = await api('POST', '/api/capture/start', body);
    if (download) toast(`${body.stage ? `${body.stage}: ` : ''}This is a finished video, so it's being downloaded. The Jobs bar shows how far it is.`, 'ok', 8000);
  };
  S.starting = true;
  let failed = false;
  renderStart();
  for (const body of start) {
    try {
      try {
        await begin(body);
      } catch (err) {
        if (err.status !== 409 || !/already exist/.test(err.message)) throw err;
        const ok = await dialog({ title: 'Record This Event Again?', html: `<p>${esc(err.message)} in the recordings folder. This capture will replace ${/ and /.test(err.message) ? 'them' : 'it'}.</p>`, ok: 'Overwrite', danger: true });
        if (!ok) continue;
        await begin({ ...body, overwrite: true });
      }
    } catch (err) {
      failed = true;
      toast(`${body.stage ? `${body.stage}: ` : ''}${err.message}`, 'error', 8000);
    }
  }
  S.starting = false;
  if (!failed) S.schedule = { startAt: null, stopAt: null }; // it was for these
  renderStart();
});

let stopAsking = null; // the captures the "Stop the Capture?" dialog is about
async function askStop(list) {
  const many = list.length > 1;
  stopAsking = list.map((c) => c.id);
  const ok = await dialog({ title: many ? `Stop All ${list.length} Captures?` : 'Stop the Capture?', html: `<p>${!many && list[0].stage ? `<b>${esc(list[0].stage)}:</b> recording` : 'Recording'} stops now, without looking for the stream again. Everything recorded so far is kept.</p>`, ok: 'Stop Capture', slim: true });
  const ids = stopAsking;
  stopAsking = null;
  if (ok) for (const c of running().filter((x) => ids.includes(x.id))) api('POST', '/api/capture/stop', { id: c.id }).catch((err) => toast(err.message, 'error'));
}
$('#capture-stop').addEventListener('click', () => askStop(running()));
$('#captures').addEventListener('click', (e) => {
  const id = Number(e.target.closest('[data-stop]')?.dataset.stop);
  const c = running().find((x) => x.id === id);
  if (c) askStop([c]);
});

const BRACELET = COLORS.map((color, i) => `<rect x="26" y="1.5" width="12" height="13" rx="4.5" fill="${color}" style="--i:${i}" transform="rotate(${i * 36} 32 32)"/>`).join('');
const IDLE = { id: 0, status: 'idle', log: [], drops: [] };
const LABELS = { idle: 'Idle', scheduled: 'Scheduled', waiting: 'Waiting for the stream…', recording: '● Recording', reconnecting: 'Stream dropped. Reconnecting…', stopping: 'Stopping…' };
const captureClass = (c) => (c.status === 'recording' ? 'rec' : ['waiting', 'reconnecting'].includes(c.status) ? 'wait' : '');

function captureMeta(c) {
  let meta = 'Nothing is being recorded.';
  if (c.status === 'scheduled') meta = `Starts ${shortWhen(c.startAt)}. Saving to ${c.file}. Leave the app open.`;
  else if (c.status === 'waiting') meta = `Channel isn't live yet. Checking every ${c.retrySeconds}s. Saving to ${c.file}.`;
  else if (c.status === 'reconnecting') meta = `Everything so far is safe in ${c.file} (${formatBytes(c.bytes)}). Checking every few seconds until ${new Date(c.reconnectUntil).toLocaleTimeString()}, then the capture ends.`;
  else if (c.status === 'recording' || c.status === 'stopping') meta = `${c.file} · ${formatBytes(c.bytes)}`;
  else if (c.file && c.endedAt) meta = c.bytes ? `Last capture: ${c.file} · ${formatBytes(c.bytes)}` : 'Last capture ended without recording anything. Check the log.';
  if (c.stopAt && c.status !== 'idle') meta += ` Stops ${shortWhen(c.stopAt)}.`;
  // Drops that it got over: where in the recording, and how much is missing.
  const drops = (c.drops || []).filter((d) => d.seconds !== null);
  if (drops.length) meta += ` The stream dropped ${drops.length === 1 ? 'once' : `${drops.length} times`} (away ${drops.map((d) => `${formatTime(d.seconds)} at ${new Date(d.at).toLocaleTimeString()}`).join(', ')}).`;
  return meta;
}

let wasRunning = '';
/** One card per capture. */
function renderCaptures() {
  const active = running();
  // It ended by itself while we were asking: nothing left to stop.
  if (stopAsking && dlg.open && !active.some((c) => stopAsking.includes(c.id))) dlg.close('');
  $('#capture-stop').disabled = !active.some((c) => c.status !== 'stopping');
  $('#capture-stop').textContent = active.length > 1 ? `■ Stop All ${active.length} Captures` : '■ Stop Capture';
  const ids = active.map((c) => c.id).join();
  if (S.config && ids !== wasRunning) { renderStreams(); loadSpace(); } // a row is locked while it records
  updateCapturePath();
  renderBusy();
  watchList.render(); // it says whether a channel's capture is still waiting
  wasRunning = ids;

  const list = S.captures.length ? S.captures : [IDLE];
  const root = $('#captures');
  root.classList.toggle('many', list.length > 1);
  for (const el of $$('.capture', root)) if (!list.some((c) => String(c.id) === el.dataset.id)) el.remove();
  for (const c of list) {
    let el = $(`.capture[data-id="${c.id}"]`, root);
    if (!el) {
      root.insertAdjacentHTML('beforeend', `<div class="capture" data-id="${c.id}">
        <div class="cap-head">
          <svg class="bracelet" viewBox="0 0 64 64" aria-hidden="true">${BRACELET}</svg>
          <div class="cap-now"><div class="cap-state"></div><div class="cap-meta"></div></div>
          <div class="cap-big">00:00:00</div>
          <button type="button" class="small danger" data-stop="${c.id}" hidden>■ Stop</button>
        </div>
        <details ${list.length > 1 ? '' : 'open'}><summary>${esc(c.tool || 'streamlink')}'s Log</summary><pre class="log"></pre></details>
      </div>`);
      el = root.lastElementChild;
      if (list.length === 2) for (const d of $$('details', root)) d.open = false; // several logs at once are a wall of text
    }
    $('.bracelet', el).setAttribute('class', `bracelet ${captureClass(c)}`);
    $('.cap-state', el).className = `cap-state ${captureClass(c)}`;
    $('.cap-state', el).textContent = `${c.stage ? `${c.stage}: ` : ''}${LABELS[c.status]}`;
    $('.cap-meta', el).textContent = captureMeta(c);
    $('[data-stop]', el).hidden = list.length < 2 || c.status === 'idle';
    $('[data-stop]', el).disabled = c.status === 'stopping';
    const log = $('.log', el);
    const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 20;
    const lines = c.log.join('\n');
    if (log.textContent !== lines) log.textContent = lines; // or what's selected in it is let go
    $('details', el).hidden = !c.log.length;
    if (atBottom) log.scrollTop = log.scrollHeight;
  }

  const badge = $('#capture-badge');
  const rec = active.filter((c) => c.status === 'recording');
  const bytes = formatBytes(active.reduce((n, c) => n + c.bytes, 0));
  badge.hidden = !active.length;
  badge.textContent = active.length > 1 ? (rec.length ? `● REC ${rec.length} of ${active.length} · ${bytes}` : active.every((c) => c.status === 'scheduled') ? `${active.length} scheduled` : `${active.length} streams: waiting…`)
    : rec.length ? `● REC ${bytes}` : active[0]?.status === 'reconnecting' ? 'Reconnecting…' : LABELS[active[0]?.status];
  badge.className = `badge ${rec.length ? 'rec' : 'wait'}`;
  tickElapsed();
}

function tickElapsed() {
  for (const c of S.captures) {
    const to = c.status === 'idle' ? c.endedAt : Date.now();
    const el = $(`.capture[data-id="${c.id}"] .cap-big`);
    if (el && c.status === 'scheduled') el.textContent = `−${formatTime(Math.max(0, c.startAt - Date.now()) / 1000)}`;
    else if (el) el.textContent = c.recordingSince && to ? formatTime((to - c.recordingSince) / 1000) : '00:00:00';
  }
}
setInterval(tickElapsed, 1000);

// ---------------------------------------------------------------------------
// files
// ---------------------------------------------------------------------------

function fileRow(f, folder, names) {
  const ext = f.name.split('.').pop().toLowerCase();
  const base = f.name.replace(/\.[^.]+$/, '');
  const recording = folder === 'recordings' && running().some((c) => c.file === f.name);
  const actions = [];
  if (!recording) {
    if (folder === 'recordings' && ext === 'ts') {
      const has = names.has(`${base}.mp4`.toLowerCase());
      actions.push(`<button class="small" data-remux="${esc(f.name)}" data-has="${has}">${has ? 'Convert Again' : 'Convert to .mp4'}</button>`);
    } else if (folder === 'recordings') {
      actions.push(`<button class="small" data-open="${esc(f.name)}">Open in Cutter</button>`);
    }
    actions.push(`<button class="small danger" data-delete="${esc(f.name)}" data-folder="${folder}" title="Delete this file">Delete</button>`);
  }
  const pick = recording ? '' : `<input type="checkbox" data-pick="${folder}" value="${esc(f.name)}" aria-label="Select ${esc(f.name)}">`;
  return `<tr><td class="pick">${pick}</td><td><span class="ext ${ext}">${ext}</span>${esc(f.name)}${recording ? ' <span class="badge rec">Recording</span>' : ''}</td>
    <td>${formatBytes(f.size)}</td><td>${new Date(f.mtime).toLocaleString()}</td><td><span class="row-actions">${actions.join('')}</span></td></tr>`;
}

function renderFiles() {
  $('#files-dir').textContent = S.dir;
  const names = new Set(S.files.map((f) => f.name.toLowerCase()));
  const rows = (files, folder, none) => (files.length ? files.map((f) => fileRow(f, folder, names)) : [`<tr><td colspan="5" class="hint">${none} yet.</td></tr>`]);
  setRows($('#files-body'), rows(S.files, 'recordings', `No recordings in ${esc(S.dir)}`));
  $('#sets-panel').hidden = !S.setsSeparate;
  if (S.setsSeparate) {
    $('#sets-dir').textContent = S.setsDir;
    setRows($('#sets-body'), rows(S.setFiles, 'sets', `No exported sets in ${esc(S.setsDir)}`));
    renderPicked('sets');
  }
  renderPicked('recordings');
}

async function onFileClick(e) {
  const remux = e.target.closest('[data-remux]');
  const open = e.target.closest('[data-open]');
  const del = e.target.closest('[data-delete]');
  if (remux) {
    const file = remux.dataset.remux;
    let overwrite = false;
    if (remux.dataset.has === 'true') {
      overwrite = await dialog({ title: 'Convert Again?', html: `<p>The .mp4 for <code>${esc(file)}</code> already exists. Replace it?</p>`, ok: 'Replace' });
      if (!overwrite) return;
      if (file.replace(/\.ts$/i, '.mp4').toLowerCase() === S.source.toLowerCase()) closeSource(); // it's being replaced
    }
    api('POST', '/api/remux', { file, overwrite }).catch((err) => toast(err.message, 'error'));
  }
  if (open) {
    selectSource(open.dataset.open);
    showView('cut');
  }
  if (del) deleteFiles(del.dataset.folder, [del.dataset.delete]);
}

/** Deletes files after one question that names them all. Whatever can't go stays, and says why. */
async function deleteFiles(folder, names) {
  const list = (folder === 'sets' ? S.setFiles : S.files).filter((f) => names.includes(f.name));
  if (!list.length) return;
  const many = list.length > 1;
  const row = (f) => `<code>${esc(f.name)}</code> (${formatBytes(f.size)})`;
  const trash = `will be deleted for good. ${many ? "They don't" : "It doesn't"} go to the ${esc(S.platform.trash)}.`;
  const ok = await dialog({
    title: many ? `Delete These ${list.length} Files?` : 'Delete This File?',
    html: many ? `<ul class="to-delete">${list.map((f) => `<li>${row(f)}</li>`).join('')}</ul><p>All ${list.length} (${formatBytes(list.reduce((sum, f) => sum + f.size, 0))}) ${trash}</p>` : `<p>${row(list[0])} ${trash}</p>`,
    ok: many ? `Delete ${list.length} Files` : 'Delete',
    danger: true,
  });
  if (!ok) return;
  // Let the player drop the file first, so Windows doesn't see it as in use.
  if (folder === 'recordings' && names.includes(S.source)) closeSource();
  let gone = 0;
  for (const { name } of list) {
    try {
      await api('POST', '/api/files/delete', { folder, name, confirm: true });
      picked[folder].delete(name);
      gone++;
    } catch (err) {
      toast(err.message, 'error', 8000);
    }
  }
  if (gone) toast(many ? `Deleted ${gone} of ${list.length} files` : `Deleted ${list[0].name}`, 'ok');
  await refreshFiles();
}

/** The ticked files of each table, by name. */
const picked = { recordings: new Set(), sets: new Set() };
const pickedIn = {};
const pickBoxes = (folder) => $$(`[data-pick="${folder}"]`);
function renderPicked(folder) {
  const boxes = pickBoxes(folder);
  // Another folder can have files with the same names: never carry ticks over.
  const dir = folder === 'sets' ? S.setsDir : S.dir;
  if (pickedIn[folder] !== dir) picked[folder].clear();
  pickedIn[folder] = dir;
  const there = new Set(boxes.map((b) => b.value));
  for (const name of picked[folder]) if (!there.has(name)) picked[folder].delete(name); // gone, or being recorded
  const count = picked[folder].size;
  for (const b of boxes) {
    b.checked = picked[folder].has(b.value);
    b.closest('tr').classList.toggle('picked', b.checked);
  }
  const all = $(`#${folder === 'sets' ? 'sets' : 'files'}-body`).closest('table').querySelector('[data-pick-all]');
  all.checked = count > 0 && count === boxes.length;
  all.indeterminate = count > 0 && count < boxes.length;
  all.disabled = !boxes.length;
  const button = $(`[data-delete-selected="${folder}"]`);
  button.hidden = !count;
  button.textContent = `Delete Selected (${count})`;
}
for (const folder of Object.keys(picked)) {
  $(`#${folder === 'sets' ? 'sets' : 'files'}-body`).closest('table').addEventListener('change', (e) => {
    const boxes = e.target.matches('[data-pick-all]') ? pickBoxes(folder) : [e.target];
    for (const b of boxes) picked[folder][e.target.checked ? 'add' : 'delete'](b.value);
    renderPicked(folder);
  });
  $(`[data-delete-selected="${folder}"]`).addEventListener('click', () => deleteFiles(folder, [...picked[folder]]));
}
$('#files-body').addEventListener('click', onFileClick);
$('#sets-body').addEventListener('click', onFileClick);
$('#files-refresh').addEventListener('click', refreshFiles);
for (const b of $$('[data-open-folder]')) {
  b.addEventListener('click', () => api('POST', '/api/open-folder', { folder: b.dataset.openFolder }).catch((err) => toast(err.message, 'error')));
}

// ---------------------------------------------------------------------------
// settings
// ---------------------------------------------------------------------------

const setForm = $('#settings-form');
/** With `was`, what the boxes were filled with, one that somebody typed in since is left alone. */
function fillSettings(was) {
  for (const el of setForm.querySelectorAll('input[name]')) {
    if (el.name in S.config && el.type === 'text' && (!was || el.value === (was[el.name] ?? ''))) el.value = S.config[el.name] ?? '';
  }
}

/** The preset in use, and what only shows for some presets. */
function renderPreset() {
  const { presets, preset } = S.config;
  const bead = (p) => `--c:${COLORS[presets.indexOf(p) % COLORS.length]}`;
  const link = (p) => (p.name === preset ? S.config.channelUrl : p.settings.channelUrl || '').replace(/^https?:\/\/(www\.)?/, '');
  const now = presets.find((p) => p.name === preset);
  $('#preset').innerHTML = `<span class="bead" style="${bead(now)}">${esc([...preset][0].toUpperCase())}</span><span class="name">${esc(preset)}</span>`;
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
  if (!addons.allows($('.view:not([hidden])').id.slice(5))) showView('capture');
  openVideo.render();
  watchList.render();
}

async function changePreset(action, name, own = {}) {
  const old = S.config.preset;
  try {
    S.config = await api('POST', '/api/preset', { action, name, ...own });
    if (action !== 'delete') toast(action === 'add' ? `${name} is ready, with plain file names. Change anything else here in Settings.` : `Now using ${name}`, 'ok', action === 'add' ? 6000 : 3000);
    const fresh = S.config.preset !== old; // not when another preset was deleted
    if (fresh) capForm.event.value = '';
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
  if (await changePreset('add', name, own)) showView('settings');
  else newPreset({ name, ...own }); // what was typed is still there
}
dropDown($('#preset'), $('#preset-menu'));
$('#preset-menu').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  closeMenu();
  if (b.dataset.preset && b.dataset.preset !== S.config.preset) changePreset('use', b.dataset.preset);
  if ('presetNew' in b.dataset) newPreset();
  if ('presetEdit' in b.dataset) showView('settings');
});
$('#preset-add').addEventListener('click', () => newPreset());

/** The colors: a small picture of each, used the moment you click it. */
function renderTheme() {
  const { theme } = S.config;
  document.documentElement.dataset.theme = theme;
  $('#themes').innerHTML = THEMES.map((t) => `<label class="theme"><input type="radio" name="theme" value="${t.id}" ${t.id === theme ? 'checked' : ''}>
    <span class="look" style="--t-bg:${t.colors.bg};--t-panel:${t.colors.panel};--t-line:${t.colors.line};--t-ink:${t.colors.ink}"><i>${COLORS.slice(0, 3).map((c) => `<b style="--c:${c}"></b>`).join('')}<u></u></i></span>
    <span>${t.name}</span></label>`).join('');
  for (const el of $$('[name="size"]')) el.checked = el.value === S.config.size;
  tl.recolor();
  colorFrame();
  sizePage(S.config.size);
}
$('#size').hidden = !window.kandi;
$('#size').addEventListener('change', async (e) => {
  sizePage(e.target.value);
  try { S.config = await api('PUT', '/api/config', { size: e.target.value }); } catch (err) { toast(err.message, 'error'); }
});
$('#themes').addEventListener('change', async (e) => {
  const theme = e.target.value;
  document.documentElement.dataset.theme = theme;
  tl.recolor();
  colorFrame();
  try { S.config = await api('PUT', '/api/config', { theme }); } catch (err) { toast(err.message, 'error'); }
});
$('#about').addEventListener('click', () => about(S));

$('#preset-list').addEventListener('click', async (e) => {
  const use = e.target.closest('[data-preset-use]');
  const del = e.target.closest('[data-preset-delete]');
  if (use) changePreset('use', use.dataset.presetUse);
  if (del && await dialog({ title: `Delete the Preset ${del.dataset.presetDelete}?`, html: '<p>Only its settings are deleted. Recordings and sets stay.</p>', ok: 'Delete', danger: true })) changePreset('delete', del.dataset.presetDelete);
});
setForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const patch = { ...Object.fromEntries(new FormData(setForm)), foldersConfirmed: true };
  try {
    S.config = await api('PUT', '/api/config', patch);
    fillSettings(patch); // as they were saved, like ~ written out
    toast('Settings saved', 'ok');
    $('#settings-saved').textContent = `Saved at ${new Date().toLocaleTimeString()}`;
    renderFolders();
    renderPreset();
    refreshFiles();
    refreshAutoFilenames();
  } catch (err) {
    toast(err.message, 'error');
  }
});

function renderTools() {
  const t = S.tools;
  if (!t) return;
  $('#ytdlp-missing').hidden = t.ytdlp.ok;
  $('#ytdlp-missing').textContent = `yt-dlp isn't working on this computer. ${S.platform.install}`;
  const problems = [];
  if (!t.streamlink.ok) problems.push('streamlink isn\'t working, so capture won\'t start.');
  if (!t.ffmpeg.ok) problems.push('ffmpeg isn\'t working, so converting and cutting won\'t work.');
  if (!t.ffprobe.ok) problems.push('ffprobe isn\'t working, so the cutter can\'t read video lengths.');
  if (problems.length && S.platform.install) problems.push(S.platform.install);
  const warn = $('#tool-warn');
  warn.hidden = !problems.length;
  warn.innerHTML = problems.map(esc).join(' ') + (problems.length ? ' <button class="small" id="tools-check">Check Again</button>' : '');
}
const addons = addOns({ S, kit: { getState: () => S, recordingOf, exportable: () => exportable(), showView, showWay } });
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
  try { S.config = await api('PUT', '/api/config', { notify: e.target.checked }); } catch (err) { toast(err.message, 'error'); }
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

const openVideo = openVideoTab({
  S,
  open: async (file) => {
    if (file === S.source) closeSource(); // there was another one by that name
    await refreshFiles();
    const loaded = selectSource(file);
    showView('cut');
    await loaded;
  },
});

/** An add-on for one show may have no Open Video: then it hides the two ways. */
const canOpen = () => getComputedStyle($('#ways')).display !== 'none';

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
  showView('open');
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
  setRows($('#cut-recent'), recent.map((f) => `<li><button type="button" data-recent="${esc(f.name)}"><img src="/api/still?file=${encodeURIComponent(f.name)}&at=${f.mtime}" alt=""><b>${esc(f.name.replace(/\.[^.]+$/, ''))}</b><span>${dayOf(f.mtime)} · ${formatBytes(f.size)}</span></button></li>`));
}
/** "Today", "Yesterday", or the date. */
function dayOf(ms) {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86400000);
  return ['Today', 'Yesterday'][days] || new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
$('#cut-recent').addEventListener('click', (e) => { const b = e.target.closest('[data-recent]'); if (b) selectSource(b.dataset.recent); });
$('#cut-recent').addEventListener('error', (e) => { e.target.style.visibility = 'hidden'; }, true); // no picture in it
$('#cut-open').addEventListener('click', () => { showView('open'); $('#video-browse').click(); });
$('#cut-all').addEventListener('click', () => showView('files'));

$('#cut-source').addEventListener('change', (e) => selectSource(e.target.value));

$('#cut-close').addEventListener('click', () => closeSource());

/** Put the open video away. Its sets are saved first. */
function closeSource() {
  flushSave();
  S.source = '';
  S.loading = S.opening = false;
  S.duration = 0;
  S.info = null;
  S.loudness = S.wave = null;
  S.showEnd = null;
  S.showStart = null;
  S.segments = [];
  S.selected = null;
  history.reset();
  renderHistory();
  video.removeAttribute('src');
  video.load();
  wanted = null;
  $('#timecode').value = formatTime(0);
  $('#src-info').textContent = '';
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
  S.showEnd = null;
  S.showStart = null;
  S.segments = [];
  S.selected = null;
  history.reset();
  renderHistory();
  wanted = null;
  $('#timecode').value = formatTime(0);
  video.src = `/media/${encodeURIComponent(name)}`;
  $('#src-info').textContent = 'Loading…';
  renderSets();
  requestDraw();

  // The saved sets first: reading a big video can take a while, and nothing may be saved over them before they're here.
  S.loading = S.opening = true;
  const probing = api('GET', `/api/probe?file=${encodeURIComponent(name)}`).catch((err) => { toast(err.message, 'error'); return null; });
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
    $('#src-info').textContent = `${formatTime(info.duration)} · ${v} · ${info.audio?.codec ?? 'no audio'}`;
    $('#duration').textContent = `/ ${formatTime(info.duration)}`;
    renderWarnings();
  } else $('#src-info').textContent = '';
  loadLoudness(Boolean(info)); // a video that can't be read has no sound to analyze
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
  el.dataset.state = S.wave ? 'done' : j ? 'busy' : 'missing';
  if (!S.source || S.wave) el.textContent = '';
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
  toast(`No video is open. Open one first, then ${then}.`, 'info', 7000);
  return true;
}
const stillReading = () => toast('The video is still being read. Try again in a moment.', 'info');

/** New set at the playhead. If the playhead is inside a set, that set now ends here. */
function addSetAtPlayhead() {
  if (noVideo('add your sets')) return;
  if (S.opening) return toast('The saved sets are still being read. Try again in a moment.', 'info');
  const t = Math.round(playhead() * 10) / 10;
  const dur = S.duration || video.duration || t + 3600;
  const containing = S.segments.find((s) => s.enabled !== false && s.start < t && s.end > t);
  const nextStart = Math.min(dur, ...S.segments.filter((s) => s.start > t).map((s) => s.start));
  const seg = { id: ++segSeq, name: '', start: t, end: containing ? containing.end : nextStart, enabled: true, customFile: false };
  if (containing) containing.end = t;
  seg.filename = autoName(seg);
  S.segments.push(seg);
  sortSegments();
  S.selected = seg.id;
  changed();
  setTimeout(() => $(`.set[data-id="${seg.id}"] input.name`)?.focus(), 0);
}
$('#set-add').addEventListener('click', addSetAtPlayhead);

/** Sets from a lineup that somebody posted: the app knows when the recording started. */
$('#lineup').addEventListener('click', once(async () => {
  if (noVideo('paste your set times')) return;
  const name = S.source;
  if (!S.duration || S.loading) return stillReading();
  const start = await api('GET', `/api/recording?file=${encodeURIComponent(name)}`).catch(() => ({ startedAt: null, endedAt: null, drops: [] }));
  const answer = await askLineup({ start, duration: S.duration, zone: S.config.timeZone, showEnd: S.showEnd, stageHint: name, replaces: S.segments.length });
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
  saveZone(answer.zone);
}));

function setEdge(seg, edge, t) {
  if (noVideo('add your sets')) return;
  if (!seg) return toast('Select a set first (or press N to add one)', 'info', 2500);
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
    const texts = { '.from': formatTime(s.start), '.to': formatTime(s.end), '.len': formatTime(Math.max(0, s.end - s.start)).replace(/^00:0?/, '') };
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
  if (act === 'more') { if (menuIsOpen(setMenu)) closeMenu(); else { const r = e.target.closest('button').getBoundingClientRect(); openSetMenu(e.target.closest('button'), seg, { right: r.right, y: r.bottom + 6, focus: e.detail === 0 }); } }
  if (act === 'set-start') setEdge(seg, 'start', playhead());
  if (act === 'set-end') setEdge(seg, 'end', playhead());
  if (act === 'go-start') seek(seg.start);
  if (act === 'go-end') seek(Math.max(seg.start, seg.end - 10));
});

// ---- what else can be done with a set: behind its … and on a right-click ----
const setMenu = $('#set-menu');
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
/** Under a button it ends where that ends, on a right-click it starts at the mouse. */
function openSetMenu(button, seg, { x, y, right, focus = false }) {
  const item = (act, text) => `<button type="button" role="menuitem" data-act="${act}">${text}</button>`;
  setMenu.dataset.id = seg.id;
  setMenu.innerHTML = `${S.segments.indexOf(seg) ? item('merge', 'Merge Up') : ''}${seg.customFile ? item('auto-fn', 'Automatic File Name') : ''}${item('del', 'Delete Set')}`;
  openMenu(button, setMenu, { focus });
  const { width, height } = setMenu.getBoundingClientRect();
  setMenu.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, right ? right - width : x))}px`;
  setMenu.style.top = `${y + height > innerHeight - 8 ? Math.max(8, y - height - 40) : y}px`;
}
setMenu.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  const seg = S.segments.find((s) => s.id === Number(setMenu.dataset.id));
  closeMenu();
  if (act && seg) setActs[act](seg);
});
setsEl.addEventListener('contextmenu', (e) => {
  const li = e.target.closest('.set');
  if (!li || isText(e.target) && e.target.selectionStart !== e.target.selectionEnd) return;
  e.preventDefault();
  openSetMenu($('[data-act="more"]', li), S.segments.find((s) => s.id === Number(li.dataset.id)), { x: e.clientX, y: e.clientY });
});
setsEl.addEventListener('scroll', () => { if (menuIsOpen(setMenu)) closeMenu(); });
dropDown($('#export-more'), $('#export-menu'));
$('#export-menu').addEventListener('click', () => closeMenu());
dropDown($('#keys'), $('#keys-menu'));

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
  if (!Number.isFinite(t)) { toast('Use a time like 01:06:00 or 1:06:00.5', 'error'); renderSets(); return; }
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
    const label = s.name || `Set ${S.segments.indexOf(s) + 1}`;
    if (!s.name.trim()) w.push(`${label} has no artist name.`);
    if (s.end <= s.start) w.push(`${label} ends before it starts.`);
    if (S.showStart !== null && i === 0 && s.start < S.showStart - 5) w.push(`${label} includes ${formatTime(S.showStart - s.start)} of waiting-room music (the show starts at ${formatTime(S.showStart)}).`);
    if (S.showEnd !== null && i === on.length - 1 && s.end > S.showEnd + 5) w.push(`${label} runs ${formatTime(s.end - S.showEnd)} past the end of the show (the audio stops at ${formatTime(S.showEnd)}).`);
    if (S.duration && s.end > S.duration + 0.5) w.push(`${label} ends after the video does (${formatTime(S.duration)}). It will stop at the end of the video.`);
    const key = s.filename.trim().toLowerCase();
    if (!s.name.trim() || S.config?.extras.oneFile) { /* already warned (its file name is a placeholder), or the names aren't used */ } else if (seen.has(key)) w.push(`${label} and ${seen.get(key)} both export to ${s.filename}. The second would overwrite the first.`);
    else seen.set(key, label);
    if (!S.setsSeparate && !S.config?.extras.oneFile && key === S.source.toLowerCase()) w.push(`${label} would overwrite the source video.`);
    const next = on[i + 1];
    if (next) {
      const nextLabel = next.name || `Set ${S.segments.indexOf(next) + 1}`;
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
  if (!sets.length) return toast('Add at least one set first', 'error');
  showTracklist({ sets, oneFile: S.config.extras.oneFile });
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
  const clip = await askClip({ video, start: playhead(), duration: S.duration, seek, nameFor });
  if (!clip) return;
  const file = withExt(clip.name, 'mp4');
  const overwrite = taken(file) && await dialog({ title: 'Replace That File?', html: `<p><b>${esc(file)}</b> is already in the Exports Folder.</p>`, ok: 'Replace', danger: true, slim: true });
  if (taken(file) && !overwrite) return;
  try {
    await api('POST', '/api/clip', { ...clip, source, event, artist: artistAt(clip.start), overwrite });
    toast(`Making ${file}. Jobs shows when it's done.`, 'ok');
  } catch (err) { toast(err.message, 'error', 9000); }
});
$('#clip').addEventListener('click', makeClip);

$('#format-change').addEventListener('click', async () => {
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
});
const recordingInfo = () => ({ video: S.info?.video || null, source: sourceRate(S.files.find((f) => f.name === S.source), S.duration) });

function exportable() {
  return S.segments.filter((s) => s.enabled !== false).map(({ name, start, end, filename }) => ({ name, start, end, filename }));
}

$('#export').addEventListener('click', once(async () => {
  if (noVideo('add your sets')) return;
  const segments = exportable();
  if (!segments.length) return toast('Add at least one set first', 'error');
  const { extras, exportAs } = S.config;
  const files = extras.oneFile ? [asOneFile(segments, withExt(fullShowName(S.config.captureName, S.event), setExt()))] : segments;
  flushSave();
  await Promise.all([refreshFiles().catch(() => {}), loadSpace()]); // look at the folder right now, so "replaces" is accurate
  const existing = new Set(S.setFiles.map((f) => f.name.toLowerCase()));
  const rows = files.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name || '(no name)')}</td><td class="mono nowrap">${formatTime(s.start)} → ${formatTime(s.end)}</td><td class="mono">${esc(s.filename)}${existing.has(s.filename.toLowerCase()) ? ' <b style="color:var(--amber)">(replaces the existing file)</b>' : ''}</td></tr>`).join('');
  const warn = $('#warnings').children.length ? '<p style="color:var(--amber)">There are warnings in the sets list. Check them first.</p>' : '';
  const anyExisting = files.some((s) => existing.has(s.filename.toLowerCase()));
  const note = folderNote();
  const size = sizeOf(exportAs, files, recordingInfo());
  const more = describeExtras(extras, exportAs);
  const chapters = extras.oneFile ? `<p>With ${segments.length} chapter${segments.length > 1 ? 's' : ''}: ${segments.map((s, i) => esc(s.name || `Set ${i + 1}`)).join(', ')}.</p>` : '';
  const full = size !== null && S.space.sets !== null && size > S.space.sets ? `<p style="color:var(--amber)">This needs about ${formatBytes(size)}, and only ${formatBytes(S.space.sets)} is free there.</p>` : '';
  const ok = await dialog({
    title: extras.oneFile ? 'Export One File With All Sets?' : `Export ${segments.length} Set${segments.length > 1 ? 's' : ''}?`,
    html: `${warn}${full}${note ? `<div class="folder-note">${note.replace(' below', '')}</div>` : ''}<table class="files"><tbody>${rows}</tbody></table>${chapters}<p class="hint">Format: ${esc(describe(exportAs))}${more ? `. Extras: ${esc(more)}` : ''}. Saving to ${esc(S.setsDir)}.</p>`,
    ok: `${anyExisting ? 'Export and Replace' : 'Export'}${note ? ' Here Anyway' : ''}`,
  });
  if (!ok) return;
  try {
    await api('POST', '/api/export', { source: S.source, event: S.event, segments, overwrite: anyExisting });
    $('#jobs').classList.add('open');
    fitJobs();
  } catch (err) {
    toast(err.message, 'error', 9000);
  }
}));

/** Another Exports Folder, right where you export. */
$('#export-browse').addEventListener('click', async () => {
  const dir = await browseFolder(S.setsDir);
  if (!dir) return;
  try {
    S.config = await api('PUT', '/api/config', { setsDir: dir });
    setForm.setsDir.value = S.config.setsDir;
    await refreshFiles();
  } catch (err) { toast(err.message, 'error'); }
});

$('#copy-cmds').addEventListener('click', async () => {
  if (noVideo('add your sets')) return;
  const segments = exportable();
  if (!segments.length) return toast('Add at least one set first', 'error');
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
const playhead = () => wanted ?? video.currentTime;

function seek(t) {
  if (!S.source) return;
  const dur = S.duration || video.duration || 0;
  wanted = Math.max(0, Math.min(dur || t, t));
  nextSeek();
  showTime();
  requestDraw();
}
function nextSeek() {
  if (video.seeking || wanted === null) return;
  const t = wanted;
  wanted = null;
  video.currentTime = t;
}
video.addEventListener('seeked', nextSeek);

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
function showPlay() {
  $('#play').innerHTML = icon(video.paused ? 'play' : 'pause', 25);
  $('#play').setAttribute('aria-label', video.paused ? 'Play' : 'Pause');
}
video.addEventListener('play', () => { showPlay(); requestDraw(); });
video.addEventListener('pause', () => { showPlay(); requestDraw(); });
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
  if (video.src) toast("The browser can't play this file. Cutting still works; type times by hand.", 'error', 8000);
});
for (const b of $$('[data-seek]')) b.addEventListener('click', () => seek(playhead() + Number(b.dataset.seek)));
$('#timecode').addEventListener('change', (e) => {
  const t = parseTime(e.target.value);
  if (Number.isFinite(t)) seek(t); else toast('Use a time like 01:06:00', 'error');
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
  if ($('#view-cut').hidden || dlg.open || menuIsOpen()) return;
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
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); from = { at: k === 'sets' ? e.clientX : e.clientY, size: PANELS[k].size(), moved: false }; });
  el.addEventListener('pointermove', (e) => {
    if (!from) return;
    from.moved = true;
    $('#cut-main').style.setProperty(PANELS[k].css, `${Math.max(1, from.size + from.at - (k === 'sets' ? e.clientX : e.clientY))}px`);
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

dt.addEventListener('pointermove', (e) => {
  if (drag) return;
  dt.style.cursor = tl.onBead(e.offsetX, e.offsetY) ? 'grab' : edgeNear(e.clientX) ? 'ew-resize' : 'pointer';
});

dt.addEventListener('pointerdown', (e) => {
  if (!S.duration) return;
  const held = tl.onBead(e.offsetX, e.offsetY); // it's on top, also of an edge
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
    drag = { kind: 'edge', linked, from, to };
    S.selected = hit.seg.id;
  } else {
    // Taken by its bead, the playhead doesn't jump to the mouse first.
    drag = { kind: 'seek', from, to, off: held ? playhead() - timeAt(dt, e.clientX, from, to) : 0 };
    if (held) dt.style.cursor = 'grabbing'; else seek(timeAt(dt, e.clientX, from, to));
  }
  requestDraw();
});

dt.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const t = Math.max(0, Math.min(S.duration, timeAt(dt, e.clientX, drag.from, drag.to) + (drag.off || 0)));
  if (drag.kind === 'seek') seek(t);
  else {
    const rt = Math.round(t * 10) / 10;
    for (const l of drag.linked) l.seg[l.edge] = rt;
    drag.moved = true;
    seek(rt); // preview the frame at the edge
  }
});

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
  if (!S.duration) return;
  ovDrag = true;
  ov.setPointerCapture(e.pointerId);
  seek(timeAt(ov, e.clientX, 0, S.duration));
});
ov.addEventListener('pointermove', (e) => { if (ovDrag) seek(timeAt(ov, e.clientX, 0, S.duration)); });
ov.addEventListener('pointerup', () => { ovDrag = false; });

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
$('#jobs-list').addEventListener('click', (e) => { if (e.target.closest('summary')) setTimeout(fitJobs); }); // a log opens or closes
// Messages stay above the Jobs drawer.
new ResizeObserver(() => {
  $('#toasts').style.bottom = `${$('#jobs').offsetHeight + 16}px`;
  $('#jobs-toggle').setAttribute('aria-expanded', $('#jobs').classList.contains('open'));
}).observe($('#jobs'));
$('#jobs-clear').addEventListener('click', () => api('POST', '/api/jobs/clear').catch((err) => toast(err.message, 'error')));

function eta(j) {
  if (j.status !== 'running' || !j.startedAt || j.progress < 0.01) return '';
  const elapsed = (Date.now() - j.startedAt) / 1000;
  return ` · ~${formatTime(elapsed / j.progress - elapsed)} left`;
}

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
  if (now) parts.push(`${now.label} ${Math.round(now.progress * 100)}%`);
  if (count('running') > 1) parts.push(`${count('running') - 1} more running`);
  if (count('queued')) parts.push(`${count('queued')} queued`);
  if (count('failed')) parts.push(`${count('failed')} failed`);
  $('#jobs-summary').textContent = parts.join(' · ') || (jobs.length ? 'All Done' : 'Ready');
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
        <span class="hint">${j.status === 'done' && j.startedAt ? `took ${formatTime((j.endedAt - j.startedAt) / 1000)}` : ''}</span>
        ${['queued', 'running'].includes(j.status) ? `<button class="small" data-cancel="${j.id}">Cancel</button>` : ''}
      </div>
      ${j.status === 'running' ? '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div>' : ''}
      ${j.error ? `<div class="err">${esc(j.error)}</div>` : ''}
      <details ${open ? 'open' : ''}><summary>Command &amp; Log</summary><pre></pre></details>`;
    }
    if (j.status === 'running') {
      $('.hint', li).textContent = `${Math.round(j.progress * 100)}%${eta(j)}`;
      $('.bar', li).setAttribute('aria-valuenow', Math.round(j.progress * 100));
      $('.bar i', li).style.width = `${(j.progress * 100).toFixed(1)}%`;
    }
    const log = `${j.command}\n\n${j.log.join('\n')}`;
    if ($('pre', li).textContent !== log) $('pre', li).textContent = log;
  }
}
$('#jobs-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cancel]');
  if (b) api('POST', `/api/jobs/${b.dataset.cancel}/cancel`).catch((err) => toast(err.message, 'error'));
});
setInterval(() => { if ([...S.jobs.values()].some((j) => j.status === 'running')) renderJobs(); }, 5000);

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------

initDesktop({
  getState: () => S,
  update: app.go,
  /** Undo and Redo in the Edit menu: a text box has its own, everything else is about the sets. */
  edit: (what) => { if (isText(document.activeElement) || $('#view-cut').hidden || dlg.open) document.execCommand(what); else (what === 'undo' ? undo : redo)(); },
});
connect();
let opened = location.hash.slice(1); // may be an add-on's page
showView(opened || 'capture');
