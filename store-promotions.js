(() => {
  const root = document.querySelector('.store-promo-showcase');
  if (!root) return;
  const stage = root.querySelector('[data-store-promo-stage]');
  const dotsHost = root.querySelector('[data-store-promo-dots]');
  const counter = root.querySelector('[data-store-promo-count]');
  const endpoint = 'https://api.arftech.com.ng/public/promotional-posts';
  const safeUrl = value => {
    if (!value) return '';
    try { const url = new URL(value, location.href); return url.protocol === 'https:' ? url.href : ''; }
    catch { return ''; }
  };
  const text = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = String(value || '');
    return node;
  };
  const buildSlide = post => {
    const slide = document.createElement('article');
    slide.className = 'store-promo-slide';
    slide.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('div');
    copy.className = 'store-promo-copy';
    copy.append(text('span', 'store-promo-eyebrow', 'ARFTECH • FEATURED'));
    copy.append(text('h2', '', post.title || 'Featured product'));
    if (post.body) copy.append(text('p', '', post.body));
    const destination = safeUrl(post.destinationUrl);
    if (destination) {
      const cta = text('a', 'store-promo-cta', post.buttonLabel || 'Explore this feature');
      cta.href = destination;
      cta.append(text('span', '', '↗'));
      copy.append(cta);
    } else {
      const cta = text('a', 'store-promo-cta', 'Explore the collection');
      cta.href = '#catalogue';
      cta.append(text('span', '', '↗'));
      copy.append(cta);
    }
    const visual = document.createElement('div');
    visual.className = 'store-promo-visual';
    if ((post.mediaType === 'image' || post.mediaType === 'animation') && safeUrl(post.mediaUrl)) {
      const img = document.createElement('img');
      img.src = safeUrl(post.mediaUrl);
      img.alt = String(post.imageAlt || post.title || 'Featured ARFTECH product');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.style.objectFit = post.mediaFit === 'contain' ? 'contain' : 'cover';
      visual.append(img);
    } else if (post.mediaType === 'video' && safeUrl(post.mediaUrl)) {
      const video = document.createElement('video');
      video.src = safeUrl(post.mediaUrl);
      video.controls = true;
      video.playsInline = true;
      video.preload = 'metadata';
      visual.append(video);
    } else {
      visual.classList.add('store-promo-text-visual');
      visual.append(text('span', '', 'ARFTECH'), text('b', '', post.title || 'FEATURED SOLUTIONS'));
    }
    slide.append(copy, visual);
    return slide;
  };
  const initialise = posts => {
    if (!posts.length) return;
    const slides = posts.map(buildSlide);
    stage.replaceChildren(...slides);
    dotsHost.replaceChildren(...slides.map((_, index) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', 'Show promotion ' + (index + 1));
      dot.setAttribute('aria-pressed', 'false');
      dot.addEventListener('click', () => show(index));
      return dot;
    }));
    const dots = [...dotsHost.children];
    let active = 0;
    let timer = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const show = index => {
      const previous = active;
      active = (index + slides.length) % slides.length;
      slides.forEach((slide, i) => {
        slide.classList.toggle('is-active', i === active);
        slide.classList.toggle('is-entering', i === active && i !== previous);
        slide.setAttribute('aria-hidden', String(i !== active));
        slide.inert = i !== active;
      });
      dots.forEach((dot, i) => {
        dot.classList.toggle('is-active', i === active);
        dot.setAttribute('aria-pressed', String(i === active));
      });
      counter.textContent = String(active + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0');
    };
    const stop = () => { if (timer) window.clearInterval(timer); timer = 0; };
    const start = () => {
      stop();
      if (!reduced && slides.length > 1 && !document.hidden) timer = window.setInterval(() => show(active + 1), 6500);
    };
    root.querySelector('[data-store-promo-prev]').addEventListener('click', () => { show(active - 1); start(); });
    root.querySelector('[data-store-promo-next]').addEventListener('click', () => { show(active + 1); start(); });
    root.addEventListener('mouseenter', stop);
    root.addEventListener('mouseleave', start);
    root.addEventListener('focusin', stop);
    root.addEventListener('focusout', start);
    document.addEventListener('visibilitychange', start);
    show(0);
    start();
  };
  fetch(endpoint, { headers: { Accept: 'application/json' }, mode: 'cors', credentials: 'omit', cache: 'no-cache' })
    .then(response => { if (!response.ok) throw new Error('Promotions unavailable'); return response.json(); })
    .then(data => {
      const posts = Array.isArray(data.posts) ? data.posts.filter(post =>
        post && ['image', 'video', 'animation', 'text'].includes(post.mediaType) &&
        (post.mediaType === 'text' || safeUrl(post.mediaUrl))
      ).slice(0, 20) : [];
      initialise(posts);
    })
    .catch(() => { /* Keep the attractive local fallback if the feed is temporarily unavailable. */ });
})();