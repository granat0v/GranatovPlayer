/* Мелкие элементы интерфейса: тосты, модалка, кейкапы, глиссер меню. */
(function () {
  const GS = (window.GS = window.GS || {});
  const $ = (id) => document.getElementById(id);

  const TITLES = {
    F1: 'F1',
    F2: 'F2',
    F3: 'F3',
    F4: 'F4',
    F5: 'F5',
    F6: 'F6',
    F7: 'F7',
    F8: 'F8',
    F9: 'F9',
    F10: 'F10',
    F11: 'F11',
    F12: 'F12',
    Escape: 'Esc',
    Space: 'Пробел',
    Insert: 'Ins',
    Delete: 'Del',
    Home: 'Home',
    End: 'End',
    PageUp: 'PgUp',
    PageDown: 'PgDn',
    Up: '↑',
    Down: '↓',
    Left: '←',
    Right: '→',
    Tab: 'Tab',
    Enter: 'Enter',
    Backspace: 'Backspace',
    CommandOrControl: 'Ctrl',
    Control: 'Ctrl',
    Alt: 'Alt',
    Shift: 'Shift',
    Super: 'Win',
    Meta: 'Win',
    Plus: '+'
  };

  const MODIFIERS = ['CommandOrControl', 'Control', 'Ctrl', 'Alt', 'Shift', 'Super', 'Meta'];

  const normalizeAccelerator = (input) => {
    if (!input) return '';
    const parts = String(input)
      .split('+')
      .map((part) => part.trim())
      .filter(Boolean);
    const mods = parts.filter((part) => MODIFIERS.includes(part));
    const keys = parts.filter((part) => !MODIFIERS.includes(part));
    const ordered = ['CommandOrControl', 'Control', 'Ctrl', 'Alt', 'Shift', 'Super', 'Meta'].filter((mod) =>
      mods.some((item) => item === mod || (mod === 'Control' && item === 'Ctrl') || (mod === 'Super' && item === 'Meta'))
    );
    return [...ordered, ...keys].join('+');
  };

  const splitAccelerator = (accelerator) => {
    if (!accelerator) return [];
    return normalizeAccelerator(accelerator).split('+');
  };

  const labelFor = (part) => TITLES[part] || (part.length === 1 ? part.toUpperCase() : part);

  /** Разметка кейкапов: `Ctrl + F8`. */
  const keysHTML = (accelerator, size) => {
    const parts = splitAccelerator(accelerator);
    if (!parts.length) return '<span class="keycap' + (size ? ' keycap--' + size : '') + '">—</span>';
    const cls = size === 'sm' ? 'keycap keycap--sm' : 'keycap';
    const plus = '<span class="keycap-plus">+</span>';
    return parts.map((part) => `<span class="${cls}">${labelFor(part)}</span>`).join(plus);
  };

  const toast = (message, kind = 'info') => {
    const host = $('toasts');
    if (!host) return;
    const icons = { ok: '✓', warn: '!', err: '×', info: '•' };
    const node = document.createElement('div');
    node.className = `toast toast--${kind}`;
    node.innerHTML = `<span class="toast__icon">${icons[kind] || icons.info}</span><span>${message}</span>`;
    host.appendChild(node);
    const ttl = kind === 'err' ? 6200 : 3600;
    setTimeout(() => {
      node.classList.add('is-out');
      setTimeout(() => node.remove(), 260);
    }, ttl);
    while (host.children.length > 3) host.firstElementChild.remove();
  };

  const modal = {
    open({ title, body, confirm, cancel, danger, onConfirm }) {
      const root = $('modal');
      if (!root) return null;
      $('modalTitle').textContent = title || '';
      $('modalBody').innerHTML = body || '';
      const foot = $('modalFoot');
      foot.innerHTML = `<button class="btn btn--ghost" data-modal="cancel">${cancel || 'Отмена'}</button>
        <button class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-modal="ok">${confirm || 'Понятно'}</button>`;
      const ok = foot.querySelector('[data-modal="ok"]');
      foot.querySelector('[data-modal="cancel"]').onclick = () => modal.close();
      ok.onclick = () => {
        modal.close();
        if (typeof onConfirm === 'function') onConfirm();
      };
      root.hidden = false;
      setTimeout(() => ok.focus(), 40);
      return root;
    },
    close() {
      const root = $('modal');
      if (root) root.hidden = true;
    }
  };

  /** Глиссер меню: позиция считается от реального layout, без измерений по тексту. */
  const moveGlider = (activeButton) => {
    const glider = $('navGlider');
    const nav = $('nav');
    if (!glider || !nav || !activeButton) return;
    const navBox = nav.getBoundingClientRect();
    const box = activeButton.getBoundingClientRect();
    glider.style.setProperty('--y', `${Math.round(box.top - navBox.top)}px`);
    glider.style.height = `${Math.round(box.height)}px`;
  };

  const pulseKey = (accelerator) => {
    const caps = document.querySelectorAll('.bind-pill__caps .keycap');
    caps.forEach((cap, index) => {
      setTimeout(() => {
        cap.classList.add('is-live');
        setTimeout(() => cap.classList.remove('is-live'), 380);
      }, index * 70);
    });
  };

  const flashNumber = (node) => {
    if (!node) return;
    node.classList.remove('is-flip');
    void node.offsetWidth;
    node.classList.add('is-flip');
  };

  const escapeHTML = (value) =>
    String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

  GS.ui = { toast, modal, keysHTML, splitAccelerator, normalizeAccelerator, labelFor, moveGlider, pulseKey, flashNumber, escapeHTML, $ };
})();
