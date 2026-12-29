// Small helpers shared by every part of the page.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export async function api(method, url, body) {
  const opts = { method, headers: {} };
  if (method !== 'GET') {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body ?? {});
    opts.keepalive = method === 'PUT' && opts.body.length < 20000; // what's saved while the page closes still arrives
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || res.statusText);
    err.status = res.status;
    err.fix = data.fix; // the tool that may need a newer version
    throw err;
  }
  return data;
}

/** A second click while the first is still busy does nothing, or its window would open again afterward. */
export function once(fn) {
  let busy = false;
  return async (...args) => {
    if (busy) return;
    busy = true;
    try { return await fn(...args); } finally { busy = false; }
  };
}

const madeOf = new WeakMap(); // a row → the HTML it was made of
/**
 * Fill a list or table with rows, each the HTML of one element. Rows that are still the same aren't touched: a list can be read again
 * between pressing the mouse button and letting go, and if the button under it is a new one by then, the click is lost.
 */
export function setRows(list, rows) {
  const free = [...list.children];
  const next = rows.map((html) => {
    const i = free.findIndex((el) => madeOf.get(el) === html);
    if (i >= 0) return free.splice(i, 1)[0];
    const box = document.createElement('template');
    box.innerHTML = html.trim();
    const el = box.content.firstElementChild;
    madeOf.set(el, html);
    return el;
  });
  for (const el of free) el.remove();
  next.forEach((el, i) => { if (list.children[i] !== el) list.insertBefore(el, list.children[i] || null); });
}

/**
 * A message for a moment, the newest on top. One that's there already isn't shown twice, but stays longer. `id`: it takes the place of
 * an older one about the same thing. `until`: when it's no longer true: 'typing' (it's about what's in a box, or what to do first) or
 * 'video' (it's about the open video). Then doneWith() takes it away. `action`: { label, run }, a button in it.
 */
export function toast(text, level = 'info', ms = 5000, { id = '', until = '', action = null } = {}) {
  for (const old of $$('#toasts .toast:not(.news)')) if (old.textContent === text || (id && old.dataset.id === id)) old.remove();
  const el = document.createElement('div');
  el.className = `toast ${level}`;
  el.dataset.id = id;
  el.dataset.until = until;
  el.textContent = text;
  if (action) el.append(button(action, el));
  $('#toasts').prepend(el);
  said = performance.now();
  lift();
  setTimeout(() => el.remove(), ms);
}
/** A button in a message. The message has done its job then. */
function button({ label, run }, el) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'small act';
  b.textContent = label;
  b.addEventListener('click', () => { el.remove(); run(); });
  return b;
}
let said = -Infinity; // when the last message came
/** A question covers the whole page and darkens it, so a message about it goes over the question until that closes. */
function lift() {
  const box = $('#toasts');
  if (!$('dialog[open]')) return;
  box.removeAttribute('popover'); // or it stays under a question that was opened later
  box.popover = 'manual';
  box.showPopover();
}
document.addEventListener('close', () => { if (!$('dialog[open]')) $('#toasts').removeAttribute('popover'); }, true);
/** Messages that did their job. */
export const doneWith = (...what) => { for (const el of $$('#toasts .toast')) if (what.includes(el.dataset.until)) el.remove(); };
document.addEventListener('input', () => doneWith('typing'), true);
/** What to do first, or what's wrong with something you typed. */
export const hint = (text, level = 'info', ms = 7000) => toast(text, level, ms, { until: 'typing' });

const LOOKED = 10; // seconds
/**
 * News about a recording. You may be doing something else, so unlike a toast it stays until this window was in front for a
 * while, or you close it. Newer news about the same thing (`id`) takes its place.
 */
export function newsCard({ id, title, body, level = 'ok', action = null }) {
  const el = document.createElement('div');
  el.className = `toast news ${level}`;
  el.dataset.news = id;
  el.innerHTML = '<b></b><button type="button" class="small" title="Close" aria-label="Close">✕</button><span></span>';
  $('b', el).textContent = title;
  $('span', el).textContent = body;
  if (action) el.append(button(action, el));
  for (const old of $$('#toasts [data-news]')) if (old.dataset.news === String(id)) old.remove();
  $('#toasts').prepend(el);
  let left = LOOKED;
  const timer = setInterval(() => {
    if (document.hasFocus() && !document.hidden) left -= 1;
    if (left <= 0) el.remove();
    if (!el.isConnected) clearInterval(timer);
  }, 1000);
  $('[aria-label="Close"]', el).addEventListener('click', () => el.remove());
}

export const dlg = $('#dlg');
let asking = false; // until its answer is handled, which is a moment after the window closes
const waiting = [];

/**
 * Ask something. Resolves with true for OK, and false for no. Only one question at a time: a second one waits
 * its turn, so a click can never answer two of them. `first` goes before the others and closes the one
 * that's open, as if Cancel was clicked. `onShow` runs once it's on the screen.
 */
export function dialog({ first = false, ...question }) {
  return new Promise((resolve) => {
    const show = () => {
      asking = true;
      fillDialog(question);
      dlg.showModal();
      if (performance.now() - said < 500) lift(); // it's about this question, which was asked again
      if (document.activeElement?.matches('a, #dlg-x')) $('#dlg-ok').focus(); // that isn't what a question is about
      question.onShow?.();
      dlg.addEventListener('close', () => {
        asking = false;
        resolve(dlg.returnValue === 'ok' || dlg.returnValue || false);
        setTimeout(() => { if (!asking) waiting.shift()?.(); }); // after whoever asked has read its boxes
      }, { once: true });
    };
    if (!asking) return show();
    if (!first) return void waiting.push(show);
    waiting.unshift(show);
    if (dlg.open) dlg.close('');
  });
}

function fillDialog({ title, html = '', text = null, ok = 'OK', cancel = 'Cancel', other = '', otherDanger = false, danger = false, slim = false, wide = false, note = '', must = false }) {
  dlg.dataset.must = must ? 'yes' : '';
  $('#dlg-title').textContent = title;
  $('#dlg-title').hidden = !title;
  dlg.classList.toggle('slim', slim);
  dlg.classList.toggle('wide', wide);
  $('#dlg-x').hidden = must;
  $('#dlg-note').textContent = $('#dlg-note').title = note; // on the left, next to the buttons
  const body = $('#dlg-body');
  body.innerHTML = html;
  if (text !== null) {
    const ta = document.createElement('textarea');
    ta.readOnly = true;
    ta.value = text;
    body.append(ta);
    setTimeout(() => ta.select(), 0);
  }
  $('#dlg-ok').textContent = ok;
  $('#dlg-ok').hidden = !ok; // only with `must`: whoever asked closes it
  $('#dlg-ok').className = danger ? 'danger-solid' : 'primary';
  $('#dlg-cancel').textContent = cancel;
  $('#dlg-cancel').hidden = !cancel;
  $('#dlg-other').textContent = other; // a third answer: dialog() gives 'other'
  $('#dlg-other').hidden = !other;
  $('#dlg-other').className = otherDanger ? 'danger' : '';
  dlg.returnValue = '';
}

for (const id of ['#dlg-cancel', '#dlg-x']) $(id).addEventListener('click', () => dlg.close(''));
$('#dlg-other').addEventListener('click', () => dlg.close('other'));
// `must`: there's no way around this one.
dlg.addEventListener('cancel', (e) => { if (dlg.dataset.must) e.preventDefault(); });
dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dlg.dataset.must) e.preventDefault(); });

export async function copyText(title, text) {
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard', 'ok', 2500); } catch { /* shown below anyway */ }
  await dialog({ title, text, ok: 'Close', cancel: '' });
}
