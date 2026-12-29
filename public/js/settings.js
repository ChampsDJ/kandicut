// Settings: a window over whatever is open. Folders and file names are saved with a button, everything else right away.
import { menuIsOpen } from './menu.js';
import { $, $$, dialog } from './ui.js';

const SAVED = ['folders', 'names']; // the panes with boxes to type in

/** `save()` saves the boxes and says whether that worked. */
export function settingsWindow({ S, browseFolder, about, save }) {
  const over = $('#view-settings');
  const form = $('#settings-form');
  const boxes = () => $$('input[name]', form).filter((el) => el.type === 'text' && S.config && el.name in S.config);
  const filled = new Map(); // box → what was put in it: anything else somebody typed
  const changed = () => boxes().some((el) => el.value !== (filled.get(el) ?? ''));
  let pane = 'presets';
  let before = null; // what had the cursor

  /** With `was`, what was just saved or the settings from before, a box that somebody typed in since is left alone. */
  function fill(was) {
    for (const el of boxes()) {
      if (was && ![was[el.name] ?? '', filled.get(el)].includes(el.value)) continue;
      el.value = S.config[el.name] ?? '';
      filled.set(el, el.value);
    }
    checkNames();
  }

  function turnTo(name) {
    pane = name;
    for (const b of $$('[data-pane]', form)) b.setAttribute('aria-selected', String(b.dataset.pane === name));
    for (const p of $$('[data-pane-of]', form)) p.hidden = p.dataset.paneOf !== name;
    $('.settings-save', form).hidden = !SAVED.includes(name);
    $('.settings-body', form).scrollTop = 0;
  }

  const isOpen = () => !over.hidden;
  function show(name = pane) {
    turnTo(name);
    if (isOpen()) return;
    fill({}); // the exports folder can also be changed in Cut Sets
    before = document.activeElement;
    over.hidden = false;
    $('#gear').setAttribute('aria-current', 'page');
    document.documentElement.classList.add('over-open');
    $(`[data-pane="${name}"]`, form).focus({ preventScroll: true });
  }
  function shut() {
    over.hidden = true;
    $('#gear').removeAttribute('aria-current');
    document.documentElement.classList.remove('over-open');
    $('#settings-saved').textContent = '';
    if (before?.isConnected) before.focus({ preventScroll: true });
  }
  /** Closes it. If something isn't saved it asks first: then this gives false, and `then` runs once it's settled. */
  function hide(then) {
    if (!isOpen()) return true;
    if (!changed()) { shut(); return true; }
    dialog({ title: 'Save Your Changes?', html: '<p>You changed folders or file names in Settings.</p>', ok: 'Save', other: "Don't Save", cancel: 'Keep Editing', slim: true }).then(async (answer) => {
      if (!answer) return;
      if (answer === 'other') fill();
      else if (!await check()) return;
      shut();
      then?.();
    });
    return false;
  }

  /** Saves, unless a box that has to be filled in is empty. */
  async function check() {
    const empty = boxes().find((el) => el.required && !el.value.trim());
    if (!empty) return save();
    turnTo(empty.closest('[data-pane-of]').dataset.paneOf);
    empty.focus();
    empty.reportValidity();
    return false;
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); check(); });
  $('#settings-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b?.id === 'about') about(); else if (b) turnTo(b.dataset.pane);
  });
  $('#settings-tabs').addEventListener('keydown', (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const list = $$('button', $('#settings-tabs'));
    const next = list.at((list.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)) % list.length);
    next.focus();
    if (next.dataset.pane) turnTo(next.dataset.pane);
  });
  form.addEventListener('click', async (e) => {
    const name = e.target.closest('[data-browse]')?.dataset.browse;
    if (!name) return;
    const dir = await browseFolder(form.elements[name].value || S.config.outputDir);
    if (dir) form.elements[name].value = dir;
  });
  $('#settings-close').addEventListener('click', () => hide());
  over.addEventListener('pointerdown', (e) => { if (e.target === over) hide(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen() || menuIsOpen() || $('dialog[open]')) return;
    e.preventDefault(); // or the same key also closes the question about what isn't saved
    hide();
  });
  /** Without the artist every set gets the same name. That's allowed, but not without a word. */
  function checkNames() { $('#names-note').hidden = !form.setTemplate.value.trim() || /\{artist(_slug)?\}/.test(form.setTemplate.value); }
  form.setTemplate.addEventListener('input', checkNames);

  return { show, hide, close: () => hide(), isOpen, fill };
}
