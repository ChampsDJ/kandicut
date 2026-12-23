// Menus that drop down from a button: the preset menu, and File, Edit, View and Help in the app.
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
