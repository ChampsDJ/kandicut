// United We Dance: every Ultra, wherever it is. The places are stops on a line, the years are their flyers.
import { $, esc, pastSets, showBig } from './past.js';
import { toast } from '/js/ui.js';

const ID = 'ultra-miami';
/** "2023 April" is written the way people say it. */
const said = (year) => year.split(' ').reverse().join(' ');
const PEEK = '<svg viewBox="0 0 900 78" aria-hidden="true"><defs><linearGradient id="ultra-peek"><stop stop-color="#2fe6e0"/><stop offset=".5" stop-color="#6a7bff"/><stop offset="1" stop-color="#ff3bd8"/></linearGradient></defs><rect y="37" width="900" height="5" rx="2.500" fill="url(#ultra-peek)"/>' + [90, 270, 630, 810].map((x) => `<circle cx="${x}" cy="39.500" r="8" fill="#07090f" stroke="#fff" stroke-width="5"/>`).join('') + '<circle cx="450" cy="39.500" r="16" fill="#ff3bd8" stroke="#fff" stroke-width="5"/></svg>';

export function start(kit) {
  kit.addTab({
    view: 'ultra-united',
    icon: (bead) => `${bead(16, 16, 27)}<path d="M10.5 13v4.6a5.5 5.5 0 0011 0V13" stroke="var(--in)" stroke-width="4"/>`,
    label: 'United We Dance',
    full: true,
    html: `<div class="ultra"><div class="ultra-page">
      <header><h2>United We Dance</h2><div class="ultra-next"><b></b><span><strong></strong><small></small></span></div></header>
      <div class="ultra-line" role="radiogroup" aria-label="Place"></div>
      <div class="ultra-line ultra-past" role="radiogroup" aria-label="Places from before"></div>
      <div class="ultra-years" role="radiogroup" aria-label="Year"></div>
      <div class="ultra-low"><button type="button" class="ultra-flyer" aria-label="Show the flyer larger"><img alt="" draggable="false"><span></span></button>
        <div class="ultra-year"><div class="ultra-head"><div><h3></h3><p></p></div><button type="button" class="ultra-all"></button></div><div class="ultra-sets"><ul class="ps-six"></ul><p class="ultra-none"></p></div></div></div>
    </div></div>`,
  });
  const root = $('.ultra', $('#view-ultra-united'));
  const el = (sel) => $(sel, root);
  const named = (e, y) => `Ultra ${data.editions.find((x) => x.id === e).name} ${said(y)}`;
  const past = pastSets(kit, { id: ID, root, named, peek: PEEK, changed: () => cards() });
  let data = null, edition = 'miami', year = '';

  const now = () => data.editions.find((e) => e.id === edition);
  const yearNow = () => now().years.find((y) => y.year === year);
  const newest = (e) => (e.years.filter((y) => !y.coming && past.get(e.id, y.year).length).at(-1) || e.years.filter((y) => !y.coming).at(-1) || e.years.at(-1)).year;

  const stop = (e) => `<button type="button" role="radio" data-place="${e.id}"><i></i><span>${esc(e.name)}</span></button>`;
  const choose = (box, key, value) => { let any = false; for (const b of box.children) { const on = b.dataset[key] === value; any ||= on; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; } if (!any && box.firstElementChild) box.firstElementChild.tabIndex = 0; };

  function countdown() {
    const y = data.editions[0].years.find((x) => x.coming);
    const days = y ? Math.ceil((Date.parse(`${/[A-Z][a-z]+ \d+/.exec(y.when)[0]}, ${y.year}`) - Date.now()) / 86400000) : 0;
    el('.ultra-next').hidden = days < 1;
    $('b', el('.ultra-next')).textContent = days;
    $('strong', el('.ultra-next')).textContent = `day${days === 1 ? '' : 's'} to Miami`;
    $('small', el('.ultra-next')).textContent = y ? `${y.when}, ${y.year}` : '';
  }
  function cards() {
    if (!data) return;
    past.few(el('.ps-six'), edition, year);
    const y = yearNow(), n = past.get(edition, year).length;
    el('.ultra-none').textContent = n ? '' : y.coming ? 'Still to come.' : 'No full sets found.';
    el('.ultra-all').disabled = Boolean(y.coming);
    el('.ultra-all').textContent = n > 1 ? `All ${n} Sets` : n || y.coming ? 'All Sets' : 'Look for Sets';
    past.render();
  }
  function render() {
    const e = now(), y = yearNow();
    for (const line of root.querySelectorAll('.ultra-line')) choose(line, 'place', edition);
    if (el('.ultra-years').dataset.of !== edition) {
      el('.ultra-years').dataset.of = edition;
      el('.ultra-years').innerHTML = e.years.map((x) => `<button type="button" role="radio" data-year="${esc(x.year)}" title="${esc(said(x.year))}"><i>${x.poster ? `<img src="/addons/${ID}/thumbs/${x.poster}" alt="" draggable="false">` : ''}</i><span>${esc(x.year.replace(/ (\w{3})\w*/, ' $1'))}</span></button>`).join('');
    }
    choose(el('.ultra-years'), 'year', year);
    const row = el('.ultra-years'), on = $('[aria-checked="true"]', row); // in a small window the row scrolls
    if (on.offsetLeft - row.offsetLeft < row.scrollLeft || on.offsetLeft - row.offsetLeft + on.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = on.offsetLeft - row.offsetLeft - row.clientWidth / 2;
    el('h3').textContent = named(edition, year);
    el('.ultra-head p').textContent = [y.when, y.place || e.place].filter(Boolean).join(' · ');
    const img = $('img', el('.ultra-flyer'));
    el('.ultra-flyer').disabled = !y.poster;
    img.hidden = !y.poster;
    $('span', el('.ultra-flyer')).textContent = y.poster ? '' : y.title || 'No flyer';
    if (y.poster) {
      img.src = `/addons/${ID}/posters/${y.poster}`;
      img.alt = `The flyer of ${named(edition, year)}`;
      img.className = y.h / y.w > 1.45 ? 'tall' : '';
    }
    cards();
  }
  function go(e, y) {
    if (e === edition && y === year) return;
    edition = e;
    year = y || newest(now());
    render();
  }
  function large() {
    const all = now().years.filter((x) => x.poster);
    showBig(root, all.map((x) => ({ src: `/addons/${ID}/posters/${x.poster}`, label: `The flyer of ${named(edition, x.year)}`, text: named(edition, x.year) })), all.findIndex((x) => x.year === year), (i) => go(edition, all[i].year));
  }

  root.addEventListener('click', (e) => {
    const place = e.target.closest('[data-place]')?.dataset.place;
    if (place) return place === edition ? undefined : go(place);
    const y = e.target.closest('[data-year]')?.dataset.year;
    if (y) return go(edition, y);
    if (e.target.closest('.ultra-all')) return past.open(edition, year);
    if (e.target.closest('.ultra-flyer')) return large();
  });
  root.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    const b = step && e.target.closest('[data-place], [data-year]');
    if (!b) return;
    e.preventDefault();
    const next = step < 0 ? b.previousElementSibling : b.nextElementSibling;
    if (!next) return;
    if (next.dataset.place) go(next.dataset.place); else go(edition, next.dataset.year);
    next.focus({ preventScroll: true });
  });

  return {
    async show() {
      if (data) return cards();
      try { data = await past.load(); } catch (err) { return toast(err.message, 'error'); }
      const [line, before] = root.querySelectorAll('.ultra-line');
      line.innerHTML = data.editions.filter((e) => !e.past).map(stop).join('');
      before.innerHTML = data.editions.filter((e) => e.past).map(stop).join('');
      year = newest(now());
      countdown();
      render();
    },
    used() { past.files(); cards(); },
    job(job) { if (past.job(job)) cards(); },
  };
}
