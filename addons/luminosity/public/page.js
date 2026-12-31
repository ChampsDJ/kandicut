// Trance at Heart: Luminosity's years as suns over the beach, with their posters and past sets. And what Twitch still has.
import { $, api, esc, setRows, toast } from '/js/ui.js';
import { formatBytes, formatTime } from '/js/time.js';
import { pastSets, showBig } from './past.js';

const ID = 'luminosity';
const PEEK = '<svg viewBox="0 0 320 78" aria-hidden="true"><defs><linearGradient id="lumi-peek" x2="0" y2="1"><stop stop-color="#fff3c4"/><stop offset="1" stop-color="#ffc65e"/></linearGradient></defs><path d="M88 78a72 72 0 01144 0z" fill="url(#lumi-peek)"/></svg>';

export function start(kit) {
  kit.addTab({
    view: 'lumi-heart',
    icon: (bead) => `<path d="M16 2.800v2.700M7.2 6.300l1.9 1.900M24.8 6.300l-1.9 1.900M3.3 14.800H6M26 14.800h2.7"/>${bead(16, 14.4, 11.4)}<path d="M2.8 23c2.2-2.2 4.4-2.2 6.6 0s4.4 2.2 6.6 0 4.4-2.2 6.6 0 4.4 2.2 6.6 0M7 28.600c1.8-1.5 3.6-1.5 5.4 0s3.6 1.5 5.4 0 3.6-1.5 5.4 0"/>`,
    label: 'Trance at Heart',
    full: true,
    html: `<div class="lumi"><div class="lumi-page">
      <section class="lumi-sky"><i class="lumi-sun"></i><header><h2>Trance at Heart<small></small></h2><div class="lumi-which" role="radiogroup" aria-label="Event"></div></header><div class="lumi-years" role="radiogroup" aria-label="Year"></div></section>
      <section class="lumi-sea"><div class="lumi-left"><button type="button" class="lumi-poster" aria-label="Show the poster larger"><img alt="" draggable="false"><span></span></button><button type="button" class="lumi-turn"></button></div>
        <div class="lumi-year"><h3></h3><p class="lumi-when"></p><div class="lumi-sets"><ul class="ps-six"></ul><p class="lumi-none"></p></div>
          <div class="lumi-more"><button type="button" class="lumi-all"></button><button type="button" class="lumi-follow">Follow One DJ Through the Years</button><button type="button" class="lumi-live">Still on Twitch</button></div></div></section>
      </div>
      <div class="lumi-twitch" hidden><div class="head"><button type="button" class="lumi-back" aria-label="Back" title="Back">←</button><h2>Still on Twitch</h2><span class="gap"></span><button type="button" class="quiet" id="lumi-look">Look Again</button></div>
      <p class="hint" id="lumi-says"></p><ul id="lumi-list" class="preset-list"></ul></div></div>`,
  });
  const S = kit.getState();
  const root = $('.lumi', $('#view-lumi-heart'));
  const el = (sel) => $(sel, root);
  const NAMES = { beach: 'Luminosity Beach Festival', ade: 'Luminosity ADE', gathering: 'Luminosity Trance Gathering' };
  const past = pastSets(kit, { id: ID, root, named: (e, y) => `${NAMES[e]} ${y}`, peek: PEEK, changed: () => cards() });
  let data = null, edition = 'beach', year = '', side = 0;

  const now = () => data.editions.find((e) => e.id === edition);
  const yearNow = () => now().years.find((y) => y.year === year);
  const count = (y) => past.get(edition, y).length;
  const newest = (e) => (e.years.filter((y) => !y.coming && past.get(e.id, y.year).length).at(-1) || e.years.at(-1)).year;
  const posters = (y) => (y.poster ? [y, ...(y.more || [])] : []);

  function cards() {
    if (!data) return;
    past.few(el('.ps-six'), edition, year);
    const y = yearNow(), n = count(year);
    el('.lumi-none').textContent = n ? '' : y.coming ? 'Still to come.' : 'No full sets on YouTube.';
    el('.lumi-all').disabled = Boolean(y.coming);
    el('.lumi-all').textContent = n > 1 ? `All ${n} Sets` : n || y.coming ? 'All Sets' : 'Look for Sets';
    past.render();
  }
  function poster() {
    const all = posters(yearNow()), p = all[side], img = $('img', el('.lumi-poster'));
    el('.lumi-poster').disabled = img.hidden = !p;
    $('span', el('.lumi-poster')).textContent = p ? '' : 'No poster';
    if (p) { img.src = `/addons/${ID}/posters/${p.poster}`; img.alt = `${side ? 'The set times' : 'The poster'} of ${NAMES[edition]} ${year}`; }
    el('.lumi-turn').hidden = all.length < 2;
    el('.lumi-turn').textContent = `Flip ${side + 1} / ${all.length}`;
  }
  function render() {
    const e = now(), y = yearNow();
    const next = e.years.find((x) => x.coming) || data.editions[0].years.find((x) => x.coming);
    $('small', el('.lumi-sky h2')).textContent = next ? `Next one: ${next.when}, ${next.year}` : '';
    for (const b of el('.lumi-which').children) { const on = b.dataset.event === edition; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
    const box = el('.lumi-years');
    if (box.dataset.of !== edition) {
      box.dataset.of = edition;
      const n = e.years.length;
      // They rise and set. With only a few they stay near the middle.
      box.innerHTML = e.years.map((x, i) => `<button type="button" role="radio" data-year="${x.year}" style="--at:${(i - (n - 1) / 2) / Math.max(12, n - 1)};--up:${Math.cos(((i - (n - 1) / 2) / Math.max(12, n - 1)) * Math.PI).toFixed(3)}"><i></i><b>${x.year}</b><span></span></button>`).join('');
    }
    for (const b of box.children) {
      const n = count(b.dataset.year), on = b.dataset.year === year;
      b.setAttribute('aria-checked', on);
      b.tabIndex = on ? 0 : -1;
      $('span', b).textContent = n ? `${n} set${n === 1 ? '' : 's'}` : '';
    }
    const on = $('[aria-checked="true"]', box), at = on.offsetLeft - box.children[0].offsetLeft; // in a small window the row scrolls
    if (at < box.scrollLeft || at + on.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = at - box.clientWidth / 2;
    const place = y.place || e.place, n = count(year), hours = Math.round(past.get(edition, year).reduce((t, s) => t + s.seconds, 0) / 3600);
    el('h3').textContent = `${year}, ${place}`;
    el('.lumi-when').textContent = [y.when, n && `${n} full set${n === 1 ? '' : 's'}, ${hours} hour${hours === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
    poster();
    cards();
  }
  function go(e, y) {
    if (e === edition && y === year) return;
    edition = e;
    year = y || newest(now());
    side = 0;
    render();
  }
  function large() {
    const all = now().years.flatMap((y) => posters(y).map((p, i) => ({ poster: p.poster, year: y.year, i })));
    showBig(root, all.map((p) => ({ src: `/addons/${ID}/posters/${p.poster}`, label: `${NAMES[edition]} ${p.year}`, text: `${NAMES[edition]} ${p.year}` })), all.findIndex((p) => p.year === year && p.i === side), (i) => { go(edition, all[i].year); side = all[i].i; poster(); });
  }

  // What Twitch still has. One click gets it, named after its day.
  let list = [];
  let looked = 0;
  const day = (ms) => new Date(ms).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Europe/Amsterdam' });
  let days = [];
  /** The day of the festival a broadcast belongs to, and the sets that are in it. A bit of a set doesn't count. */
  const inside = (b) => {
    if (!b.at || !b.seconds) return null;
    const end = b.at + b.seconds * 1000;
    for (const day of days) {
      const sets = day.stages.flatMap((s) => s.sets).filter((s) => Math.min(end, s.end) - Math.max(b.at, s.start) >= 600000);
      if (sets.length) return { day, sets };
    }
    return null;
  };
  // Named like the Timetable does it, so Paste Set Times knows the day. Two of one day get their time as well, or one would replace the other.
  const nameOf = (b) => {
    const hit = inside(b);
    const base = hit ? `Luminosity ${hit.day.date.slice(0, 4)} ${hit.day.label}` : `Luminosity ${b.at ? new Date(b.at).toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' }) : b.title}`;
    const more = list.some((x) => x !== b && x.at && b.at && (inside(x)?.day.date ?? day(x.at)) === (hit?.day.date ?? day(b.at)));
    const time = more ? ` ${new Date(b.at).toLocaleTimeString('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }).replace(':', '.')}` : '';
    return `${base.slice(0, 100)}${time}`;
  };
  function broadcasts() {
    setRows($('#lumi-list'), list.map((b, i) => `<li><b>${esc(b.at ? day(b.at) : 'Broadcast')}</b><span class="hint" title="${esc(inside(b)?.sets.map((s) => s.name).join(', ') || b.title)}">${esc(inside(b)?.sets.map((s) => s.name).join(', ') || b.title)}</span><span class="hint lumi-long">${b.seconds ? esc(formatTime(b.seconds)) : ''}</span><button type="button" class="small accent" data-lumi="${i}">Download</button></li>`));
  }
  async function look() {
    $('#lumi-look').disabled = true;
    $('#lumi-says').textContent = 'Asking Twitch…';
    try {
      ({ days } = await kit.festival.read());
      ({ broadcasts: list } = await api('GET', '/api/addons/luminosity/broadcasts'));
      looked = Date.now();
      $('#lumi-says').textContent = list.length ? 'Twitch deletes these after a while, so get what you want soon.' : 'Twitch has none now. It deletes broadcasts after a while: record the next ones live, or look here in the days after.';
    } catch (err) { $('#lumi-says').textContent = err.message; }
    $('#lumi-look').disabled = false;
    broadcasts();
  }
  function twitch(open) {
    el('.lumi-twitch').hidden = !open;
    root.classList.toggle('has-ps', open);
    if (open && Date.now() - looked > 5 * 60000) look();
    el(open ? '.lumi-back' : '.lumi-live').focus({ preventScroll: true });
  }
  $('#lumi-look').addEventListener('click', look);
  $('#lumi-list').addEventListener('click', async (e) => {
    const b = list[e.target.closest('[data-lumi]')?.dataset.lumi];
    if (!b) return;
    e.target.disabled = true;
    try {
      await api('POST', '/api/capture/start', { event: nameOf(b), channelUrl: b.url, tool: 'yt-dlp', quality: S.config.videoQuality });
      toast(`Downloading ${nameOf(b)}. The Jobs bar shows how far it is.${S.space.recordings ? ` ${formatBytes(S.space.recordings)} are free.` : ''}`, 'ok', 8000);
    } catch (err) { toast(err.message, 'error', 9000); }
    e.target.disabled = false;
  });

  root.addEventListener('click', (e) => {
    const event = e.target.closest('[data-event]')?.dataset.event;
    if (event) return event === edition ? undefined : go(event);
    const y = e.target.closest('[data-year]')?.dataset.year;
    if (y) return go(edition, y);
    if (e.target.closest('.lumi-all')) return past.open(edition, year);
    if (e.target.closest('.lumi-follow')) return past.open();
    if (e.target.closest('.lumi-live')) return twitch(true);
    if (e.target.closest('.lumi-back')) return twitch(false);
    if (e.target.closest('.lumi-turn')) { side = (side + 1) % posters(yearNow()).length; return poster(); }
    if (e.target.closest('.lumi-poster')) return large();
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el('.lumi-twitch').hidden) { e.preventDefault(); return twitch(false); }
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    const b = step && e.target.closest('[data-event], [data-year]');
    if (!b) return;
    e.preventDefault();
    const next = step < 0 ? b.previousElementSibling : b.nextElementSibling;
    if (!next) return;
    if (next.dataset.event) go(next.dataset.event); else go(edition, next.dataset.year);
    next.focus({ preventScroll: true });
  });

  return {
    async show() {
      if (data) return cards();
      try { data = await past.load(); } catch (err) { return toast(err.message, 'error'); }
      el('.lumi-which').innerHTML = data.editions.map((e) => `<button type="button" role="radio" data-event="${e.id}">${esc(e.name)}</button>`).join('');
      year = newest(now());
      render();
    },
    used() { past.files(); cards(); },
    job(job) { if (past.job(job)) cards(); },
  };
}
