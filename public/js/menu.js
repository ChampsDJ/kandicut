// Menus that drop down from a button: the preset menu, and File, Edit and Help in the app.
import { icon } from './icons.js';
import { $$ } from './ui.js';

let open = null; // { button, menu }

export function closeMenu({ focus = false } = {}) {
  if (!open) return;
  const { button, menu } = open;
  open = null;
  menu.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  document.documentElement.classList.remove('menu-open');
  if (focus) button.focus();
}

export function openMenu(button, menu, { focus = false } = {}) {
  closeMenu();
  open = { button, menu };
  menu.hidden = false;
  document.documentElement.classList.add('menu-open');
  button.setAttribute('aria-expanded', 'true');
  if (focus) (menu.querySelector('[aria-checked="true"]') || menu.querySelector('button:not(:disabled)'))?.focus();
}

export const menuIsOpen = (menu) => (menu ? open?.menu === menu : Boolean(open));

/** Click opens and closes it. */
export function dropDown(button, menu) {
  button.addEventListener('click', (e) => { if (menuIsOpen(menu)) closeMenu(); else openMenu(button, menu, { focus: e.detail === 0 }); });
}

document.addEventListener('pointerdown', (e) => { if (open && !open.menu.contains(e.target) && !open.button.contains(e.target)) closeMenu(); });
window.addEventListener('blur', () => closeMenu());
document.addEventListener('keydown', (e) => {
  if (!open || !['Escape', 'ArrowDown', 'ArrowUp', 'Tab'].includes(e.key)) return;
  e.stopImmediatePropagation();
  if (e.key === 'Tab') return closeMenu();
  e.preventDefault();
  if (e.key === 'Escape') return closeMenu({ focus: true });
  const items = $$('button:not(:disabled)', open.menu);
  const i = items.indexOf(document.activeElement);
  items.at(e.key === 'ArrowDown' ? (i + 1) % items.length : i <= 0 ? -1 : i - 1)?.focus();
}, true);

// ---- menus that open at the mouse or at a button, over everything else ----

/** How much larger or smaller than usual the app is drawn (Settings → Look). */
const sizeNow = () => Number(getComputedStyle(document.documentElement).getPropertyValue('--size')) || 1;

/** `at`: { x, y } of the mouse, or { under: a button }. It stays inside the window. */
export function openFloating(button, menu, at, { focus = false } = {}) {
  (button.closest('dialog') || document.body).append(menu); // a question is above everything that isn't in it
  menu.classList.add('floating');
  openMenu(button, menu, { focus });
  const z = sizeNow();
  const { width, height } = menu.getBoundingClientRect();
  const r = at.under?.getBoundingClientRect();
  const x = r ? (at.end ? r.right - width : r.left) : at.x;
  const below = r ? r.bottom + 6 : at.y;
  const y = below + height <= innerHeight - 8 ? below : (r ? r.top - 6 : at.y) - height;
  menu.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, x)) / z}px`;
  menu.style.top = `${Math.max(8, y) / z}px`;
}

const pop = Object.assign(document.createElement('div'), { className: 'menu', id: 'pop-menu', hidden: true });
pop.setAttribute('role', 'menu');
let does = {};
pop.addEventListener('click', (e) => { const act = e.target.closest('[data-act]')?.dataset.act; if (act) { closeMenu(); does[act]?.(); } });

/** What can be done with something: on a right-click, or behind its … button. `items`: [{ act, text, danger, run }], or false for one that doesn't go here. */
export function popMenu(button, items, at, opts) {
  if (menuIsOpen(pop) && open.button === button && at.under) return closeMenu();
  const list = items.filter(Boolean);
  pop.replaceChildren(...list.map(({ act, text, danger }) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, className: danger ? 'bad' : '' });
    b.setAttribute('role', 'menuitem');
    b.dataset.act = act;
    return b;
  }));
  does = Object.fromEntries(list.map((i) => [i.act, i.run]));
  if (list.length) openFloating(button, pop, at, opts);
}

/**
 * The app's own list in place of the system's. The <select> stays, out of sight, and keeps the choices and the value: set
 * its value or its options as always, and the button follows. `name`: what it's called for a screen reader.
 */
export function niceSelect(select, { name = select.title || select.getAttribute('aria-label') || '', end = false } = {}) {
  if (select.dataset.nice) return;
  select.dataset.nice = 'yes';
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'select', title: select.title });
  const menu = Object.assign(document.createElement('div'), { className: 'menu choices', hidden: true });
  menu.setAttribute('role', 'menu');
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = `<span></span>${icon('down', 15)}`;
  select.hidden = true;
  select.after(button);
  const show = () => {
    const text = select.selectedOptions[0]?.textContent || '';
    button.firstChild.textContent = text;
    button.setAttribute('aria-label', name ? `${name}: ${text}` : text);
    button.disabled = select.disabled;
  };
  const { get, set } = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  Object.defineProperty(select, 'value', { configurable: true, get, set(v) { set.call(this, v); show(); } });
  new MutationObserver(show).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  select.addEventListener('change', show);
  button.addEventListener('click', (e) => {
    if (menuIsOpen(menu)) return closeMenu();
    menu.replaceChildren();
    const add = (o) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: o.textContent, disabled: o.disabled });
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', String(o.selected));
      b.addEventListener('click', () => {
        closeMenu({ focus: true });
        if (select.value === o.value) return;
        select.value = o.value;
        for (const type of ['input', 'change']) select.dispatchEvent(new Event(type, { bubbles: true }));
      });
      menu.append(b);
    };
    for (const el of select.children) {
      if (el.tagName === 'OPTION') { add(el); continue; }
      menu.append(Object.assign(document.createElement('b'), { textContent: el.label }));
      for (const o of el.children) add(o);
    }
    openFloating(button, menu, { under: button, end }, { focus: e.detail === 0 });
    menu.style.minWidth = `${button.offsetWidth}px`;
    menu.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' });
  });
  show();
}
