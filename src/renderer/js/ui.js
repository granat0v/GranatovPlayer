/* Мелкие помощники интерфейса: DOM, тосты, кейкапы, модалка. */
(function () {
  const GS = (window.GS = window.GS || {});

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const el = (tag, cls, html) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html != null) node.innerHTML = html;
    return node;
  };

  const esc = (str) =>
    String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ─────────── Тосты ─────────── */
  const toast = (text, kind = 'info', ms = 2600) => {
    const host = $('#toasts');
    if (!host) return;
    const icons = { info: 'i', ok: '✓', warn: '!', err: '×' };
    const node = el('div', `toast toast--${kind}`, `<span class="toast__icon">${icons[kind] || 'i'}</span><span>${esc(text)}</span>`);
    host.appendChild(node);
    setTimeout(() => {
      node.classList.add('is-out');
      setTimeout(() => node.remove(), 320);
    }, ms);
    while (host.children.length > 3) host.firstElementChild.remove();
  };

  /* ─────────── Бинды: подписи клавиш ─────────── */
  const KEY_LABELS = {
    CommandOrControl: 'Ctrl',
    Control: 'Ctrl',
    Super: 'Win',
    Meta: 'Win',
    Plus: '+',
    Space: 'Space',
    Up: '↑',
    Down: '↓',
    Left: '←',
    Right: '→',
    Escape: 'Esc',
    Return: 'Enter'
  };

  const keyParts = (accelerator) =>
    String(accelerator || '')
      .split('+')
      .map((p) => p.trim())
      .filter(Boolean);

  const keyLabel = (part) => KEY_LABELS[part] || part;

  const renderKeys = (host, accelerator, small) => {
    if (!host) return;
    const parts = keyParts(accelerator);
    host.innerHTML = '';
    host.dataset.keys = accelerator || '';
    if (!parts.length) {
      host.appendChild(el('span', `keycap${small ? ' keycap--small' : ''}`, '—'));
      return;
    }
    parts.forEach((part, i) => {
      if (i) host.appendChild(el('span', 'keycap keycap--plus', '+'));
      host.appendChild(el('span', `keycap${small ? ' keycap--small' : ''}`, esc(keyLabel(part))));
    });
  };

  /* ─────────── Модалка ─────────── */
  let modalCloser = null;
  const closeModal = () => {
    const modal = $('#modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    $('#modalBody').innerHTML = '';
    $('#modalFoot').innerHTML = '';
    modalCloser = null;
  };

  const modal = ({ title, body, actions = [] }) => {
    const node = $('#modal');
    if (!node) return;
    $('#modalTitle').textContent = title || '';
    const bodyHost = $('#modalBody');
    bodyHost.innerHTML = typeof body === 'string' ? body : '';
    if (body && typeof body !== 'string') bodyHost.appendChild(body);
    const foot = $('#modalFoot');
    foot.innerHTML = '';
    actions.forEach((action) => {
      const btn = el('button', `btn btn--${action.kind || 'ghost'}`, esc(action.label));
      btn.addEventListener('click', () => {
        if (action.onClick) action.onClick();
        if (action.keepOpen !== true) closeModal();
      });
      foot.appendChild(btn);
    });
    node.hidden = false;
    modalCloser = closeModal;
  };

  $$('#modal [data-close]').forEach((node) => node.addEventListener('click', closeModal));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalCloser) {
      e.preventDefault();
      modalCloser();
    }
  });

  /* ─────────── Прочее ─────────── */
  const resLabel = (w, h) => `${w}×${h}`;

  const shortExe = (exe) => {
    const value = Array.isArray(exe) ? exe[0] : exe;
    return String(value || '').replace(/\.exe$/i, '').replace(/-Win64-Shipping$/i, '');
  };

  GS.ui = { $, $$, el, esc, sleep, toast, renderKeys, keyParts, keyLabel, modal, closeModal, resLabel, shortExe };
})();
