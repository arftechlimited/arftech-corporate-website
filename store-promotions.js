(() => {
  "use strict";
  const root=document.querySelector(".store-promo-showcase");
  const stage=root?.querySelector("[data-store-promo-stage]");
  if(!root||!stage)return;
  const catalogueBase=(document.querySelector('meta[name="arftech-catalogue-api-base"]')?.content||"https://catalogue-api.arftech.com.ng").trim().replace(/\/+$/,"");
  const promoEndpoint="https://api.arftech.com.ng/public/promotional-posts";
  const safeHttps=value=>{try{const u=new URL(String(value||""),location.href);return u.protocol==="https:"?u.href:""}catch{return ""}};
  const driveId=value=>{try{const u=new URL(String(value||""));return /(^|\.)drive\.google\.com$/i.test(u.hostname)?(u.pathname.match(/\/file\/d\/([^/]+)/)?.[1]||u.searchParams.get("id")||""):""}catch{return ""}};
  const mediaUrl=value=>{const u=safeHttps(value);if(!u)return "";const id=driveId(u);return id?"https://drive.google.com/thumbnail?id="+encodeURIComponent(id)+"&sz=w2000":u};
  const videoUrl=value=>{const u=safeHttps(value);if(!u)return "";const id=driveId(u);if(id)return "https://drive.google.com/file/d/"+encodeURIComponent(id)+"/preview?autoplay=1&mute=1";return /\.(mp4|webm|ogg|mov)(?:[?#]|$)/i.test(u)?u:""};
  const make=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n};
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let sequence=[],active=0,timer=0,observer=null,hidden=false;
  const shuffle=a=>{const x=a.slice();for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]]}return x};
  const svgCard=(title,body,kind)=>({type:"graphic",title,body,kind,key:"graphic-"+kind});
  function classify(post){
    const words=(String(post.title||"")+" "+String(post.body||"")).toLowerCase();
    return /future|next generation|innovation|innovate|digital|technology|infrastructure|artificial intelligence|\bai\b|africa|nigeria|connected|tomorrow|global|world/.test(words)?"future":"motivation";
  }
  function productsFromCards(){return [...document.querySelectorAll("#store-products .store-product-card")].map((card,i)=>{const name=card.querySelector(".store-product-copy h3")?.textContent?.trim()||"";const image=card.querySelector(".store-product-main-image")?.currentSrc||card.querySelector(".store-product-main-image")?.src||"";const productId=card.querySelector("[data-open-product-id]")?.dataset.openProductId||"";return name&&image?[{type:"image",source:image,name,productId,key:"card-"+i,product:true}]:[]}).flat()}
  function productItems(data){
    const out=[];(Array.isArray(data)?data:[]).forEach((p,i)=>{const name=String(p?.name||"").trim();if(!name)return;const id=String(p.id||p._id||name+i);(Array.isArray(p.imageUrls)?p.imageUrls:[]).forEach((u,j)=>{const src=mediaUrl(u);if(src)out.push({type:"image",source:src,name,productId:id,key:id+"-i"+j,product:true})});const v=videoUrl(p.videoUrl);if(v)out.push({type:"video",source:v,name,productId:id,key:id+"-v",product:true})});return out}
  function promoItems(posts){return (Array.isArray(posts)?posts:[]).filter(p=>p&&["image","video","animation","text"].includes(p.mediaType)).map((p,i)=>{const type=p.mediaType==="text"?"graphic":p.mediaType==="video"?"video":"image";const src=type==="video"?videoUrl(p.mediaUrl):mediaUrl(p.mediaUrl);if(type!=="graphic"&&!src)return null;return {type,source:src,title:String(p.title||"ARFTECH"),body:String(p.body||""),alt:String(p.imageAlt||p.title||"ARFTECH visual"),fit:p.mediaFit==="cover"?"cover":"contain",kind:classify(p),key:"post-"+(p.id||i),destination:safeHttps(p.destinationUrl),destinationSection:String(p.destinationSection||p.destinationType||"")}}).filter(Boolean)}
  function compose(products,posts){
    const byProduct=new Map();
    products.filter(x=>x.product&&x.type==="image").forEach(item=>{
      if(!byProduct.has(item.name))byProduct.set(item.name,[]);
      byProduct.get(item.name).push(item);
    });
    const imagePool=shuffle([...byProduct.values()].map(images=>shuffle(images)[0]));
    const videoPool=shuffle(products.filter(x=>x.product&&x.type==="video"));
    const motivationPool=shuffle(posts.filter(x=>x.kind==="motivation"));
    if(!motivationPool.length)motivationPool.push(svgCard("Progress begins with practical ideas.","Build skills. Solve real problems. Create opportunities that move communities forward.","motivation"));
    if(!imagePool.length)return [];
    const rounds=Math.max(1,Math.ceil(imagePool.length/2),motivationPool.length,videoPool.length);
    const result=[];
    for(let round=0;round<rounds;round++){
      const first=imagePool[(round*2)%imagePool.length];
      let second=imagePool[(round*2+1)%imagePool.length];
      if(second?.name===first?.name&&imagePool.length>1)second=imagePool[(round*2+2)%imagePool.length];
      if(first)result.push(first);
      if(second)result.push(second);
      result.push(motivationPool[round%motivationPool.length]);
      const video=videoPool[round%Math.max(1,videoPool.length)];
      if(video)result.push(video);
      else {
        const extra=imagePool[(round*2+2)%imagePool.length];
        if(extra)result.push(extra);
      }
    }
    return result;
  }
  function renderGraphic(item,visual){
    visual.classList.add("store-promo-vision-visual");
    const art=make("div","store-cinematic-art");
    art.setAttribute("aria-hidden","true");
    art.innerHTML='<svg viewBox="0 0 1200 700" role="img" aria-label="Animated connected technology network"><defs><radialGradient id="cinGlow"><stop stop-color="#20d978" stop-opacity=".8"/><stop offset="1" stop-color="#20d978" stop-opacity="0"/></radialGradient></defs><g fill="none" stroke="#20d978" stroke-opacity=".35"><circle cx="600" cy="330" r="170"/><circle cx="600" cy="330" r="260"/><circle cx="600" cy="330" r="350"/></g><path d="M600 40V620M250 330H950M350 80 850 580M850 80 350 580" stroke="#fff" stroke-opacity=".16"/><path d="M570 170 630 190 670 250 650 300 690 350 650 410 620 490 585 470 550 410 520 350 535 290 500 235 530 190Z" fill="#20d978" fill-opacity=".18" stroke="#20d978" stroke-width="4"/><g fill="#20d978"><circle cx="600" cy="330" r="12"/><circle cx="350" cy="80" r="7"/><circle cx="850" cy="580" r="7"/><circle cx="950" cy="330" r="7"/><circle cx="250" cy="330" r="7"/></g><circle cx="600" cy="330" r="90" fill="url(#cinGlow)"/></svg>';
    visual.append(art);
    const copy=make("div","store-promo-copy store-vision-copy");
    const h=make("h2");h.textContent=item.title;copy.append(h);
    if(item.body){const p=make("p");p.textContent=item.body;copy.append(p)}
    return copy;
  }
  function renderItem(item){
    const slide=make("article","store-promo-slide is-active");
    const visual=make("div","store-promo-visual");
    if(item.type==="image"){
      const img=make("img");img.src=item.source;img.alt=item.product?item.name:item.alt||item.title;img.loading="eager";img.decoding="async";img.fetchPriority="high";img.referrerPolicy="no-referrer";img.style.objectFit=item.product?"contain":(item.fit||"cover");img.addEventListener("error",advance,{once:true});visual.append(img);
    }else if(item.type==="video"){
      if(/drive\.google\.com\/file\/d\/[^/]+\/preview/i.test(item.source)){
        const frame=make("iframe");frame.src=item.source;frame.title=(item.name||item.title||"ARFTECH showcase video")+" — Google Drive";frame.allow="fullscreen";frame.allowFullscreen=true;frame.loading="eager";visual.append(frame);
      }else{
        const v=make("video");v.src=item.source;v.muted=true;v.defaultMuted=true;v.playsInline=true;v.autoplay=true;v.loop=true;v.controls=false;v.preload="auto";v.setAttribute("aria-label",item.name||item.title||"ARFTECH showcase video");v.addEventListener("error",advance,{once:true});visual.append(v);
      }
    }else if(item.type==="graphic"){
      const copy=renderGraphic(item,visual);slide.append(visual,copy);return slide;
    }
    if(item.product){const copy=make("div","store-promo-copy");const h=make("h2");h.textContent=item.name;copy.append(h);slide.append(visual,copy)}
    else {const copy=make("div","store-promo-copy store-vision-copy");const h=make("h2");h.textContent=item.title||"ARFTECH";copy.append(h);if(item.body){const p=make("p");p.textContent=item.body;copy.append(p)}slide.append(visual,copy)}
    const productId=item.productId||"";
    const destination=item.product&&productId?"/store.html?product="+encodeURIComponent(productId):item.destination||"";
    if(destination){
      slide.classList.add("store-promo-slide-clickable");
      slide.tabIndex=0;
      slide.setAttribute("role","link");
      slide.setAttribute("aria-label",item.product?"View "+item.name+" product details":"Open "+(item.title||"featured promotion"));
      const openDestination=()=>{window.location.href=destination;};
      slide.addEventListener("click",event=>{if(event.target.closest("a,button"))return;openDestination();});
      slide.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();openDestination();}});
      if(item.type==="video"&&!/drive\\.google\\.com\\/file\\/d\\/[^/]+\\/preview/i.test(item.source)){
        const tap=make("button","store-promo-tap-target");
        tap.type="button";tap.setAttribute("aria-label",item.product?"View "+item.name+" product details":"Open featured promotion");
        tap.addEventListener("click",openDestination);
        visual.append(tap);
      }
    }
    return slide;
  }
  function preloadNext(){if(sequence.length<2)return;const next=sequence[(active+1)%sequence.length];if(next.type==="image"){const img=new Image();img.decoding="async";img.src=next.source}}
  function show(){if(!sequence.length||hidden)return;stage.replaceChildren(renderItem(sequence[active]));const v=stage.querySelector("video");if(v){const p=v.play();if(p?.catch)p.catch(()=>{})}preloadNext();if(timer)clearTimeout(timer);if(!reduced)timer=setTimeout(advance,sequence[active].type==="video"?18000:12000)}
  function advance(){if(!sequence.length)return;if(timer)clearTimeout(timer);active=(active+1)%sequence.length;show()}
  function render(products,posts){const next=compose(products,promoItems(posts));if(!next.length)return false;if(observer)observer.disconnect();sequence=next;active=0;show();return true}
  async function load(){
    const productPromise=fetch(catalogueBase+"/public/catalogue/products",{headers:{Accept:"application/json"},mode:"cors",credentials:"omit",cache:"default"}).then(r=>r.ok?r.json():Promise.reject()).catch(()=>({products:[]}));
    const postPromise=fetch(promoEndpoint,{headers:{Accept:"application/json"},mode:"cors",credentials:"omit",cache:"no-cache"}).then(r=>r.ok?r.json():Promise.reject()).catch(()=>({posts:[]}));
    const [catalogue,promos]=await Promise.all([productPromise,postPromise]);
    const products=productItems(catalogue.products);if(!products.length)products.push(...productsFromCards());
    if(render(products,promos.posts))return;
    const productRoot=document.querySelector("#store-products");
    if(productRoot&&"MutationObserver"in window){observer=new MutationObserver(()=>{const cards=productsFromCards();if(cards.length){render(cards,promos.posts);observer.disconnect()}});observer.observe(productRoot,{childList:true,subtree:true})}
    else render([],promos.posts);
  }
  document.addEventListener("visibilitychange",()=>{hidden=document.hidden;if(hidden){if(timer)clearTimeout(timer);stage.querySelector("video")?.pause()}else if(sequence.length)show()});
  load();
})();