// Past sets in the page: what's in the list, what's yours, and All Sets, where you choose several to download. Every festival's page
// looks different, but this part works the same in each. Copied into the add-ons by sync.mjs. Change it in addons/shared.
import { $, $$, api, esc, setRows, toast } from '/js/ui.js';
import { fileSafe } from '/js/time.js';

export const views = (n) => (!n ? '' : `${n >= 999500 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : n} views`);
/** "34 min", "1 h 15 min". Never 0:34: that looks like 34 seconds. */
export const long = (s) => { const all = Math.round(s / 60), h = Math.floor(all / 60), m = all % 60; return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' '); };

/** `named(edition, year)` is the event in a file's name. `changed` is called when something is downloaded, or on its way. */
export function pastSets(kit, { id, root, named, peek = '', find: words = 'Find a DJ', changed }) {
  const S = kit.getState();
  const base = `/api/addons/${id}`;
  let data = null;
  let at = null; // { edition, year } that All Sets shows
  let day = '', stage = '', sort = 'views', find = '';
  const chosen = new Map(); // video id → set
  const got = new Set(); // files a job just finished: S.files hears of them a moment later

  const get = (edition, year) => data?.sets[edition]?.[year] || [];
  const nameOf = (s, edition, year) => {
    const twins = get(edition, year).filter((x) => x.artist === s.artist);
    const more = twins.length > 1 ? [s.weekend && `Weekend ${s.weekend}`, s.stage].filter(Boolean).join(' ') || (twins.indexOf(s) ? String(twins.indexOf(s) + 1) : '') : '';
    return fileSafe(`${s.artist} - ${named(edition, year)}${more ? ` ${more}` : ''}`).slice(0, 150);
  };
  /** '', 'yours', 'waiting', or how far it is in percent. */
  function stateOf(s, edition, year) {
    const file = `${nameOf(s, edition, year)}.mp4`.toLowerCase();
    const job = [...S.jobs.values()].reverse().find((j) => j.type === 'download' && j.file?.toLowerCase() === file && ['queued', 'running'].includes(j.status));
    if (job) return job.status === 'queued' ? 'waiting' : Math.floor((job.progress || 0) * 100);
    return got.has(file) || S.files.some((f) => f.name.toLowerCase() === file) ? 'yours' : '';
  }
  const link = (s) => `https://www.youtube.com/watch?v=${s.id}`;
  async function download(list, edition, year) {
    const answer = await kit.download(list.map((s) => ({ url: link(s), name: nameOf(s, edition, year), title: s.artist, seconds: s.seconds })));
    changed();
    return answer;
  }
  const picture = (video, big = false) => `${base}/picture?id=${video}${big ? '&big' : ''}`;
  /** Where and when, as far as it's known. */
  const about = (s, short = false) => [s.stage, short ? '' : s.day, s.weekend ? `Weekend ${s.weekend}` : '', views(s.views)].filter(Boolean);

  root.insertAdjacentHTML('beforeend', `<div class="ps" hidden><div class="ps-peek" aria-hidden="true">${peek}</div>
    <div class="ps-panel" role="dialog" aria-label="All Sets">
      <div class="ps-top"><button type="button" class="ps-back" aria-label="Back" title="Back">←</button><h2>All Sets<small></small></h2>
        <span class="ps-days" role="radiogroup" aria-label="Day"></span>
        <select class="ps-stage" aria-label="Stage"></select>
        <select class="ps-sort" aria-label="Order"><option value="views">Most Watched</option><option value="name">A to Z</option><option value="long">Longest</option></select>
        <span class="ps-gap"></span><button type="button" class="ps-look">Look for New Sets</button><input type="search" class="ps-find" placeholder="${words}" aria-label="${words}"></div>
      <div class="ps-scroll" tabindex="-1"><ul class="ps-grid"></ul><p class="ps-none" hidden>Nobody by that name.</p></div>
      <div class="ps-foot"><b></b><span></span><i class="ps-gap"></i><button type="button" class="ps-clear">Clear</button><button type="button" class="ps-get">Download Selected</button></div>
    </div></div>`);
  const box = root.lastElementChild;
  const el = (sel) => $(sel, box);

  function shown() {
    const list = get(at.edition, at.year);
    const words = find.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const is = (s) => s.artist.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replaceAll('ø', 'o');
    return list.filter((s) => (!day || s.day === day || (day.startsWith('w') && s.weekend === Number(day.slice(1)))) && (!stage || s.stage === stage) && (!words || is(s).includes(words)))
      .sort(sort === 'name' ? (a, b) => a.artist.localeCompare(b.artist) : sort === 'long' ? (a, b) => b.seconds - a.seconds : (a, b) => (b.views || 0) - (a.views || 0));
  }

  function render() {
    if (box.hidden || !at) return;
    const all = get(at.edition, at.year);
    const list = shown();
    const e = data.editions.find((x) => x.id === at.edition);
    el('h2 small').textContent = `${e.name} ${at.year} · ${all.length}`;
    const names = (key) => [...new Set(all.map((s) => s[key]).filter(Boolean))];
    const week = ['Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday'].filter((d) => names('day').includes(d));
    const weekends = names('weekend').sort();
    const parts = [...(week.length > 1 ? week.map((d) => [d, weekends.length > 1 ? d.slice(0, 3) : d]) : []), ...(weekends.length > 1 ? weekends.map((w) => [`w${w}`, `Weekend ${w}`]) : [])];
    setRows(el('.ps-days'), parts.length ? [['', 'All'], ...parts].map(([v, n]) => `<button type="button" role="radio" data-day="${v}" aria-checked="${day === v}">${n}</button>`) : []);
    const stages = names('stage').sort();
    el('.ps-stage').hidden = stages.length < 2;
    const options = ['<option value="">Every Stage</option>', ...stages.map((s) => `<option${s === stage ? ' selected' : ''}>${esc(s)}</option>`)].join('');
    if (el('.ps-stage').dataset.now !== options) { el('.ps-stage').innerHTML = options; el('.ps-stage').dataset.now = options; }
    setRows(el('.ps-grid'), list.map((s) => `<li><button type="button" class="ps-card" data-set="${s.id}"><span class="ps-pic"><img src="${picture(s.id)}" alt="" loading="lazy" draggable="false"><i class="ps-tick"></i><u>Yours</u><em>${long(s.seconds)}</em><span class="ps-far"><b></b><i></i></span></span><b>${esc(s.artist)}</b><span class="ps-about">${esc(about(s).join(' · ')) || '&nbsp;'}</span></button></li>`));
    // What changes while it downloads is changed in place: a card that's replaced under the mouse loses the click.
    list.forEach((s, i) => {
      const b = el('.ps-grid').children[i].firstElementChild;
      const state = stateOf(s, at.edition, at.year);
      if (state !== '') chosen.delete(s.id);
      b.setAttribute('aria-pressed', chosen.has(s.id));
      b.dataset.state = typeof state === 'number' ? 'running' : state;
      $('.ps-far b', b).textContent = state === 'waiting' ? 'Waiting' : typeof state === 'number' ? `${state}%` : '';
      $('.ps-far i', b).style.width = `${typeof state === 'number' ? state : 0}%`;
    });
    el('.ps-none').hidden = list.length > 0;
    el('.ps-none').textContent = all.length ? 'Nothing found.' : 'No sets yet.';
    const picked = [...chosen.values()];
    el('.ps-foot').hidden = !picked.length;
    el('.ps-foot b').textContent = `${picked.length} set${picked.length === 1 ? '' : 's'} chosen`;
    el('.ps-foot span').textContent = long(picked.reduce((n, s) => n + s.seconds, 0));
  }

  let before = null;
  function open(edition, year) {
    if (!at || at.edition !== edition || at.year !== year) { chosen.clear(); day = stage = find = ''; el('.ps-find').value = ''; }
    at = { edition, year };
    before = document.activeElement;
    box.hidden = false;
    root.classList.add('has-ps');
    render();
    el('.ps-scroll').scrollTo(0, 0);
    el('.ps-back').focus({ preventScroll: true });
  }
  function close() {
    if (box.hidden) return;
    box.hidden = true;
    root.classList.remove('has-ps');
    if (before?.isConnected) before.focus({ preventScroll: true });
  }

  box.addEventListener('click', async (e) => {
    const card = e.target.closest('[data-set]');
    if (card) {
      const s = get(at.edition, at.year).find((x) => x.id === card.dataset.set);
      const state = stateOf(s, at.edition, at.year);
      if (state === 'yours') return toast(`${s.artist} is in your Recordings Folder already.`, 'info', 4000);
      if (state !== '') return;
      if (chosen.has(s.id)) chosen.delete(s.id); else chosen.set(s.id, s);
      return render();
    }
    const d = e.target.closest('[data-day]');
    if (d) { day = d.dataset.day; el('.ps-scroll').scrollTo(0, 0); return render(); }
    if (e.target.closest('.ps-back')) return close();
    if (e.target.closest('.ps-clear')) { chosen.clear(); return render(); }
    if (e.target.closest('.ps-get')) {
      const button = el('.ps-get');
      if (button.disabled) return;
      button.disabled = true;
      button.textContent = 'Looking Up Sizes…';
      try { if (await download([...chosen.values()], at.edition, at.year)) chosen.clear(); } finally { button.disabled = false; button.textContent = 'Download Selected'; }
      return render();
    }
    if (e.target.closest('.ps-look')) look();
  });
  async function look() {
    const button = el('.ps-look');
    const { edition, year } = at;
    button.disabled = true;
    button.textContent = 'Looking…';
    try {
      const answer = await api('POST', `${base}/look`, { edition, year });
      data.sets[edition][year] = answer.sets;
      toast(answer.found ? `${answer.found} new set${answer.found === 1 ? '' : 's'} found.` : 'Nothing new on YouTube.', answer.found ? 'ok' : 'info', 5000);
      changed();
    } catch (err) { toast(err.message, 'error', 9000); }
    button.disabled = false;
    button.textContent = 'Look for New Sets';
    render();
  }
  box.addEventListener('input', (e) => { if (e.target.matches('.ps-find')) { find = e.target.value; render(); el('.ps-scroll').scrollTo(0, 0); } });
  box.addEventListener('change', (e) => {
    if (e.target.matches('.ps-stage')) stage = e.target.value;
    if (e.target.matches('.ps-sort')) sort = e.target.value;
    render();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !box.hidden && box.getClientRects().length && !document.querySelector('dialog[open]')) close(); });
  // No picture, no internet: the card's own color is there instead.
  root.addEventListener('error', (e) => { if (e.target.matches?.('img')) e.target.classList.add('gone'); }, true);

  return {
    async load() { data ??= await api('GET', `${base}/past`); return data; },
    get, nameOf, stateOf, download, picture, about, open, close, render,
    isOpen: () => !box.hidden,
    /** Call this with every job: returns if it was one of ours to show. */
    job(job) {
      if (job.type !== 'download') return false;
      if (job.status === 'done' && job.file) got.add(job.file.toLowerCase());
      render();
      return true;
    },
    /** Files changed: what was deleted isn't yours any longer. */
    files() { got.clear(); render(); },
  };
}

/** Pictures over the page, as large as they fit. `shots`: [{ src, label, text }]. With more than one you can leaf through them, and `moved(i)` lets the page go along. */
export function showBig(root, shots, at = 0, moved = () => {}) {
  const box = document.createElement('div');
  box.className = 'ps-big';
  box.tabIndex = -1;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const many = shots.length > 1;
  box.innerHTML = `<div class="ps-shot" tabindex="-1"><img alt="" draggable="false"></div>${many ? '<button type="button" class="ps-turn" data-turn="-1" aria-label="Previous" title="Previous">‹</button><button type="button" class="ps-turn" data-turn="1" aria-label="Next" title="Next">›</button>' : ''}<p class="ps-said" aria-live="polite"></p><button type="button" class="ps-close" aria-label="Close" title="Close">×</button>`;
  const frame = $('.ps-shot', box);
  /** The picture as it's drawn in its box, which can be wider or higher. */
  const drawn = () => {
    const img = $('img', box), r = img.getBoundingClientRect(), k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight) || 0;
    const w = img.naturalWidth * k, h = img.naturalHeight * k;
    return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
  };
  /** Closer, for the small names: at the place that was clicked, and it moves along with the mouse. */
  const zoom = (e) => {
    const img = $('img', box);
    if (!e || box.classList.contains('near')) { box.classList.remove('near'); img.style.width = img.style.height = ''; return; }
    const d = drawn(), k = Math.max(2, img.naturalWidth / d.w);
    img.style.width = `${d.w * k}px`;
    img.style.height = `${d.h * k}px`;
    box.classList.add('near');
    look(e);
  };
  const look = (e) => {
    const r = frame.getBoundingClientRect(), part = (at, size) => Math.min(1, Math.max(0, (at / size - 0.1) / 0.8));
    frame.scrollTo(part(e.clientX - r.left, r.width) * (frame.scrollWidth - frame.clientWidth), part(e.clientY - r.top, r.height) * (frame.scrollHeight - frame.clientHeight));
  };
  const put = () => {
    zoom();
    const { src, label, text } = shots[at];
    const img = $('img', box);
    img.src = src;
    img.alt = label;
    box.setAttribute('aria-label', label);
    $('.ps-said', box).textContent = many ? `${text || ''}${text ? ' · ' : ''}${at + 1} / ${shots.length}` : text || '';
  };
  const turn = (step) => {
    if (!many) return;
    at = (at + step + shots.length) % shots.length;
    put();
    flipOver($('.ps-shot', box), step);
    moved(at);
  };
  const before = document.activeElement;
  const gone = () => { box.remove(); document.removeEventListener('keydown', key, true); if (before?.isConnected) before.focus({ preventScroll: true }); };
  const key = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === 'Escape') { e.preventDefault(); gone(); } else if (step) { e.preventDefault(); e.stopPropagation(); turn(step); } else if (e.key === 'Tab') {
      e.preventDefault();
      const all = $$('button', box), i = all.indexOf(document.activeElement);
      all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
    }
  };
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-turn]'); if (b) return turn(Number(b.dataset.turn));
    if (e.target.closest('.ps-close')) return gone();
    const d = drawn(), on = e.clientX >= d.x && e.clientX <= d.x + d.w && e.clientY >= d.y && e.clientY <= d.y + d.h;
    if (box.classList.contains('near') || on) zoom(e); else gone();
  });
  frame.addEventListener('mousemove', (e) => { if (box.classList.contains('near')) look(e); });
  document.addEventListener('keydown', key, true);
  put();
  root.append(box);
  box.focus({ preventScroll: true });
}
/** Turns something over like a card. What's on the other side has to be there already. */
export function flipOver(el, step = 1) {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([{ transform: `rotateY(${90 * step}deg)` }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
}
export { $, $$, esc, setRows };
