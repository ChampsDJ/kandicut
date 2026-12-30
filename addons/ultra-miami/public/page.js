// United We Dance: for now the RESISTANCE stages apart from the rest, all three days next to each other.
import { $, $$, esc, toast } from '/js/ui.js';

export function start(kit) {
  kit.addTab({
    view: 'ultra-resistance',
    icon: (bead) => `${bead(16, 16, 27)}<path d="M10.5 13v4.6a5.5 5.5 0 0011 0V13" stroke="var(--in)" stroke-width="4"/>`,
    label: 'United We Dance',
    full: true,
    html: '<div class="addon-page ultra"><div class="head"><h2>United We Dance</h2></div><div id="ultra-days"></div></div>',
  });
  return {
    async show() {
      let f;
      try { f = await kit.festival.read(); } catch (err) { return toast(err.message, 'error'); }
      const days = f.days.map((d) => [d, d.stages.filter((s) => /^resistance\b/i.test(s.name))]).filter(([, stages]) => stages.length);
      $('#ultra-days').innerHTML = days.map(([d, stages]) => `<section><div class="ultra-day"><h3>${esc(d.label)}</h3><button type="button" class="quiet" data-open="${esc(d.date)}">Open in the Timetable</button></div>
        ${stages.map((s) => `<div class="ultra-stage"><div class="ultra-name"><b>${esc(s.name.replace(/^resistance\s+/i, ''))}</b><button type="button" class="quiet small" data-all>Choose All</button></div>${s.sets.map((x) => kit.festival.bead(d, s, x)).join('')}</div>`).join('')}</section>`).join('')
        || '<p class="hint">No stage in the Timetable begins with RESISTANCE.</p>';
      $('#ultra-days').onclick = (e) => {
        const { open, all } = e.target.dataset;
        if (open) kit.festival.open(open);
        if (all !== undefined) {
          const beads = $$('[data-set]', e.target.closest('.ultra-stage'));
          const off = beads.filter((b) => b.getAttribute('aria-pressed') === 'false');
          for (const b of off.length ? off : beads) b.click();
        }
      };
    },
  };
}
