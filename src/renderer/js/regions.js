// Регионы, в которых оверлей перехватывает мышь.
// Основной процесс опрашивает курсор и включает пропуск кликов
// вне этих прямоугольников — прозрачный отступ окна остаётся «сквозным».
const card = document.getElementById('card');

let pending = false;

export function refresh() {
  const rects = [];
  const cr = card.getBoundingClientRect();
  rects.push({ x: cr.left, y: cr.top, w: cr.width, h: cr.height });

  if (card.classList.contains('handles-on')) {
    for (const hnd of card.querySelectorAll('.hnd')) {
      const r = hnd.getBoundingClientRect();
      if (r.width && r.height) rects.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
  }
  window.gp.regions.set(rects);
}

export function schedule() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    refresh();
  });
}

export function initRegions() {
  const observer = new ResizeObserver(() => schedule());
  observer.observe(card);
  // Классы карточки меняют набор регионов (handles-on и т.п.).
  const mo = new MutationObserver(() => schedule());
  mo.observe(card, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', () => schedule());
  window.gp.window.onResized(() => schedule());
  schedule();
}
