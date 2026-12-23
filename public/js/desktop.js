// The app window's own bar: the menu, full screen, and questions the window
// asks through the page. `window.kandi` comes from desktop/preload.cjs and is
// only there in the app; the browser version does without all this.
import { $, $$, api, dialog, dlg, esc, toast } from './ui.js';
import { closeMenu, dropDown, menuIsOpen, openMenu } from './menu.js';

const kandi = window.kandi;

/** The window's buttons take over the bar's colors. */
export function colorFrame() {
  const css = getComputedStyle(document.documentElement);
  kandi?.frame({ color: css.getPropertyValue('--panel').trim(), symbolColor: css.getPropertyValue('--ink').trim() });
}

export function about({ version }) {
  dialog({
    title: '',
    html: `<div class="about"><img src="/logo.svg" alt="KandiCUT">
      <p><b>Version ${esc(version || '')}</b></p>
      <p>Records live streams and cuts them into sets. Free and open source, under the MIT license.</p>
      <p class="actions"><a href="https://github.com/ChampsDJ/mnl-vods" target="_blank" rel="noopener">KandiCUT on GitHub</a> · <a href="https://github.com/ChampsDJ/mnl-vods/releases" target="_blank" rel="noopener">What's New</a> · <a href="https://github.com/ChampsDJ/mnl-vods/issues" target="_blank" rel="noopener">Report a Problem</a></p>
      <p class="hint">Made with streamlink and ffmpeg.</p></div>`,
    ok: 'Close',
    cancel: '',
    slim: true,
  });
}

async function makeShortcut() {
  try {
    let r = await kandi.shortcut(false);
    if (r.exists) {
      if (!await dialog({ title: 'Replace the Shortcut?', html: '<p>There is already a KandiCUT shortcut on your desktop. Replace it with one that opens this app?</p>', ok: 'Replace', slim: true })) return;
      r = await kandi.shortcut(true);
    }
    toast('The shortcut is on your desktop.', 'ok');
  } catch (err) {
    toast(`Couldn't make the shortcut: ${err.message.replace(/^Error invoking.*?Error: /, '')}`, 'error', 9000);
  }
}

export async function initDesktop({ getState }) {
  if (!kandi) return;
  document.documentElement.classList.add('app');
  const { mac, menus, fullScreen } = await kandi.start();
  const bar = $('#titlebar');
  bar.hidden = false;
  bar.classList.toggle('mac', mac);
  colorFrame();

  // The same menu as the system's: on a Mac that one is at the top of the screen.
  if (!mac) {
    $('#menus').innerHTML = menus.map((m, i) => `<div><button type="button" aria-haspopup="menu" aria-expanded="false">${esc(m.label)}</button>
      <div class="menu" role="menu" hidden>${m.items.map((it, j) => (it.separator ? '<hr>' : `<button type="button" role="menuitem" data-run="${i}.${j}">${esc(it.label)}<span class="keys">${esc(it.keys || '')}</span></button>`)).join('')}</div></div>`).join('');
    const tops = $$('#menus > div').map((d) => [d.querySelector('button'), d.querySelector('.menu')]);
    for (const [button, menu] of tops) {
      dropDown(button, menu);
      button.addEventListener('pointerenter', () => { if (tops.some(([, m]) => menuIsOpen(m)) && !menuIsOpen(menu)) openMenu(button, menu); });
    }
    $('#menus').addEventListener('mousedown', (e) => e.preventDefault()); // Copy and Paste need the text box to keep its place
    $('#menus').addEventListener('click', (e) => {
      const id = e.target.closest('[data-run]')?.dataset.run;
      if (id) { closeMenu(); kandi.run(id); }
    });
    // Alt opens File, and the arrows go along the menus.
    let alone = false;
    document.addEventListener('keydown', (e) => {
      alone = e.key === 'Alt' && !e.repeat ? true : e.key === 'Alt' && alone;
      const at = tops.findIndex(([, m]) => menuIsOpen(m));
      if (at < 0 || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      openMenu(...tops.at((at + (e.key === 'ArrowRight' ? 1 : -1)) % tops.length), { focus: true });
    }, true);
    document.addEventListener('pointerdown', () => { alone = false; });
    document.addEventListener('keyup', (e) => {
      if (e.key !== 'Alt' || !alone) return;
      alone = false;
      e.preventDefault();
      if (menuIsOpen()) closeMenu(); else openMenu(...tops[0], { focus: true });
    });
  }

  // Full screen hides the system's buttons, so ours take over. Also where a system has none to show.
  const buttons = (full) => {
    document.documentElement.classList.toggle('full', full);
    const system = mac || navigator.windowControlsOverlay?.visible;
    $('#win-buttons').hidden = !full && system;
    $('[data-win="full"]').hidden = !full;
    $('[data-win="maximize"]').hidden = full || mac;
    $('[data-win="minimize"]').hidden = mac;
    $('[data-win="close"]').hidden = mac;
  };
  let full = fullScreen;
  buttons(full);
  kandi.onFullScreen((on) => { full = on; buttons(full); });
  navigator.windowControlsOverlay?.addEventListener('geometrychange', () => buttons(full));
  $('#win-buttons').addEventListener('click', (e) => { const b = e.target.closest('[data-win]'); if (b) kandi.window(b.dataset.win); });

  kandi.onAsk(async ({ what, id, ...m }) => {
    if (what === 'about') { if (!dlg.open) about(getState()); return; }
    if (what === 'shortcut') return makeShortcut();
    if (what !== 'quit') return;
    if (dlg.open) dlg.close('');
    await new Promise((r) => setTimeout(r)); // the other one's answer goes first
    const answer = dialog({ title: m.message, html: `<p>${esc(m.detail)}</p>`, ok: 'Quit Anyway', cancel: 'Keep Running', danger: true, slim: true });
    kandi.answer(id, 'asking');
    kandi.answer(id, await answer);
  });
}
