// A new version of KandiCUT itself: the button in the bar, the windows about it, and its part of Settings.
import { $, api, dialog, dlg, esc, once, toast } from './ui.js';
import { formatBytes } from './time.js';

/** Release notes, as the server gives them. */
export const newsHtml = (news) => `<div class="news">${news.map((p) => `${p.title ? `<h4>${esc(p.title)}</h4>` : ''}<ul>${p.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`).join('')}</div>`;

export function appUpdate({ S }) {
  let u = { mine: false };
  let watching = false; // the window with the progress is open
  let tidying = false; // the window about the files is open
  const bar = () => $('#app-progress');

  let quiet = ''; // the version you said Later to since the app was opened
  const said = () => [quiet, S.config?.skippedUpdate].includes(u.newest?.version);

  function render() {
    const badge = $('#update-badge');
    badge.hidden = !u.mine || tidying || (!u.phase && (!u.newest || said())); // Later: quiet until the next start. Never: until the next version.
    badge.textContent = u.phase === 'getting' ? `Updating… ${u.progress}%` : u.phase ? 'Restart to Update' : `Update to ${u.newest?.version}`;
    $('#update-panel').hidden = !u.mine;
    $('#update-git').hidden = Boolean(u.mine);
    $('#update-on').checked = Boolean(S.config?.appUpdates);
    $('#update-now').hidden = $('#update-on').parentElement.hidden = Boolean(u.ended);
    $('#update-about').textContent = u.ended ? `You have ${u.current}, the last version for this kind of computer.` : u.newest ? `You have ${u.current}. Version ${u.newest.version} is out.` : u.looked ? `You have ${u.current}, the newest version.` : `You have ${u.current}. Looks for a new version every hour. Nothing is installed before you say so.`;
    $('#update-now').textContent = u.phase ? badge.textContent : u.newest ? `Update to ${u.newest.version}` : 'Check for Updates';
    $('#update-now').classList.toggle('accent', Boolean(u.newest));
    if (tidying && $('#tidy-progress')) $('#tidy-progress').style.width = `${u.phase === 'tidying' ? u.progress : 100}%`;
    if (watching && bar()) {
      bar().style.width = `${u.progress}%`;
      $('#app-step').textContent = u.progress < 91 ? `${u.progress}% of ${formatBytes(u.newest?.size || 0)}` : 'Unpacking it and trying it…';
    }
  }

  const page = () => `<a href="${esc(u.newest?.page || 'https://github.com/ChampsDJ/kandicut/releases/latest')}" target="_blank" rel="noopener">Download It Yourself</a>`;

  /** Ask, then get it. */
  async function offer() {
    const n = u.newest;
    if (!n.here) return void await dialog({ title: `KandiCUT ${n.version} Is Out`, html: `<p>There's no download for this computer yet. Look again later.</p><p class="about">${page()}</p>`, ok: 'Close', cancel: '', slim: true });
    let later = false; // Escape only closes the window
    const answer = await dialog({
      title: `Update to KandiCUT ${n.version}?`,
      html: `<p>You have ${esc(u.current)}. The download is ${formatBytes(n.size)}, and KandiCUT restarts by itself.</p>${n.news.length ? newsHtml(n.news) : ''}<p class="hint"><b>Never</b> only skips this version.</p>`,
      ok: 'Update',
      cancel: 'Later',
      other: 'Never',
      slim: true,
      onShow: () => $('#dlg-cancel').addEventListener('click', () => { later = true; }, { once: true }),
    });
    if (later || answer === 'other') {
      if (later) quiet = n.version;
      S.config = await api('PUT', '/api/config', { laterUpdate: later ? n.version : '', skippedUpdate: later ? '' : n.version });
      render();
    }
    if (answer !== true) return;
    u = await api('POST', '/api/app/update');
    render();
    await progress();
  }

  /** The window with the progress. When it's still open at the end, the restart comes by itself. */
  async function progress() {
    if (u.phase !== 'getting') return;
    const keep = await dialog({
      title: `Getting KandiCUT ${u.newest?.version || ''}`,
      html: '<div class="bar"><i id="app-progress" style="width:0"></i></div><p class="hint" id="app-step"></p><p>KandiCUT restarts when it\'s ready. If you hide this, it\'s installed when you close KandiCUT.</p>',
      ok: 'Hide',
      cancel: 'Cancel Update',
      must: true, // Escape mustn't cancel it
      slim: true,
      onShow: () => { watching = true; render(); if (u.phase !== 'getting') dlg.close('ok'); },
    });
    watching = false;
    if (!keep) await api('POST', '/api/app/cancel').catch((err) => toast(err.message, 'error'));
  }

  /** The app moves its own files, once, and restarts. There's nothing to choose, and nothing else to do in the meantime. */
  async function showTidying() {
    tidying = true;
    await dialog({
      title: 'Putting KandiCUT\'s Files in Order',
      html: '<div class="bar"><i id="tidy-progress" style="width:0"></i></div><p>This happens once and takes a minute or two. KandiCUT opens again by itself.</p>',
      ok: '',
      cancel: '',
      must: true,
      slim: true,
      onShow: () => { render(); if (!u.phase) dlg.close(''); },
    });
    tidying = false;
    render();
  }

  async function restart() {
    try { await api('POST', '/api/app/restart'); } catch (err) { toast(err.message, 'info', 9000); }
  }
  async function askRestart() {
    if (u.phase !== 'ready') return;
    const busy = (await api('GET', '/api/app')).busy;
    if (busy) return void await dialog({ title: 'The Update Is Waiting', html: `<p>${esc(busy)}</p><p>After that, press <b>Restart to Update</b> in the bar at the top, or just close KandiCUT.</p>`, ok: 'OK', cancel: '', slim: true });
    if (await dialog({ title: 'Restart Now?', html: `<p>KandiCUT closes and opens again as version ${esc(u.newest?.version)}.</p>`, ok: 'Restart', cancel: 'Later', slim: true })) await restart();
  }

  /** Whatever comes next: look, offer it, show the progress, or restart. */
  const go = once(async () => {
    try {
      if (u.phase === 'getting') return await progress();
      if (u.phase) return await askRestart();
      if (!u.newest?.here) { // also when it had no download for this computer the last time
        u = await api('POST', '/api/app/check');
        render();
        if (u.ended) return toast(`${u.current} is the last version of KandiCUT for this kind of computer.`);
        if (!u.newest) return toast(`You have the newest version, ${u.current}.`, 'ok');
      }
      await offer();
    } catch (err) { toast(err.message, 'error', 9000); }
  });

  $('#update-badge').addEventListener('click', go);
  $('#update-now').addEventListener('click', go);
  $('#update-on').addEventListener('change', async (e) => {
    try { S.config = await api('PUT', '/api/config', { appUpdates: e.target.checked }); toast('Settings saved', 'ok', 2500, { id: 'saved' }); } catch (err) { toast(err.message, 'error'); }
    render();
  });

  return {
    go: () => { if (u.mine) go(); },
    /** The status, from the start or as it changes. */
    async take(now) {
      const before = u;
      u = now;
      if (u.phase === 'tidying' && !tidying) showTidying();
      render();
      if (tidying && !u.phase && $('#tidy-progress') && dlg.open) dlg.close('');
      if (u.last && !before.last) {
        const { version, error } = u.last;
        toast(error ? `The update to ${version} didn't work, so you still have ${u.current}. ${error}` : `KandiCUT is now version ${u.current}.`, error ? 'error' : 'ok', error ? 15000 : 8000);
        api('POST', '/api/app/seen').catch(() => {});
      }
      // Said Later the last time: ask once, right after the start and never in the middle of something.
      if (!u.phase && u.newest?.here && S.config?.laterUpdate === u.newest.version && !quiet && performance.now() < 60000) {
        quiet = u.newest.version;
        go().finally(render);
      }
      if (before.phase !== 'getting' || u.phase === 'getting') return;
      const wasOpen = watching && dlg.open; // Hide may have been pressed a moment ago
      if (wasOpen) dlg.close('ok');
      if (u.error) return toast(u.error, 'error', 15000);
      if (u.phase !== 'ready') return;
      if (!wasOpen) return toast(`KandiCUT ${u.newest.version} is ready. It's installed when you close KandiCUT, or press Restart to Update.`, 'ok', 9000);
      if (u.busy) askRestart(); else restart();
    },
  };
}
