// Тихое уведомление внизу карточки.
let el = null;
let timer = null;

export function toast(message, ms = 2200) {
  if (!el) el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  // Перезапуск анимации
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  clearTimeout(timer);
  timer = setTimeout(() => {
    el.hidden = true;
  }, ms);
}
