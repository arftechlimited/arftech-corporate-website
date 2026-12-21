(() => {
  const root = document.querySelector('.store-promo-showcase');
  if (!root) return;
  const stage = root.querySelector('[data-store-promo-stage]');
  const promoEndpoint = 'https://api.arftech.com.ng/public/promotional-posts';
  const catalogueEndpoint = (document.querySelector('meta[name="arftech-catalogue-api-base"]')?.content || 'https://catalogue-api.arftech.com.ng').replace(/\/$/, '') + '/public/catalogue/products';
  const safeUrl = value => { if (!value) return ''; try { const u = new URL(value, location.href); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
  const videoUrl = value => {
    const url = safeUrl(value); if (!url) return '';
    try { const u = new URL(url); const id = u.hostname === 'drive.google.com' ? (u.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || u.searchParams.get('id')) : ''; if (id) return 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(id); return /\.(mp4|webm|ogg)(?:[?#]|$)/i.test(url) ? url : ''; } catch { return ''; }
  };
  const make = (tag, cls, value) => { const n = document.createElement(tag); if (cls) n.className = cls; if (value) n.textContent = String(value); return n; };
  const buildSlide = item => {
    const slide = make('article','store-promo-slide'); slide.setAttribute('aria-hidden','true');
    const visual = make('div','store-promo-visual');
    const image = safeUrl(item.mediaUrl || item.image);
    const video = item.mediaType === 'video' ? videoUrl(item.mediaUrl || item.video) : '';
    if (video) {
      const player = document.createElement('video'); player.src = video; player.muted = true; player.defaultMuted = true; player.playsInline = true; player.autoplay = true; player.loop = false; player.controls = false; player.preload = 'auto'; player.setAttribute('aria-label',(item.title || 'Product showcase') + ' video'); visual.append(player);
    } else if (image) {
      const img = document.createElement('img'); img.src = image; img.alt = String(item.imageAlt || item.title || 'ARFTECH product'); img.loading = 'lazy'; img.decoding = 'async'; img.fetchPriority = 'low'; visual.append(img);
    } else {
      visual.classList.add('store-promo-text-visual'); visual.append(make('b','',item.title || 'Technology moving forward'));
    }
    const copy = make('div','store-promo-copy');
    const heading = make('h2','',item.title || 'Discover products and practical solutions'); copy.append(heading);
    const description = String(item.body || item.description || '').trim();
    if (description) copy.append(make('p','',description.length > 190 ? description.slice(0,187).trimEnd() + '…' : description));
    slide.append(visual,copy); return slide;
  };
  const loadExamples = async () => {
    try {
      const r = await fetch(catalogueEndpoint,{headers:{Accept:'application/json'},mode:'cors',credentials:'omit',cache:'no-cache'}); if (!r.ok) return [];
      const data = await r.json(); if (!Array.isArray(data.products)) return [];
      const out=[];
      for (const p of data.products) {
        const title=String(p?.name || 'Featured product'), description=String(p?.shortDescription || p?.description || p?.details || '');
        const images=Array.isArray(p?.imageUrls)?p.imageUrls:[];
        const image=images.map(safeUrl).find(Boolean);
        const video=videoUrl(p?.videoUrl);
        if (video) out.push({title,body:description,mediaType:'video',mediaUrl:video});
        if (image) out.push({title,body:description,mediaType:'image',mediaUrl:image,imageAlt:title});
        if (out.length>=12) break;
      }
      return out;
    } catch { return []; }
  };
  const initialise = items => {
    if (!items.length) return;
    const slides=items.map(buildSlide); stage.replaceChildren(...slides);
    let active=0,timer=0;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pauseVideos=except => slides.forEach((s,i)=>{const v=s.querySelector('video');if(v&&i!==except){v.pause();try{v.currentTime=0;}catch{}}});
    const show=index=>{
      active=(index+slides.length)%slides.length; pauseVideos(active);
      slides.forEach((s,i)=>{s.classList.toggle('is-active',i===active);s.setAttribute('aria-hidden',String(i!==active));s.inert=i!==active;});
      const video=slides[active].querySelector('video');
      if(video){video.currentTime=0;const play=video.play();if(play&&play.catch)play.catch(()=>{});}
      if(timer)clearTimeout(timer);
      if(!reduced&&slides.length>1)timer=setTimeout(()=>show(active+1),video?6500:7600);
    };
    document.addEventListener('visibilitychange',()=>{if(document.hidden){if(timer)clearTimeout(timer);pauseVideos(-1);}else{const v=slides[active].querySelector('video');if(v){const p=v.play();if(p&&p.catch)p.catch(()=>{});}if(!reduced&&slides.length>1)timer=setTimeout(()=>show(active+1),v?6500:7600);}});
    show(0);
  };
  Promise.all([
    fetch(promoEndpoint,{headers:{Accept:'application/json'},mode:'cors',credentials:'omit',cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(d=>Array.isArray(d.posts)?d.posts.filter(p=>p&&['image','video','animation','text'].includes(p.mediaType)&&(p.mediaType==='text'||safeUrl(p.mediaUrl))).slice(0,10):[]).catch(()=>[]),
    loadExamples()
  ]).then(([posts,examples])=>{const combined=[...posts,...examples].slice(0,20);if(combined.length)initialise(combined);});
})();