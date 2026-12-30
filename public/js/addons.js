// Add-ons in the window (the server's side: server/addons.js). An add-on's page.js has start(kit), which adds what it
// needs and returns what it wants to hear: used(), show(view), job(job), folderNote(). All of it only shows while its
// own preset is in use. What `kit` has is in docs/how-it-works.md.
import { festivalPage } from './festival.js';
import { railIcon } from './icons.js';
import { $, $$, esc, toast } from './ui.js';

export function addOns({ S, kit }) {
  let started = null; // a promise: they're only started once
  const byPreset = {};

  async function startAll(list) {
    for (const { id, preset, page, error, festival } of list) {
      try {
        if (error) throw new Error(error);
        if (!page && !festival) continue;
        const mark = (el) => { el.dataset.addon = id; el.hidden = true; return el; };
        const own = {
          ...kit,
          /** Like insertAdjacentHTML, for one element. */
          add(el, where, html) {
            const box = document.createElement('template');
            box.innerHTML = html.trim();
            return el.insertAdjacentElement(where, mark(box.content.firstElementChild));
          },
          /** A tab in the rail, with its own page. `icon`: one of the rail's (icons.js), or a function that draws one. */
          addTab({ view, label, html, icon = 'page', full = false }) {
            const tab = mark(Object.assign(document.createElement('button'), { innerHTML: `${railIcon(icon)}<span>${esc(label)}</span>` }));
            tab.setAttribute('role', 'tab');
            tab.dataset.view = view;
            tab.addEventListener('click', () => kit.showView(view));
            $('.tabs').append(tab);
            const section = mark(Object.assign(document.createElement('section'), { id: `view-${view}`, className: full ? 'view full' : 'view', innerHTML: html }));
            $('main').append(section);
          },
        };
        // The Timetable is KandiCUT's own, so a festival's add-on needs no code. It can still have a page as well.
        const view = `times-${id}`;
        const times = festival && festivalPage(own, { id, view });
        if (times) own.festival = times.kit;
        let more = {};
        if (page) {
          document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="/addons/${id}/page.css">`);
          try { more = (await import(`/addons/${id}/page.js`)).start(own) || {}; } catch (err) { if (!times) throw err; toast(`The page of the add-on "${id}" doesn't work: ${err.message}`, 'error', 15000); }
        }
        byPreset[preset] = { ...more, id, show: (name) => (name === view ? times?.show() : more.show?.(name)), timesFor: times ? times.timesFor : more.timesFor };
      } catch (err) { toast(`The add-on "${id}" doesn't work, so it's off: ${err.message}`, 'error', 15000); }
    }
  }

  const now = () => byPreset[S.config?.preset];
  return {
    now,
    start: (list) => (started ??= startAll(list)),
    /** May this page be opened with the preset in use? */
    allows: (view) => { const { addon } = $(`#view-${view}`).dataset; return !addon || addon === now()?.id; },
    job: (job) => { for (const a of Object.values(byPreset)) a.job?.(job); },
    /** Show what belongs to the preset in use, and hide the rest. */
    render() {
      const id = now()?.id || '';
      document.documentElement.dataset.with = id;
      for (const el of $$('[data-addon]:not(.view)')) el.hidden = el.dataset.addon !== id;
      now()?.used?.();
    },
  };
}
