// The app window's own bar: the menu, and questions the window
// asks through the page. `window.kandi` comes from desktop/preload.cjs and is
// only there in the app; a browser does without all this.
import { $, $$, api, dialog, dlg, esc, once, toast } from './ui.js';
import { sizeFactor } from './themes.js';
import { newsHtml } from './app-update.js';
import { REPORT_TO, ideaIssueLink, ideaLink, issueLink, reportLink, systemDetails } from './links.js';
import { closeMenu, dropDown, menuIsOpen, openMenu } from './menu.js';

const kandi = window.kandi;

/** The window's buttons take over the bar's colors. */
export function colorFrame() {
  const css = getComputedStyle(document.documentElement);
  // Behind a question the page is dimmed (dialog::backdrop), so the buttons are too.
  const shade = (hex) => ($('dialog[open]') ? `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.38).toString(16).padStart(2, '0')).join('')}` : hex);
  kandi?.frame({ color: shade(css.getPropertyValue('--panel').trim()), symbolColor: css.getPropertyValue('--ink').trim() });
}

/** How big everything is, but not the menu bar: that belongs to the window. */
export function sizePage(size) {
  document.documentElement.style.setProperty('--size', sizeFactor(size));
  fitWindow();
}
/** Whether there's little room, counted in pixels of the size that was chosen. */
function fitWindow() {
  const by = Number(document.documentElement.style.getPropertyValue('--size')) || 1;
  document.documentElement.classList.toggle('tight', innerWidth / by <= 1100 || innerHeight / by <= 640);
}
window.addEventListener('resize', fitWindow);
fitWindow();

/** What's new in this version, in a small window. */
export const whatsNew = once(async () => {
  try {
    const { version, news } = await api('GET', '/api/news');
    await dialog({ title: `What's New in KandiCUT ${version}`, html: news.length ? newsHtml(news) : '<p>There are no notes for this version.</p>', ok: 'Close', cancel: '', slim: true });
  } catch (err) { toast(err.message, 'error'); }
});

/** Write to us: by email or on GitHub. Nothing opens before you choose. */
function writeUs({ title, text, email, issue, details }) {
  const copy = (sel, text) => $(sel).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); toast('Copied to clipboard', 'ok', 2500); } catch { toast(`Couldn't copy it: ${text}`, 'error', 9000); }
  });
  return dialog({
    title,
    html: `<div class="report">
      <p>${esc(text)}</p>
      <div class="ways">
        <a class="btn" id="report-email" href="${esc(email)}" target="_blank" rel="noopener">Email</a>
        <a class="btn" id="report-issue" href="${esc(issue)}" target="_blank" rel="noopener">GitHub Issue</a></div>
      <p class="copyable"><b>${esc(REPORT_TO)}</b><button type="button" class="small" id="report-address" aria-label="Copy the Address">Copy</button></p>
      ${details ? `<div class="copyable"><span>${esc(details).replaceAll('\n', ' · ')}</span><button type="button" class="small" id="report-details" aria-label="Copy the Details">Copy</button></div>` : ''}</div>`,
    ok: 'Close',
    cancel: '',
    slim: true,
    onShow: () => { copy('#report-address', REPORT_TO); if (details) copy('#report-details', details); },
  });
}
export function report(state) {
  const details = systemDetails(state);
  return writeUs({ title: 'Report a Problem', text: 'Tell us what happened, and what you did just before.', email: reportLink(state.version || ''), issue: issueLink(details), details });
}
export const askForAddon = () => writeUs({ title: 'Ask for an Add-On', text: 'Which festival or show would you like, and where can people watch it?', email: ideaLink(), issue: ideaIssueLink() });

export function about({ version }) {
  dialog({
    title: '',
    html: `<div class="about"><img src="/logo.svg" alt="KandiCUT">
      <p><b>Version ${esc(version || '')}</b></p>
      <p>Records live streams and cuts them into sets. Free and open source, under the MIT license.</p>
      <p class="actions"><a href="https://github.com/ChampsDJ/kandicut" target="_blank" rel="noopener">KandiCUT on GitHub</a></p>
      <p class="hint">Made with streamlink, yt-dlp and ffmpeg.</p></div>`,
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

export async function initDesktop({ getState, edit, update }) {
  if (!kandi) return;
  document.documentElement.classList.add('app');
  const { mac, menus } = await kandi.start();
  const bar = $('#titlebar');
  bar.hidden = false;
  bar.classList.toggle('mac', mac);
  colorFrame();
  for (const d of $$('dialog')) new MutationObserver(colorFrame).observe(d, { attributes: true, attributeFilter: ['open'] });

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

  // The system's own buttons are on the bar. Where it has none to show, ours are.
  const buttons = () => { $('#win-buttons').hidden = mac || Boolean(navigator.windowControlsOverlay?.visible); };
  buttons();
  navigator.windowControlsOverlay?.addEventListener('geometrychange', buttons);
  $('#win-buttons').addEventListener('click', (e) => { const b = e.target.closest('[data-win]'); if (b) kandi.window(b.dataset.win); });

  kandi.onAsk(async ({ what, id, ...m }) => {
    if (what === 'about') { if (!dlg.open) about(getState()); return; }
    if (what === 'news') { if (!dlg.open) whatsNew(); return; }
    if (what === 'report') { if (!dlg.open) report(getState()); return; }
    if (what === 'no-email') return toast(`No email program opened. Write to ${REPORT_TO}`, 'info', 12000);
    if (what === 'undo' || what === 'redo') return edit(what);
    if (what === 'shortcut') return makeShortcut();
    if (what === 'update') return update();
    if (what !== 'quit') return;
    const answer = dialog({ first: true, title: m.message, html: `<p>${esc(m.detail)}</p>`, ok: 'Quit Anyway', cancel: 'Keep Running', danger: true, slim: true });
    kandi.answer(id, 'asking');
    kandi.answer(id, await answer);
  });
}
