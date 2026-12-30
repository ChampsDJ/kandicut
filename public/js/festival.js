// The Timetable of a festival add-on (server/festival.js): every stage with its sets as beads on a string. Click what you want, and
// Source gets one recording per stage, with its link, its start and its stop.
import { icon } from './icons.js';
import { qualityOr } from './quality.js';
import { usualRate } from './space.js';
import { shortWhen } from './set-times.js';
import { COLORS } from './timeline.js';
import { formatBytes } from './time.js';
import { eventName, matchStreams, parseTimetable, recordingsFor, setKey, timesFor } from './timetable.js';
import { $, $$, api, dialog, esc, once, setRows, toast } from './ui.js';

const MINUTE = 2.1; // pixels
const HOUR = 3600000;
const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
const PLACEHOLDER = '2027-07-02 Friday\nMain Stage\n19:00-20:00 Mossy\n20:00-21:30 Ada Vale\nForest\n21:00-22:00 Neon Fox';

export function festivalPage(kit, { id, view }) {
  const S = kit.getState();
  let f = null; // the festival, with what's yours
  let days = [];
  let day = 0;
  let picks = new Set();
  let here = false; // times on this computer's clock
  const el = (sel) => $(sel, $(`#view-${view}`));
  const zone = () => f?.timeZone || ''; // where the festival is, whatever is chosen for a schedule
  const read = () => { days = parseTimetable(f.timetable, zone()).days; day = Math.min(day, Math.max(0, days.length - 1)); };
  const linkOf = (d, stage) => f.links[`${d.date} ${stage}`] || f.stages[stage]?.url || '';
  const clock = (ms) => new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit', timeZone: here ? undefined : zone() || undefined }).format(ms);
  const clockThere = (ms) => new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit', timeZone: zone() || undefined }).format(ms);
  const color = (name) => COLORS[[...new Set(days.flatMap((d) => d.stages.map((s) => s.name)))].indexOf(name) % COLORS.length];

  kit.addTab({
    view,
    label: 'Timetable',
    icon: 'times',
    full: true,
    html: `<div class="tt">
      <div class="head"><h2></h2><span class="gap"></span>
        <span class="segments" role="radiogroup" aria-label="Clock" data-clock hidden><label><input type="radio" name="clock-${view}" value="there" checked><span>Festival Time</span></label><label><input type="radio" name="clock-${view}" value="here"><span>My Time</span></label></span>
        <button type="button" class="quiet" data-find>${icon('search', 16)}<span>Find Streams</span></button>
        <button type="button" class="quiet" data-edit>${icon('clock', 16)}<span>Change Set Times</span></button></div>
      <div class="tt-days"><span class="segments" role="radiogroup" aria-label="Day" data-days></span><span class="hint" data-about></span></div>
      <div class="tt-scroll" tabindex="-1"><div class="tt-hours" aria-hidden="true"></div><ul class="tt-stages"></ul><i class="tt-now" hidden></i></div>
      <div class="tt-none" hidden><p>There are no set times yet.</p><button type="button" class="accent" data-edit>Type or Paste Them</button></div>
      <div class="tt-foot"><span class="tt-sum"></span><a class="link" data-source target="_blank" rel="noopener" hidden></a><span class="gap"></span><button type="button" class="quiet" data-clear>Clear</button><button type="button" class="primary" data-fill>Set Up in Source</button></div>
    </div>`,
  });

  /** What you chose is saved a moment later. This does it now. */
  let saving = null;
  function savePicks() {
    if (!saving) return null;
    clearTimeout(saving);
    saving = null;
    return save({ picks: [...picks] });
  }
  window.addEventListener('pagehide', savePicks);

  const save = async (more) => { try { f = await api('PUT', '/api/festival', { id, ...more }); } catch (err) { toast(err.message, 'error'); } };

  function render() {
    if (!f) return;
    const today = days[day];
    el('h2').textContent = f.name;
    el('[data-about]').textContent = f.changed ? '' : f.about; // it's about the add-on's own year
    el('.tt-days').hidden = !days.length;
    const years = days.length ? [...new Set(days.map((d) => d.date.slice(0, 4)))].join('/') : '';
    if (years) el('h2').textContent += ` ${years}`;
    const at = document.activeElement?.closest?.(`#view-${view} [data-key], #view-${view} [data-stage]`)?.dataset;
    const tabs = days.map((d, i) => `<label title="${esc(new Date(`${d.date}T12:00`).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))}"><input type="radio" name="day-${view}" value="${i}" ${i === day ? 'checked' : ''}><span>${esc(d.label)}</span></label>`).join('');
    if (el('[data-days]').dataset.now !== tabs) { el('[data-days]').innerHTML = tabs; el('[data-days]').dataset.now = tabs; }
    el('[data-clock]').hidden = !zone() || zone() === HERE;
    el('[data-find]').hidden = !f.channel;
    el('.tt-none').hidden = Boolean(today);
    el('.tt-scroll').hidden = el('.tt-foot').hidden = !today;
    if (!today) return;

    const all = today.stages.flatMap((s) => s.sets);
    const from = Math.floor(Math.min(...all.map((x) => x.start)) / HOUR) * HOUR;
    const to = Math.ceil(Math.max(...all.map((x) => x.end)) / HOUR) * HOUR;
    const x = (ms) => Math.round(((ms - from) / 60000) * MINUTE);
    const scroll = el('.tt-scroll');
    scroll.style.setProperty('--long', `${x(to)}px`);
    el('.tt-hours').innerHTML = Array.from({ length: (to - from) / HOUR }, (_, i) => `<span style="left:${x(from + i * HOUR)}px">${esc(clock(from + i * HOUR))}</span>`).join('');
    setRows(el('.tt-stages'), today.stages.map((s) => {
      const link = linkOf(today, s.name);
      const on = s.sets.filter((q) => picks.has(setKey(today, s, q))).length;
      return `<li style="--b:${color(s.name)}"><button type="button" class="tt-stage" data-stage="${esc(s.name)}" aria-pressed="${on === s.sets.length ? 'true' : on ? 'mixed' : 'false'}" title="All of ${esc(s.name)}"><b>${esc(s.name)}</b><span class="${link ? 'has' : ''}">${link ? 'Has a link' : 'No link yet'}</span></button>
        <div class="tt-string">${s.sets.map((q) => { const key = setKey(today, s, q); const wide = x(q.end) - x(q.start) - 3; return `<button type="button" data-key="${esc(key)}" aria-pressed="${picks.has(key)}" style="left:${x(q.start)}px;width:${wide}px" title="${esc(q.name)}, ${esc(clock(q.start))} to ${esc(clock(q.end))}"><b>${esc(q.name)}</b><span>${esc(clock(q.start))}</span></button>`; }).join('')}</div></li>`;
    }));
    if (at && !root.contains(document.activeElement)) $$('[data-key], [data-stage]', root).find((b) => (at.key ? b.dataset.key === at.key : b.dataset.stage === at.stage))?.focus({ preventScroll: true });
    const now = Date.now();
    el('.tt-now').hidden = now < from || now > to;
    el('.tt-now').style.setProperty('--at', `${x(now)}px`);
    renderSum();
    el('[data-source]').hidden = !f.source || f.changed;
    if (f.source) { el('[data-source]').href = f.source; el('[data-source]').textContent = `Times from ${new URL(f.source).hostname.replace(/^www\./, '')}`; }
  }

  function renderSum() {
    const list = recordingsFor(days[day], picks);
    const seconds = list.reduce((n, r) => n + (r.stopAt - r.startAt) / 1000, 0);
    const sets = list.reduce((n, r) => n + r.sets.length, 0);
    el('.tt-sum').innerHTML = !list.length ? 'Click a set, or a stage for all of it.'
      : `<b>${list.length} recording${list.length > 1 ? 's' : ''}</b> with ${sets} set${sets > 1 ? 's' : ''}, ${Math.round(seconds / 360) / 10} hours, about ${formatBytes(seconds * usualRate(qualityOr('yt-dlp', S.config.videoQuality)))}`;
    el('[data-fill]').disabled = !list.length;
    el('[data-clear]').hidden = !list.length;
  }

  function choose(keys, on) {
    for (const k of keys) if (on) picks.add(k); else picks.delete(k);
    render();
    clearTimeout(saving);
    saving = setTimeout(savePicks, 400);
  }

  const root = $(`#view-${view}`);
  root.addEventListener('click', (e) => {
    if (!f) return;
    const set = e.target.closest('[data-key]');
    if (set) return choose([set.dataset.key], !picks.has(set.dataset.key));
    const name = e.target.closest('[data-stage]')?.dataset.stage;
    if (name) {
      const stage = days[day].stages.find((s) => s.name === name);
      const keys = stage.sets.map((x) => setKey(days[day], stage, x));
      return choose(keys, !keys.every((k) => picks.has(k)));
    }
    if (e.target.closest('[data-clear]')) choose(days[day].stages.flatMap((s) => s.sets.map((x) => setKey(days[day], s, x))), false);
    if (e.target.closest('[data-edit]')) edit();
    if (e.target.closest('[data-find]')) find();
    if (e.target.closest('[data-fill]')) fill();
  });
  root.addEventListener('change', (e) => {
    if (e.target.name === `day-${view}`) { day = Number(e.target.value); render(); el('.tt-scroll').scrollTo(0, 0); }
    if (e.target.name === `clock-${view}`) { here = e.target.value === 'here'; render(); }
  });
  setInterval(() => { if (root.getClientRects().length && f) render(); }, 60000);

  /** Look what the channel streams now or soon, and which stage each one is. */
  const find = once(async () => {
    const today = days[day];
    if (!today) return;
    const button = el('[data-find] span');
    button.textContent = 'Looking…';
    let answer;
    try { answer = await api('POST', '/api/festival/streams', { id }); } catch (err) { toast(err.message, 'error', 9000); }
    button.textContent = 'Find Streams';
    if (!answer) return;
    const { streams } = answer;
    if (!streams.length) return toast(`${answer.channel.replace(/^https?:\/\/(www\.)?/, '')} streams nothing now, and has announced nothing. Look again closer to the festival.`, 'info', 9000);
    const found = matchStreams(streams.map((s) => ({ ...s, live: s.status === 'live' })), today, days, Object.fromEntries(Object.entries(f.stages).map(([k, v]) => [k, v.words])));
    const rows = today.stages.map((s, i) => `<div class="field span-4"><label class="field-label" for="tt-s${i}">${esc(s.name)}</label><select id="tt-s${i}" data-for="${esc(s.name)}"><option value="">${linkOf(today, s.name) ? 'Keep the Link It Has' : 'None'}</option>${f.links[`${today.date} ${s.name}`] ? '<option value="-">Remove Its Link</option>' : ''}${streams.map((x) => `<option value="${esc(x.url)}" ${found[s.name]?.url === x.url ? 'selected' : ''}>${x.status === 'live' ? 'Live: ' : x.at ? `${esc(shortWhen(x.at))}: ` : ''}${esc(x.title || x.url)}</option>`).join('')}</select></div>`).join('');
    const n = Object.keys(found).length;
    let links = {};
    const ok = await dialog({
      title: `Streams for ${today.label}`,
      html: `<p>${n ? `${n} of ${today.stages.length} stages go with a title.` : 'No title says which stage it is.'} Check them, and choose the rest.</p><div class="fields">${rows}</div>`,
      ok: 'Use These Links',
      onShow: () => { const take = () => { links = Object.fromEntries($$('[data-for]', $('#dlg-body')).filter((x) => x.value).map((x) => [`${today.date} ${x.dataset.for}`, x.value])); }; take(); $('#dlg-body').onchange = take; },
    });
    $('#dlg-body').onchange = null;
    if (ok) { await save({ links: Object.fromEntries(Object.entries({ ...f.links, ...links }).filter(([, url]) => url !== '-')) }); render(); }
  });

  /** All set times as text, like in the add-on's timetable.txt. */
  const edit = once(async () => {
    const say = () => {
      const { days: d, problems } = parseTimetable($('#tt-text').value, zone());
      const sets = d.reduce((n, x) => n + x.stages.reduce((m, s) => m + s.sets.length, 0), 0);
      $('#tt-says').className = problems.length ? 'bad-text' : 'hint';
      $('#tt-says').textContent = problems.length ? problems.slice(0, 3).join('. ') + (problems.length > 3 ? ` (and ${problems.length - 3} more)` : '') : `${d.length} day${d.length === 1 ? '' : 's'}, ${sets} set${sets === 1 ? '' : 's'}`;
      $('#dlg-ok').disabled = !sets || problems.length > 0;
    };
    let text = '';
    const answer = await dialog({
      title: 'Set Times',
      html: `<div class="lineup"><label class="field"><span class="field-label">A date, a stage under it, and its sets under that</span><textarea id="tt-text" rows="16" spellcheck="false" placeholder="${esc(PLACEHOLDER)}">${esc(f.timetable)}</textarea></label><p id="tt-says" role="status"></p></div>`,
      ok: 'Save Set Times',
      other: f.changed ? "Back to the Add-On's" : undefined,
      onShow: () => { say(); $('#dlg-body').oninput = () => { text = $('#tt-text').value; say(); }; text = f.timetable; },
    });
    $('#dlg-body').oninput = null;
    $('#dlg-ok').disabled = false;
    if (!answer) return;
    await save({ timetable: answer === 'other' ? null : text });
    read();
    render();
  });

  /** One frame in Source for each stage that has a chosen set. */
  async function fill() {
    const today = days[day];
    const now = Date.now();
    const chosen = recordingsFor(today, picks);
    const over = chosen.every((r) => r.stopAt <= now);
    const list = over ? chosen : chosen.filter((r) => r.stopAt > now); // a stage that's over would be recorded right away otherwise
    const gone = chosen.filter((r) => !list.includes(r));
    const missing = list.filter((r) => !linkOf(today, r.stage));
    const ok = await kit.fillStreams({
      event: eventName(f, today),
      streams: list.map((r) => ({ stage: r.stage, url: linkOf(today, r.stage), startAt: r.startAt > now ? r.startAt : null, stopAt: r.stopAt > now ? r.stopAt : null })),
    });
    if (!ok) return;
    kit.showView('capture');
    if (over) toast('That day is over, so nothing is scheduled.', 'info', 7000);
    else if (gone.length) toast(`Without ${gone.map((r) => r.stage).join(', ')}: what you chose there is over.`, 'info', 9000);
    else if (missing.length) toast(`${missing.length === list.length ? 'The links are' : `${missing.map((r) => r.stage).join(', ')}: the link is`} still missing. Paste ${missing.length > 1 ? 'them' : 'it'}, or press Find Streams in the Timetable.`, 'info', 9000);
  }

  async function load() {
    await savePicks();
    f = await api('GET', `/api/festival?id=${encodeURIComponent(id)}`);
    if (!saving) picks = new Set(f.picks); // something may have been clicked meanwhile
    const first = !days.length;
    read();
    if (first) { const next = days.findIndex((d) => d.stages.some((s) => s.sets.at(-1).end > Date.now())); day = Math.max(0, next); }
  }

  // A page of the add-on's own can show sets too: a click on one is the same as in the Timetable.
  document.addEventListener('click', (e) => {
    const key = f && e.target.closest(`[data-addon="${id}"] [data-set]`)?.dataset.set;
    if (!key) return;
    choose([key], !picks.has(key));
    for (const b of $$(`[data-addon="${id}"] [data-set]`)) b.setAttribute('aria-pressed', String(picks.has(b.dataset.set)));
  });

  return {
    async show() { try { await load(); render(); } catch (err) { toast(err.message, 'error'); } },
    /** What the add-on's own page gets as kit.festival. */
    kit: {
      /** Reads it again: { name, timeZone, days }. */
      async read() { await load(); return { name: f.name, timeZone: zone(), days }; },
      clock: clockThere,
      /** A set as a bead you can click, as HTML. `note` is what's under the name instead of its time. */
      bead(d, stage, set, note = '') {
        const key = setKey(d, stage, set);
        const when = `${clockThere(set.start)} to ${clockThere(set.end)}`;
        return `<button type="button" class="set-bead" data-set="${esc(key)}" aria-pressed="${picks.has(key)}" style="--b:${color(stage.name)}" title="${esc(`${set.name}, ${stage.name}, ${d.label}, ${when}`)}"><b>${esc(set.name)}</b><span>${esc(note || when)}</span></button>`;
      },
      /** Opens the Timetable at a day ("2027-07-02"). */
      open(date) { const i = days.findIndex((d) => d.date === date); if (i >= 0) day = i; kit.showView(view); },
    },
    /** The set times of a recording, for Paste Set Times in Cut Sets. */
    async timesFor(name, start, duration) {
      const now = await api('GET', `/api/festival?id=${encodeURIComponent(id)}`);
      const text = timesFor(name, { days: parseTimetable(now.timetable, now.timeZone).days, zone: now.timeZone, startedAt: start.startedAt, duration });
      return text && { text, zone: now.timeZone };
    },
  };
}
