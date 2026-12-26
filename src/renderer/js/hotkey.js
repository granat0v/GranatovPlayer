/* Запись горячей клавиши из интерфейса и проверка комбинации. */
(function () {
  const GS = (window.GS = window.GS || {});

  const CODE_MAP = {
    Space: 'Space',
    Tab: 'Tab',
    Backspace: 'Backspace',
    Enter: 'Return',
    NumpadEnter: 'Return',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Insert: 'Insert',
    Delete: 'Delete',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\',
    Backquote: '`'
  };

  const keyFromEvent = (e) => {
    const code = e.code || '';
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (/^Numpad[0-9]$/.test(code)) return 'num' + code.slice(6);
    if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
    return CODE_MAP[code] || null;
  };

  const isModifier = (code) =>
    ['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight', 'CapsLock'].includes(code);

  const fromEvent = (e) => {
    const key = keyFromEvent(e);
    if (!key) return null;
    const parts = [];
    if (e.ctrlKey) parts.push('CommandOrControl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    if (e.metaKey) parts.push('Super');
    parts.push(key);
    return parts.join('+');
  };

  const RESERVED = ['Alt+F4', 'Super+L', 'Super+D', 'Alt+Tab', 'CommandOrControl+Alt+Delete'];

  const validate = (accelerator) => {
    if (!accelerator) return { ok: false, error: 'Пустая комбинация' };
    const parts = String(accelerator).split('+').filter(Boolean);
    if (parts.length < 1) return { ok: false, error: 'Пустая комбинация' };
    if (RESERVED.includes(accelerator)) return { ok: false, error: 'Системная комбинация — Windows её перехватит' };
    if (parts.length === 1 && /[0-9]/.test(parts[0])) {
      return { ok: false, error: 'Одна цифра может мешать в игре — добавьте модификатор' };
    }
    return { ok: true };
  };

  /** Запись бинда. onPreview(accelerator|null) — живое превью, onDone(acc) — результат. */
  const capture = ({ onPreview, onDone }) => {
    const onKeyDown = (event) => {
      if (isModifier(event.code) && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        stop();
        if (onDone) onDone(null);
        return;
      }
      const acc = fromEvent(event);
      if (!acc) return;
      if (onPreview) onPreview(acc);
      stop();
      if (onDone) onDone(acc);
    };

    const stop = () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return stop;
  };

  GS.hotkey = { capture, fromEvent, validate, keyFromEvent };
})();
