import { parseTime, formatTime, fillTemplate, formatBytes } from './time.js';
import { $, $$, esc, api, toast, dlg, dialog, copyText } from './ui.js';
import { initEpisode, showEpisode } from './episode.js';

// ---------------------------------------------------------------------------
// state & helpers
// ---------------------------------------------------------------------------

const S = {
  config: null,
  capture: null,
  jobs: new Map(),
  files: [],
  dir: '',
  setFiles: [], // exported sets (the sets folder, or the recordings folder)
  setsDir: '',
  setsSeparate: false,
  setsEp: '', // which Vol's sets folder the Files tab and the cutter are looking at
  setsFolderExists: false,
  setsPerEpisode: false,
  // cutter
  source: '',
  duration: 0,
  episode: '',
  segments: [],
  selected: null,
  loudness: null,
  dings: [],
  showEnd: null, // seconds: where the audio stops for good (end screen)
  showStart: null, // seconds: where the waiting-room music gives way to the show
};

const COLORS = ['#ff3d7f', '#35e8ff', '#fbbf24', '#a78bfa', '#4ade80', '#fb923c', '#f472b6', '#38bdf8', '#facc15', '#c084fc'];
let segSeq = 0;

// ---------------------------------------------------------------------------
// tabs
// ---------------------------------------------------------------------------

function showView(name) {
  if (!$(`#view-${name}`)) name = 'capture';
  for (const b of $$('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.view === name));
  for (const v of $$('.view')) v.hidden = v.id !== `view-${name}`;
  if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
  if (name === 'files') refreshFiles();
  if (name === 'capture' && S.config) checkQualities();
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
  const st = await api('GET', `/api/state?setsEp=${encodeURIComponent(S.setsEp)}`);
  S.config = st.config;
  S.tools = st.tools;
  S.capture = st.capture;
  S.jobs = new Map(st.jobs.map((j) => [j.id, j]));
  takeFiles(st);
  fillCaptureForm();
  fillSettings();
  renderCapture();
  renderFiles();
  renderJobs();
  renderSourceSelect();
  fillEncode();
  renderTools();
  renderFolders();
  if (!$('#view-episode').hidden) showEpisode();
}

function takeFiles(st) {
  S.files = st.files;
  S.dir = st.dir;
  S.setFiles = st.setFiles || [];
  S.setsDir = st.setsDir || '';
  S.setsSeparate = Boolean(st.setsSeparate);
  S.setsFolderExists = Boolean(st.setsFolderExists);
  S.setsPerEpisode = Boolean(st.setsPerEpisode);
  // Until a Vol is picked, look at the newest recorded one.
  if (!S.setsEp) {
    const newest = Math.max(0, ...S.files.map((f) => Number(/EDCMNL-(\d+)/i.exec(f.name)?.[1] || 0)));
    if (newest) { S.setsEp = String(newest); if (S.setsPerEpisode) refreshFiles(); }
  }
  renderSetsTarget();
}

/** "Sets are saved to …" under Export, for the Vol being cut. */
function renderSetsTarget() {
  const el = $('#export-dir');
  if (!S.config) return;
  if (S.setsPerEpisode && !S.episode) { el.textContent = 'the Vol\'s folder (enter the Vol # above)'; return; }
  el.textContent = S.setsDir ? `${S.setsDir}${S.setsPerEpisode && !S.setsFolderExists ? ' (new folder)' : ''}` : '…';
}

/** Point the sets folder at a Vol (the one being cut, or picked on the Files tab). */
let setsEpTimer = null;
function setSetsEp(ep) {
  ep = String(ep ?? '').trim();
  if (ep === S.setsEp) return;
  S.setsEp = ep;
  if ($('#sets-ep')) $('#sets-ep').value = ep;
  clearTimeout(setsEpTimer);
  setsEpTimer = setTimeout(() => refreshFiles().catch(() => {}), 300);
}

async function refreshFiles() {
  const st = await api('GET', `/api/files?setsEp=${encodeURIComponent(S.setsEp)}`);
  takeFiles(st);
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
  if (!prev) $('#jobs').classList.add('open');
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

function guessNextEpisode() {
  let max = 0;
  for (const f of S.files) {
    const m = /EDCMNL-(\d+)/i.exec(f.name);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max ? String(max + 1) : '';
}

function fillCaptureForm() {
  const c = S.config;
  if (!capForm.episode.value) capForm.episode.value = guessNextEpisode();
  capForm.channelUrl.value = c.channelUrl;
  renderQualityOptions();
  capForm.retrySeconds.value = c.retrySeconds;
  capForm.autoRemux.checked = c.autoRemux;
  updateCapturePath();
  checkQualities();
}

function captureFileName() {
  return fillTemplate(S.config?.captureName || 'EDCMNL-{ep}', { episode: capForm.episode.value.trim() || '??' }) + '.ts';
}
function updateCapturePath() {
  if (!S.config) return;
  const dir = S.config.outputDir.replace(/[\\/]+$/, '');
  const full = `${dir}\\${captureFileName()}`;
  $('#capture-path').textContent = full;
  $('#capture-path').title = full;
}
capForm.episode.addEventListener('input', updateCapturePath);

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

// ---- quality choices ----
// Live channel: the exact qualities it offers. Offline: standard choices with
// streamlink fallbacks ("720p60,720p,best"), so a capture can't fail at go-live
// because a resolution name doesn't exist.
const OFFLINE_QUALITIES = [
  ['best', 'Best Available'],
  ['1080p60,1080p,best', '1080p (or Best Available)'],
  ['720p60,720p,best', '720p (or Best Available)'],
  ['480p,best', '480p (or Best Available)'],
  ['worst', 'Lowest Available'],
  ['audio_only', 'Audio Only'],
];
let quality = { url: '', live: false, streams: [], error: null, checking: false, checkedAt: 0 };

function renderQualityOptions() {
  const sel = capForm.quality;
  const current = sel.value || S.config?.quality || 'best';
  let opts;
  if (quality.live) {
    const best = quality.streams.find((s) => s.best)?.name;
    const worst = quality.streams.find((s) => s.worst)?.name;
    opts = [
      ['best', `Best (${best || 'Highest'})`],
      ...quality.streams.filter((s) => s.name !== 'audio_only').map((s) => [s.name, s.name]),
      ['worst', `Lowest (${worst || 'Lowest'})`],
      ...quality.streams.filter((s) => s.name === 'audio_only').map((s) => [s.name, 'Audio Only']),
    ];
  } else {
    opts = OFFLINE_QUALITIES;
  }
  if (!opts.some(([v]) => v === current)) opts = [...opts, [current, `${current} (Your Last Choice)`]];
  sel.innerHTML = opts.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('');
  sel.value = current;

  const status = $('#quality-status');
  $('#quality-refresh').classList.toggle('busy', quality.checking);
  if (quality.checking) status.textContent = 'Checking the channel…';
  else if (quality.error) status.textContent = `Couldn't check: ${quality.error}`;
  else if (quality.live) status.innerHTML = '<span style="color:var(--green)">● Live</span>: showing what the channel offers right now.';
  else if (quality.checkedAt) status.textContent = 'Offline: standard choices. Exact ones show up once the channel is live.';
  else status.textContent = '';
}

async function checkQualities(force = false) {
  const url = capForm.channelUrl.value.trim();
  if (!url || quality.checking) return;
  if (!force && quality.url === url && Date.now() - quality.checkedAt < 30_000) return;
  quality.checking = true;
  renderQualityOptions();
  try {
    const r = await api('GET', `/api/streams?url=${encodeURIComponent(url)}`);
    quality = { ...quality, live: r.live, streams: r.streams, error: r.error };
  } catch (err) {
    quality = { ...quality, live: false, streams: [], error: err.message };
  }
  quality.url = url;
  quality.checkedAt = Date.now();
  quality.checking = false;
  renderQualityOptions();
}

capForm.quality.addEventListener('focus', () => checkQualities());
capForm.quality.addEventListener('mousedown', () => checkQualities());
$('#quality-refresh').addEventListener('click', () => checkQualities(true));
let channelTimer = null;
capForm.channelUrl.addEventListener('input', () => {
  clearTimeout(channelTimer);
  channelTimer = setTimeout(() => checkQualities(true), 800);
});

capForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    episode: capForm.episode.value.trim(),
    channelUrl: capForm.channelUrl.value.trim(),
    quality: capForm.quality.value.trim() || 'best',
    retrySeconds: Number(capForm.retrySeconds.value) || 30,
  };
  try {
    S.config = await api('PUT', '/api/config', { channelUrl: body.channelUrl, quality: body.quality, retrySeconds: body.retrySeconds, autoRemux: capForm.autoRemux.checked });
    try {
      S.capture = await api('POST', '/api/capture/start', body);
    } catch (err) {
      if (err.status !== 409) throw err;
      const ok = await dialog({ title: 'File Already Exists', html: `<p><code>${esc(captureFileName())}</code> is already in the recordings folder. Overwrite it?</p>`, ok: 'Overwrite' });
      if (!ok) return;
      S.capture = await api('POST', '/api/capture/start', { ...body, overwrite: true });
    }
    renderCapture();
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('#capture-stop').addEventListener('click', async () => {
  const ok = await dialog({ title: 'Stop the Capture?', html: '<p>Recording stops now. Everything recorded so far is kept.</p>', ok: 'Stop Capture' });
  if (ok) api('POST', '/api/capture/stop').catch((err) => toast(err.message, 'error'));
});

function renderCapture() {
  const c = S.capture;
  if (!c) return;
  const active = c.status !== 'idle';
  $('#capture-start').disabled = active;
  $('#capture-stop').disabled = !active || c.status === 'stopping';
  for (const el of capForm.elements) if (el.name) el.disabled = active;
  $('#quality-refresh').disabled = active;

  const label = { idle: 'Idle', waiting: 'Waiting for the stream…', recording: '● Recording', stopping: 'Stopping…' }[c.status];
  const st = $('#cap-state');
  st.textContent = label;
  st.className = `cap-state ${c.status === 'recording' ? 'rec' : c.status === 'waiting' ? 'wait' : ''}`;

  let meta = 'Not recording.';
  if (c.status === 'waiting') meta = `Channel isn't live yet. Checking every ${S.config?.retrySeconds ?? 30}s. Saving to ${c.file}.`;
  else if (c.status === 'recording' || c.status === 'stopping') meta = `${c.file} · ${formatBytes(c.bytes)}`;
  else if (c.file && c.endedAt) meta = c.bytes ? `Last capture: ${c.file} · ${formatBytes(c.bytes)}` : 'Last capture ended without recording anything. Check the log.';
  $('#cap-meta').textContent = meta;

  const badge = $('#capture-badge');
  badge.hidden = !active;
  badge.textContent = c.status === 'recording' ? `● REC ${formatBytes(c.bytes)}` : label;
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
  $('#sets-ep-field').hidden = !S.setsPerEpisode;
  if (document.activeElement !== $('#sets-ep')) $('#sets-ep').value = S.setsEp;
  if (S.setsSeparate) {
    $('#sets-dir').textContent = S.setsDir || 'Enter a Vol # to see its sets.';
    let empty = `No exported sets in ${esc(S.setsDir)} yet.`;
    if (!S.setsDir) empty = 'Enter a Vol # to see its sets.';
    else if (S.setsPerEpisode && !S.setsFolderExists) empty = `There's no folder for Vol ${esc(S.setsEp)} yet. Exporting creates it.`;
    $('#sets-body').innerHTML = S.setFiles.map((f) => fileRow(f, 'sets', names)).join('')
      || `<tr><td colspan="4" class="hint">${empty}</td></tr>`;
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
      html: `<p><code>${esc(name)}</code>${size ? ` (${formatBytes(size)})` : ''} will be deleted for good. It doesn't go to the Recycle Bin.</p>`,
      ok: 'Delete',
      danger: true,
    });
    if (!ok) return;
    // Let the player drop the file first, so Windows doesn't see it as in use.
    if (folder === 'recordings' && name === S.source) closeSource();
    try {
      await api('POST', '/api/files/delete', { folder, name, confirm: true, episode: S.setsEp });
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
  b.addEventListener('click', () => api('POST', '/api/open-folder', { folder: b.dataset.openFolder, episode: S.setsEp }).catch((err) => toast(err.message, 'error')));
}
$('#sets-ep').addEventListener('input', (e) => setSetsEp(e.target.value));

// ---------------------------------------------------------------------------
// settings
// ---------------------------------------------------------------------------

const setForm = $('#settings-form');
function fillSettings() {
  for (const k of ['outputDir', 'setsDir', 'episodeFolder', 'sitePath', 'captureName', 'setTemplate', 'streamlinkPath', 'ffmpegPath', 'ffprobePath', 'dingHz', 'dingOffset']) setForm[k].value = S.config[k] ?? '';
}
setForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const patch = { ...Object.fromEntries(new FormData(setForm)), foldersConfirmed: true };
  try {
    S.config = await api('PUT', '/api/config', patch);
    toast('Settings saved', 'ok');
    $('#settings-saved').textContent = `Saved at ${new Date().toLocaleTimeString()}`;
    renderFolders();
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
  $('#tool-ffmpeg').innerHTML = status(t.ffmpeg, t.ffmpeg.ok ? (t.ffmpeg.libx264 ? ' · libx264 ✓' : ' · <span class="bad-text">no libx264, so re-encoding won\'t work</span>') : '');
  $('#tool-ffprobe').innerHTML = status(t.ffprobe);
  const problems = [];
  if (!t.streamlink.ok) problems.push('streamlink isn\'t working, so capture won\'t start.');
  if (!t.ffmpeg.ok) problems.push('ffmpeg isn\'t working, so converting and cutting won\'t work.');
  else if (!t.ffmpeg.libx264) problems.push('This ffmpeg can\'t encode H.264 (no libx264). Use “Original Quality” encoding, or point Settings at a full ffmpeg build.');
  if (!t.ffprobe.ok) problems.push('ffprobe isn\'t working, so the cutter can\'t read video lengths.');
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

function renderSourceSelect() {
  const files = sourceFiles();
  $('#cut-empty').hidden = files.length > 0;
  $('#cut-main').hidden = files.length === 0;
  const sel = $('#cut-source');
  // Full recordings first, then everything else (exported sets).
  const full = files.filter((f) => /EDCMNL-\d+/i.test(f.name));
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
  S.episode = p?.episode || (/(\d+)/.exec(name)?.[1] ?? '');
  $('#cut-episode').value = S.episode;
  setSetsEp(S.episode);
  renderSetsTarget();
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
  S.dings = data?.dings || [];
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

$('#cut-episode').addEventListener('input', (e) => {
  S.episode = e.target.value.trim();
  setSetsEp(S.episode);
  renderSetsTarget();
  refreshAutoFilenames();
});

// ---------------------------------------------------------------------------
// cutter: sets
// ---------------------------------------------------------------------------

function autoName(seg) {
  return fillTemplate(S.config?.setTemplate || '{slug}.mp4', { name: seg.name, episode: S.episode });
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
    list.innerHTML = `<li class="hint">No sets yet. Scrub to where the first DJ starts and press <kbd>N</kbd> (or “+ New Set Here”). Each new set ends the previous one at that point, so host talk stays with the set it follows.</li>`;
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
        <span class="num">${i + 1}</span>
        <input class="name" data-f="name" placeholder="DJ Name" value="${esc(s.name)}">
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
    if (!s.name.trim()) w.push(`${label} has no DJ name.`);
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

/**
 * The stream opens with a countdown over steady "waiting room" music. The
 * show starts where the sound jumps well above that level and stays up.
 * Returns a time 2 s before the jump, or null if there's no waiting room.
 */
function findShowStart(levels) {
  if (!levels || levels.length < 300) return null;
  const opening = levels.slice(5, 120).filter((v) => v > -70).sort((a, b) => a - b);
  if (opening.length < 60) return null;
  const base = opening[Math.floor(opening.length / 2)];
  if (base > -30) return null; // the recording starts mid-show
  const limit = Math.min(levels.length - 120, 45 * 60);
  for (let t = 30; t < limit; t++) {
    if (levels[t] < base + 10) continue;
    const next = levels.slice(t, t + 120).filter((v) => v > -70);
    const avg = next.reduce((a, v) => a + v, 0) / (next.length || 1);
    if (avg > base + 8) return Math.max(0, t - 2);
  }
  return null;
}

/** * The show ends where the audio stops for good: the crew cuts to an end
 * screen with no sound. Only silence that runs to the end of the file counts,
 * so quiet moments mid-show are ignored.
 */
function findShowEnd(levels) {
  if (!levels?.length) return null;
  let i = levels.length;
  while (i > 0 && levels[i - 1] < -70) i--;
  return levels.length - i >= 10 ? i : null;
}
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
  const showQuiet = $('#dings-quiet').checked;
  const loud = S.dings.filter((d) => d.loud);
  $('#dings-count').textContent = S.dings.length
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
  const end = S.showEnd ?? dur;
  const cuts = loud.map((d) => Math.round((d.t + d.dur + dingOffset()) * 10) / 10).filter((t) => t < end - 30);
  const begin = S.showStart ?? 0;
  const bounds = [begin, ...cuts.filter((t) => t > begin + 30), end];
  S.segments = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    S.segments.push({ id: ++segSeq, name: '', start: bounds[i], end: bounds[i + 1], enabled: true, customFile: false });
  }
  // Keep the DJ names you already typed: each one goes to the new set that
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
  api('PUT', '/api/project', { source: S.source, episode: S.episode, segments })
    .then((r) => { $('#cut-saved').textContent = `Saved ${new Date(r.savedAt).toLocaleTimeString()}`; })
    .catch((err) => toast(`Couldn't save: ${err.message}`, 'error'));
}
window.addEventListener('beforeunload', flushSave);
$('#cut-episode').addEventListener('change', scheduleSave);

// ---- export ----
const encMode = $('#enc-mode');
const encPreset = $('#enc-preset');
const encCrf = $('#enc-crf');
function encodeSettings() {
  return { mode: encMode.value, preset: encPreset.value, crf: encCrf.value.trim() };
}
function syncEncodeUi() {
  for (const el of $$('.enc-x264')) el.hidden = encMode.value === 'copy';
}
encMode.addEventListener('change', syncEncodeUi);
let encodeFilled = false;
function fillEncode() {
  if (encodeFilled || !S.config) return;
  encodeFilled = true;
  encMode.value = S.config.encode.mode;
  encPreset.value = S.config.encode.preset;
  encCrf.value = S.config.encode.crf;
  syncEncodeUi();
}

function exportable() {
  return S.segments.filter((s) => s.enabled !== false).map(({ name, start, end, filename }) => ({ name, start, end, filename }));
}

$('#export').addEventListener('click', async () => {
  const segments = exportable();
  if (!segments.length) return toast('Add at least one set first', 'error');
  flushSave();
  // Look at the folder for this Vol right now, so "replaces" is accurate.
  S.setsEp = S.episode;
  clearTimeout(setsEpTimer);
  await refreshFiles().catch(() => {});
  if (S.setsPerEpisode && !S.setsDir) return toast('Enter the Vol # first: sets go in that Vol\'s folder.', 'error');
  const existing = new Set(S.setFiles.map((f) => f.name.toLowerCase()));
  const rows = segments.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name || '(no name)')}</td><td class="mono">${formatTime(s.start)} → ${formatTime(s.end)}</td><td class="mono">${esc(s.filename)}${existing.has(s.filename.toLowerCase()) ? ' <b style="color:var(--amber)">(replaces the existing file)</b>' : ''}</td></tr>`).join('');
  const warn = $('#warnings').children.length ? '<p style="color:var(--amber)">There are warnings in the sets list. Check them first.</p>' : '';
  const anyExisting = segments.some((s) => existing.has(s.filename.toLowerCase()));
  const ok = await dialog({
    title: `Export ${segments.length} Set${segments.length > 1 ? 's' : ''}?`,
    html: `${warn}<table class="files"><tbody>${rows}</tbody></table><p class="hint">Saving to ${esc(S.setsDir)}${S.setsPerEpisode && !S.setsFolderExists ? ' (a new folder)' : ''}. Runs one ffmpeg job per set, one at a time. Progress shows in the Jobs bar at the bottom.</p>`,
    ok: anyExisting ? 'Export and Replace' : 'Export',
  });
  if (!ok) return;
  try {
    await api('POST', '/api/export', { source: S.source, episode: S.episode, segments, encode: encodeSettings(), overwrite: anyExisting });
    $('#jobs').classList.add('open');
  } catch (err) {
    toast(err.message, 'error', 9000);
  }
});

$('#copy-cmds').addEventListener('click', async () => {
  const segments = exportable();
  if (!segments.length) return toast('Add at least one set first', 'error');
  try {
    const { script } = await api('POST', '/api/export/preview', { source: S.source, episode: S.episode, segments, encode: encodeSettings() });
    copyText('ffmpeg Commands', script);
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
let drawQueued = false;
let detailStart = 0; // left edge (seconds) of the zoomed view
let drag = null;

function requestDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    draw();
    if (!video.paused) requestDraw();
  });
}
window.addEventListener('resize', requestDraw);
$('#zoom').addEventListener('change', requestDraw);

function prepCanvas(c) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(c.clientWidth * dpr));
  const h = Math.round(Number(c.getAttribute('height')) * dpr);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.height = `${c.getAttribute('height')}px`; }
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: c.clientWidth, h: Number(c.getAttribute('height')) };
}

function zoomSpan() {
  return Math.min(Number($('#zoom').value), S.duration || Infinity);
}

function draw() {
  if ($('#view-cut').hidden || !S.duration) {
    for (const c of [ov, dt]) { const { ctx, w, h } = prepCanvas(c); ctx.clearRect(0, 0, w, h); }
    return;
  }
  const t = video.currentTime;
  const span = zoomSpan();
  if (!drag) detailStart = Math.max(0, Math.min(S.duration - span, t - span / 2));
  drawTimeline(ov, 0, S.duration, { overview: true });
  drawTimeline(dt, detailStart, detailStart + span, { overview: false });
}

function niceStep(span, px) {
  const target = span / (px / 90);
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  return steps.find((s) => s >= target) || 3600;
}

function drawTimeline(canvas, from, to, { overview }) {
  const { ctx, w, h } = prepCanvas(canvas);
  const span = to - from;
  const x = (sec) => ((sec - from) / span) * w;
  const top = 16; // label row
  ctx.clearRect(0, 0, w, h);

  // loudness bars
  const lv = S.loudness;
  const baseY = h - 14;
  const hMax = baseY - top;
  if (lv) {
    ctx.fillStyle = 'rgba(182, 174, 209, 0.45)';
    for (let px = 0; px < w; px++) {
      const a = Math.floor(from + (px / w) * span);
      const b = Math.max(a + 1, Math.floor(from + ((px + 1) / w) * span));
      let m = -90;
      for (let i = a; i < b && i < lv.length; i++) if (lv[i] > m) m = lv[i];
      const frac = Math.max(0, Math.min(1, (m + 50) / 45)); // -50 dB .. -5 dB
      const bh = frac * hMax;
      ctx.fillRect(px, baseY - bh, 1, bh);
    }
  }

  // sets
  S.segments.forEach((s) => {
    if (s.end < from || s.start > to) return;
    const x1 = Math.max(0, x(s.start));
    const x2 = Math.min(w, x(s.end));
    const sel = s.id === S.selected;
    ctx.globalAlpha = s.enabled === false ? 0.08 : sel ? 0.3 : 0.18;
    ctx.fillStyle = s.color || '#35e8ff';
    ctx.fillRect(x1, top, x2 - x1, baseY - top);
    ctx.globalAlpha = 1;
    ctx.fillRect(x1, 2, x2 - x1, top - 4);
    if (!overview || sel) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = sel ? 2 : 1;
      for (const ex of [x(s.start), x(s.end)]) {
        if (ex < -2 || ex > w + 2) continue;
        ctx.beginPath(); ctx.moveTo(ex, 2); ctx.lineTo(ex, baseY); ctx.stroke();
      }
    }
    // label
    ctx.save();
    ctx.beginPath(); ctx.rect(x1, 0, x2 - x1, top); ctx.clip();
    ctx.fillStyle = '#14111f';
    ctx.font = '600 10px Inter, Segoe UI, sans-serif';
    ctx.fillText(s.name || '(unnamed)', x1 + 4, 11);
    ctx.restore();
  });

  // dings: tall yellow line = loud (likely set change), short tick = quiet
  for (const d of S.dings) {
    if (d.t < from || d.t > to) continue;
    const dx = Math.round(x(d.t)) + 0.5;
    ctx.strokeStyle = d.loud ? 'rgba(253, 224, 71, 0.95)' : 'rgba(253, 224, 71, 0.45)';
    ctx.lineWidth = d.loud ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(dx, d.loud ? top : baseY - 12);
    ctx.lineTo(dx, baseY);
    ctx.stroke();
    if (d.loud) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(dx, baseY - 1); ctx.lineTo(dx - 4, baseY + 5); ctx.lineTo(dx + 4, baseY + 5); ctx.closePath();
      ctx.fill();
    }
  }

  // before the show starts (waiting room): shade it out
  if (S.showStart !== null && S.showStart > from) {
    const sx = Math.min(w, x(S.showStart));
    ctx.fillStyle = 'rgba(15, 13, 24, 0.75)';
    ctx.fillRect(0, top, sx, baseY - top);
    ctx.fillStyle = '#8880a3';
    ctx.font = '10px Inter, Segoe UI, sans-serif';
    if (sx > 60) ctx.fillText('waiting room', Math.max(4, sx - 70), baseY - 4);
  }

  // after the show ends: shade it out
  if (S.showEnd !== null && S.showEnd < to) {
    const ex = Math.max(0, x(S.showEnd));
    ctx.fillStyle = 'rgba(15, 13, 24, 0.75)';
    ctx.fillRect(ex, top, w - ex, baseY - top);
    ctx.fillStyle = '#8880a3';
    ctx.font = '10px Inter, Segoe UI, sans-serif';
    if (w - ex > 40) ctx.fillText('end screen', ex + 4, baseY - 4);
  }

  // ticks
  const step = niceStep(span, w);
  ctx.fillStyle = '#8880a3';
  ctx.strokeStyle = 'rgba(136, 128, 163, 0.35)';
  ctx.font = '10px ui-monospace, Consolas, monospace';
  ctx.lineWidth = 1;
  for (let s = Math.ceil(from / step) * step; s <= to; s += step) {
    const tx = Math.round(x(s)) + 0.5;
    ctx.beginPath(); ctx.moveTo(tx, baseY); ctx.lineTo(tx, baseY + 4); ctx.stroke();
    const label = step >= 60 ? formatTime(s).replace(/:00$/, '') : formatTime(s);
    ctx.fillText(label, Math.min(tx + 2, w - 50), h - 2);
  }

  // zoom window marker on the overview
  if (overview) {
    const span2 = zoomSpan();
    ctx.strokeStyle = 'rgba(53, 232, 255, 0.6)';
    ctx.strokeRect(x(detailStart) + 0.5, top - 1, Math.max(2, (span2 / span) * w), baseY - top + 2);
  }

  // playhead
  const px = x(video.currentTime);
  if (px >= 0 && px <= w) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(px) - 1, 0, 2, baseY);
  }
}

// ---- timeline mouse ----
function timeAt(canvas, clientX, from, to) {
  const r = canvas.getBoundingClientRect();
  return from + ((clientX - r.left) / r.width) * (to - from);
}

function edgeNear(clientX) {
  const span = zoomSpan();
  const r = dt.getBoundingClientRect();
  const pxPerSec = r.width / span;
  let best = null;
  for (const s of S.segments) {
    for (const edge of ['start', 'end']) {
      const ex = r.left + (s[edge] - detailStart) * pxPerSec;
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
  const from = detailStart;
  const to = detailStart + zoomSpan();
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
      ${j.status === 'running' ? `<div class="bar"><i style="width:${(j.progress * 100).toFixed(1)}%"></i></div>` : ''}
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

initEpisode({ getState: () => S });
connect();
showView(location.hash.slice(1) || 'capture');
