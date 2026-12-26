(() => {
  const root = document.querySelector('.promo-showcase');
  if (!root) return;
  const track = root.querySelector('[data-promo-track]');
  const dotsHost = root.querySelector('.promo-dots');
  const counterTotal = root.querySelector('.promo-counter');
  const endpoint = 'https://command-centre.arftech.com.ng/public/promotional-posts?destination=homepage';
  const showcaseStyles = document.createElement('link');
  showcaseStyles.rel = 'stylesheet';
  showcaseStyles.href = '/homepage-promo-showcase.css?v=20261226-fresh-feed-cross-browser-1';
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
    return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w2000';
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
        player.dataset.src = 'https://drive.google.com/file/d/' + encodeURIComponent(driveId) + '/preview?autoplay=1&mute=1&loop=1';
        player.title = String(post.imageAlt || post.title || 'ARFTECH promotional video');
        player.loading = 'eager';
        player.allow = 'autoplay; fullscreen; picture-in-picture';
        player.allowFullscreen = true;
        player.referrerPolicy = 'strict-origin-when-cross-origin';
        player.setAttribute('frameborder', '0');
        media.append(player);
      } else {
        const video = document.createElement('video');
        video.src = sourceUrl;
        video.controls = false;
        video.preload = 'auto';
        video.playsInline = true;
        video.autoplay = true;
        video.loop = true;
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
    const body = document.createElement('p');
    body.className = 'hero-lead';
    body.textContent = String(post.body || post.title || '');
    copy.append(body);
    panel.append(media, copy);
    const destination = safeLink(post.destinationUrl);
    if (destination) {
      const link = document.createElement('a');
      link.className = 'promo-managed-link';
      link.href = destination;
      link.setAttribute('aria-label', String(post.title || 'Open promotional destination'));
      link.append(panel);
      article.append(link);
    } else article.append(panel);
    return article;
  };
  const loadManagedPosts = async () => {
    try {
      // Keep this cross-origin request CORS-simple: Cache-Control and Pragma are not safelisted request headers and trigger a preflight that the public API intentionally does not allow. The Fetch cache mode bypasses browser caching without adding those headers.\n      const response = await fetch(endpoint, { headers: { Accept: 'application/json' }, mode: 'cors', credentials: 'omit', cache: 'no-store' });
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
    // Choose every slide independently at random; never immediately repeat the current slide.
    let active = root.classList.contains('has-managed-promotions') && slides.length > 1
      ? Math.floor(Math.random() * slides.length)
      : 0;
    const randomNext = () => {
      if (slides.length < 2) return active;
      const candidate = Math.floor(Math.random() * (slides.length - 1));
      return candidate >= active ? candidate + 1 : candidate;
    };
    let timer = null;
    let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const show = index => {
      active = (index + slides.length) % slides.length;
      slides.forEach((slide, i) => {
        const selected = i === active;
        slide.classList.toggle('is-active', selected);
        slide.setAttribute('aria-hidden', String(!selected));
        slide.inert = !selected;
        const frame = slide.querySelector('iframe');
        if (frame) {
          if (selected && frame.dataset.src && frame.getAttribute('src') !== frame.dataset.src) frame.src = frame.dataset.src;
          if (!selected && frame.getAttribute('src') && frame.getAttribute('src') !== 'about:blank') frame.src = 'about:blank';
        }
        const video = slide.querySelector('video');
        if (!selected) {
          if (video) { video.pause(); video.muted = true; }
        } else if (video) {
          video.muted = true;
          video.play().catch(() => {});
        }
      });
      const nextVideo = slides[(active + 1) % slides.length]?.querySelector('video');
      if (nextVideo && nextVideo.preload !== 'auto') { nextVideo.preload = 'auto'; nextVideo.load(); }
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
      if (!paused && !document.hidden && slides.length > 1) timer = window.setInterval(() => show(randomNext()), 16000);
      if (pauseButton) {
        pauseButton.textContent = paused ? '▶' : 'Ⅱ';
        pauseButton.setAttribute('aria-label', paused ? 'Resume automatic sliding' : 'Pause automatic sliding');
      }
    };
    root.querySelector('[data-promo-prev]')?.addEventListener('click', () => { show(randomNext()); start(); });
    root.querySelector('[data-promo-next]')?.addEventListener('click', () => { show(randomNext()); start(); });
    dots.forEach(dot => dot.addEventListener('click', () => { show(Number(dot.dataset.promoDot)); start(); }));
    pauseButton?.addEventListener('click', () => { paused = !paused; start(); });
    document.addEventListener('visibilitychange', start);
    show(active);
    start();
  };
  loadManagedPosts().finally(initialise);
})();