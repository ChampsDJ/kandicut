// Settings → Tools: newer versions of the streamlink and yt-dlp that came with the app.
import { $, api, esc, toast } from './ui.js';

export function toolUpdates({ S, renderTools }) {
  let found = {}; // tool → { newest, newer } or { error }
  let busy = null; // { name, progress }

  /** What to show behind a tool's version. */
  function row(name) {
    const u = S.updates[name];
    if (!u?.mine) return '';
    const parts = [];
    if (busy?.name === name) parts.push(`<span class="hint">Updating… ${busy.progress}%</span>`);
    else if (found[name]?.error) parts.push(`<span class="bad-text">${esc(found[name].error)}</span>`);
    else if (found[name]?.newer) parts.push(`<button type="button" class="small accent" data-update="${name}">Update to ${esc(found[name].newest)}</button>`);
    else if (found[name]) parts.push('<span class="hint">The newest one</span>');
    if (u.downloaded && busy?.name !== name) parts.push(`<button type="button" class="link" data-builtin="${name}" title="Go back to the one that came with KandiCUT">Use the Built-In ${esc(u.builtIn)}</button>`);
    return parts.length ? `<div class="tool-update">${parts.join(' ')}</div>` : '';
  }
  const render = () => { $('#tools-update').hidden = !Object.values(S.updates).some((u) => u.mine); renderTools(); };

  $('#tools-update').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { found = await api('POST', '/api/tools/newest'); } catch (err) { toast(err.message, 'error'); }
    e.target.disabled = false;
    render();
  });
  $('.tool-table').addEventListener('click', async (e) => {
    const { update, builtin } = e.target.closest('button')?.dataset || {};
    if ((!update && !builtin) || busy) return;
    const name = update || builtin;
    if (update) { busy = { name, progress: 0 }; render(); }
    try {
      const { updates } = await api('POST', update ? '/api/tools/update' : '/api/tools/builtin', { name });
      S.updates = updates;
      found = {};
      toast(update ? `${name} is now ${updates[name].version}. It's used from the next capture on.` : `Back to the ${name} that came with KandiCUT.`, 'ok');
    } catch (err) { toast(err.message, 'error', 9000); }
    busy = null;
    render();
  });
  return { row, render, progress: (p) => { if (busy?.name === p.name) { busy = p; render(); } } };
}
