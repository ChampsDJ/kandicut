import { parseTime, formatTime, fillTemplate, eventFromFile, formatBytes } from './time.js';
import { COLORS, createTimeline } from './timeline.js';
import { findShowStart, findShowEnd, suggestBounds } from './show.js';
import { $, $$, esc, api, toast, dlg, dialog, copyText } from './ui.js';
import { initEpisode, showEpisode } from './episode.js';

// ---------------------------------------------------------------------------
// state & helpers
// ---------------------------------------------------------------------------

const S = {
  config: null,
  platform: { os: 'win32', sep: '\\', trash: 'Recycle Bin', examples: {}, install: '' }, // the computer the app runs on (server/platform.js)
  capture: null,
  jobs: new Map(),
  files: [],
  dir: '',
  setFiles: [], // exported sets (the Exports Folder, or the recordings folder)
  setsDir: '',
  setsSeparate: false,
  // cutter
  source: '',
  duration: 0,
  event: '',
  segments: [],
  selected: null,
  loudness: null,
  dings: [],
  showEnd: null, // seconds: where the audio stops for good (end screen)
  showStart: null, // seconds: where the waiting-room music gives way to the show
};

let segSeq = 0;

// ---------------------------------------------------------------------------
// tabs
// ---------------------------------------------------------------------------

function showView(name) {
  if (!$(`#view-${name}`) || (name === 'episode' && S.config && !S.config.episodePage)) name = 'capture';
  for (const b of $$('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.view === name));
  for (const v of $$('.view')) v.hidden = v.id !== `view-${name}`;
  if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
  if (name === 'files') refreshFiles();
  if (name === 'cut') { renderSourceSelect(); requestDraw(); }
  if (name === 'episode' && S.config) showEpisode();
}
for (const b of $$('.tabs button')) b.addEventListener('click', () => showView(b.dataset.view));

// ---------------------------------------------------------------------------
// live updates
// ---------------------------------------------------------------------------

function connect() {
  const es = new EventSource('/api/events');
  es.addEventListener('hello', () => {
    $('#conn').textContent = 'Connected';
    $('#conn').className = 'badge on';
    loadState();
  });
  es.addEventListener('job', (e) => onJob(JSON.parse(e.data)));
  es.addEventListener('jobs', (e) => { S.jobs = new Map(JSON.parse(e.data).map((j) => [j.id, j])); renderJobs(); });
  es.addEventListener('capture', (e) => { S.capture = JSON.parse(e.data); renderCapture(); });
  es.addEventListener('tools', (e) => {
    S.tools = JSON.parse(e.data);
    for (const n of S.tools.notes) toast(n, 'info', 10000);
    if (S.tools.notes.length) loadState(); else renderTools();
  });
  es.addEventListener('notice', (e) => { const n = JSON.parse(e.data); toast(n.text, n.level); });
  es.onerror = () => {
    $('#conn').textContent = 'Offline: is the app running?';
    $('#conn').className = 'badge off';
  };
}

async function loadState() {
  const st = await api('GET', '/api/state');
  S.config = st.config;
  if (st.platform) S.platform = st.platform;
  renderPlatform();
  S.tools = st.tools;
  S.capture = st.capture;
  S.jobs = new Map(st.jobs.map((j) => [j.id, j]));
  takeFiles(st);
  fillCaptureForm();
  fillSettings();
  renderPreset();
  renderCapture();
  renderFiles();
  renderJobs();
  renderSourceSelect();
  renderTools();
  renderFolders();
  if (!$('#view-episode').hidden) showEpisode();
}

/** Example paths and key names that depend on the computer. */
function renderPlatform() {
  for (const el of $$('[data-example]')) {
    const example = S.platform.examples[el.dataset.example] || '';
    if (el.matches('input')) el.placeholder = example; else el.textContent = example;
  }
  if (S.platform.os === 'darwin') {
    $('#alt-key').textContent = 'Option';
    for (const el of $$('[title*="Alt+"]')) el.title = el.title.replace('Alt+', 'Option+');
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

/** "Sets are saved to …" above Export. */
function renderSetsTarget() {
  $('#export-dir').textContent = S.setsDir || '…';
}

async function refreshFiles() {
  takeFiles(await api('GET', '/api/files'));
  renderFiles();
  renderSourceSelect();
}

/** Folder paths shown around the app, and the "set your folders" banner. */
function renderFolders() {
  if (!S.config) return;
  $('#folder-warn').hidden = Boolean(S.config.foldersConfirmed);
  renderSetsTarget();
  updateCapturePath();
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
  if (!prev && job.type !== 'loudness') $('#jobs').classList.add('open');
  if (prev?.status !== job.status && ['done', 'failed'].includes(job.status)) {
    if (job.status === 'done') toast(`Done: ${job.label}`, 'ok');
    else toast(`Failed: ${job.label}\n${job.error || ''}`, 'error', 9000);
    if (job.type !== 'loudness') refreshFiles();
    if (job.type === 'loudness' && job.status === 'done' && job.file === S.source) loadLoudness();
  }
  if (job.type === 'loudness' && job.file === S.source) renderLoudStatus();
  renderJobs();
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

function fillCaptureForm() {
  const c = S.config;
  if (!capForm.event.value) capForm.event.value = guessNextEvent();
  capForm.channelUrl.value = c.channelUrl;
  capForm.retrySeconds.value = c.retrySeconds;
  capForm.autoRemux.checked = c.autoRemux;
  updateCapturePath();
}

function captureFileName() {
  return `${fillTemplate(S.config.captureName, { event: capForm.event.value.trim() || '…' })}.ts`;
}
function updateCapturePath() {
  if (!S.config) return;
  const dir = S.config.outputDir.replace(/[\\/]+$/, '');
  const full = `${dir}${S.platform.sep}${captureFileName()}`;
  $('#capture-path').textContent = full;
  $('#capture-path').title = full;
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
for (const b of $$('[data-browse]')) {
  b.addEventListener('click', async () => {
    const input = setForm[b.dataset.browse];
    const dir = await browseFolder(input.value || S.config?.outputDir);
    if (dir) { input.value = dir; $('#settings-saved').textContent = 'Not saved yet'; }
  });
}

capForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    event: capForm.event.value.trim(),
    channelUrl: capForm.channelUrl.value.trim(),
    retrySeconds: Number(capForm.retrySeconds.value) || 30,
  };
  try {
    S.config = await api('PUT', '/api/config', { channelUrl: body.channelUrl, retrySeconds: body.retrySeconds, autoRemux: capForm.autoRemux.checked });
    try {
      S.capture = await api('POST', '/api/capture/start', body);
    } catch (err) {
      if (err.status !== 409 || !/already exist/.test(err.message)) throw err;
      const ok = await dialog({ title: 'Record This Event Again?', html: `<p>${esc(err.message)} in the recordings folder. This capture will replace ${/ and /.test(err.message) ? 'them' : 'it'}.</p>`, ok: 'Overwrite', danger: true });
      if (!ok) return;
      S.capture = await api('POST', '/api/capture/start', { ...body, overwrite: true });
    }
    renderCapture();
  } catch (err) {
    toast(err.message, 'error');
  }
});

let stopAsking = false; // the "Stop the Capture?" dialog is open
$('#capture-stop').addEventListener('click', async () => {
  stopAsking = true;
  const ok = await dialog({ title: 'Stop the Capture?', html: '<p>Recording stops now, without looking for the stream again. Everything recorded so far is kept.</p>', ok: 'Stop Capture' });
  stopAsking = false;
  if (ok && S.capture?.status !== 'idle') api('POST', '/api/capture/stop').catch((err) => toast(err.message, 'error'));
});

$('#bracelet').innerHTML = COLORS.map((color, i) => `<rect x="26" y="1.5" width="12" height="13" rx="4.5" fill="${color}" style="--i:${i}" transform="rotate(${i * 36} 32 32)"/>`).join('');

function renderCapture() {
  const c = S.capture;
  if (!c) return;
  // The stream ended by itself while we were asking: nothing left to stop.
  if (stopAsking && c.status === 'idle' && dlg.open) dlg.close('');
  const active = c.status !== 'idle';
  $('#capture-start').disabled = active;
  $('#capture-stop').disabled = !active || c.status === 'stopping';
  for (const el of capForm.elements) if (el.name) el.disabled = active;

  const label = { idle: 'Idle', waiting: 'Waiting for the stream…', recording: '● Recording', reconnecting: 'Stream dropped. Reconnecting…', stopping: 'Stopping…' }[c.status];
  const st = $('#cap-state');
  st.textContent = label;
  $('#bracelet').setAttribute('class', `bracelet ${c.status === 'recording' ? 'rec' : ['waiting', 'reconnecting'].includes(c.status) ? 'wait' : ''}`);
  st.className = `cap-state ${c.status === 'recording' ? 'rec' : ['waiting', 'reconnecting'].includes(c.status) ? 'wait' : ''}`;

  let meta = 'Not recording.';
  if (c.status === 'waiting') meta = `Channel isn't live yet. Checking every ${S.config?.retrySeconds ?? 30}s. Saving to ${c.file}.`;
  else if (c.status === 'reconnecting') meta = `Everything so far is safe in ${c.file} (${formatBytes(c.bytes)}). Checking every few seconds until ${new Date(c.reconnectUntil).toLocaleTimeString()}, then the capture ends.`;
  else if (c.status === 'recording' || c.status === 'stopping') meta = `${c.file} · ${formatBytes(c.bytes)}`;
  else if (c.file && c.endedAt) meta = c.bytes ? `Last capture: ${c.file} · ${formatBytes(c.bytes)}` : 'Last capture ended without recording anything. Check the log.';
  // Drops that it got over: where in the recording, and how much is missing.
  const drops = (c.drops || []).filter((d) => d.seconds !== null);
  if (drops.length) meta += ` The stream dropped ${drops.length === 1 ? 'once' : `${drops.length} times`} (away ${drops.map((d) => `${formatTime(d.seconds)} at ${new Date(d.at).toLocaleTimeString()}`).join(', ')}).`;
  $('#cap-meta').textContent = meta;

  const badge = $('#capture-badge');
  badge.hidden = !active;
  badge.textContent = c.status === 'recording' ? `● REC ${formatBytes(c.bytes)}` : c.status === 'reconnecting' ? 'Reconnecting…' : label;
  badge.className = `badge ${c.status === 'recording' ? 'rec' : 'wait'}`;

  const log = $('#cap-log');
  const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 20;
  log.textContent = c.log.join('\n');
  if (atBottom) log.scrollTop = log.scrollHeight;
  tickElapsed();
}

function tickElapsed() {
  const c = S.capture;
  const from = c?.recordingSince;
  const to = c?.status === 'idle' ? c.endedAt : Date.now();
  $('#cap-elapsed').textContent = from && to ? formatTime((to - from) / 1000) : '00:00:00';
}
setInterval(tickElapsed, 1000);

// ---------------------------------------------------------------------------
// files
// ---------------------------------------------------------------------------

function fileRow(f, folder, names) {
  const ext = f.name.split('.').pop().toLowerCase();
  const base = f.name.replace(/\.[^.]+$/, '');
  const recording = folder === 'recordings' && S.capture?.status !== 'idle' && S.capture?.file === f.name;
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
  return `<tr><td><span class="ext ${ext}">${ext}</span>${esc(f.name)}${recording ? ' <span class="badge rec">Recording</span>' : ''}</td>
    <td>${formatBytes(f.size)}</td><td>${new Date(f.mtime).toLocaleString()}</td><td><span class="row-actions">${actions.join('')}</span></td></tr>`;
}

function renderFiles() {
  $('#files-dir').textContent = S.dir;
  const names = new Set(S.files.map((f) => f.name.toLowerCase()));
  $('#files-body').innerHTML = S.files.map((f) => fileRow(f, 'recordings', names)).join('')
    || `<tr><td colspan="4" class="hint">No recordings in ${esc(S.dir)} yet.</td></tr>`;
  $('#sets-panel').hidden = !S.setsSeparate;
  if (S.setsSeparate) {
    $('#sets-dir').textContent = S.setsDir;
    $('#sets-body').innerHTML = S.setFiles.map((f) => fileRow(f, 'sets', names)).join('')
      || `<tr><td colspan="4" class="hint">No exported sets in ${esc(S.setsDir)} yet.</td></tr>`;
  }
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
  if (del) {
    const name = del.dataset.delete;
    const folder = del.dataset.folder;
    const list = folder === 'sets' ? S.setFiles : S.files;
    const size = list.find((f) => f.name === name)?.size;
    const ok = await dialog({
      title: 'Delete This File?',
      html: `<p><code>${esc(name)}</code>${size ? ` (${formatBytes(size)})` : ''} will be deleted for good. It doesn't go to the ${esc(S.platform.trash)}.</p>`,
      ok: 'Delete',
      danger: true,
    });
    if (!ok) return;
    // Let the player drop the file first, so Windows doesn't see it as in use.
    if (folder === 'recordings' && name === S.source) closeSource();
    try {
      await api('POST', '/api/files/delete', { folder, name, confirm: true });
      toast(`Deleted ${name}`, 'ok');
      await refreshFiles();
    } catch (err) {
      toast(err.message, 'error', 8000);
    }
  }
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
function fillSettings() {
  for (const k of ['outputDir', 'setsDir', 'sitePath', 'captureName', 'setTemplate', 'streamlinkPath', 'ffmpegPath', 'ffprobePath', 'dingHz', 'dingOffset']) setForm[k].value = S.config[k] ?? '';
  setForm.dingOn.checked = S.config.dingOn;
}

/** The preset in use, and what only shows for some presets. */
function renderPreset() {
  const { presets, preset, episodePage } = S.config;
  $('#preset').innerHTML = presets.map((p) => `<option ${p.name === preset ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  $('#preset-name').textContent = preset;
  $('#preset-list').innerHTML = presets.map((p) => `<li class="${p.name === preset ? 'on' : ''}"><span class="bead"></span><b>${esc(p.name)}</b>
    <span class="hint">${esc(p.name === preset ? S.config.channelUrl : p.settings.channelUrl || '')}</span>
    ${p.name === preset ? '<span class="ok-text">In use</span>' : `<button type="button" class="small" data-preset-use="${esc(p.name)}">Use</button>`}
    ${presets.length > 1 ? `<button type="button" class="small" data-preset-delete="${esc(p.name)}" title="Delete this preset">✕</button>` : ''}</li>`).join('');
  for (const el of $$('[data-episode-page], .tabs [data-view="episode"]')) el.hidden = !episodePage;
  if (!episodePage && !$('#view-episode').hidden) showView('capture');
}

async function changePreset(action, name) {
  try {
    S.config = await api('POST', '/api/preset', { action, name });
    if (action !== 'delete') toast(action === 'add' ? `New preset: ${name}. Change its settings here, then save.` : `Now using ${name}`, 'ok', 3000);
    capForm.event.value = '';
    await loadState();
    refreshAutoFilenames();
    if (S.source) loadLoudness(true);
    return true;
  } catch (err) {
    toast(err.message, 'error');
    renderPreset();
    return false;
  }
}
$('#preset').addEventListener('change', (e) => changePreset('use', e.target.value));
$('#preset-add').addEventListener('click', async () => { if (await changePreset('add', $('#preset-new').value.trim())) $('#preset-new').value = ''; });
$('#preset-new').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#preset-add').click(); } });
$('#preset-list').addEventListener('click', async (e) => {
  const use = e.target.closest('[data-preset-use]');
  const del = e.target.closest('[data-preset-delete]');
  if (use) changePreset('use', use.dataset.presetUse);
  if (del && await dialog({ title: `Delete the Preset ${del.dataset.presetDelete}?`, html: '<p>Only its settings are deleted. Recordings and sets stay.</p>', ok: 'Delete', danger: true })) changePreset('delete', del.dataset.presetDelete);
});
setForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const patch = { ...Object.fromEntries(new FormData(setForm)), dingOn: setForm.dingOn.checked, foldersConfirmed: true };
  try {
    S.config = await api('PUT', '/api/config', patch);
    toast('Settings saved', 'ok');
    $('#settings-saved').textContent = `Saved at ${new Date().toLocaleTimeString()}`;
    renderFolders();
    renderPreset();
    refreshFiles();
    refreshAutoFilenames();
    renderDings();
    if (S.source) loadLoudness(true); // ding pitch may have changed
    api('POST', '/api/tools/check', { autoFix: false }).catch(() => {});
  } catch (err) {
    toast(err.message, 'error');
  }
});

function renderTools() {
  const t = S.tools;
  if (!t) return;
  const status = (info, extra = '') => (info.ok
    ? `<span class="ok-text">✓ ${esc(info.version || 'found')}</span>${extra}`
    : `<span class="bad-text">✗ Not working: ${esc(info.error || '')}</span>`);
  $('#tool-streamlink').innerHTML = status(t.streamlink);
  $('#tool-ffmpeg').innerHTML = status(t.ffmpeg, t.ffmpeg.ok && !t.ffmpeg.libx264 ? ' · <span class="hint">cut-down build; a full one is safer</span>' : '');
  $('#tool-ffprobe').innerHTML = status(t.ffprobe);
  const problems = [];
  if (!t.streamlink.ok) problems.push('streamlink isn\'t working, so capture won\'t start.');
  if (!t.ffmpeg.ok) problems.push('ffmpeg isn\'t working, so converting and cutting won\'t work.');
  if (!t.ffprobe.ok) problems.push('ffprobe isn\'t working, so the cutter can\'t read video lengths.');
  if (problems.length && S.platform.install) problems.push(S.platform.install);
  const warn = $('#tool-warn');
  warn.hidden = !problems.length;
  warn.innerHTML = problems.map(esc).join(' ') + (problems.length ? ' <button class="small" data-goto-settings>Open Settings</button>' : '');
}
$('#tools-check').addEventListener('click', () => api('POST', '/api/tools/check', { autoFix: true }).catch((err) => toast(err.message, 'error')));

// ---------------------------------------------------------------------------
// cutter: source
// ---------------------------------------------------------------------------

const video = $('#video');

function sourceFiles() {
  return S.files.filter((f) => /\.(mp4|mkv)$/i.test(f.name));
}

/** The recording of a numbered event, for the Episode Page. */
function recordingOf(number, ext) {
  return S.files.find((f) => f.name.toLowerCase().endsWith(ext) && Number(eventFromFile(S.config.captureName, f.name)) === Number(number));
}

function renderSourceSelect() {
  if (!S.config) return; // still loading
  const files = sourceFiles();
  $('#cut-empty').hidden = files.length > 0;
  $('#cut-main').hidden = files.length === 0;
  const sel = $('#cut-source');
  // Full recordings first, then everything else (exported sets).
  const full = files.filter((f) => S.files.some((ts) => ts.name === f.name.replace(/\.[^.]+$/, '.ts')) || eventFromFile(S.config.captureName.replace('{event}', ''), f.name));
  const other = files.filter((f) => !full.includes(f));
  const opt = (f) => `<option value="${esc(f.name)}">${esc(f.name)} (${formatBytes(f.size)})</option>`;
  sel.innerHTML = (full.length ? `<optgroup label="Full Recordings">${full.map(opt).join('')}</optgroup>` : '')
    + (other.length ? `<optgroup label="Other Videos">${other.map(opt).join('')}</optgroup>` : '');
  if (S.source && files.some((f) => f.name === S.source)) sel.value = S.source;
  else if (files.length && !$('#view-cut').hidden) selectSource((full[0] || files[0]).name);
}

$('#cut-source').addEventListener('change', (e) => selectSource(e.target.value));

/** Forget the open video (it was deleted). */
function closeSource() {
  flushSave();
  S.source = '';
  S.duration = 0;
  S.loudness = null;
  S.dings = [];
  S.showEnd = null;
  S.showStart = null;
  S.segments = [];
  S.selected = null;
  video.removeAttribute('src');
  video.load();
  $('#src-info').textContent = '';
  $('#cut-saved').textContent = '';
  renderSets();
  renderDings();
  requestDraw();
}

async function selectSource(name) {
  if (!name || name === S.source) return;
  flushSave();
  S.source = name;
  $('#cut-source').value = name;
  S.duration = 0;
  S.loudness = null;
  S.dings = [];
  S.showEnd = null;
  S.showStart = null;
  S.segments = [];
  S.selected = null;
  video.src = `/media/${encodeURIComponent(name)}`;
  $('#src-info').textContent = 'Loading…';
  renderSets();
  requestDraw();

  const [proj, info] = await Promise.all([
    api('GET', `/api/project?source=${encodeURIComponent(name)}`).catch(() => ({})),
    api('GET', `/api/probe?file=${encodeURIComponent(name)}`).catch((err) => { toast(err.message, 'error'); return null; }),
  ]);
  if (S.source !== name) return;
  if (info) {
    S.duration = info.duration;
    const v = info.video ? `${info.video.width}×${info.video.height} ${info.video.codec}` : 'no video';
    $('#src-info').textContent = `${formatTime(info.duration)} · ${v} · ${info.audio?.codec ?? 'no audio'}`;
    $('#duration').textContent = `/ ${formatTime(info.duration)}`;
  }
  const p = proj.project;
  S.event = p?.event || eventFromFile(S.config.captureName, name) || name.replace(/\.[^.]+$/, '');
  $('#cut-event').value = S.event;
  S.segments = (p?.segments || []).map((s) => ({ ...s, id: ++segSeq }));
  S.selected = S.segments[0]?.id ?? null;
  $('#cut-saved').textContent = p?.savedAt ? `Saved ${new Date(p.savedAt).toLocaleString()}` : '';
  renderSets();
  loadLoudness(true);
}

async function loadLoudness(startIfMissing = false) {
  const name = S.source;
  const { data } = await api('GET', `/api/loudness?file=${encodeURIComponent(name)}`).catch(() => ({}));
  if (S.source !== name) return;
  S.loudness = data?.levels || null;
  S.dings = (S.config.dingOn && data?.dings) || [];
  S.showEnd = findShowEnd(S.loudness);
  S.showStart = findShowStart(S.loudness);
  renderDings();
  renderWarnings();
  if (!S.loudness && startIfMissing && !loudJob()) {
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
  if (S.loudness) el.innerHTML = 'Audio levels: louder = taller';
  else if (j) el.textContent = j.status === 'queued' ? 'Audio analysis queued…' : `Analyzing audio… ${Math.round(j.progress * 100)}%`;
  else el.innerHTML = '<button class="link" id="loud-run">Analyze Audio Levels</button>';
  $('#loud-run')?.addEventListener('click', () => api('POST', '/api/loudness', { file: S.source }).catch((err) => toast(err.message, 'error')));
}

$('#cut-event').addEventListener('input', (e) => {
  S.event = e.target.value.trim();
  refreshAutoFilenames();
});

// ---------------------------------------------------------------------------
// cutter: sets
// ---------------------------------------------------------------------------

function autoName(seg) {
  return fillTemplate(S.config?.setTemplate || '{artist}.mp4', { artist: seg.name, event: S.event });
}

function refreshAutoFilenames() {
  for (const s of S.segments) if (!s.customFile) s.filename = autoName(s);
  renderSets();
}

function sortSegments() {
  S.segments.sort((a, b) => a.start - b.start || a.end - b.end);
}

function selectedSeg() {
  return S.segments.find((s) => s.id === S.selected);
}

/** New set at the playhead. If the playhead is inside a set, that set now ends here. */
function addSetAtPlayhead() {
  addCutAt(video.currentTime);
}

/** Start a new set at time t (seconds); a set already running at t now ends there. */
function addCutAt(rawT, { focus = true } = {}) {
  const t = Math.round(rawT * 10) / 10;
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
  if (focus) setTimeout(() => $(`.set[data-id="${seg.id}"] input.name`)?.focus(), 0);
  return seg;
}
$('#set-add').addEventListener('click', addSetAtPlayhead);

function setEdge(seg, edge, t) {
  if (!seg) return toast('Select a set first (or press N to add one)', 'info', 2500);
  t = Math.max(0, Math.min(S.duration || t, Math.round(t * 1000) / 1000));
  if (edge === 'start') seg.start = t; else seg.end = t;
  sortSegments();
  changed();
}

function changed() {
  renderSets();
  renderDings();
  requestDraw();
  scheduleSave();
}

function renderSets() {
  const list = $('#sets');
  if (!S.segments.length) {
    list.innerHTML = `<li class="hint">No sets yet. Scrub to where the first artist starts and press <kbd>N</kbd> (or “+ New Set Here”). Each new set ends the previous one at that point, so talk in between stays with the set it follows.</li>`;
    renderWarnings();
    return;
  }
  // Re-render without stealing focus from a field being typed in.
  const focused = document.activeElement;
  const focusKey = focused?.closest?.('.set') ? `${focused.closest('.set').dataset.id}:${focused.dataset.f}` : null;
  list.innerHTML = S.segments.map((s, i) => {
    const color = COLORS[i % COLORS.length];
    s.color = color;
    return `<li class="set ${s.id === S.selected ? 'selected' : ''} ${s.enabled === false ? 'off' : ''}" data-id="${s.id}" style="--c:${color}">
      <div class="set-row">
        <span class="num bead">${i + 1}</span>
        <input class="name" data-f="name" placeholder="Artist" value="${esc(s.name)}">
        <label class="include" title="Include this set when exporting"><input type="checkbox" data-f="enabled" ${s.enabled === false ? '' : 'checked'}> Export</label>
        ${i > 0 ? '<button class="ic" data-act="merge" title="Merge into the set above (removes this cut)">⤒ Merge Up</button>' : ''}
        <button class="ic del" data-act="del" title="Delete this set">✕</button>
      </div>
      <div class="set-row edge">
        <span class="edge-label">Start</span>
        <input class="t" data-f="start" value="${formatTime(s.start, true)}" title="Start time">
        <button class="ic" data-act="set-start" title="Move the start to the playhead (I)">⤓ Use Playhead</button>
        <button class="ic" data-act="go-start" title="Jump to the start">▶ Go</button>
      </div>
      <div class="set-row edge">
        <span class="edge-label">End</span>
        <input class="t" data-f="end" value="${formatTime(s.end, true)}" title="End time">
        <button class="ic" data-act="set-end" title="Move the end to the playhead (O)">⤓ Use Playhead</button>
        <button class="ic" data-act="go-end" title="Jump to 10 seconds before the end">▶ Go</button>
        <span class="len" title="Length of the set">${formatTime(Math.max(0, s.end - s.start))}</span>
      </div>
      <div class="set-row">
        <input class="fn" data-f="filename" value="${esc(s.filename)}" title="Output file name">
        ${s.customFile ? '<button class="ic" data-act="auto-fn" title="Go back to the automatic file name">↺ Auto</button>' : ''}
      </div>
    </li>`;
  }).join('');
  if (focusKey) {
    const [id, f] = focusKey.split(':');
    const el = $(`.set[data-id="${id}"] [data-f="${f}"]`);
    if (el && el !== focused) { el.focus(); if (el.setSelectionRange && el.type !== 'checkbox') el.setSelectionRange(el.value.length, el.value.length); }
  }
  renderWarnings();
}

const setsEl = $('#sets');
setsEl.addEventListener('click', (e) => {
  const li = e.target.closest('.set');
  if (!li) return;
  const seg = S.segments.find((s) => s.id === Number(li.dataset.id));
  if (S.selected !== seg.id) {
    S.selected = seg.id;
    for (const el of $$('.set', setsEl)) el.classList.toggle('selected', el === li);
    requestDraw();
  }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'del') { S.segments = S.segments.filter((s) => s !== seg); S.selected = null; changed(); }
  if (act === 'merge') {
    const prev = S.segments[S.segments.indexOf(seg) - 1];
    if (prev) {
      prev.end = Math.max(prev.end, seg.end);
      if (!prev.name.trim() && seg.name.trim()) {
        prev.name = seg.name;
        if (!prev.customFile) prev.filename = autoName(prev);
      }
      S.segments = S.segments.filter((s) => s !== seg);
      S.selected = prev.id;
      changed();
    }
  }
  if (act === 'set-start') setEdge(seg, 'start', video.currentTime);
  if (act === 'set-end') setEdge(seg, 'end', video.currentTime);
  if (act === 'go-start') seek(seg.start);
  if (act === 'go-end') seek(Math.max(seg.start, seg.end - 10));
  if (act === 'auto-fn') { seg.customFile = false; seg.filename = autoName(seg); changed(); }
});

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
    renderWarnings();
    requestDraw();
    scheduleSave();
  }
});

setsEl.addEventListener('change', (e) => {
  const f = e.target.dataset.f;
  if (f !== 'start' && f !== 'end') { if (f === 'filename') renderSets(); return; }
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
    if (!s.name.trim()) { /* already warned; its file name is a placeholder */ } else if (seen.has(key)) w.push(`${label} and ${seen.get(key)} both export to ${s.filename}. The second would overwrite the first.`);
    else seen.set(key, label);
    if (!S.setsSeparate && key === S.source.toLowerCase()) w.push(`${label} would overwrite the source video.`);
    const next = on[i + 1];
    if (next) {
      const nextLabel = next.name || `Set ${S.segments.indexOf(next) + 1}`;
      if (next.start < s.end - 0.05) w.push(`${label} overlaps ${nextLabel} by ${formatTime(s.end - next.start)}.`);
      else if (next.start - s.end > 1) w.push(`${formatTime(next.start - s.end)} between ${label} and ${nextLabel} isn't in any set.`);
    }
  });
  $('#warnings').innerHTML = w.map((t) => `<div>⚠ ${esc(t)}</div>`).join('');
}

// ---- dings (the host's set-change sound) ----


function dingOffset() {
  return Number(S.config?.dingOffset ?? 2.5);
}

/** The set (if any) that starts close after this ding, i.e. a cut already made for it. */
function setForDing(d) {
  return S.segments.find((s) => s.start >= d.t - 5 && s.start <= d.t + d.dur + 20);
}

function renderDings() {
  const box = $('#dings-box');
  if (!S.loudness) { box.hidden = true; return; }
  box.hidden = false;
  const on = S.config.dingOn;
  $('#dings-title').textContent = on ? 'The Ding List' : 'Start and End';
  for (const el of $$('[data-ding]', box)) el.hidden = !on;
  $('#dings-list').hidden = !on;
  const showQuiet = $('#dings-quiet').checked;
  const loud = S.dings.filter((d) => d.loud);
  $('#dings-count').textContent = !on ? '' : S.dings.length
    ? `${loud.length} loud · ${S.dings.length - loud.length} quiet`
    : 'None found';
  $('#dings-suggest').disabled = !loud.length;
  const list = S.dings.filter((d) => d.loud || showQuiet);
  const end = S.showEnd;
  const last = S.segments.at(-1);
  const start = S.showStart;
  const first = S.segments[0];
  $('#show-start').innerHTML = start === null
    ? '<span class="hint">No countdown/waiting room found at the start.</span>'
    : `<span><b>Show Starts</b> <span class="mono">${formatTime(start)}</span><br><span class="hint">Waiting-room music ends</span></span>
       <button class="ic" data-start-listen title="Play from 8 seconds before the show starts">▶ Listen</button>
       <button class="ic" data-start-set ${!first || Math.abs(first.start - start) < 1 ? 'disabled' : ''} title="Make the first set start here">Use as First Set's Start</button>`;
  $('#show-end').innerHTML = end === null
    ? '<span class="hint">No end screen found (the audio never goes silent for good).</span>'
    : `<span><b>Show Ends</b> <span class="mono">${formatTime(end)}</span><br><span class="hint">The audio stops (end screen)</span></span>
       <button class="ic" data-end-listen title="Play the last 10 seconds before the audio stops">▶ Listen</button>
       <button class="ic" data-end-set ${!last || Math.abs(last.end - end) < 1 ? 'disabled' : ''} title="Make the last set end here">Use as Last Set's End</button>`;
  $('#dings-list').innerHTML = list.map((d) => {
    const used = setForDing(d);
    return `<li class="ding ${d.loud ? 'loud' : 'quiet'}">
      <span class="bell" title="${d.loud ? 'Loud ding (set change?)' : 'Quiet ding'}">${d.loud ? '🔔' : '·'}</span>
      <span class="mono">${formatTime(d.t, true).replace(/(\.\d)\d*$/, '$1')}</span>
      <span class="hint">${d.level.toFixed(0)} dB</span>
      <span class="used">${used ? `✓ ${esc(used.name || 'set')} starts ${formatTime(used.start)}` : ''}</span>
      <button class="ic" data-ding-listen="${d.t}" title="Play from 8 seconds before the ding">▶ Listen</button>
      <button class="ic" data-ding-cut="${d.t + d.dur}" ${used ? 'disabled' : ''} title="Start a new set ${dingOffset()} seconds after the ding">+ Cut Here</button>
    </li>`;
  }).join('') || '<li class="hint">No dings to show.</li>';
}

$('#dings-quiet').addEventListener('change', renderDings);
$('#show-start').addEventListener('click', (e) => {
  if (e.target.closest('[data-start-listen]')) { seek(S.showStart - 8); video.play().catch(() => {}); }
  if (e.target.closest('[data-start-set]')) { const first = S.segments[0]; if (first) { first.start = S.showStart; changed(); } }
});
$('#show-end').addEventListener('click', (e) => {
  if (e.target.closest('[data-end-listen]')) { seek(S.showEnd - 10); video.play().catch(() => {}); }
  if (e.target.closest('[data-end-set]')) { const last = S.segments.at(-1); if (last) { last.end = S.showEnd; changed(); } }
});
$('#dings-list').addEventListener('click', (e) => {
  const listen = e.target.closest('[data-ding-listen]');
  const cut = e.target.closest('[data-ding-cut]');
  if (listen) { seek(Number(listen.dataset.dingListen) - 8); video.play().catch(() => {}); }
  if (cut) { const t = Number(cut.dataset.dingCut) + dingOffset(); seek(t); addCutAt(t); }
});

$('#dings-suggest').addEventListener('click', async () => {
  const loud = S.dings.filter((d) => d.loud);
  if (S.segments.length) {
    const ok = await dialog({
      title: 'Replace Your Sets?',
      html: `<p>This replaces the ${S.segments.length} set${S.segments.length > 1 ? 's' : ''} you have with ${loud.length + 1} suggested ones, cut ${dingOffset()}s after each loud ding.</p>
        <p class="hint">Not every loud ding is a set change. Listen to each one and use ⤒ Merge Up on a set to undo a wrong cut.</p>`,
      ok: 'Replace',
    });
    if (!ok) return;
  }
  const old = S.segments.filter((s) => s.name.trim());
  const dur = S.duration || video.duration;
  const bounds = suggestBounds(loud, { showStart: S.showStart, showEnd: S.showEnd, duration: dur, offset: dingOffset() });
  S.segments = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    S.segments.push({ id: ++segSeq, name: '', start: bounds[i], end: bounds[i + 1], enabled: true, customFile: false });
  }
  // Keep the names you already typed: each one goes to the new set that
  // overlaps its old time range the most.
  const overlap = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
  for (const o of old) {
    let best = null;
    for (const s of S.segments) if (!s.name && overlap(o, s) > (best ? overlap(o, best) : 0)) best = s;
    if (best) best.name = o.name;
  }
  for (const s of S.segments) s.filename = autoName(s);
  S.selected = S.segments[0]?.id ?? null;
  changed();
  toast(`Made ${S.segments.length} sets from ${loud.length} loud dings. ${S.showStart === null ? "Set the first set's start (I) and check each cut." : 'Check each cut.'}`, 'ok', 8000);
});

// ---- saving ----
let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  $('#cut-saved').textContent = 'Unsaved changes…';
  saveTimer = setTimeout(flushSave, 700);
}
function flushSave() {
  if (!saveTimer || !S.source) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  const segments = S.segments.map(({ id, color, ...s }) => s);
  api('PUT', '/api/project', { source: S.source, event: S.event, segments })
    .then((r) => { $('#cut-saved').textContent = `Saved ${new Date(r.savedAt).toLocaleTimeString()}`; })
    .catch((err) => toast(`Couldn't save: ${err.message}`, 'error'));
}
window.addEventListener('beforeunload', flushSave);
$('#cut-event').addEventListener('change', scheduleSave);

// ---- export ----
function exportable() {
  return S.segments.filter((s) => s.enabled !== false).map(({ name, start, end, filename }) => ({ name, start, end, filename }));
}

$('#export').addEventListener('click', async () => {
  const segments = exportable();
  if (!segments.length) return toast('Add at least one set first', 'error');
  flushSave();
  await refreshFiles().catch(() => {}); // look at the folder right now, so "replaces" is accurate
  const existing = new Set(S.setFiles.map((f) => f.name.toLowerCase()));
  const rows = segments.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name || '(no name)')}</td><td class="mono nowrap">${formatTime(s.start)} → ${formatTime(s.end)}</td><td class="mono">${esc(s.filename)}${existing.has(s.filename.toLowerCase()) ? ' <b style="color:var(--amber)">(replaces the existing file)</b>' : ''}</td></tr>`).join('');
  const warn = $('#warnings').children.length ? '<p style="color:var(--amber)">There are warnings in the sets list. Check them first.</p>' : '';
  const anyExisting = segments.some((s) => existing.has(s.filename.toLowerCase()));
  const ok = await dialog({
    title: `Export ${segments.length} Set${segments.length > 1 ? 's' : ''}?`,
    html: `${warn}<table class="files"><tbody>${rows}</tbody></table><p class="hint">Saving to ${esc(S.setsDir)}. Runs one ffmpeg job per set, one at a time. Progress shows in the Jobs bar at the bottom.</p>`,
    ok: anyExisting ? 'Export and Replace' : 'Export',
  });
  if (!ok) return;
  try {
    await api('POST', '/api/export', { source: S.source, segments, overwrite: anyExisting });
    $('#jobs').classList.add('open');
  } catch (err) {
    toast(err.message, 'error', 9000);
  }
});

/** Another Exports Folder, right where you export. */
$('#export-browse').addEventListener('click', async () => {
  const dir = await browseFolder(S.setsDir);
  if (!dir) return;
  try {
    S.config = await api('PUT', '/api/config', { setsDir: dir });
    fillSettings();
    await refreshFiles();
  } catch (err) { toast(err.message, 'error'); }
});

$('#copy-cmds').addEventListener('click', async () => {
  const segments = exportable();
  if (!segments.length) return toast('Add at least one set first', 'error');
  try {
    const { script } = await api('POST', '/api/export/preview', { source: S.source, segments });
    copyText(`ffmpeg Commands${S.platform.terminal ? ` (for ${S.platform.terminal})` : ''}`, script);
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('#copy-yaml').addEventListener('click', () => {
  const segments = exportable();
  if (!segments.length) return toast('Add at least one set first', 'error');
  const q = (s) => (/^[\w .-]+$/.test(s) && !/^\d/.test(s) ? s : `'${s.replaceAll("'", "''")}'`);
  const yaml = ['djs:', ...segments.flatMap((s) => [
    `  - name: ${q(s.name || 'DJ NAME')}`,
    '    items:',
    '      - label: VOD',
    "        url: 'MEGA_LINK_PLACEHOLDER'",
  ])].join('\n');
  copyText('Episode DJ List (Paste Into the Vol File, Then Add the MEGA Links)', yaml);
});

// ---------------------------------------------------------------------------
// player & transport
// ---------------------------------------------------------------------------

function seek(t) {
  const dur = S.duration || video.duration || 0;
  video.currentTime = Math.max(0, Math.min(dur || t, t));
  requestDraw();
}

$('#play').addEventListener('click', togglePlay);
function togglePlay() {
  if (!video.src) return;
  if (video.paused) video.play().catch((err) => toast(err.message, 'error'));
  else video.pause();
}
video.addEventListener('click', togglePlay);
video.addEventListener('play', () => { $('#play').textContent = '❚❚'; requestDraw(); });
video.addEventListener('pause', () => { $('#play').textContent = '▶'; requestDraw(); });
video.addEventListener('timeupdate', () => {
  if (document.activeElement !== $('#timecode')) $('#timecode').value = formatTime(video.currentTime, true).replace(/(\.\d)\d*$/, '$1');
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
for (const b of $$('[data-seek]')) b.addEventListener('click', () => seek(video.currentTime + Number(b.dataset.seek)));
$('#timecode').addEventListener('change', (e) => {
  const t = parseTime(e.target.value);
  if (Number.isFinite(t)) seek(t); else toast('Use a time like 01:06:00', 'error');
  e.target.blur();
});
$('#timecode').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
$('#rate').addEventListener('change', (e) => { video.playbackRate = Number(e.target.value); });
$('#volume').addEventListener('input', (e) => { video.volume = Number(e.target.value); });
video.volume = 0.7;

document.addEventListener('keydown', (e) => {
  if ($('#view-cut').hidden || dlg.open) return;
  if (e.target.matches('input, select, textarea')) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  if (e.ctrlKey || e.metaKey) return;
  const step = e.shiftKey ? 10 : e.altKey ? 1 : 5;
  const keys = {
    ' ': togglePlay,
    ArrowLeft: () => seek(video.currentTime - step),
    ArrowRight: () => seek(video.currentTime + step),
    ArrowUp: () => seek(video.currentTime + 60),
    ArrowDown: () => seek(video.currentTime - 60),
    i: () => setEdge(selectedSeg(), 'start', video.currentTime),
    o: () => setEdge(selectedSeg(), 'end', video.currentTime),
    n: addSetAtPlayhead,
  };
  const fn = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (fn) { e.preventDefault(); fn(); }
});

// ---------------------------------------------------------------------------
// timelines
// ---------------------------------------------------------------------------

const ov = $('#tl-overview');
const dt = $('#tl-detail');
const tl = createTimeline({ overview: ov, detail: dt, video, state: S, zoom: $('#zoom'), hidden: () => $('#view-cut').hidden });
const { requestDraw, zoomSpan, detailStart } = tl;
let drag = null;
window.addEventListener('resize', requestDraw);
$('#zoom').addEventListener('change', requestDraw);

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
  dt.style.cursor = edgeNear(e.clientX) ? 'ew-resize' : 'pointer';
});

dt.addEventListener('pointerdown', (e) => {
  if (!S.duration) return;
  const hit = edgeNear(e.clientX);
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
    drag = { kind: 'seek', from, to };
    seek(timeAt(dt, e.clientX, from, to));
  }
  requestDraw();
});

dt.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const t = Math.max(0, Math.min(S.duration, timeAt(dt, e.clientX, drag.from, drag.to)));
  if (drag.kind === 'seek') seek(t);
  else {
    const rt = Math.round(t * 10) / 10;
    for (const l of drag.linked) l.seg[l.edge] = rt;
    drag.moved = true;
    video.currentTime = rt; // preview the frame at the edge
    requestDraw();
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

$('#jobs-toggle').addEventListener('click', () => $('#jobs').classList.toggle('open'));
// Keep room under the page for the Jobs drawer, so it never covers buttons at the bottom (Save Settings, Export).
new ResizeObserver(() => { document.body.style.paddingBottom = `${$('#jobs').offsetHeight + 12}px`; }).observe($('#jobs'));
$('#jobs-clear').addEventListener('click', () => api('POST', '/api/jobs/clear'));

function eta(j) {
  if (j.status !== 'running' || !j.startedAt || j.progress < 0.01) return '';
  const elapsed = (Date.now() - j.startedAt) / 1000;
  return ` · ~${formatTime(elapsed / j.progress - elapsed)} left`;
}

function renderJobs() {
  const jobs = [...S.jobs.values()].sort((a, b) => b.id - a.id);
  const running = jobs.filter((j) => j.status === 'running').length;
  const queued = jobs.filter((j) => j.status === 'queued').length;
  const failed = jobs.filter((j) => j.status === 'failed').length;
  const parts = [];
  if (running) parts.push(`${running} running`);
  if (queued) parts.push(`${queued} queued`);
  if (failed) parts.push(`${failed} failed`);
  $('#jobs-summary').textContent = parts.join(' · ') || (jobs.length ? 'All done' : 'None');

  // Keep open <details> open across re-renders.
  const open = new Set($$('#jobs-list details[open]').map((d) => d.dataset.id));
  $('#jobs-list').innerHTML = jobs.map((j) => `
    <li class="job">
      <div class="job-head">
        <span class="job-status ${j.status}">${j.status}</span>
        <span class="job-label" title="${esc(j.label)}">${esc(j.label)}</span>
        <span class="hint">${j.status === 'running' ? `${Math.round(j.progress * 100)}%${eta(j)}` : ''}${j.status === 'done' && j.startedAt ? `took ${formatTime((j.endedAt - j.startedAt) / 1000)}` : ''}</span>
        ${['queued', 'running'].includes(j.status) ? `<button class="small" data-cancel="${j.id}">Cancel</button>` : ''}
      </div>
      ${j.status === 'running' ? `<div class="bar" role="progressbar" aria-valuenow="${Math.round(j.progress * 100)}"><i style="width:${(j.progress * 100).toFixed(1)}%"></i></div>` : ''}
      ${j.error ? `<div class="err">${esc(j.error)}</div>` : ''}
      <details data-id="${j.id}" ${open.has(String(j.id)) ? 'open' : ''}><summary>Command &amp; Log</summary><pre>${esc(j.command)}\n\n${esc(j.log.join('\n'))}</pre></details>
    </li>`).join('');
}
$('#jobs-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cancel]');
  if (b) api('POST', `/api/jobs/${b.dataset.cancel}/cancel`).catch((err) => toast(err.message, 'error'));
});
setInterval(() => { if ([...S.jobs.values()].some((j) => j.status === 'running')) renderJobs(); }, 5000);

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------

initEpisode({ getState: () => S, recordingOf });
connect();
showView(location.hash.slice(1) || 'capture');
