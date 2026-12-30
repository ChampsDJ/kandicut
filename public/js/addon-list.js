// Settings → Add-Ons: add one, turn it off, remove it (the server's side: server/addon-files.js). They're only read when
// KandiCUT starts, so a change waits for a restart, and the list says so.
import { guideLink } from './links.js';
import { $, api, dialog, esc, once, setRows, toast } from './ui.js';

export function addonList({ S }) {
  const words = (a) => (a.error ? `Doesn't work: ${a.error}` : a.waits ? `${a.on ? 'On' : 'Off'} after a restart` : !a.on ? 'Off' : a.preset ? `In use with the preset ${a.preset}` : 'On');

  function render() {
    const { list, restart } = S.addonFiles;
    $('#addon-guide').href = guideLink(S.version, Object.values(S.updates).some((u) => u.mine)); // only a downloaded KandiCUT has its own tools
    setRows($('#addon-list'), list.map((a) => `<li class="${a.on && !a.waits && !a.error ? 'on' : ''}"><b>${esc(a.id)}</b><span class="hint${a.error ? ' bad-text' : ''}" title="${esc(words(a))}">${esc(words(a))}</span>
      <label class="check"><input type="checkbox" data-addon-on="${esc(a.id)}" ${a.on ? 'checked' : ''}> On</label>
      <button type="button" class="small" data-addon-remove="${esc(a.id)}" title="Remove this add-on" aria-label="Remove ${esc(a.id)}">✕</button></li>`));
    for (const a of list) $(`[data-addon-on="${a.id}"]`).checked = a.on; // also when a change didn't work
    $('#addon-none').hidden = list.length > 0;
    $('#addon-restart').hidden = !restart;
    $('#addon-restart-now').hidden = !window.kandi; // in a browser there's no window to restart
    $('#addon-restart-text').textContent = window.kandi ? 'Add-ons are read when KandiCUT starts.' : 'Close KandiCUT and start it again to use the changes.';
  }

  async function change(url, body) {
    try { S.addonFiles = await api('POST', url, body); } catch (err) { toast(err.message, 'error', 9000); }
    render();
  }

  $('#addon-add').addEventListener('click', once(async () => {
    const how = await dialog({
      title: 'Add an Add-On',
      html: `<p><b>An add-on is a program.</b> It can do everything KandiCUT can, with your files too. Only add one from somebody you trust.</p>
        <p class="section-sub">Choose the .zip you got, or its folder if it's unpacked.</p>`,
      ok: 'Choose .zip…',
      other: 'Choose Folder…',
      slim: true,
    });
    if (!how) return;
    try {
      toast(`Choose the add-on's ${how === 'other' ? 'folder' : '.zip'} in the window that just opened.`, 'info', 4000);
      const found = await api('POST', '/api/addons/pick', { kind: how === 'other' ? 'folder' : 'zip' });
      if (!found.path) return;
      const { id, count, exists } = found;
      const ok = await dialog({
        title: exists ? `Replace the Add-On ${id}?` : `Add ${id}?`,
        html: `<p>${exists ? 'The one you have now is replaced. Your settings stay.' : `It goes in KandiCUT's own folder (${count} file${count === 1 ? '' : 's'}), and starts with KandiCUT from now on.`}</p><p>You trust whoever made it?</p>`,
        ok: exists ? 'Replace' : 'Add',
        slim: true,
      });
      if (ok) await change('/api/addons/add', { path: found.path, replace: exists });
    } catch (err) { toast(err.message, 'error', 9000); }
  }));

  $('#addon-list').addEventListener('change', (e) => {
    const id = e.target.dataset.addonOn;
    if (id) change('/api/addons/set', { id, on: e.target.checked });
  });
  $('#addon-list').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-addon-remove]')?.dataset.addonRemove;
    if (id && await dialog({ title: `Remove the Add-On ${id}?`, html: '<p>Its files are deleted from KandiCUT\'s folder. Its preset and your settings stay, so you can add it again later.</p>', ok: 'Remove', danger: true, slim: true })) change('/api/addons/remove', { id });
  });
  $('#addon-restart-now').addEventListener('click', once(async () => {
    try { await api('POST', '/api/addons/restart'); } catch (err) { toast(err.message, 'error', 9000); }
  }));

  return { render };
}
