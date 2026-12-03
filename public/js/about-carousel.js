(() => {
  const carousel = document.querySelector('[data-about-carousel]');
  if (!carousel) return;

  const slides = [...carousel.querySelectorAll('[data-slide]')];
  const dots = [...carousel.querySelectorAll('[data-goto]')];
  const toggle = carousel.querySelector('[data-toggle]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let current = 0;
  let timer = null;
  let paused = reducedMotion;
  let hovered = false;
  let focused = false;

  function show(index) {
    current = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => {
      slide.hidden = i !== current;
      slide.classList.toggle('is-active', i === current);
    });
    dots.forEach((dot, i) => {
      if (i === current) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
  }

  function stop() {
    window.clearInterval(timer);
    timer = null;
  }

  function start() {
    stop();
    if (!paused && !hovered && !focused && !document.hidden) {
      timer = window.setInterval(() => show(current + 1), 6000);
    }
  }

  function setPaused(value) {
    paused = value;
    toggle.textContent = paused ? 'Play' : 'Pause';
    toggle.setAttribute('aria-label', paused ? 'Play photo rotation' : 'Pause photo rotation');
    start();
  }

  carousel.querySelector('[data-prev]').addEventListener('click', () => { show(current - 1); start(); });
  carousel.querySelector('[data-next]').addEventListener('click', () => { show(current + 1); start(); });
  dots.forEach((dot) => dot.addEventListener('click', () => { show(Number(dot.dataset.goto)); start(); }));
  toggle.addEventListener('click', () => setPaused(!paused));
  carousel.addEventListener('pointerenter', () => { hovered = true; stop(); });
  carousel.addEventListener('pointerleave', () => { hovered = false; start(); });
  carousel.addEventListener('focusin', () => { focused = true; stop(); });
  carousel.addEventListener('focusout', (event) => {
    if (!carousel.contains(event.relatedTarget)) { focused = false; start(); }
  });
  document.addEventListener('visibilitychange', start);
  setPaused(paused);
})();
