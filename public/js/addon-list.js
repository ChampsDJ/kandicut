// Settings → Add-Ons: add one, turn it off, remove it (the server's side: server/addon-files.js). They're only read when
// KandiCUT starts, so a change waits for a restart, and the list says so.
import { askForAddon } from './desktop.js';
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

  // The ones this project offers. The list is asked for when somebody looks at this part of Settings, not before.
  let shop = null, trouble = '', asking = false;
  function renderShop() {
    const getting = shop?.getting;
    setRows($('#addon-available'), (shop?.list || []).map((a) => {
      const now = getting?.id === a.id;
      const words = now ? `Getting… ${getting.progress}%` : `${a.state === 'update' ? 'Update' : 'Get'} (${Math.max(1, Math.round(a.size / 1e6))} MB)`;
      return `<li><div><b>${esc(a.name)}</b><span>${esc(a.state === 'old' ? 'Needs a newer KandiCUT.' : a.about)}</span></div><button type="button" class="accent" data-addon-get="${esc(a.id)}" ${getting || a.state === 'old' ? 'disabled' : ''}>${words}</button></li>`;
    }));
    const note = trouble || (!shop ? 'Looking…' : shop.list.length ? '' : 'You have them all.');
    $('#addon-shop-note').hidden = !note;
    $('#addon-shop-note .hint').textContent = note;
    $('#addon-shop-again').hidden = !trouble;
  }
  async function visit() {
    if (asking) return;
    asking = true;
    trouble = '';
    renderShop();
    try { shop = await api('GET', '/api/addons/available'); } catch (err) { trouble = err.message; }
    asking = false;
    renderShop();
  }
  $('#addon-ask').addEventListener('click', askForAddon);
  $('#addon-shop-again').addEventListener('click', visit);
  $('#addon-available').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-addon-get]')?.dataset.addonGet;
    if (!id || shop.getting) return;
    const { name } = shop.list.find((a) => a.id === id);
    shop.getting = { id, progress: 0 };
    renderShop();
    try {
      const got = await api('POST', '/api/addons/get', { id });
      S.addonFiles = got.addonFiles;
      shop = got.available;
      render();
      toast(`Got ${name}. ${window.kandi ? 'Press Restart Now to use it.' : 'Start KandiCUT again to use it.'}`, 'ok', 9000);
    } catch (err) {
      shop.getting = null;
      toast(err.message, 'error', 9000);
    }
    renderShop();
  });

  async function change(url, body) {
    try { S.addonFiles = await api('POST', url, body); } catch (err) { toast(err.message, 'error', 9000); }
    render();
    if (shop) visit(); // one that was removed can be had again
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

  return { render, visit, getting: (now) => { if (shop && (now || shop.getting)) { shop.getting = now; renderShop(); } } };
}
