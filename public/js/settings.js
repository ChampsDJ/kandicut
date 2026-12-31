// Settings: a window over whatever is open. Everything in it is saved right away: a box when you leave it or press Enter.
import { menuIsOpen } from './menu.js';
import { $, $$, toast } from './ui.js';

/** `save({ name: value })` saves a box and says whether that worked. `turned(name)` hears which part is shown. */
export function settingsWindow({ S, browseFolder, about, save, turned = () => {} }) {
  const over = $('#view-settings');
  const form = $('#settings-form');
  const boxes = () => $$('input[name]', form).filter((el) => el.type === 'text' && S.config && el.name in S.config);
  const filled = new Map(); // box → what was put in it: anything else somebody typed
  const changed = () => boxes().filter((el) => el.value !== (filled.get(el) ?? ''));
  let pane = 'presets';
  let before = null; // what had the cursor

  /** With `was`, what was just saved or the settings from before, a box that somebody typed in since is left alone. */
  function fill(was) {
    for (const el of boxes()) {
      if (was && ![was[el.name] ?? '', filled.get(el)].includes(el.value)) continue;
      el.value = S.config[el.name] ?? '';
      filled.set(el, el.value);
      el.removeAttribute('aria-invalid');
    }
    checkNames();
  }

  function turnTo(name) {
    pane = name;
    for (const b of $$('[data-pane]', form)) b.setAttribute('aria-selected', String(b.dataset.pane === name));
    for (const p of $$('[data-pane-of]', form)) p.hidden = p.dataset.paneOf !== name;
    $('.settings-body', form).scrollTop = 0;
    turned(name);
  }

  const isOpen = () => !over.hidden;
  function show(name = pane) {
    turnTo(name);
    if (isOpen()) return;
    fill(); // the exports folder can also be changed in Cut Sets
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
    if (before?.isConnected) before.focus({ preventScroll: true });
  }
  /** Closes it. What's still in a box is saved too; what can't be saved is let go, and a message says so. */
  function hide() {
    if (!isOpen()) return;
    for (const el of changed()) if (el.getAttribute('aria-invalid') !== 'true') commit(el);
    shut();
  }

  /** Save one box. If that doesn't work, what was typed stays until Settings closes, so it can be mended. */
  async function commit(el) {
    const { name, value } = el;
    if (value === (filled.get(el) ?? '')) return el.removeAttribute('aria-invalid');
    if (el.required && !value.trim()) {
      el.value = filled.get(el) ?? '';
      checkNames();
      return toast(`${el.closest('.field').querySelector('.field-label').textContent} can't be empty, so it's back to what it was.`, 'error', 7000, { id: 'saved' });
    }
    const was = filled.get(el);
    filled.set(el, value); // leaving the box right after Enter doesn't save it twice
    if (await save({ [name]: value })) return el.removeAttribute('aria-invalid');
    filled.set(el, was);
    if (el.value === value) el.setAttribute('aria-invalid', 'true');
  }

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('change', (e) => { if (boxes().includes(e.target)) commit(e.target); });
  addEventListener('beforeunload', () => { if (isOpen()) for (const el of changed()) commit(el); });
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
    if (dir) { form.elements[name].value = dir; commit(form.elements[name]); }
  });
  $('#settings-close').addEventListener('click', () => hide());
  over.addEventListener('pointerdown', (e) => { if (e.target === over) hide(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen() || menuIsOpen() || $('dialog[open]')) return;
    e.preventDefault();
    hide();
  });
  /** Without the artist every set gets the same name. That's allowed, but not without a word. */
  function checkNames() { $('#names-note').hidden = !form.setTemplate.value.trim() || /\{artist(_slug)?\}/.test(form.setTemplate.value); }
  form.setTemplate.addEventListener('input', checkNames);

  return { show, hide, isOpen, fill };
}
