(() => {
  const root = document.querySelector('.promo-showcase');
  if (!root) return;
  const slides = [...root.querySelectorAll('.promo-slide')];
  const dots = [...root.querySelectorAll('[data-promo-dot]')];
  const current = root.querySelector('[data-promo-current]');
  const pauseButton = root.querySelector('[data-promo-pause]');
  if (slides.length < 2) return;
  let active = 0, timer = null, paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const show = (index) => {
    active = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => {
      const selected = i === active;
      slide.classList.toggle('is-active', selected);
      slide.setAttribute('aria-hidden', String(!selected));
      slide.inert = !selected;
    });
    dots.forEach((dot, i) => {
      const selected = i === active;
      dot.classList.toggle('is-active', selected);
      dot.setAttribute('aria-pressed', String(selected));
    });
    if (current) current.textContent = String(active + 1).padStart(2, '0');
  };
  const stop = () => { if (timer) window.clearInterval(timer); timer = null; };
  const start = () => {
    stop();
    if (!paused && !document.hidden) timer = window.setInterval(() => show(active + 1), 6500);
    if (pauseButton) {
      pauseButton.textContent = paused ? '▶' : 'Ⅱ';
      pauseButton.setAttribute('aria-label', paused ? 'Resume automatic sliding' : 'Pause automatic sliding');
    }
  };
  root.querySelector('[data-promo-prev]')?.addEventListener('click', () => { show(active - 1); start(); });
  root.querySelector('[data-promo-next]')?.addEventListener('click', () => { show(active + 1); start(); });
  dots.forEach((dot) => dot.addEventListener('click', () => { show(Number(dot.dataset.promoDot)); start(); }));
  pauseButton?.addEventListener('click', () => { paused = !paused; start(); });
  root.addEventListener('mouseenter', stop);
  root.addEventListener('mouseleave', start);
  root.addEventListener('focusin', stop);
  root.addEventListener('focusout', start);
  document.addEventListener('visibilitychange', start);
  show(0); start();
})();