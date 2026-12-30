// Returning to the Desert: every artist once, with both of their sets. Missed somebody in weekend 1? There's the second chance.
import { $, $$, esc, setRows, toast } from '/js/ui.js';
import { plain } from '/js/timetable.js';
import { artistsOf } from './weekends.js';

export function start(kit) {
  kit.addTab({
    view: 'coachella-weekends',
    icon: () => `<g stroke="none"><path d="M5.6 6.6L6.0 5.8L7.0 5.1L8.6 4.5L10.8 4.0L13.3 3.7L16.0 3.6L18.7 3.7L21.2 4.0L23.4 4.5L25.0 5.1L26.0 5.8L26.4 6.6L26.4 12.1L26.0 11.2L25.0 10.5L23.4 9.7L21.2 9.1L18.7 8.6L16.0 8.2L13.3 8.0L10.8 8.0L8.6 8.1L7.0 8.3L6.0 8.7L5.6 9.1z" style="fill:color-mix(in srgb,var(--k) 62%,#fff)"/><path d="M5.6 10.8L6.0 10.4L7.0 10.0L8.6 9.8L10.8 9.7L13.3 9.7L16.0 9.9L18.7 10.3L21.2 10.8L23.4 11.4L25.0 12.2L26.0 12.9L26.4 13.8L26.4 18.0L26.0 17.5L25.0 16.9L23.4 16.4L21.2 15.9L18.7 15.4L16.0 15.1L13.3 14.9L10.8 14.7L8.6 14.7L7.0 14.8L6.0 14.9L5.6 15.1z" style="fill:color-mix(in srgb,var(--k) 88%,#fff)"/><path d="M5.6 16.8L6.0 16.6L7.0 16.5L8.6 16.4L10.8 16.4L13.3 16.6L16.0 16.8L18.7 17.1L21.2 17.6L23.4 18.1L25.0 18.6L26.0 19.2L26.4 19.8L26.4 24.0L26.0 23.7L25.0 23.3L23.4 23.0L21.2 22.6L18.7 22.3L16.0 22.0L13.3 21.7L10.8 21.5L8.6 21.3L7.0 21.2L6.0 21.1L5.6 21.0z" style="fill:color-mix(in srgb,var(--k) 88%,#000)"/><path d="M5.6 22.8L6.0 22.8L7.0 22.9L8.6 23.0L10.8 23.2L13.3 23.4L16.0 23.7L18.7 24.0L21.2 24.3L23.4 24.7L25.0 25.0L26.0 25.4L26.4 25.8L26.4 27.4L26.0 27.6L25.0 27.8L23.4 28.0L21.2 28.1L18.7 28.2L16.0 28.2L13.3 28.2L10.8 28.1L8.6 28.0L7.0 27.8L6.0 27.6L5.6 27.4z" style="fill:color-mix(in srgb,var(--k) 66%,#000)"/></g><path d="M10.4 2v27M16 2v27M21.6 2v27" stroke="var(--in)" stroke-width="1.3"/>`,
    label: 'The Desert',
    full: true,
    html: `<div class="addon-page weekends"><div class="head"><h2>Returning to the Desert</h2><span class="gap"></span>
        <span class="segments" role="radiogroup" aria-label="Which Artists"><label><input type="radio" name="cw-which" value="all" checked><span>All</span></label><label><input type="radio" name="cw-which" value="both"><span>Both Weekends</span></label><label><input type="radio" name="cw-which" value="one"><span>Only One</span></label></span>
        <label class="search"><input id="cw-search" type="search" placeholder="Search" aria-label="Search an artist" spellcheck="false"></label></div>
      <div><div class="cw-row cw-top"><span id="cw-count"></span><b>Weekend 1</b><b>Weekend 2</b></div><ul id="cw-list"></ul></div></div>`,
  });
  let artists = [];
  const cell = (list) => (list.length ? list.map(({ day, stage, set }) => kit.festival.bead(day, stage, set, `${day.label.replace(/^Weekend \d+\s*/i, '')} ${kit.festival.clock(set.start)}, ${stage.name}`)).join('') : '<span class="cw-none">Not on the stream</span>');
  function render() {
    const which = $('[name="cw-which"]:checked').value;
    const find = plain($('#cw-search').value);
    const list = artists.filter((a) => { const n = a.at.filter((x) => x.length).length; return (which === 'all' || (which === 'both') === (n > 1)) && plain(a.name).includes(find); });
    $('#cw-count').textContent = `${list.length} artist${list.length === 1 ? '' : 's'}`;
    setRows($('#cw-list'), list.map((a) => `<li class="cw-row"><b title="${esc(a.name)}">${esc(a.name)}</b><div>${cell(a.at[0] || [])}</div><div>${cell(a.at[1] || [])}</div></li>`));
  }
  for (const b of $$('[name="cw-which"]')) b.addEventListener('change', () => refresh());
  $('#cw-search').addEventListener('input', () => refresh());
  async function refresh() {
    try { artists = artistsOf((await kit.festival.read()).days); } catch (err) { return toast(err.message, 'error'); }
    render();
  }
  return { show: refresh };
}
