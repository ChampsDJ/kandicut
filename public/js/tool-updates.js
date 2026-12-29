// Settings → Get Fixes: newer versions of the streamlink, yt-dlp and ffmpeg that came with the app.
import { $, api, once, toast } from './ui.js';

export function toolUpdates({ S }) {
  let busy = null; // { name, progress }
  const mine = () => Object.entries(S.updates).filter(([, u]) => u.mine);

  function render() {
    $('#fixes').hidden = !mine().length;
    $('#fixes-undo').hidden = Boolean(busy) || !mine().some(([, u]) => u.downloaded);
    $('#fixes-get').textContent = !busy ? 'Get Fixes' : busy.name ? `Getting ${busy.name}… ${busy.progress}%` : 'Looking…';
    $('#fixes-get').disabled = Boolean(busy);
  }

  /** Get whatever is newer, one after the other. One that fails doesn't stop the other. */
  const get = once(async () => {
    busy = {};
    render();
    const got = [], failed = [];
    try {
      const found = await api('POST', '/api/tools/newest');
      for (const [name, f] of Object.entries(found)) {
        if (f.error) { failed.push(f.error); continue; }
        if (!f.newer) continue;
        busy = { name, progress: 0 };
        render();
        try {
          S.updates = (await api('POST', '/api/tools/update', { name })).updates;
          got.push(`${name} ${S.updates[name].version}`);
        } catch (err) { failed.push(err.message); }
      }
    } catch (err) { failed.push(err.message); }
    busy = null;
    render();
    if (got.length) toast(`Got ${got.length > 2 ? `${got.slice(0, -1).join(', ')} and ${got.at(-1)}` : got.join(' and ')}. Used from the next recording or export on.`, 'ok', 9000);
    if (failed.length) toast([...new Set(failed)].join(' '), 'error', 9000);
    if (!got.length && !failed.length) toast('You already have the newest ones.', 'ok');
  });
  $('#fixes-get').addEventListener('click', get);

  $('#fixes-undo').addEventListener('click', once(async () => {
    try {
      for (const [name] of mine().filter(([, u]) => u.downloaded)) S.updates = (await api('POST', '/api/tools/builtin', { name })).updates;
      toast('Back to the ones that came with KandiCUT.', 'ok');
    } catch (err) { toast(err.message, 'error', 9000); }
    render();
  }));

  return { render, get, can: (name) => Boolean(S.updates[name]?.mine), progress: (p) => { if (busy?.name === p.name) { busy = p; render(); } } };
}
