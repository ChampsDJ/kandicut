// The Source screen: a tile for every stream, before and while it's recorded.
import { channelName, eventFromFile, fileSafe, fillTemplate, formatBytes, formatTime, fullLink, isLink, linkKey, onlyTool } from './time.js';
import { QUALITIES, QUALITY_KEYS, qualityLabel, qualityOr } from './quality.js';
import { askSchedule, shortWhen } from './set-times.js';
import { FULL, hoursLeft, hoursText, NEARLY_FULL, TIGHT, usualRate } from './space.js';
import { COLORS } from './timeline.js';
import { icon } from './icons.js';
import { niceSelect } from './menu.js';
import { $, $$, api, dialog, dlg, esc, hint, once, toast } from './ui.js';

/** What usually works best with a link: yt-dlp for YouTube and finished videos, streamlink for everything else. */
export const toolFor = (url) => onlyTool(url) || (/^(https?:\/\/)?([\w-]+\.)*vimeo\.com\//i.test(url.trim()) ? 'yt-dlp' : 'streamlink');

const SERVICES = { 'twitch.tv': 'Twitch', 'youtube.com': 'YouTube', 'youtu.be': 'YouTube', 'kick.com': 'Kick', 'vimeo.com': 'Vimeo', 'tiktok.com': 'TikTok', 'facebook.com': 'Facebook' };
/** "Twitch", or the site's own address. */
export function serviceOf(url) {
  const host = /^(?:https?:\/\/)?(?:[\w-]+\.)*?([\w-]+\.[a-z]{2,})(?=[/:?#]|$)/i.exec(url.trim())?.[1]?.toLowerCase();
  return SERVICES[host] || host || '';
}

const BRACELET = COLORS.map((color, i) => `<rect x="26" y="1.5" width="12" height="13" rx="4.5" fill="${color}" style="--i:${i}" transform="rotate(${i * 36} 32 32)"/>`).join('');
const LABELS = { idle: 'Ended', scheduled: 'Scheduled', waiting: 'Waiting for the stream…', recording: '● Recording', reconnecting: 'Stream dropped. Reconnecting…', stopping: 'Stopping…' };
const captureClass = (c) => (c.status === 'recording' ? 'rec' : ['waiting', 'reconnecting', 'scheduled'].includes(c.status) ? 'wait' : '');
const METER = 14; // beads
const FULL_RATE = 10e6; // bits a second that light all of them
const STILL_EVERY = 50000; // ms between two pictures of a stream

/** `S` is the page's state, `onChange()` runs when what's being recorded changes, `fixFor(tool)` is the button that gets a newer one, or null. */
export function sourceView({ S, onChange, fixFor = () => null }) {
  const form = $('#capture-form');
  const running = () => S.captures.filter((c) => c.status !== 'idle');
  const sameLink = (a, b) => linkKey(a) === linkKey(b);
  const isRecording = (s) => Boolean(s.url.trim()) && running().some((c) => sameLink(c.url, s.url));
  /** The streams that count. A spare one is an empty tile, ready for a link. */
  const used = () => S.streams.filter((s) => !s.spare);
  // A stream has a name. The stages of one event also share the name of that: "Day 1 - Main Stage".
  let sharedEvent = '';
  const stageOf = (s) => (s.multi ? s.stage.trim() : '');
  const eventOf = (s) => (s.multi ? sharedEvent : s.stage).trim();
  const isNamed = (s) => Boolean(eventOf(s) && s.stage.trim());
  const liveOf = (s) => s.url.trim() && running().find((c) => sameLink(c.url, s.url));
  const fileOf = (s) => liveOf(s)?.file || `${fillTemplate(S.config.captureName, { event: eventOf(s) })}${stageOf(s) ? ` - ${fileSafe(s.stage).slice(0, 60)}` : ''}.ts`;
  /** In groups: everything of one event, or one thing by itself. In the order they came. */
  function byEvent(list) {
    const groups = [];
    for (const x of list) { const g = x.event && groups.find((y) => y[0].event === x.event); if (g) g.push(x); else groups.push([x]); }
    return groups;
  }
  const qualityOf = (s) => qualityOr(s.tool, s.quality || S.config[QUALITY_KEYS[s.tool]]);

  // ---- the streams, before they're recorded ----

  /** As they're saved. */
  // A stage has the same name next time. A single recording gets a new one.
  const plain = (list) => list.map(({ stage, url, tool, quality, multi, convert, retrySeconds, fromStart }) => ({ ...(fromStart && canStartEarlier(url) ? { fromStart: true } : {}), stage: multi ? stage.trim() : '', url: url.trim(), tool, multi: Boolean(multi), convert, retrySeconds, ...(quality ? { quality } : {}) }));
  const streamsText = (list) => JSON.stringify(plain(list).map((s) => [s.tool, s.stage, s.url, s.quality || '', s.multi, s.convert, s.retrySeconds, Boolean(s.fromStart)]));
  const savedStreams = (c) => streamsText(fromConfig(c).filter((s) => s.url || s.stage));
  /** Until 3.10 several streams were always the stages of one event. */
  const fromConfig = (c) => c.streams.map((s) => ({ ...s, multi: s.multi ?? (c.streams.length > 1 && Boolean(s.stage)), convert: s.convert ?? c.autoRemux, retrySeconds: s.retrySeconds ?? c.retrySeconds }));
  /** yt-dlp can get a YouTube live stream from its beginning. Whether the link is one is only known once it's looked at. */
  const canStartEarlier = (url) => onlyTool(url.trim()) === 'yt-dlp';
  const usual = () => ({ convert: S.config.autoRemux, retrySeconds: S.config.retrySeconds });

  /** For numbered shows: the one after the newest recording. */
  function guessNextEvent() {
    if (!S.config.captureName.includes('{number}')) return '';
    const max = Math.max(0, ...S.files.map((f) => Number(eventFromFile(S.config.captureName, f.name)) || 0));
    return max ? String(max + 1) : '';
  }

  function guessNames() {
    const [first] = S.streams;
    if (first && !first.multi && !first.stage) first.stage = guessNextEvent();
    if (first?.multi && !sharedEvent) sharedEvent = guessNextEvent();
  }

  /** With `was`, the settings from before, only what nobody changed since is filled in. */
  function fill(was) {
    const c = S.config;
    if (!was || (streamsText(used()) === savedStreams(was) && savedStreams(was) !== savedStreams(c))) {
      const had = was ? S.streams : [];
      S.streams = fromConfig(c).map((s) => ({ ...s, stage: s.stage || (s.url && had.find((x) => sameLink(x.url, s.url))?.stage) || '', spare: !s.url && !s.stage, picked: Boolean(s.url) && s.tool !== toolFor(s.url) }));
      if (!was) sharedEvent = '';
    }
    guessNames();
    renderStreams();
  }

  const tiles = new WeakMap(); // stream → its tile
  let made = 0;
  function makeTile() {
    const el = document.createElement('div');
    el.className = 'stream tile';
    el.innerHTML = `<div class="setup"><div class="tile-head"><h2></h2><span class="service"></span><span class="gap"></span><button type="button" class="ic" data-remove title="Remove this stream" aria-label="Remove this stream">${icon('x')}</button></div>
        <div class="names"><label class="field"><span class="field-label" data-name-label></span><input name="stage" maxlength="120" autocomplete="off" title="The recording is named after it"></label>
          <label class="field event"><span class="field-label">Event Name</span><input name="event" maxlength="120" autocomplete="off" placeholder="Neon Picnic Day 1" title="Every stream of this event has it in its file name"></label></div>
        <label class="row" data-many-streams title="Several streams of one event, like the stages of a festival">Multi-Stream Event<input type="checkbox" class="sw" name="multi"></label>
        <label class="field"><span class="field-label">Link</span><span class="linked">${icon('link', 15)}<input name="channelUrl" autocomplete="off" spellcheck="false" placeholder="https://www.twitch.tv/…" aria-label="Stream link"></span></label>
        <div class="choices"><div class="row">Quality<select name="quality" title="The best there is, up to this size"></select></div>
          <label class="row" title="When the recording ends. Cut Sets needs the .mp4. You can also do it later, in Files.">Convert to .mp4<input type="checkbox" class="sw" name="convert"></label>
          <label class="row" title="While the channel isn't live yet">Check Every<span class="secs"><input name="retrySeconds" type="number" min="1" max="3600"> s</span></label>
          <div class="row with">Recorder<select name="tool" title="What records it. Try the other one if a stream doesn't work."><option value="streamlink">streamlink</option><option value="yt-dlp">yt-dlp</option></select></div></div>
        <div class="from" hidden><div class="row">Live Stream From<div class="segments" role="radiogroup" aria-label="Live Stream From"><label><input type="radio" name="from${++made}" value="now" data-from><span>Now</span></label><label><input type="radio" name="from${made}" value="start" data-from><span>Its Start</span></label></div></div>
          <p class="hint">Experimental in yt-dlp: it may miss parts or not work at all.</p></div></div>
      <div class="tile-foot"><div class="ready"><i class="bead"></i><span></span></div>
        <button type="button" class="quiet" data-schedule title="Start and stop at set times" aria-label="Schedule">${icon('clock', 16)}<span>Schedule</span></button>
        <button type="button" class="primary" data-start>Start Capture</button></div>`;
    niceSelect($('[name="quality"]', el), { name: 'Quality', end: true });
    niceSelect($('[name="tool"]', el), { name: 'Recorder', end: true });
    return el;
  }

  /** One tile per stream, changed in place, so the cursor stays where it is. There's always one: empty, if there's no stream yet. */
  function renderStreams() {
    if (!S.config) return;
    if (!S.streams.length) S.streams.push({ stage: guessNextEvent(), multi: false, url: '', tool: 'streamlink', spare: true, ...usual() });
    const many = used().length > 1;
    const names = used().map((s) => (isNamed(s) || isRecording(s) ? fileOf(s).toLowerCase() : ''));
    const list = $('#streams');
    const now = S.streams.map((s, i) => {
      if (!tiles.has(s)) tiles.set(s, makeTile());
      const el = tiles.get(s);
      const put = (name, value) => { const box = $(`[name="${name}"]`, el); if (box.value !== value) box.value = value; };
      el.dataset.i = i;
      el.hidden = isRecording(s);
      const url = s.url.trim();
      $('h2', el).textContent = channelName(url) || (many ? `Stream ${i + 1}` : 'New Stream');
      $('.service', el).textContent = serviceOf(url);
      $('[data-remove]', el).hidden = s.spare;
      $('.with', el).hidden = !url || Boolean(onlyTool(url));
      $('.from', el).hidden = !canStartEarlier(url);
      $('.from .hint', el).hidden = !s.fromStart;
      for (const r of $$('[data-from]', el)) r.checked = (r.value === 'start') === Boolean(s.fromStart);
      put('event', sharedEvent);
      $('.event', el).hidden = !s.multi;
      $('[name="multi"]', el).checked = Boolean(s.multi);
      $('[data-name-label]', el).textContent = s.multi ? 'Stage Name' : 'Name';
      $('[name="stage"]', el).placeholder = s.multi ? 'Main Stage' : 'Friday Night';
      put('stage', s.stage);
      put('channelUrl', s.url);
      put('retrySeconds', String(s.retrySeconds));
      $('[name="convert"]', el).checked = Boolean(s.convert);
      const quality = $('[name="quality"]', el);
      if (quality.dataset.tool !== s.tool) {
        quality.dataset.tool = s.tool;
        quality.innerHTML = QUALITIES[s.tool].map((q) => `<option value="${q}">${qualityLabel(q).replace(' (Recommended)', '')}</option>`).join('');
      }
      quality.value = qualityOf(s);
      $('[name="tool"]', el).value = s.tool;
      const mine = names[used().indexOf(s)];
      const [state, words] = !url ? ['', 'Paste a Link'] : !isLink(url) ? ['wait', 'Check the Link'] : !s.stage.trim() ? ['wait', s.multi ? 'Needs a Stage Name' : 'Needs a Name'] : !eventOf(s) ? ['wait', 'Needs an Event Name'] : names.filter((n) => n === mine).length > 1 ? ['wait', 'Needs a Different Name']
        : s.tool === 'yt-dlp' && S.tools?.ytdlp.ok === false ? ['wait', 'yt-dlp Isn\'t Working'] : ['good', whenOf(s) || 'Ready'];
      s.problem = state === 'good' ? '' : words;
      $('.ready', el).className = `ready ${state}`;
      $('.ready span', el).textContent = words;
      $('.ready span', el).title = words;
      $('[data-start]', el).disabled = Boolean(s.starting);
      $('[data-start]', el).textContent = s.starting ? 'Looking at the Link…' : s.startAt ? 'Schedule Capture' : 'Start Capture';
      $('[data-schedule]', el).classList.toggle('on', Boolean(s.startAt || s.stopAt));
      return el;
    });
    for (const el of [...list.children]) if (!now.includes(el)) el.remove();
    now.forEach((el, i) => { if (list.children[i] !== el) list.insertBefore(el, list.children[i] || null); });
    layOut();
    renderStop();
    renderPath();
  }

  /** How the frames are laid out. One has the window to itself, two are side by side, and from five on there are three in a row. */
  function layOut() {
    const box = $('#tiles');
    const n = $$('.tile:not([hidden]):not(.add-tile)', box).length;
    const across = n < 2 || box.clientWidth < 620 ? 1 : n > 4 && box.clientWidth >= 940 ? 3 : 2;
    const [full, left] = [Math.ceil(n / across), n % across];
    const own = across > 1 && n === 2; // these are as high as their pictures, and the rest is for one more
    const rows = n < 2 ? 'minmax(min-content, 1fr) auto' : across === 1 ? '' : own ? 'auto minmax(96px, 1fr)' : `repeat(${full}, minmax(min-content, 1fr))${left ? '' : ' auto'}`;
    box.dataset.n = n;
    box.classList.toggle('fit', n < 2 || (across > 1 && !own));
    box.classList.toggle('one-more-under', n > 0 && !left && !own);
    box.style.gridTemplateColumns = `repeat(${across}, minmax(0, 1fr))`;
    box.style.gridTemplateRows = rows;
    $('.add-tile', box).style.gridColumn = `span ${left ? across - left : across}`;
  }
  new ResizeObserver(layOut).observe($('#tiles'));

  const whenOf = ({ startAt, stopAt }) => (startAt || stopAt ? `Starts ${startAt ? shortWhen(startAt) : 'Right Away'}${stopAt ? `, Stops ${shortWhen(stopAt)}` : ''}` : '');

  /** Every frame has its own Stop. The one for all of them is only there when there are more. */
  function renderStop() {
    const active = running();
    $('#capture-stop').hidden = active.length < 2;
    $('#capture-stop').disabled = !active.some((c) => c.status !== 'stopping');
    const ready = canStart();
    $('#capture-all').hidden = ready.length < 2;
    $('#capture-all').disabled = ready.some((s) => s.starting);
    $('#capture-all').textContent = ready.every((s) => s.startAt) ? 'Schedule All' : 'Start All';
    renderSpace();
  }

  const streamAt = (el) => S.streams[Number(el.closest('.stream').dataset.i)];
  $('#streams').addEventListener('input', (e) => {
    const s = streamAt(e.target);
    if (e.target.name === 'event') sharedEvent = e.target.value;
    else if (e.target.name === 'retrySeconds') return void (s.retrySeconds = e.target.value);
    else if (e.target.name === 'stage') { s.stage = e.target.value; if (s.stage.trim()) s.spare = false; }
    else if (e.target.name === 'channelUrl') {
      s.url = e.target.value;
      if (s.url.trim()) s.spare = false;
      if (onlyTool(s.url)) s.picked = false;
      if (!s.picked) setTool(s, toolFor(s.url));
    } else return; // a list or a switch: that's a change
    renderStreams();
  });
  const setTool = (s, tool) => { if (s.tool !== tool) { s.tool = tool; delete s.quality; } };
  $('#streams').addEventListener('change', async (e) => {
    const s = streamAt(e.target);
    let more = {};
    if (e.target.name === 'event') return; // for this time only
    if (e.target.name === 'channelUrl') s.url = fullLink(s.url);
    if (e.target.name === 'multi') { s.multi = e.target.checked; s.spare = false; guessNames(); }
    if ('from' in e.target.dataset) s.fromStart = e.target.value === 'start';
    if (e.target.name === 'tool') { setTool(s, e.target.value); s.picked = s.tool !== toolFor(s.url); }
    // What you choose is also what the next stream starts with, and the watch list goes by.
    if (e.target.name === 'convert') { s.convert = e.target.checked; more = { autoRemux: s.convert }; }
    if (e.target.name === 'retrySeconds') { s.retrySeconds = Math.min(3600, Math.max(1, Math.round(Number(s.retrySeconds)) || 30)); more = { retrySeconds: s.retrySeconds }; }
    if (e.target.name === 'quality') {
      for (const x of used()) x.quality = qualityOf(x); // the others keep what they show
      s.quality = e.target.value;
      more = { [QUALITY_KEYS[s.tool]]: s.quality }; // the next stream starts with it, and the watch list records in it
    }
    const [only, ...others] = used();
    if (only && !others.length && !only.url.trim() && !only.stage.trim() && !only.multi) only.spare = true; // emptied again
    renderStreams();
    save(more);
  });
  $('#streams').addEventListener('click', (e) => {
    if (e.target.closest('[data-start]')) return start(streamAt(e.target));
    if (e.target.closest('[data-schedule]')) return schedule(streamAt(e.target));
    if (!e.target.closest('[data-remove]')) return;
    S.streams.splice(S.streams.indexOf(streamAt(e.target)), 1);
    renderStreams();
    save();
  });

  $('#streams').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input:not([type="checkbox"])')) { e.preventDefault(); start(streamAt(e.target)); }
  });

  /** One more tile, with a link in it if there is one. */
  function add(url = '') {
    let to = url && S.streams.find((s) => !s.url.trim() && !isRecording(s));
    if (!to) {
      for (const s of S.streams) s.spare = false;
      to = { stage: '', url: '', tool: 'streamlink', multi: Boolean(S.streams.at(-1)?.multi), ...usual() }; // one more stage of that event
      S.streams.push(to);
    }
    if (url) { Object.assign(to, { url, spare: false }); setTool(to, toolFor(url)); }
    renderStreams();
    const box = $(`[name="${url && !to.stage ? 'stage' : 'channelUrl'}"]`, tiles.get(to));
    tiles.get(to).scrollIntoView({ block: 'nearest' });
    box.focus();
    if (url) save();
  }
  $('#stream-add').addEventListener('click', () => add());
  // A link that's pasted anywhere on this screen becomes a stream.
  document.addEventListener('paste', (e) => {
    if (e.target.closest?.('input, textarea') || !$('#stream-add').getClientRects().length || !$('#view-settings').hidden || $('dialog[open]')) return;
    const text = e.clipboardData?.getData('text').trim() || '';
    if (!/^https?:\/\/[^\s/]+\/\S*$/i.test(text)) return;
    e.preventDefault();
    if (S.streams.some((s) => sameLink(s.url, text))) return toast('That stream is here already.', 'info');
    add(text);
  });

  /** All the streams of an event at once (an add-on's timetable): { event, streams: [{ stage, url, startAt, stopAt }] }. False if you'd rather keep what's here. */
  async function fillStreams({ event, streams }) {
    const lost = used().filter((s) => s.url.trim() && !isRecording(s) && !streams.some((x) => x.url && sameLink(x.url, s.url)) && !(s.multi && streams.some((x) => x.stage === s.stage)));
    if (lost.length && !await dialog({ title: 'Replace the Streams in Source?', html: `<p>${lost.map((s) => `<b>${esc(s.stage.trim() || channelName(s.url))}</b>`).join(', ')} ${lost.length > 1 ? 'make' : 'makes'} way for ${esc(event)}. What's being recorded goes on.</p>`, ok: 'Replace', slim: true })) return false;
    const going = S.streams.filter(isRecording);
    sharedEvent = event;
    const fresh = streams.filter((x) => !going.some((s) => x.url && sameLink(s.url, x.url))).map((x) => {
      const was = S.streams.find((s) => s.multi && s.stage === x.stage);
      const tool = x.url ? toolFor(x.url) : 'streamlink';
      return { ...usual(), ...(was ? { convert: was.convert, retrySeconds: was.retrySeconds, fromStart: was.fromStart, ...(was.tool === tool && was.quality ? { quality: was.quality } : {}) } : {}), stage: x.stage, url: x.url || '', tool, multi: true, startAt: x.startAt || null, stopAt: x.stopAt || null };
    });
    S.streams = [...going, ...fresh].slice(0, 20);
    renderStreams();
    await save();
    return true;
  }

  /** The streams belong to the preset, so they're there again next time. */
  async function save(more = {}) {
    try { S.config = await api('PUT', '/api/config', { streams: plain(used()), ...more }); } catch (err) { toast(err.message, 'error'); }
  }

  // ---- where it goes ----

  /** Every file this will make, as you type. One that's being recorded keeps the name it started with. */
  function renderPath() {
    if (!S.config) return;
    const dir = S.config.outputDir.replace(/[\\/]+$/, '');
    $('#capture-path').textContent = dir;
    $('#capture-path').parentElement.title = `${dir}. Change it in Settings.`;
    const part = (kind, text, missing) => `<span class="part-${kind}${text ? '' : ' missing'}">${esc(text || missing)}</span>`;
    const files = (used().length ? used() : S.streams.slice(0, 1)).map((s) => {
      const live = liveOf(s);
      if (live) return { live, event: live.event, html: `<code>${esc(live.file)}</code>` };
      const name = part('event', eventOf(s) && fillTemplate(S.config.captureName, { event: eventOf(s) }), s.multi ? 'event name' : 'name');
      const stage = s.multi ? ` - ${part('stage', fileSafe(s.stage).slice(0, 60), 'stage name')}` : '';
      return { event: s.multi ? eventOf(s) : '', html: `<code>${name}${stage}.ts</code>${s.tool === 'yt-dlp' ? '<span class="hint">or .mp4 for a finished video</span>' : ''}` };
    });
    for (const c of running()) if (!files.some((f) => f.live === c)) files.push({ event: c.event, html: `<code>${esc(c.file)}</code>` }); // the watch list's
    // What belongs to one event is together.
    const html = byEvent(files).map((group) => {
      const items = group.map((f) => `<li class="${f.live ? 'rec' : ''}">${f.html}</li>`).join('');
      return group[0].event ? `<li class="event"><b>${esc(group[0].event)}</b><ul>${items}</ul></li>` : items;
    }).join('');
    const list = $('#capture-files');
    if (list.dataset.now !== html) { list.innerHTML = html; list.dataset.now = html; }
  }

  async function loadSpace() {
    S.space = await api('GET', '/api/space').catch(() => S.space);
    renderSpace();
    warnFull();
  }

  let warnedFor = ''; // the folder whose disk is nearly full, as you know by now
  /** Once, when the disk gets there. Again only after there was room, or for another folder. */
  async function warnFull() {
    const { full, recordings: free } = S.space;
    if (!S.config || full === null) return;
    const dir = S.config.outputDir;
    if (full < NEARLY_FULL) { if (warnedFor === dir) warnedFor = ''; return; }
    if (warnedFor === dir) return;
    warnedFor = dir;
    const files = await dialog({ title: 'Your Disk Is Almost Full', html: `<p>The disk with your recordings is <b>${Math.floor(full * 100)}% full</b>, with ${formatBytes(free)} left. A recording stops when nothing more fits.</p><p class="hint">${esc(dir)}</p>`, ok: 'Show My Files', cancel: 'OK', slim: true });
    if (files) $('nav [data-view="files"]').click();
  }
  setInterval(loadSpace, 30000);

  let toldFull = false;
  /** How much still fits. */
  function renderSpace() {
    const el = $('#capture-space');
    const free = S.space.recordings;
    $('#strip-space').textContent = free === null ? '' : `${formatBytes(free)} Free`;
    if (!S.config || free === null) { el.textContent = ''; return; }
    const recording = running().filter((c) => c.status === 'recording');
    // What a running capture really takes, once it has run for a minute.
    const measured = (c) => { const s = (Date.now() - c.recordingSince) / 1000; return s > 60 ? c.bytes / s : usualRate(S.config.streamQuality); };
    const next = used().filter((s) => !isRecording(s));
    const plan = next.map((s) => usualRate(qualityOf(s)));
    const rate = [...running().map((c) => (recording.includes(c) ? measured(c) : usualRate(S.config.streamQuality))), ...(running().length ? [] : plan)].reduce((a, b) => a + b, 0) || usualRate(S.config.streamQuality);
    const hours = hoursLeft({ free, rate, recorded: recording.reduce((n, c) => n + c.bytes, 0), convert: running().length ? running().some((c) => c.convert || c.fromStart) : next.some((s) => s.convert || (s.fromStart && canStartEarlier(s.url))) });
    const ends = Math.max(0, ...next.map((s) => s.stopAt || 0), ...running().map((c) => c.stopAt || 0));
    const begins = running().length ? Date.now() : next.length ? Math.min(...next.map((s) => s.startAt || Date.now())) : Date.now();
    const short = ends > 0 && (ends - begins) / 3600000 > hours;
    el.textContent = `${formatBytes(free)} free: ${hoursText(hours)}${short ? ', not enough for this schedule' : ''}`;
    const streams = Math.max(1, running().length || plan.length);
    el.title = `An estimate for ${streams} stream${streams > 1 ? 's' : ''}${running().some((c) => c.convert) || next.some((s) => s.convert) ? ', with room to convert to .mp4' : ''}`;
    el.className = `space-left ${short || hours < TIGHT ? 'low' : ''}`;
    if (hours >= FULL || !recording.length) toldFull = toldFull && hours < FULL;
    else if (!toldFull) { toldFull = true; toast(`The disk is nearly full. Room for ${hoursText(hours)}. Delete something, or the recording stops.`, 'error', 20000); }
  }

  // ---- starting and stopping ----

  async function schedule(s) {
    let ask = { startAt: s.startAt || null, stopAt: s.stopAt || null, zone: S.config.timeZone };
    for (;;) {
      ask = await askSchedule({ ...ask, inApp: Boolean(window.kandi) });
      if (!ask) return;
      const { startAt, stopAt } = ask;
      if (stopAt && stopAt <= Math.max(Date.now(), startAt || 0)) ask.problem = startAt && stopAt <= startAt ? 'The stop time has to be after the start time.' : 'The stop time is already over.';
      else if (startAt && startAt <= Date.now()) ask.problem = 'The start time is already over. Leave it empty to start right away.';
      else break;
    }
    Object.assign(s, { startAt: ask.startAt, stopAt: ask.stopAt });
    renderStreams();
    saveZone(ask.zone);
  }

  /** The time zone belongs to the preset: a show is always in the same place. */
  async function saveZone(timeZone) {
    if (timeZone === S.config.timeZone) return;
    try { S.config = await api('PUT', '/api/config', { timeZone }); } catch (err) { toast(err.message, 'error'); }
  }

  form.addEventListener('submit', (e) => e.preventDefault());

  /** Start (or schedule) the stream of one frame. */
  async function start(s) {
    if (s.starting || isRecording(s)) return;
    const box = (name) => $(`[name="${name}"]`, tiles.get(s)).focus();
    if (!s.url.trim()) { box('channelUrl'); return hint('Paste the link of a stream first.', 'error'); }
    if (!isLink(s.url)) { box('channelUrl'); return hint('That isn\'t the link of a stream. Paste one like https://www.twitch.tv/name', 'error'); }
    s.url = fullLink(s.url);
    if (!isNamed(s)) { box(s.stage.trim() ? 'event' : 'stage'); return hint(`Give ${s.stage.trim() ? 'the event' : 'it'} a name first. The recording is named after it.`, 'error'); }
    if (/Different/.test(s.problem)) { box('stage'); return hint('Another stream here has that name. Give this one its own.', 'error'); }
    const body = { event: eventOf(s), stage: stageOf(s), channelUrl: s.url.trim(), tool: s.tool, quality: qualityOf(s), convert: Boolean(s.convert), fromStart: Boolean(s.fromStart) && canStartEarlier(s.url), retrySeconds: Number(s.retrySeconds) || 30, startAt: s.startAt || null, stopAt: s.stopAt || null };
    s.starting = true;
    renderStreams();
    let picked = null; // the size of a finished video
    const begin = async (more) => {
      const { download, choose } = await api('POST', '/api/capture/start', { ...body, choose: true, ...picked, ...more });
      if (choose) {
        picked = await askSize(choose, body.quality);
        return picked ? begin(more) : false;
      }
      if (download) toast('This is a finished video, so it\'s being downloaded. The Jobs bar shows how far it is.', 'ok', 8000);
      return true;
    };
    try {
      S.config = await api('PUT', '/api/config', { streams: plain(used()) });
      let ok = true;
      try { ok = await begin(); } catch (err) {
        if (err.status !== 409 || !/already exist/.test(err.message)) throw err;
        ok = await dialog({ title: 'Record This Event Again?', html: `<p>${esc(err.message)} in the recordings folder. This capture will replace ${/ and /.test(err.message) ? 'them' : 'it'}.</p>`, ok: 'Overwrite', danger: true });
        if (ok) await begin({ overwrite: true });
      }
      if (ok) Object.assign(s, { startAt: null, stopAt: null }); // they were for this one
    } catch (err) { toast(err.message, 'error', err.fix ? 15000 : 8000, { action: fixFor(err.fix) }); }
    s.starting = false;
    renderStreams();
  }

  /** A finished video: which of its sizes? Gives { size }, or null. */
  async function askSize({ title, sizes }, quality) {
    const first = sizes.find((x) => quality === 'best' || x.size <= Number(quality)) || sizes.at(-1);
    const row = (x) => `<label><input type="radio" name="size" value="${x.size}"${x === first ? ' checked' : ''}><b>${x.size}p${x.fps > 30 ? x.fps : ''}</b><span>${[{ 4320: '8K', 2160: '4K' }[x.size], x === sizes[0] && 'Best'].filter(Boolean).join(' · ')}</span><span>${x.bytes ? `about ${formatBytes(x.bytes)}` : ''}</span></label>`;
    let size = first.size;
    const ok = await dialog({
      title: 'Download This Video?',
      html: `<p>${esc(title)}</p><div class="sizes" role="radiogroup" aria-label="Quality">${sizes.map(row).join('')}</div>`,
      ok: 'Download',
      slim: true,
      onShow: () => $('.sizes').addEventListener('change', (e) => { size = Number(e.target.value); }),
    });
    return ok ? { size } : null;
  }

  let stopAsking = null; // the captures the "Stop the Capture?" dialog is about
  async function askStop(list) {
    if (!list.length) return;
    const many = list.length > 1;
    stopAsking = list.map((c) => c.id);
    const ok = await dialog({ title: many ? `Stop All ${list.length} Captures?` : 'Stop the Capture?', html: `<p>${!many && list[0].stage ? `<b>${esc(list[0].stage)}:</b> recording` : 'Recording'} stops now, without looking for the stream again. Everything recorded so far is kept.</p>`, ok: many ? 'Stop All' : 'Stop Capture', slim: true });
    const ids = stopAsking;
    stopAsking = null;
    if (ok) for (const c of running().filter((x) => ids.includes(x.id))) api('POST', '/api/capture/stop', { id: c.id }).catch((err) => toast(err.message, 'error'));
  }
  $('#capture-stop').addEventListener('click', () => askStop(running()));
  const canStart = () => used().filter((s) => s.url.trim() && !s.problem && !isRecording(s));
  $('#capture-all').addEventListener('click', once(async () => { for (const s of canStart()) await start(s); })); // one after the other: each may have a question

  // ---- while they're recorded ----

  const away = new Set(); // ended ones you put away
  const samples = new Map(); // capture → [{ t, bytes }] of the last seconds

  $('#captures').addEventListener('click', (e) => {
    const id = Number(e.target.closest('.capture')?.dataset.id);
    if (e.target.closest('[data-stop]')) askStop(running().filter((x) => x.id === id));
    if (e.target.closest('[data-fix]')) fixFor(S.captures.find((x) => x.id === id)?.tool)?.run();
    if (e.target.closest('[data-away]')) { away.add(id); render(); }
  });

  function meta(c) {
    let text = '';
    if (c.status === 'scheduled') text = `Starts ${shortWhen(c.startAt)}. Saving to ${c.file}. Leave the app open.`;
    else if (c.status === 'waiting' && c.trouble) text = `${c.tool} couldn't look whether it's live: ${c.trouble.text}. Trying again every ${c.retrySeconds}s.`;
    else if (c.status === 'waiting') text = `Channel isn't live yet. Checking every ${c.retrySeconds}s. Saving to ${c.file}.`;
    else if (c.status === 'reconnecting') text = `Everything so far is safe in ${c.file} (${formatBytes(c.bytes)}). Checking every few seconds until ${new Date(c.reconnectUntil).toLocaleTimeString()}, then the capture ends.`;
    else if (c.status === 'recording' || c.status === 'stopping') text = `${c.file} · ${formatBytes(c.bytes)}${c.fromStart ? ' · from the start' : ''}`;
    else if (c.work && c.bytes) text = `${c.file} · ${formatBytes(c.bytes)}. Its picture and sound are put together: the Jobs bar shows how far that is.`;
    else text = c.bytes ? `Saved ${c.file} · ${formatBytes(c.bytes)}` : `Ended without recording anything${c.trouble ? `: ${c.trouble.text}` : ''}. The log says more.`;
    if (c.stopAt && c.status !== 'idle') text += ` Stops ${shortWhen(c.stopAt)}.`;
    // Drops that it got over: where in the recording, and how much is missing.
    const drops = (c.drops || []).filter((d) => d.seconds !== null);
    if (drops.length) text += ` The stream dropped ${drops.length === 1 ? 'once' : `${drops.length} times`} (away ${drops.map((d) => `${formatTime(d.seconds)} at ${new Date(d.at).toLocaleTimeString()}`).join(', ')}).`;
    return text;
  }

  /** Bits a second that really arrive, over the last few seconds. */
  function rateOf(c) {
    const now = Date.now();
    const list = samples.get(c.id) || [];
    samples.set(c.id, list);
    if (list.at(-1)?.bytes !== c.bytes) list.push({ t: now, bytes: c.bytes });
    while (list.length > 2 && now - list[0].t > 12000) list.shift();
    const [a, b] = [list[0], list.at(-1)];
    return c.status === 'recording' && now - b.t < 8000 && b.t - a.t > 900 ? ((b.bytes - a.bytes) * 8000) / (b.t - a.t) : 0;
  }

  const makeCapture = (c) => `<div class="capture tile" data-id="${c.id}">
      <div class="cap-pic">
        <img alt="" hidden>
        <svg class="bracelet" viewBox="0 0 64 64" aria-hidden="true">${BRACELET}</svg>
        <div class="cap-meta"><span class="cap-text"></span></div>
        <details><summary title="What ${esc(c.tool || 'streamlink')} says">Log</summary><pre class="log"></pre></details>
      </div>
      <div class="cap-foot">
        <div class="cap-now"><div class="cap-title"><span class="cap-name"><span class="cap-of"></span><b></b></span><span class="cap-state"></span></div>
          <div class="cap-rate"><span class="meter" aria-hidden="true">${'<i></i>'.repeat(METER)}</span><span class="hint"></span></div></div>
        <div class="cap-sum"><b class="cap-big">00:00:00</b><span class="cap-size"></span></div>
        <button type="button" class="danger" data-stop title="Stop this capture">${icon('stop', 15)}<b>Stop<span> Capture</span></b></button>
        <button type="button" class="ic" data-away title="Put this away. The recording stays." aria-label="Put this away" hidden>${icon('x')}</button>
      </div></div>`;

  let wasRunning = '';
  /** A tile per capture. */
  function render() {
    const active = running();
    // It ended by itself while we were asking: nothing left to stop.
    if (stopAsking && dlg.open && !active.some((c) => stopAsking.includes(c.id))) dlg.close('');
    const root = $('#captures');
    const list = byEvent(S.captures.filter((c) => !away.has(c.id))).flat();
    for (const el of [...root.children]) if (!list.some((c) => String(c.id) === el.dataset.id)) el.remove();
    for (const [i, c] of list.entries()) {
      let el = $(`.capture[data-id="${c.id}"]`, root);
      if (!el) { root.insertAdjacentHTML('beforeend', makeCapture(c)); el = root.lastElementChild; }
      if (root.children[i] !== el) root.insertBefore(el, root.children[i]);
      const put = (q, text) => { const x = $(q, el); if (x.textContent !== text) x.textContent = text; };
      const kind = captureClass(c);
      const ended = c.status === 'idle';
      el.className = `capture tile ${kind} ${c.status}`;
      $('.bracelet', el).setAttribute('class', `bracelet ${kind}`);
      $('.cap-state', el).className = `cap-state ${kind}`;
      // "Neon Picnic - Main Stage": in a narrow frame only the stage, or that's what gets cut off.
      const name = (c.file || '').replace(/\.[^.]+$/, '');
      const stage = c.event && name.endsWith(` - ${c.stage}`) ? c.stage : '';
      put('.cap-of', stage && name.slice(0, -stage.length));
      put('.cap-name b', stage || name);
      $('.cap-name', el).title = name;
      put('.cap-state', LABELS[c.status]);
      put('.cap-text', meta(c));
      const fix = c.trouble?.fix && !c.bytes && fixFor(c.tool);
      const has = $('[data-fix]', el);
      if (!fix) has?.remove(); else if (!has) $('.cap-meta', el).insertAdjacentHTML('beforeend', ` <button type="button" class="small" data-fix>${esc(fix.label)}</button>`);
      // While all is well the picture says enough.
      $('.cap-meta', el).classList.toggle('calm', c.status === 'recording' && !c.drops?.length && !$('img', el).hidden);
      put('.cap-size', c.bytes ? formatBytes(c.bytes) : '');
      $('[data-stop]', el).hidden = ended;
      $('[data-stop]', el).disabled = c.status === 'stopping';
      $('[data-away]', el).hidden = !ended;
      const log = $('.log', el);
      const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 20;
      const lines = (c.log || []).join('\n');
      if (log.textContent !== lines) log.textContent = lines; // or what's selected in it is let go
      if (atBottom) log.scrollTop = log.scrollHeight;
    }
    $('#rec-count').hidden = !active.length;
    const rec = active.filter((c) => c.status === 'recording');
    $('#rec-count').textContent = rec.length ? `● ${rec.length === active.length ? '' : `${rec.length} of `}${active.length} Recording` : active.every((c) => c.status === 'scheduled') ? `${active.length} Scheduled` : `${active.length} Waiting`;
    $('#rec-count').className = `rec-count ${rec.length ? 'rec' : 'wait'}`;

    const ids = active.map((c) => c.id).join();
    if (S.config && ids !== wasRunning) { renderStreams(); loadSpace(); } else { layOut(); renderStop(); }
    wasRunning = ids;
    onChange();
    tick();
  }

  function tick() {
    for (const c of S.captures) {
      const el = $(`.capture[data-id="${c.id}"]`);
      if (!el) continue;
      const to = c.status === 'idle' ? c.endedAt : Date.now();
      $('.cap-big', el).textContent = c.status === 'scheduled' ? `−${formatTime(Math.max(0, c.startAt - Date.now()) / 1000)}` : c.recordingSince && to ? formatTime((to - c.recordingSince) / 1000) : '00:00:00';
      const rate = rateOf(c);
      $('.cap-rate', el).hidden = c.status !== 'recording';
      $('.cap-rate .hint', el).textContent = rate ? `${(rate / 1e6).toFixed(1)} Mbit/s` : '';
      $('.cap-rate', el).title = 'How much of the stream arrives';
      const lit = rate ? Math.max(1, Math.min(METER, Math.round((rate / FULL_RATE) * METER))) : 0;
      $$('.meter i', el).forEach((b, i) => b.classList.toggle('lit', i < lit));
      takeStill(c, el);
    }
  }
  setInterval(tick, 1000);

  /** A picture of the stream, now and then. The old one stays until the next is there. */
  function takeStill(c, el) {
    const img = $('.cap-pic img', el);
    const now = Date.now();
    if (c.status !== 'recording' || c.bytes < 100000 || document.hidden || !el.getClientRects().length || now < Number(img.dataset.next || 0)) return;
    img.dataset.next = now + STILL_EVERY;
    const next = new Image();
    next.onload = () => { img.dataset.failed = 0; img.src = next.src; img.hidden = false; $('.cap-meta', el).classList.toggle('calm', !c.drops?.length); };
    next.onerror = () => { // a stream with only sound never has one
      const failed = Number(img.dataset.failed || 0);
      img.dataset.failed = failed + 1;
      img.dataset.next = Date.now() + Math.min(STILL_EVERY, (img.hidden ? 1500 : 8000) * 2 ** failed);
    };
    next.src = `/api/capture/still?id=${c.id}&at=${now}`;
  }

  return { fill, render, fillStreams, renderStreams, renderPath, renderSpace, loadSpace, saveZone, running };
}
