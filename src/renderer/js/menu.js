// Контекстные и всплывающие меню (кастомные, в теме приложения).
import { icon } from './icons.js';

const card = document.getElementById('card');
const root = document.getElementById('ctx');
let submenuEl = null;
let bound = false;

export function isMenuOpen() {
  return !root.hidden;
}

export function hideMenu() {
  root.hidden = true;
  root.innerHTML = '';
  removeSubmenu();
  if (bound) {
    document.removeEventListener('pointerdown', outside, true);
    bound = false;
  }
}

function removeSubmenu() {
  if (submenuEl) {
    submenuEl.remove();
    submenuEl = null;
  }
}

function outside(e) {
  if (!e.target.closest('.menu')) hideMenu();
}

function buildItems(container, items, isSub) {
  for (const item of items) {
    if (item.sep) {
      const sep = document.createElement('div');
      sep.className = 'menu-sep';
      container.appendChild(sep);
      continue;
    }
    const btn = document.createElement('button');
    btn.className = 'menu-item' + (item.quiet ? ' quiet' : '');

    const label = document.createElement('span');
    label.className = 'mi-label';
    label.textContent = item.label;
    btn.appendChild(label);

    if (item.kbd) {
      const kbd = document.createElement('kbd');
      kbd.className = 'keycap';
      kbd.textContent = item.kbd;
      btn.appendChild(kbd);
    }

    if (item.submenu) {
      const arrow = document.createElement('span');
      arrow.className = 'mi-sub';
      arrow.innerHTML = icon('chevron', 14);
      btn.appendChild(arrow);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openSubmenu(btn, item.submenu);
      });
    } else {
      if ('checked' in item) {
        const check = document.createElement('span');
        check.className = 'mi-check';
        check.innerHTML = item.checked ? icon('check', 14) : '';
        btn.appendChild(check);
      }
      btn.addEventListener('click', () => {
        if (!isSub) hideMenu();
        else hideMenu();
        if (item.onClick) item.onClick();
      });
    }
    container.appendChild(btn);
  }
}

function openSubmenu(parentBtn, items) {
  removeSubmenu();
  const el = document.createElement('div');
  el.className = 'menu opening';
  buildItems(el, items, true);
  card.appendChild(el);
  submenuEl = el;

  const cr = card.getBoundingClientRect();
  const pr = parentBtn.getBoundingClientRect();
  const mr = el.getBoundingClientRect();
  let left = pr.right - cr.left + 4;
  let top = pr.top - cr.top - 6;
  if (left + mr.width > cr.width - 8) left = pr.left - cr.left - mr.width - 4;
  if (top + mr.height > cr.height - 8) top = cr.height - mr.height - 8;
  el.style.left = Math.max(8, left) + 'px';
  el.style.top = Math.max(8, top) + 'px';
}

export function showMenu(items, { x, y } = {}) {
  hideMenu();
  root.innerHTML = '';
  buildItems(root, items, false);
  root.hidden = false;
  root.classList.remove('opening');
  void root.offsetWidth;
  root.classList.add('opening');

  const cr = card.getBoundingClientRect();
  const mr = root.getBoundingClientRect();
  let left = x;
  let top = y;
  if (left + mr.width > cr.width - 8) left = Math.max(8, cr.width - mr.width - 8);
  if (top + mr.height > cr.height - 8) top = Math.max(8, cr.height - mr.height - 8);
  root.style.left = Math.max(8, left) + 'px';
  root.style.top = Math.max(8, top) + 'px';

  setTimeout(() => {
    document.addEventListener('pointerdown', outside, true);
    bound = true;
  }, 0);
}
