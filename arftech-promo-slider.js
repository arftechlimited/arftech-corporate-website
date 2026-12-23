(() => {
  const root = document.querySelector('.promo-showcase');
  if (!root) return;
  const track = root.querySelector('[data-promo-track]');
  const dotsHost = root.querySelector('.promo-dots');
  const counterTotal = root.querySelector('.promo-counter');
  const endpoint = 'https://command-centre.arftech.com.ng/public/promotional-posts?destination=homepage';
  const showcaseStyles = document.createElement('link');
  showcaseStyles.rel = 'stylesheet';
  showcaseStyles.href = '/homepage-promo-showcase.css';
  document.head.append(showcaseStyles);
  const safeLink = value => {
    if (!value) return '';
    try { const url = new URL(value, location.href); return url.protocol === 'https:' ? url.href : ''; }
    catch { return ''; }
  };
  const driveFileId = value => {
    try {
      const url = new URL(value);
      if (!/(^|\.)drive\.google\.com$/i.test(url.hostname)) return '';
      return url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || url.searchParams.get('id') || '';
    } catch { return ''; }
  };
  const mediaSource = (value, mediaType) => {
    const url = safeLink(value);
    if (!url) return '';
    const id = driveFileId(url);
    if (!id) return url;
    return mediaType === 'video'
      ? 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(id)
      : 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w2000';
  };
  const makeManagedSlide = post => {
    const article = document.createElement('article');
    article.className = 'promo-slide promo-slide-managed';
    article.setAttribute('aria-hidden', 'true');
    const panel = document.createElement('div');
    panel.className = 'promo-managed-panel';
    const media = document.createElement('div');
    media.className = 'promo-managed-media';
    if (post.mediaType === 'image' || post.mediaType === 'animation') {
      const image = document.createElement('img');
      image.src = mediaSource(post.mediaUrl, post.mediaType);
      image.alt = String(post.imageAlt || post.title || 'ARFTECH promotional poster');
      image.loading = 'eager';
      image.decoding = 'async';
      image.fetchPriority = 'high';
      image.style.objectFit = 'cover';
      image.style.objectPosition = 'center';
      media.append(image);
    } else if (post.mediaType === 'video') {
      const sourceUrl = safeLink(post.mediaUrl);
      const driveId = driveFileId(sourceUrl);
      if (driveId) {
        // Google Drive's download URL often returns a confirmation/HTML page instead of
        // a playable MP4. Use Drive's supported preview player so the video renders.
        const player = document.createElement('iframe');
        player.src = 'https://drive.google.com/file/d/' + encodeURIComponent(driveId) + '/preview';
        player.title = String(post.imageAlt || post.title || 'ARFTECH promotional video');
        player.loading = 'eager';
        player.allow = 'fullscreen; picture-in-picture';
        player.allowFullscreen = true;
        player.referrerPolicy = 'strict-origin-when-cross-origin';
        player.setAttribute('frameborder', '0');
        media.append(player);
      } else {
        const video = document.createElement('video');
        video.src = sourceUrl;
        video.controls = true;
        video.preload = 'metadata';
        video.playsInline = true;
        video.muted = true;
        video.defaultMuted = true;
        video.setAttribute('muted', '');
        video.setAttribute('playsinline', '');
        video.setAttribute('aria-label', String(post.imageAlt || post.title || 'ARFTECH promotional video'));
        video.addEventListener('error', () => {
          const notice = document.createElement('p');
          notice.className = 'promo-video-fallback';
          notice.textContent = 'This video could not be loaded. Please try again later.';
          media.replaceChildren(notice);
        }, { once: true });
        media.append(video);
      }
    } else {
      media.classList.add('promo-managed-text-media');
      media.setAttribute('aria-hidden', 'true');
      media.textContent = 'ARFTECH';
    }
    const copy = document.createElement('div');
    copy.className = 'promo-managed-copy';
    const eyebrow = document.createElement('div');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = 'ARFTECH • FEATURED';
    const heading = document.createElement('h2');
    heading.textContent = String(post.title || 'ARFTECH announcement');
    const body = document.createElement('p');
    body.className = 'hero-lead';
    body.textContent = String(post.body || '');
    copy.append(eyebrow, heading);
    if (post.body) copy.append(body);
    panel.append(media, copy);
    const destination = safeLink(post.destinationUrl);
    if (destination && post.mediaType !== 'video') {
      const link = document.createElement('a');
      link.className = 'promo-managed-link';
      link.href = destination;
      link.setAttribute('aria-label', String(post.title || 'Open ARFTECH announcement'));
      link.append(panel);
      article.append(link);
    } else article.append(panel);
    return article;
  };
  const loadManagedPosts = async () => {
    try {
      const response = await fetch(endpoint, { headers: { Accept: 'application/json' }, mode: 'cors', credentials: 'omit', cache: 'no-cache' });
      if (!response.ok) return;
      const data = await response.json();
      const posts = Array.isArray(data.posts) ? data.posts.filter(post =>
        post && ['image', 'video', 'animation', 'text'].includes(post.mediaType) &&
        (post.mediaType === 'text' || safeLink(post.mediaUrl))
      ).slice(0, 20) : [];
      if (!posts.length) return;
      root.classList.add('has-managed-promotions');
      track.replaceChildren(...posts.map(makeManagedSlide));
      dotsHost.replaceChildren(...posts.map((_, index) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.dataset.promoDot = String(index);
        dot.setAttribute('aria-label', 'Show slide ' + (index + 1));
        dot.setAttribute('aria-pressed', 'false');
        return dot;
      }));
    } catch {
      // The original static hero remains available if the publishing API is offline.
    }
  };
  const initialise = () => {
    const slides = [...root.querySelectorAll('.promo-slide')];
    const dots = [...root.querySelectorAll('[data-promo-dot]')];
    const current = root.querySelector('[data-promo-current]');
    const pauseButton = root.querySelector('[data-promo-pause]');
    if (!slides.length) return;
    let active = 0, timer = null;
    let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const show = index => {
      active = (index + slides.length) % slides.length;
      slides.forEach((slide, i) => {
        const selected = i === active;
        slide.classList.toggle('is-active', selected);
        slide.setAttribute('aria-hidden', String(!selected));
        slide.inert = !selected;
        if (!selected) slide.querySelector('video')?.pause();
      });
      dots.forEach((dot, i) => {
        const selected = i === active;
        dot.classList.toggle('is-active', selected);
        dot.setAttribute('aria-pressed', String(selected));
      });
      if (current) current.textContent = String(active + 1).padStart(2, '0');
      if (counterTotal) counterTotal.innerHTML = '<span data-promo-current>' + String(active + 1).padStart(2, '0') + '</span> / ' + String(slides.length).padStart(2, '0');
    };
    const stop = () => { if (timer) window.clearInterval(timer); timer = null; };
    const start = () => {
      stop();
      if (!paused && !document.hidden && slides.length > 1) timer = window.setInterval(() => show(active + 1), 6500);
      if (pauseButton) {
        pauseButton.textContent = paused ? '▶' : 'Ⅱ';
        pauseButton.setAttribute('aria-label', paused ? 'Resume automatic sliding' : 'Pause automatic sliding');
      }
    };
    root.querySelector('[data-promo-prev]')?.addEventListener('click', () => { show(active - 1); start(); });
    root.querySelector('[data-promo-next]')?.addEventListener('click', () => { show(active + 1); start(); });
    dots.forEach(dot => dot.addEventListener('click', () => { show(Number(dot.dataset.promoDot)); start(); }));
    pauseButton?.addEventListener('click', () => { paused = !paused; start(); });
    root.addEventListener('mouseenter', stop);
    root.addEventListener('mouseleave', start);
    root.addEventListener('focusin', stop);
    root.addEventListener('focusout', start);
    document.addEventListener('visibilitychange', start);
    show(0);
    start();
  };
  loadManagedPosts().finally(initialise);
})();