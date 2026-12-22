/* 手機／平板的列印頁（2026-12-22 Molly・iPhone 主畫面 App）
   原因：系統裡每一種列印（報價單、驗收單、Run Card、月結單…）都是 window.open 開一個空白視窗再列印。
   電腦上那是新分頁、可以關；iPhone「加到主畫面」的 App 沒有分頁列，開出去就沒有 ✕、回不來。
   作法：觸控裝置不開新視窗，改在廠務最上層頁面蓋一張列印頁，上方固定「✕ 關閉」與「列印／存 PDF」。
   各頁原本的 window.open('','_blank') 不用改——這裡接手空白網址的 window.open。電腦完全不受影響。 */
(function(){
  const touch=(navigator.maxTouchPoints||0)>0 && !!(window.matchMedia && matchMedia('(pointer:coarse)').matches);
  if(!touch || window.__npwPrint) return;
  window.__npwPrint=true;
  let host=window;
  try{ while(host.parent!==host && host.parent.document) host=host.parent; }catch(_){}   // 走到同網域的最上層
  const D=host.document, ID='npw-print';
  const nativeOpen=window.open.bind(window);

  // 文件裡寫給 html／body 的樣式，改套到列印頁自己的外框
  const reSel=css=>css.replace(/:root(?=\s*[{,])/g,'.ps-body').replace(/(^|[\s,{}>])(?:html|body)(?=[\s,{.:>])/g,'$1.ps-body');

  const PG_CSS='.ps-pg{--k:var(--kp);margin:0 auto}.ps-pg>*{transform-origin:0 0;margin:0!important;zoom:1!important;break-before:auto!important;break-after:auto!important;break-inside:auto!important;page-break-before:auto!important;page-break-after:auto!important;page-break-inside:auto!important}'
    +'.ps-pg>.page{width:730px!important;height:auto!important;padding:0!important;overflow:visible!important}'
    +'@media screen{.ps-pg{width:var(--w);height:var(--h)}}'
    +'@media print and (orientation:landscape){.ps-pg{--k:var(--kl)}}'
    +'@media print{.ps-pg{overflow:hidden;break-inside:avoid}.ps-pg+.ps-pg{break-before:page;page-break-before:always}}';
  function openSheet(){
    const old=D.getElementById(ID); if(old) old.remove();
    const oldTitle=D.title;
    const box=D.createElement('div'); box.id=ID;
    box.innerHTML='<style class="ps-top">'
      +'#'+ID+'{position:fixed;inset:0;z-index:2147483000;background:#d6d4cc;display:flex;flex-direction:column}'
      +'#'+ID+' .ps-bar{flex:none;display:flex;align-items:center;gap:10px;background:#0e2415;border-bottom:2px solid #b8893a;padding:calc(8px + env(safe-area-inset-top,0px)) 12px 8px;font:15px/1.4 -apple-system,"PingFang TC","Noto Sans TC",sans-serif}'
      +'#'+ID+' .ps-bar button{min-height:44px;padding:0 16px;border-radius:10px;font:inherit;font-weight:600;white-space:nowrap}'
      +'#'+ID+' .ps-x{background:transparent;color:#e7c47d;border:1px solid #b8893a}'
      +'#'+ID+' .ps-go{background:#b8893a;color:#fff;border:0;margin-left:auto}'
      +'#'+ID+' .ps-tag{color:#e7c47d;font-size:13px}'
      +'#'+ID+' .ps-view{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch}'
      +'@media print{html,body{display:block!important;position:static!important;height:auto!important;min-height:0!important;width:auto!important;overflow:visible!important;margin:0!important;padding:0!important;background:#fff!important}'
      +'body>*:not(#'+ID+'){display:none!important}'
      +'#'+ID+'{position:static!important;display:block!important;background:#fff!important}'
      +'#'+ID+' .ps-bar{display:none!important}#'+ID+' .ps-view{overflow:visible!important}}'
      +'</style><style class="ps-page"></style>'
      +'<div class="ps-bar"><button type="button" class="ps-x">✕ 關閉</button><span class="ps-tag"></span><button type="button" class="ps-go">列印／存 PDF</button></div>'
      +'<div class="ps-view"><div class="ps-root"></div></div>';
    D.body.appendChild(box);
    const root=box.querySelector('.ps-root').attachShadow({mode:'open'});
    const view=box.querySelector('.ps-view');
    let buf='', closed=false, asked=false;

    /* 固定版面的頁（報價單 .cpage、驗收單 .vpage、通路報價單 .page）：每頁外面包一個實際大小的框，裡面用 transform 縮。
       WebKit（iPhone／iPad）列印的換算（2026-12-22 用 WebKit 實測＋Molly 手機截圖量測）：
         版面寬＝可印寬(pt)×1.25，內容更寬才會再縮；所以「把內容縮窄」時，一頁能放的高度(px)也跟著變少，光調比例會一直差一點。
         iPhone 直式 A4 可印約 495×695pt → 619×869px；橫式約 742×448pt → 927×560px。下面的上限再各留約 6% 餘裕。 */
    function boxPages(){
      root.querySelectorAll('.cpage,.vpage,.page').forEach(pg=>{
        let b=pg.parentElement;
        if(!b || !b.classList.contains('ps-pg')){ b=D.createElement('div'); b.className='ps-pg'; pg.before(b); b.append(pg); }
        const w=pg.offsetWidth, h=pg.offsetHeight; if(!w||!h) return;
        b.style.setProperty('--w',w+'px'); b.style.setProperty('--h',h+'px');
        b.style.setProperty('--kp',Math.min(1,600/w,815/h).toFixed(4)); b.style.setProperty('--kl',Math.min(1,900/w,520/h).toFixed(4));
      });
    }
    function fit(){
      const wrap=root.querySelector('.ps-wrap'), b=root.querySelector('.ps-body'); if(!b) return;
      b.style.transform='none'; b.style.width='794px'; wrap.style.height=''; boxPages();
      const W=Math.max(794,b.scrollWidth), vw=view.clientWidth, s=Math.min(1,(vw-12)/W);
      b.style.width=W+'px';
      b.style.transform='translateX('+Math.max(0,(vw-W*s)/2)+'px) scale('+s+')';
      wrap.style.height=Math.ceil(b.offsetHeight*s)+'px';
    }
    function render(){
      const d=new DOMParser().parseFromString(buf,'text/html');
      const base=d.querySelector('base') ? d.baseURI : document.baseURI;
      let auto=false;
      d.querySelectorAll('script').forEach(s=>{ if(/print\s*\(/.test(s.textContent)) auto=true; s.remove(); });
      const tag=d.querySelector('.pvtag'); box.querySelector('.ps-tag').textContent=tag?tag.textContent:'';
      d.querySelectorAll('.noprint,.ps-printbar').forEach(n=>n.remove());   // 上方已經有同樣的按鈕
      let css='', page='';
      d.querySelectorAll('style').forEach(s=>{ css+=s.textContent+'\n'; s.remove(); });
      css=css.replace(/\/\*[\s\S]*?\*\//g,'').replace(/@page[^{]*\{[^}]*\}/g,m=>{ page+=m; return ''; });
      box.querySelector('.ps-page').textContent=page;
      d.querySelectorAll('link[rel="stylesheet"]').forEach(l=>{ css='@import url("'+new URL(l.getAttribute('href'),base).href+'");\n'+css; l.remove(); });
      d.querySelectorAll('img[src]').forEach(i=>{ i.src=new URL(i.getAttribute('src'),base).href; });
      const inline=d.body.getAttribute('style')||'';
      root.innerHTML='<style>'+reSel(css)+'</style>'
        +'<style>:host{all:initial;display:block}.ps-wrap{overflow:hidden}.ps-body{transform-origin:0 0;background:#fff;color:#000}'
        +PG_CSS
        +'@media print{.ps-pg{width:calc(var(--w)*var(--k));height:calc(var(--h)*var(--k))}.ps-pg>*{transform:scale(var(--k))}.ps-wrap{height:auto!important;overflow:visible!important}.ps-body{transform:none!important;width:auto!important}}</style>'
        +'<div class="ps-wrap"><div class="ps-body" style="'+inline.replace(/"/g,'&quot;')+'">'+d.body.innerHTML+'</div></div>';
      if(d.title) D.title=d.title;   // 存 PDF 的預設檔名
      fit();
      root.querySelectorAll('img').forEach(i=>{ if(!i.complete) i.addEventListener('load',fit,{once:true}); });
      if(auto) print(350);
    }
    function print(ms){
      if(asked) return; asked=true;
      const wait=Promise.race([Promise.all([...root.querySelectorAll('img')].map(i=>i.decode?i.decode().catch(()=>{}):0)), new Promise(r=>setTimeout(r,2000))]);
      wait.then(()=>setTimeout(()=>{ asked=false; if(!closed) host.print(); }, ms||0));
    }
    function close(){ if(closed) return; closed=true; host.removeEventListener('resize',fit); box.remove(); D.title=oldTitle; }
    box.querySelector('.ps-x').onclick=close;
    box.querySelector('.ps-go').onclick=()=>host.print();   // 直接在點擊裡叫列印，iOS 才不會擋
    host.addEventListener('resize',fit);

    const doc={ open(){ buf=''; return doc; }, write(...a){ buf+=a.join(''); clearTimeout(doc._t); doc._t=setTimeout(()=>{ if(!closed) render(); },0); },
      close(){ clearTimeout(doc._t); if(!closed) render(); }, set title(t){ D.title=t; }, get title(){ return D.title; } };
    return { document:doc, print:()=>print(0), focus(){}, close, get closed(){ return closed; } };
  }

  /* 同一個原因的另外兩種：①點照片放大 ②下載檔案——在主畫面 App 裡也會跳到沒有 ✕ 的畫面（data: 圖片則是點了沒反應）。 */
  function isImg(u){ return /^data:image\//.test(u) || /\.(png|jpe?g|gif|webp|heic)([?#]|$)/i.test(u); }
  function panel(html){   // 有 ✕ 的全螢幕面板
    const o=D.createElement('div'); o.className='npw-panel';
    o.style.cssText='position:fixed;inset:0;z-index:2147483001;background:rgba(20,18,10,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:70px 14px 24px;font:16px/1.7 -apple-system,"PingFang TC","Noto Sans TC",sans-serif;color:#fff;text-align:center';
    o.innerHTML='<button type="button" class="npw-x" style="position:absolute;top:calc(12px + env(safe-area-inset-top,0px));left:12px;min-height:44px;padding:0 16px;border-radius:10px;background:#0e2415;color:#e7c47d;border:1px solid #b8893a;font:inherit;font-weight:600">✕ 關閉</button>'+html;
    o.querySelector('.npw-x').onclick=()=>o.remove(); D.body.appendChild(o); return o;
  }
  function showImg(u){ const o=panel('<img alt="" style="max-width:100%;max-height:100%;object-fit:contain">'); o.querySelector('img').src=u; return { closed:false, close(){ o.remove(); }, focus(){} }; }
  window.open=function(url,...rest){ url=url?String(url):''; if(!url) return openSheet(); if(isImg(url)) return showImg(url); return nativeOpen(url,...rest); };

  // 下載：iPhone 主畫面 App 改叫系統的「分享／儲存到檔案」面板，存完或取消都留在原畫面
  const app=navigator.standalone===true && typeof navigator.canShare==='function';
  const blobs=new Map(), mk=URL.createObjectURL.bind(URL);
  if(app) URL.createObjectURL=function(b){ const u=mk(b); if(b instanceof Blob){ blobs.set(u,b); if(blobs.size>8) blobs.delete(blobs.keys().next().value); } return u; };
  const nativeClick=HTMLAnchorElement.prototype.click;
  function save(a){
    const u=a.href, name=a.getAttribute('download')||decodeURIComponent(u.split(/[?#]/)[0].split('/').pop())||'檔案', plain=()=>nativeClick.call(a);
    const go=b=>{
      const f=new File([b],name,{type:b.type||'application/octet-stream'});
      if(!navigator.canShare({files:[f]})) return plain();
      navigator.share({files:[f]}).catch(e=>{
        if(e && e.name==='AbortError') return;      // 使用者按取消
        const o=panel('<div style="margin-bottom:18px;word-break:break-all">檔案準備好了<br><b></b></div><button type="button" class="npw-s" style="min-height:48px;padding:0 24px;border:0;border-radius:10px;background:#b8893a;color:#fff;font:inherit;font-weight:700">儲存／分享</button>');
        o.querySelector('b').textContent=name;
        o.querySelector('.npw-s').onclick=()=>navigator.share({files:[f]}).then(()=>o.remove()).catch(()=>{});
      });
    };
    if(blobs.has(u)) return go(blobs.get(u));
    fetch(u).then(r=>{ if(!r.ok) throw 0; return r.blob(); }).then(go).catch(plain);
  }
  if(app) HTMLAnchorElement.prototype.click=function(){ if(this.hasAttribute('download') && this.href) save(this); else nativeClick.call(this); };
  document.addEventListener('click',e=>{
    const a=e.target && e.target.closest && e.target.closest('a[href]'); if(!a || !e.isTrusted) return;
    if(app && a.hasAttribute('download')){ e.preventDefault(); save(a); }
    else if(a.target==='_blank' && isImg(a.href)){ e.preventDefault(); showImg(a.href); }
  },true);
})();
