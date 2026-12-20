// Бегущая строка: включается только когда текст реально не влезает.
export function updateMarquee(wrapper) {
  if (!wrapper) return;
  const first = wrapper.firstElementChild;
  const second = wrapper.children[1];
  if (!first || !second) return;

  // Вторая копия текста — для бесшовной прокрутки.
  second.textContent = first.textContent;

  const overflow = first.scrollWidth - wrapper.clientWidth;
  if (overflow > 8) {
    const gap = 28;
    const distance = first.scrollWidth + gap;
    wrapper.style.setProperty('--marquee-dur', Math.max(6, distance / 34) + 's');
    wrapper.classList.add('scrolling');
  } else {
    wrapper.classList.remove('scrolling');
  }
}
