(() => {
  const root = document.querySelector('.store-promo-showcase');
  if (!root) return;
  const stage = root.querySelector('[data-store-promo-stage]');
  const dotsHost = root.querySelector('[data-store-promo-dots]');
  const counter = root.querySelector('[data-store-promo-count]');
  const promoEndpoint = 'https://api.arftech.com.ng/public/promotional-posts';
  const catalogueEndpoint = (document.querySelector('meta[name="arftech-catalogue-api-base"]')?.content || 'https://catalogue-api.arftech.com.ng').replace(/\/$/, '') + '/public/catalogue/products';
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
  const videoUrl = value => {
    const url = safeUrl(value);
    if (!url) return '';
    try {
      const parsed = new URL(url);
      const id = parsed.hostname === 'drive.google.com' ? (parsed.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || parsed.searchParams.get('id')) : '';
      if (id) return 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(id);
      return /\.(mp4|webm|ogg)(?:[?#]|$)/i.test(url) ? url : '';
    } catch { return ''; }
  };
  const buildSlide = post => {
    const slide = document.createElement('article');
    slide.className = 'store-promo-slide';
    slide.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('div');
    copy.className = 'store-promo-copy';
    const heading = text('h2', '', post.title || 'Discover products and practical solutions.');
    copy.append(heading);
    if (post.body) copy.append(text('p', '', post.body));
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
    } else if (post.mediaType === 'video' && videoUrl(post.mediaUrl)) {
      const video = document.createElement('video');
      video.src = videoUrl(post.mediaUrl);
      video.controls = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.setAttribute('aria-label', (post.title || 'ARFTECH product') + ' video');
      visual.append(video);
    } else {
      visual.classList.add('store-promo-text-visual');
      visual.append(text('b', '', post.title || 'ARFTECH'));
    }
    slide.append(copy, visual);
    return slide;
  };
  const loadCatalogueExamples = async () => {
    try {
      const response = await fetch(catalogueEndpoint, { headers: { Accept: 'application/json' }, mode: 'cors', credentials: 'omit', cache: 'no-cache' });
      if (!response.ok) return [];
      const data = await response.json();
      if (!Array.isArray(data.products)) return [];
      const examples = [];
      for (const product of data.products) {
        const name = String(product?.name || 'Featured product');
        const images = Array.isArray(product?.imageUrls) ? product.imageUrls : [];
        const image = images.map(safeUrl).find(Boolean);
        const video = videoUrl(product?.videoUrl);
        if (image) examples.push({ title: name, body: '', mediaType: 'image', mediaUrl: image, imageAlt: name });
        if (video) examples.push({ title: name + ' — product video', body: '', mediaType: 'video', mediaUrl: video });
        if (examples.some(item => item.mediaType === 'image') && examples.some(item => item.mediaType === 'video')) break;
        if (examples.length >= 4) break;
      }
      return examples;
    } catch { return []; }
  };
  const initialise = posts => {
    if (!posts.length) return;
    const slides = posts.map(buildSlide);
    stage.replaceChildren(...slides);
    let active = 0;
    let timer = 0;
    const dots = slides.map((_, index) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', 'Show promotion ' + (index + 1));
      dot.setAttribute('aria-pressed', 'false');
      dot.addEventListener('click', () => { show(index); start(); });
      dotsHost.append(dot);
      return dot;
    });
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
      if (!reduced && slides.length > 1 && !document.hidden) timer = window.setInterval(() => show(active + 1), 5500);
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
  Promise.all([
    fetch(promoEndpoint, { headers: { Accept: 'application/json' }, mode: 'cors', credentials: 'omit', cache: 'no-cache' })
      .then(response => { if (!response.ok) throw new Error('Promotions unavailable'); return response.json(); })
      .then(data => Array.isArray(data.posts) ? data.posts.filter(post => post && ['image', 'video', 'animation', 'text'].includes(post.mediaType) && (post.mediaType === 'text' || safeUrl(post.mediaUrl))).slice(0, 16) : [])
      .catch(() => []),
    loadCatalogueExamples()
  ]).then(([promotions, examples]) => {
    const merged = [...promotions, ...examples].slice(0, 20);
    if (merged.length) initialise(merged);
  });
})();