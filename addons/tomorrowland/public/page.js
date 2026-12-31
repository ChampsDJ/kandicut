// The People of Tomorrow, a storybook: every Tomorrowland as a chapter. The silk bookmarks are the years, and the books on the shelf the other editions.
import { CORNER, SYMBOL, TOMES, drawBook, drawRibbons, plaque } from './book.js';
import { $, $$, esc, long, pastSets, setRows, showBig } from './past.js';
import { toast } from '/js/ui.js';

const AFTERMOVIE = { 2011: 'M7CdTAiaLes', 2012: 'UWb5Qc-fBvk', 2013: 'cUhPA5qIxDQ', 2014: 'NtDG-Cnj-pw', 2015: 'HuAxVfZasUk', 2016: 'AtdnWYqbMwc', 2017: 'O1L1F0NZBXQ', 2018: 'HkyVTxH2fIM', 2019: 'hvIg3PTJWxs', 2020: 'lKQGIeaWG9c', 2022: '4a-WM6ab8Tk', 2023: 't-3ErVKHgl4', 2025: 'ryIz5jiT6Pc', 2026: 'k5yQBhDnrvM' };

export function start(kit) {
  kit.addTab({
    view: 'tml-book',
    icon: (bead) => `<path d="M16 14.500C12.5 12 8 11.5 3.2 12.300V26.300C8 25.5 12.5 26.1 16 28.6 19.5 26.1 24 25.5 28.8 26.300V12.300C24 11.5 19.5 12 16 14.500zM16 14.500V28.6"/>${bead(16, 6.6, 8.4)}<path d="M7.5 3.600v4M5.5 5.600h4M24.5 3.600v4M22.5 5.600h4" stroke-width="1.7"/>`,
    label: 'People of Tomorrow',
    full: true,
    html: `<div class="tml"><div class="tml-page"><h2>The People of Tomorrow</h2>
      <div class="tml-desk"><div class="tml-ribbons"></div><div class="tml-book"><div class="tml-drawn"></div>
        <div class="tml-text"><section class="tml-left"><p class="tml-kicker"></p><h3></h3><div class="tml-picture"><svg viewBox="-26 -20 52 40" aria-hidden="true"></svg><img alt="" draggable="false"></div><p class="tml-tale"><b></b><span></span></p><div class="tml-acts"></div></section>
          <section class="tml-right"><div class="tml-top"><button type="button" class="tml-poster" aria-label="Show the line-up larger"><svg viewBox="-20 -24 40 48" aria-hidden="true"></svg><img alt="" draggable="false"></button><div><p class="tml-kicker"></p><h4>The Sets<br>Everybody Reads</h4><i aria-hidden="true">❦</i></div></div><ul class="tml-sets"></ul></section></div></div></div>
      <div class="tml-shelf" role="radiogroup" aria-label="Edition"></div></div></div>`,
  });
  const root = $('.tml', $('#view-tml-book'));
  const el = (sel) => $(sel, root);
  const name = (e) => (e === 'belgium' ? 'Tomorrowland' : e === 'tomorrowworld' ? 'TomorrowWorld' : `Tomorrowland ${data.editions.find((x) => x.id === e).name}`);
  const named = (e, y) => `${name(e)} ${y}`;
  const past = pastSets(kit, { id: 'tomorrowland', root, named, peek: `<svg viewBox="-125 -26 250 78"><g transform="translate(-30 0)">${CORNER}</g><g transform="translate(30 0) scale(-1 1)">${CORNER}</g></svg>`, changed: () => sets() });
  let data = null;
  let edition = 'belgium', year = '';
  let room = 4; // sets that fit on the page

  const editionNow = () => data.editions.find((e) => e.id === edition);
  const newest = (e) => (e.years.filter((y) => !y.coming && past.get(e.id, y.year).length).at(-1) || e.years.at(-1)).year;

  let drawn = '';
  function layOut() {
    const box = el('.tml-book'), single = root.clientWidth < 1240;
    root.classList.toggle('single', single);
    const w = box.clientWidth;
    if (!w || !data) return;
    const h = Math.max(single ? 1240 : 620, Math.floor(el('.tml-desk').clientHeight));
    box.style.height = `${h}px`;
    room = single ? 4 : Math.max(2, Math.min(6, Math.floor((h - 176 - (h < 700 ? 150 : 246)) / 73)));
    root.classList.toggle('low', !single && h < 700);
    const key = `${w} ${h} ${single}`;
    if (key !== drawn) { el('.tml-drawn').innerHTML = drawBook(w, h, single); drawn = key; }
    ribbons(h);
    if (el('h3').textContent) fitTitle();
    sets();
  }
  function ribbons(h = el('.tml-book').clientHeight) {
    const focused = el('.tml-ribbons').contains(document.activeElement);
    el('.tml-ribbons').innerHTML = drawRibbons(edition, editionNow().years.map((y) => y.year), year, Math.min(h, 760) - 56);
    if (focused) $('[aria-checked="true"]', el('.tml-ribbons'))?.focus({ preventScroll: true });
  }
  function shelf() {
    setRows(el('.tml-shelf'), data.editions.map((e) => { const [color, icon] = TOMES[e.id]; return `<button type="button" role="radio" class="tome" data-edition="${e.id}" aria-checked="${e.id === edition}" style="--c:${color}"><svg viewBox="-15 -15 30 30" width="25" height="25" fill="#f3d98b" stroke="#f3d98b" stroke-width="0" aria-hidden="true">${SYMBOL[icon]}</svg><span>${esc(e.name)}</span></button>`; }));
  }
  function sets() {
    if (!data) return;
    const list = past.get(edition, year).slice(0, room);
    setRows(el('.tml-sets'), list.map((s) => `<li><span class="tml-still"><img src="${past.picture(s.id)}" alt="" draggable="false"><em>${long(s.seconds)}</em></span><span class="tml-who"><b>${esc(s.artist)}</b><small>${esc(past.about(s, true).join(' · '))}</small></span><button type="button" class="tml-label" data-get="${s.id}"></button></li>`));
    list.forEach((s, i) => {
      const b = $('button', el('.tml-sets').children[i]);
      const state = past.stateOf(s, edition, year);
      const words = state === '' ? 'Get Set' : state === 'yours' ? 'In Your Book' : state === 'waiting' ? 'Waiting' : `${state}%`;
      if (b.dataset.words === words) return;
      b.dataset.words = words;
      b.setAttribute('aria-label', `${words}: ${s.artist}`);
      b.innerHTML = plaque(122, 36, words, state === '' ? 'red' : state === 'yours' ? 'green' : 'paper', state === '' ? 14 : 13);
    });
    past.render();
  }
  function render() {
    const e = editionNow();
    const y = e.years.find((x) => x.year === year);
    const n = past.get(edition, year).length;
    const [left, right] = $$('.tml-kicker', root);
    left.textContent = `The Story of ${year}`;
    right.textContent = `Chapters of ${year}`;
    el('h4').innerHTML = y.coming ? 'Still to Be<br>Written' : n ? 'The Sets<br>Everybody Reads' : 'No Sets<br>Found Yet';
    el('h3').textContent = y.title || (edition === 'tomorrowworld' ? 'TomorrowWorld' : `Tomorrowland ${e.name}`);
    fitTitle();
    for (const s of $$('.tml-picture > svg, .tml-poster > svg', root)) s.innerHTML = SYMBOL[TOMES[edition][1]];
    const movie = edition === 'belgium' ? AFTERMOVIE[year] : '';
    const still = movie || past.get(edition, year)[0]?.id;
    const picture = $('img', el('.tml-picture'));
    picture.hidden = !still;
    if (still && picture.dataset.id !== still) { picture.classList.remove('gone'); picture.dataset.id = still; picture.src = past.picture(still, true); }
    const tale = `${y.when}${y.home ? '' : `, ${edition === 'unity' ? 'at' : 'in'} ${y.place || e.place}`}. ${n ? `${n === 1 ? 'One' : n} of its sets ${n === 1 ? 'is' : 'are'} on YouTube.` : ''}`;
    $('b', el('.tml-tale')).textContent = tale[0];
    $('span', el('.tml-tale')).textContent = tale.slice(1);
    setRows(el('.tml-acts'), [movie && `<a class="tml-label" href="https://www.youtube.com/watch?v=${movie}" target="_blank" rel="noopener" aria-label="Watch the Aftermovie">${plaque(250, 50, 'Watch the Aftermovie', 'red')}</a>`, !y.coming && `<button type="button" class="tml-label" data-all aria-label="Turn the Page: All Sets" title="All Sets">${plaque(190, 50, n ? 'Turn the Page' : 'Look for Sets', 'paper')}</button>`].filter(Boolean));
    el('.tml-poster').disabled = !y.poster;
    const img = $('img', el('.tml-poster'));
    img.hidden = !y.poster;
    if (y.poster) { img.src = `/addons/tomorrowland/posters/${y.poster}`; img.alt = `The line-up of ${named(edition, year)}`; }
    shelf();
    sets();
  }
  /** One line for every title, so what's under it stays where it is. */
  function fitTitle() {
    const h = el('h3');
    h.style.fontSize = '';
    for (let size = Number.parseInt(getComputedStyle(h).fontSize, 10); h.scrollWidth > h.clientWidth && size > 16; size -= 1) h.style.fontSize = `${size}px`;
  }
  function large() {
    const all = editionNow().years.filter((y) => y.poster), here = edition;
    showBig(root, all.map((y) => ({ src: `/addons/tomorrowland/posters/${y.poster}`, label: `The line-up of ${named(edition, y.year)}`, text: named(edition, y.year) })), all.findIndex((y) => y.year === year), (i) => go(here, all[i].year));
  }
  function go(e, y) {
    edition = e;
    year = y || newest(editionNow());
    ribbons();
    render();
  }

  root.addEventListener('click', (ev) => {
    const y = ev.target.closest('[data-year]')?.dataset.year;
    if (y) return go(edition, y);
    const e = ev.target.closest('[data-edition]')?.dataset.edition;
    if (e) return go(e);
    if (ev.target.closest('[data-all]')) return past.open(edition, year);
    if (ev.target.closest('.tml-poster')) return large();
    const id = ev.target.closest('[data-get]')?.dataset.get;
    const s = id && past.get(edition, year).find((x) => x.id === id);
    if (s && past.stateOf(s, edition, year) === '') past.download([s], edition, year);
    else if (s && past.stateOf(s, edition, year) === 'yours') kit.showView('files');
  });
  root.addEventListener('keydown', (ev) => {
    const at = ev.target.closest('.ribbon');
    if (!at) return;
    const years = editionNow().years.map((x) => x.year);
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[ev.key];
    if (step || ev.key === 'Enter' || ev.key === ' ') ev.preventDefault();
    const next = step ? years[years.indexOf(year) + step] : null;
    if (next) go(edition, next);
  });
  let soon = 0;
  new ResizeObserver(() => { clearTimeout(soon); soon = setTimeout(layOut, drawn ? 120 : 0); }).observe(root);

  return {
    async show() {
      if (data) return sets();
      try { data = await past.load(); } catch (err) { return toast(err.message, 'error'); }
      year = newest(editionNow());
      layOut();
      render();
    },
    used() { past.files(); sets(); },
    job(job) { if (past.job(job)) sets(); },
  };
}
