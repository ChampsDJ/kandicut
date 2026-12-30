// Under the Electric Sky: every EDC there was, wherever it was. The owl's feathers are the years, the beads on the string the places.
import { ICON, drawSky, irisOf, owl } from './owl.js';
import { lookOf } from './looks.js';
import { drawString, pages } from './string.js';
import { $, $$, esc, long, pastSets, setRows, showBig } from './past.js';
import { toast } from '/js/ui.js';

const FULL = { edsea: 'EDSea' };

/** "2026 December" is written the way people say it. */
const said = (year) => year.split(' ').reverse().join(' ');

export function start(kit) {
  kit.addTab({
    view: 'edc-sky',
    icon: (bead) => `<path d="M4.6 4.4C8 7.6 11.5 8.2 16 8.200S24 7.6 27.4 4.400C28.9 9.5 29 14.5 27.9 19 26.4 25.2 22 28.6 16 28.600S5.6 25.2 4.1 19C3 14.5 3.1 9.5 4.6 4.400Z"/>${bead(10.7, 15.6, 8.8)}${bead(21.3, 15.6, 8.8)}<circle cx="10.7" cy="16" r="1.9" fill="var(--in)" stroke="none"/><circle cx="21.3" cy="16" r="1.9" fill="var(--in)" stroke="none"/><path d="M14.3 21.400h3.400L16 24.600z" fill="currentColor" stroke-width="1"/>`,
    label: 'Electric Sky',
    full: true,
    html: `<div class="edc"><div class="edc-page">
      <header class="edc-sky"><div class="edc-art"></div><h2>Under the Electric Sky<small></small></h2></header>
      <div class="edc-string"></div>
      <div class="edc-low"><button type="button" class="edc-poster" aria-label="Show the line-up larger"><img alt="" draggable="false"></button>
        <div class="edc-year"><div class="edc-head"><div><h3></h3><p></p><strong class="edc-days"></strong></div><button type="button" class="edc-all"></button></div><ul class="edc-cards"></ul></div></div>
    </div></div>`,
  });
  const root = $('.edc', $('#view-edc-sky'));
  const el = (sel) => $(sel, root);
  const named = (edition, year) => `${FULL[edition] || `EDC ${data.editions.find((e) => e.id === edition).name}`} ${said(year)}`;
  const past = pastSets(kit, { id: 'edc-las-vegas', root, named, peek: `<svg viewBox="596 190 224 96"><defs>${irisOf('edc-iris-peek', ['#fff3a8', '#ff9d2e', '#ff3d7f'])}</defs>${owl('edc-iris-peek')}</svg>`, changed: () => cards() });
  let data = null;
  let edition = 'las-vegas', year = '';
  let page = 0; // of the string

  const editionNow = () => data.editions.find((e) => e.id === edition);
  const newest = (e) => (e.years.filter((y) => !y.coming && past.get(e.id, y.year).length).at(-1) || e.years.at(-1)).year;

  function sky() {
    const e = editionNow();
    const focused = document.activeElement?.closest?.('.edc-art') ? true : false;
    const l = lookOf(year);
    for (const k of ['top', 'middle', 'glow', 'ground', 'accent']) root.style.setProperty(`--${k}`, l[k]);
    el('.edc-art').innerHTML = drawSky(e.years.map((y) => ({ year: y.year, coming: y.coming, icon: lookOf(y.year).icon })), year, l);
    if (focused) $('[aria-checked="true"]', el('.edc-art'))?.focus({ preventScroll: true });
    const next = e.years.find((y) => y.coming);
    $('small', el('.edc-sky h2')).textContent = next ? `${next.year}: ${next.when}` : '';
  }
  function string() {
    const width = el('.edc-string').clientWidth;
    if (!width) return;
    const byName = new Map(data.editions.map((e) => [e.name, e]));
    const all = pages([...byName.keys()], width - 10);
    page %= all.length;
    const focused = document.activeElement?.closest?.('[data-place]')?.dataset.place;
    const places = all[page].map((n) => byName.get(n));
    el('.edc-string').innerHTML = drawString(all.length > 1 ? [...places, { id: 'more', name: 'More' }] : places, edition, width);
    if (focused) $(`[data-place="${focused}"]`, root)?.focus({ preventScroll: true });
  }
  function cards() {
    if (!data) return;
    const list = past.get(edition, year).slice(0, 6);
    setRows(el('.edc-cards'), list.map((s) => `<li><button type="button" class="edc-card" data-card="${s.id}"><span class="edc-pic"><img src="${past.picture(s.id)}" alt="" draggable="false"><u></u><em>${long(s.seconds)}</em><i><i></i></i></span><b>${esc(s.artist)}</b><span class="edc-about">${esc(past.about(s).join(' · ')) || '&nbsp;'}</span></button></li>`));
    list.forEach((s, i) => {
      const b = el('.edc-cards').children[i].firstElementChild;
      const state = past.stateOf(s, edition, year);
      b.dataset.state = typeof state === 'number' ? 'running' : state;
      b.title = state === '' ? `Download ${s.artist}` : '';
      $('u', b).textContent = state === '' ? 'Download' : state === 'yours' ? 'Yours' : state === 'waiting' ? 'Waiting' : `${state}%`;
      $('i i', b).style.width = `${typeof state === 'number' ? state : 0}%`;
    });
    el('.edc-cards').dataset.many = list.length;
    past.render();
  }
  function render() {
    const e = editionNow();
    const y = e.years.find((x) => x.year === year);
    const l = lookOf(year);
    sky();
    // Only Las Vegas has the stage's name. The others bring a smaller one, and not always the same.
    el('h3').innerHTML = edition === 'las-vegas' && l.name ? l.name : `<b>${esc(e.name)}</b> ${esc(said(year))}`;
    el('.edc-head p').textContent = [edition === 'las-vegas' && l.name ? `${e.name} ${year}` : '', edition === 'las-vegas' || y.home ? '' : y.place || e.place, y.when].filter(Boolean).join(' · ');
    const from = y.coming && Date.parse(`${/[A-Z][a-z]+ \d+/.exec(y.when)?.[0]}, ${Number.parseInt(year, 10)}`);
    const days = from ? Math.ceil((from - Date.now()) / 86400000) : 0;
    el('.edc-days').textContent = days > 1 ? `${days} days to go` : '';
        const n = past.get(edition, year).length;
    el('.edc-low').classList.toggle('bare', !n);
    el('.edc-all').hidden = Boolean(y.coming);
    el('.edc-all').textContent = n ? `All ${n} Sets` : 'Look for Sets';
    if (n === 1) el('.edc-all').textContent = 'All Sets';
    el('.edc-poster').hidden = !y.poster;
    const img = $('img', el('.edc-poster'));
    if (y.poster) { img.src = `/addons/edc-las-vegas/posters/${y.poster}`; img.width = y.w; img.height = y.h; img.alt = `The line-up of ${named(edition, year)}`; }
    cards();
  }
  function go(e, y) {
    const other = e !== edition;
    edition = e;
    year = y || newest(editionNow());
    if (other) string();
    render();
  }

  root.addEventListener('click', (ev) => {
    const y = ev.target.closest('[data-year]')?.dataset.year;
    if (y) return go(edition, y);
    const place = ev.target.closest('[data-place]')?.dataset.place;
    if (place === 'more') { page += 1; return string(); }
    if (place) return go(place);
    if (ev.target.closest('.edc-all')) return past.open(edition, year);
    if (ev.target.closest('.edc-poster')) return showBig(root, $('img', el('.edc-poster')).src, `the line-up of ${named(edition, year)}`);
    const id = ev.target.closest('[data-card]')?.dataset.card;
    const s = id && past.get(edition, year).find((x) => x.id === id);
    if (s && past.stateOf(s, edition, year) === '') past.download([s], edition, year);
    else if (s && past.stateOf(s, edition, year) === 'yours') kit.showView('files');
  });
  root.addEventListener('keydown', (ev) => {
    const at = ev.target.closest('[data-year], [data-place]');
    if (!at) return;
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); at.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    const step = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (!step) return;
    ev.preventDefault();
    if (at.dataset.year) {
      const years = editionNow().years.map((x) => x.year);
      const next = years[years.indexOf(year) + step];
      if (next) go(edition, next);
    } else (step > 0 ? $$('.place', root)[$$('.place', root).indexOf(at) + 1] : $$('.place', root)[$$('.place', root).indexOf(at) - 1])?.focus();
  });
  new ResizeObserver(() => { if (data) string(); }).observe(el('.edc-string'));

  return {
    async show() {
      if (data) return cards();
      try { data = await past.load(); } catch (err) { return toast(err.message, 'error'); }
      year = newest(editionNow());
      string();
      render();
    },
    used() { past.files(); cards(); },
    job(job) { if (past.job(job)) cards(); },
  };
}
export { ICON };
