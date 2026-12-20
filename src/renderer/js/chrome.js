// Хром окна: перетаскивание, ручки размера, кнопки, индикатор режима нажатий.
import { get, set } from './state.js';
import { icon } from './icons.js';
import { schedule } from './regions.js';

const card = document.getElementById('card');
const chrome = document.getElementById('chrome');
const statusDot = document.getElementById('statusDot');

let activeDrag = null; // 'drag' | 'resize'

function setDot(interactive, override) {
  if (!statusDot) return;
  const mode = get('clickMode');
  let cls = 'brand-dot';
  let title = 'Клики проходят сквозь';
  if (override) {
    title = 'Интерактивность закреплена';
    cls += ' solid';
  } else if (mode === 'interactive') {
    title = 'Интерактивный режим';
    cls += ' solid';
  } else if (mode === 'passthrough') {
    title = 'Сквозной режим';
    cls += ' dim';
  } else if (interactive) {
    title = 'Интерактивно';
    cls += ' solid';
  } else {
    title = 'Клики проходят сквозь (авто)';
    cls += ' ring';
  }
  statusDot.className = cls;
  statusDot.title = title;
}

export function initChrome() {
  const btnPin = document.getElementById('btnPin');
  const btnSettings = document.getElementById('btnSettings');
  const btnHide = document.getElementById('btnHide');

  btnPin.innerHTML = icon('ontop');
  btnSettings.innerHTML = icon('sliders');
  btnHide.innerHTML = icon('hide');

  btnPin.setAttribute('aria-pressed', String(!!get('alwaysOnTop')));
  btnPin.addEventListener('click', async () => {
    const next = !get('alwaysOnTop');
    const r = await set('alwaysOnTop', next);
    if (r.ok) btnPin.setAttribute('aria-pressed', String(next));
  });

  btnSettings.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('gp:open-settings'));
  });

  btnHide.addEventListener('click', () => window.gp.window.hide());

  // Перетаскивание за верхнюю панель.
  chrome.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('button, input, .no-drag')) return;
    e.preventDefault();
    startDrag('drag', null, e);
  });

  // Ручки изменения размера — в прозрачном отступе вокруг карточки.
  for (const hnd of card.querySelectorAll('.hnd')) {
    hnd.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      startDrag('resize', hnd.dataset.handle, e);
    });
  }

  function startDrag(kind, handle, e) {
    activeDrag = kind;
    const target = e.currentTarget;
    try {
      target.setPointerCapture(e.pointerId);
    } catch (_) {
      /* capture необязателен */
    }
    if (kind === 'drag') window.gp.chrome.dragStart(e.screenX, e.screenY);
    else window.gp.chrome.resizeStart(handle, e.screenX, e.screenY);

    const end = (ev) => {
      if (ev && ev.pointerId !== undefined) {
        try {
          target.releasePointerCapture(ev.pointerId);
        } catch (_) {
          /* уже отпущено */
        }
      }
      finishDrag();
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
    };
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  }

  function finishDrag() {
    if (!activeDrag) return;
    const kind = activeDrag;
    activeDrag = null;
    if (kind === 'drag') window.gp.chrome.dragEnd();
    else {
      window.gp.chrome.resizeEnd();
      window.gp.overlay.saveModeSize(
        document.getElementById('card').dataset.mode || 'empty'
      );
      schedule();
    }
  }

  // Esc отменяет перетаскивание.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && activeDrag) {
        finishDrag();
      }
    },
    true
  );

  // Индикатор режима нажатий.
  window.gp.passthrough.get().then((s) => setDot(s.interactive, s.override));
  window.gp.passthrough.onState((s) => setDot(s.interactive, s.override));
  window.gp.settings.onChanged(({ key }) => {
    if (key === 'clickMode') {
      window.gp.passthrough.get().then((s) => setDot(s.interactive, s.override));
    }
  });

  // Полноэкранный режим.
  window.gp.window.onFullscreen((isFs) => {
    document.body.classList.toggle('is-fullscreen', isFs);
    schedule();
  });
}
