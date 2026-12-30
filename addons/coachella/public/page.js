// Returning to the Desert: every Coachella on the big wheel. The chosen year turns to the panel, with its poster and its sets.
import { CX, CY, H, R, W, drawWheel, peek, turnTo } from './wheel.js';
import { $, esc, long, pastSets, setRows, showBig, views } from './past.js';
import { toast } from '/js/ui.js';

const ID = 'coachella';

export function start(kit) {
  kit.addTab({
    view: 'coachella-desert',
    icon: () => `<g stroke="none"><path d="M5.6 6.6L6.0 5.8L7.0 5.1L8.6 4.5L10.8 4.0L13.3 3.7L16.0 3.6L18.7 3.7L21.2 4.0L23.4 4.5L25.0 5.1L26.0 5.8L26.4 6.6L26.4 12.1L26.0 11.2L25.0 10.5L23.4 9.7L21.2 9.1L18.7 8.6L16.0 8.2L13.3 8.0L10.8 8.0L8.6 8.1L7.0 8.3L6.0 8.7L5.6 9.1z" style="fill:color-mix(in srgb,var(--k) 62%,#fff)"/><path d="M5.6 10.8L6.0 10.4L7.0 10.0L8.6 9.8L10.8 9.7L13.3 9.7L16.0 9.9L18.7 10.3L21.2 10.8L23.4 11.4L25.0 12.2L26.0 12.9L26.4 13.8L26.4 18.0L26.0 17.5L25.0 16.9L23.4 16.4L21.2 15.9L18.7 15.4L16.0 15.1L13.3 14.9L10.8 14.7L8.6 14.7L7.0 14.8L6.0 14.9L5.6 15.1z" style="fill:color-mix(in srgb,var(--k) 88%,#fff)"/><path d="M5.6 16.8L6.0 16.6L7.0 16.5L8.6 16.4L10.8 16.4L13.3 16.6L16.0 16.8L18.7 17.1L21.2 17.6L23.4 18.1L25.0 18.6L26.0 19.2L26.4 19.8L26.4 24.0L26.0 23.7L25.0 23.3L23.4 23.0L21.2 22.6L18.7 22.3L16.0 22.0L13.3 21.7L10.8 21.5L8.6 21.3L7.0 21.2L6.0 21.1L5.6 21.0z" style="fill:color-mix(in srgb,var(--k) 88%,#000)"/><path d="M5.6 22.8L6.0 22.8L7.0 22.9L8.6 23.0L10.8 23.2L13.3 23.4L16.0 23.7L18.7 24.0L21.2 24.3L23.4 24.7L25.0 25.0L26.0 25.4L26.4 25.8L26.4 27.4L26.0 27.6L25.0 27.8L23.4 28.0L21.2 28.1L18.7 28.2L16.0 28.2L13.3 28.2L10.8 28.1L8.6 28.0L7.0 27.8L6.0 27.6L5.6 27.4z" style="fill:color-mix(in srgb,var(--k) 66%,#000)"/></g><path d="M10.4 2v27M16 2v27M21.6 2v27" stroke="var(--in)" stroke-width="1.3"/>`,
    label: 'The Desert',
    full: true,
    html: `<div class="coa"><div class="coa-page">
      <div class="coa-scene"><img class="coa-back" src="/addons/${ID}/scene-back.webp" alt="" draggable="false"><div class="coa-wheel"></div><img class="coa-right" src="/addons/${ID}/scene-right.webp" alt="" draggable="false"><img class="coa-left" src="/addons/${ID}/scene-left.webp" alt="" draggable="false"></div>
      <h2>Returning to the Desert</h2>
      <section class="coa-panel"><div class="coa-top"><button type="button" class="coa-poster" aria-label="Show the line-up larger"><img alt="" draggable="false"></button>
        <div class="coa-year"><h3></h3><p class="coa-when"></p><strong class="coa-days"></strong><ul class="coa-tops"></ul><p class="coa-seconds"></p><button type="button" class="coa-all"></button></div></div>
        <ul class="coa-cards"></ul>
        <div class="coa-film"><p class="coa-off">Canceled that year. This came out instead, on April 10.</p><div class="coa-big"><img alt="" draggable="false"><em></em></div><h4>Coachella: 20 Years in the Desert</h4><p class="coa-about"></p><button type="button" class="coa-get"></button></div>
      </section></div></div>`,
  });
  const root = $('.coa', $('#view-coachella-desert'));
  const el = (sel) => $(sel, root);
  const past = pastSets(kit, { id: ID, root, named: (e, y) => `Coachella ${y}`, peek: peek(), find: 'Search', changed: () => cards() });
  let years = null, year = '';
  let turn = 0, towards = 0, moving = 0;

  const now = () => years.find((y) => y.year === year);
  const sets = () => past.get(ID, year);
  const place = () => turnTo(el('.coa-wheel svg'), turn, towards);

  /** The scene is as large as fits, and stands on the bottom. In a small window there's only the lower half of the wheel, over the panel. */
  function layOut() {
    const w = el('.coa-page').clientWidth, h = root.clientHeight;
    if (!w || !years) return;
    const small = w < 940 || h < 560;
    root.classList.toggle('small', small);
    const k = small ? Math.min(1, Math.max(0.8, w / 640)) : Math.min(w / W, h / H);
    const s = root.style;
    s.setProperty('--k', k);
    s.setProperty('--x', `${small ? w / 2 - CX * k : 0}px`);
    s.setProperty('--far', `${small ? 0 : Math.max(0, w - W * k)}px`);
    towards = small ? Math.PI / 2 : 0;
    const panel = el('.coa-panel');
    if (small) panel.classList.remove('flat');
    if (small) for (const p of ['--p', '--left', '--top', '--wide', '--arrow']) s.removeProperty(p);
    else {
      // The panel's words stay readable when the scene gets small.
      const p = Math.min(1.3, Math.max(0.88, k)), left = (CX + R + 44) * k;
      s.setProperty('--p', p);
      s.setProperty('--left', `${left / p}px`);
      s.setProperty('--wide', `${Math.min(592, (w - left - 20) / p)}px`);
      const y = h - H * k + CY * k; // the chosen cabin
      panel.classList.remove('flat');
      panel.classList.toggle('flat', panel.offsetHeight * p > h - 28); // many names in a low window: lower pictures
      const tall = panel.offsetHeight * p;
      const top = Math.max(14, Math.min(y - 386 * p, h - tall - 14));
      s.setProperty('--top', `${top / p}px`);
      s.setProperty('--arrow', `${Math.min(tall - 30, y - top) / p - 12}px`);
    }
    place();
  }

  function spin(to) {
    cancelAnimationFrame(moving);
    const n = years.length;
    const way = ((to - turn + n * 1.5) % n) - n / 2; // the short way round
    const from = turn, began = performance.now();
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden ? 0 : 420;
    const step = (t) => {
      const p = time ? Math.min(1, Math.max(0, (t - began) / time)) : 1;
      turn = p === 1 ? to : from + way * (1 - (1 - p) ** 3);
      place();
      if (p < 1) moving = requestAnimationFrame(step);
    };
    if (time) moving = requestAnimationFrame(step); else step(began);
  }

  const SAYS = { '': 'Download', yours: 'Yours', waiting: 'Waiting' };
  function cards() {
    if (!years) return;
    const y = now();
    const list = y.film ? [] : sets().slice(0, 4);
    setRows(el('.coa-cards'), list.map((s) => `<li><button type="button" class="coa-card" data-card="${s.id}"><span class="coa-pic"><img src="${past.picture(s.id)}" alt="" draggable="false"><u></u><em>${long(s.seconds)}</em><i><i></i></i></span><b>${esc(s.artist)}</b><span class="coa-about">${esc(views(s.views) || s.stage || '') || '&nbsp;'}</span></button></li>`));
    list.forEach((s, i) => {
      const b = el('.coa-cards').children[i].firstElementChild;
      const state = past.stateOf(s, ID, year);
      b.dataset.state = typeof state === 'number' ? 'running' : state;
      b.title = state === '' ? `Download ${s.artist}` : s.artist;
      $('u', b).textContent = SAYS[state] || `${state}%`;
      $('i i', b).style.width = `${typeof state === 'number' ? state : 0}%`;
    });
    if (y.film) {
      const [film] = sets();
      const state = past.stateOf(film, ID, year);
      el('.coa-get').textContent = state === '' ? 'Get the Documentary' : state === 'yours' ? 'In Your Files' : SAYS[state] || `${state}%`;
    }
    past.render();
  }

  function render() {
    const y = now();
    for (const c of root.querySelectorAll('.cabin')) { const on = c.dataset.year === year; c.setAttribute('aria-checked', on); c.setAttribute('tabindex', on ? 0 : -1); }
    el('.coa-panel').classList.toggle('film', Boolean(y.film));
    el('h3').textContent = year;
    el('.coa-when').innerHTML = y.film ? '' : `${esc(y.when)}<br>Indio, California`;
    const from = y.coming && Date.parse(`${/[A-Z][a-z]+ \d+/.exec(y.when)[0]}, ${year}`);
    const days = from ? Math.ceil((from - Date.now()) / 86400000) : 0;
    el('.coa-days').textContent = days > 1 ? `${days} days to go` : '';
    el('.coa-tops').innerHTML = (y.tops || []).map((t) => { const [name, more] = t.split('|'); return `<li>${esc(name)}${more ? ` <small>${esc(more)}</small>` : ''}</li>`; }).join('');
    el('.coa-seconds').innerHTML = (y.seconds || []).map((t, i, all) => `<span>${esc(t)}${i < all.length - 1 ? ' ·' : ''}</span>`).join(' ');
    const n = y.film ? 0 : sets().length;
    el('.coa-all').hidden = Boolean(y.coming || y.film);
    el('.coa-all').textContent = n > 1 ? `All ${n} Sets` : n ? 'All Sets' : 'Look for Sets';
    const img = $('img', el('.coa-poster'));
    if (y.poster) { img.src = `/addons/${ID}/posters/${y.poster}`; img.width = y.w; img.height = y.h; img.alt = `The line-up of Coachella ${year}`; }
    if (y.film) {
      const [film] = sets();
      $('img', el('.coa-big')).src = past.picture(film.id, true);
      $('em', el('.coa-big')).textContent = long(film.seconds);
      el('.coa-film .coa-about').textContent = `The documentary, on Coachella's own channel · ${views(film.views)}`;
    }
    cards();
    layOut();
  }
  function go(y) {
    if (y === year) return;
    year = y;
    render();
    spin(years.findIndex((x) => x.year === y));
  }
  function large() {
    const all = years.filter((x) => x.poster);
    showBig(root, all.map((x) => ({ src: `/addons/${ID}/posters/${x.poster}`, label: `The line-up of Coachella ${x.year}`, text: `Coachella ${x.year}` })), all.findIndex((x) => x.year === year), (i) => go(all[i].year));
  }
  async function get(s) {
    const state = past.stateOf(s, ID, year);
    if (state === '') await past.download([s], ID, year);
    else if (state === 'yours') kit.showView('files');
  }

  root.addEventListener('click', (e) => {
    const y = e.target.closest('[data-year]')?.dataset.year;
    if (y) return go(y);
    if (e.target.closest('.coa-all')) return past.open(ID, year);
    if (e.target.closest('.coa-get')) return get(sets()[0]);
    if (e.target.closest('.coa-poster')) return large();
    const id = e.target.closest('[data-card]')?.dataset.card;
    const s = id && sets().find((x) => x.id === id);
    if (s) get(s);
  });
  root.addEventListener('keydown', (e) => {
    if (!e.target.closest('[data-year]')) return;
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = years[years.findIndex((x) => x.year === year) + step];
    if (!next) return;
    go(next.year);
    root.querySelector(`[data-year="${next.year}"]`).focus({ preventScroll: true });
  });
  new ResizeObserver(layOut).observe(root);

  return {
    async show() {
      if (years) return cards();
      try { years = (await past.load()).editions[0].years; } catch (err) { return toast(err.message, 'error'); }
      year = (years.filter((y) => !y.coming && !y.film && past.get(ID, y.year).length).at(-1) || years.at(-1)).year;
      el('.coa-wheel').innerHTML = drawWheel(years);
      turn = years.findIndex((y) => y.year === year);
      render();
    },
    used() { past.files(); cards(); },
    job(job) { if (past.job(job)) cards(); },
  };
}
