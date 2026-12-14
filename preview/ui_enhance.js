/* 廠務 APP 共用介面強化（v4.80，Molly 2026-12-14）
   1) 客戶／經銷商／公司下拉：可以點開選，也可以直接打字搜尋。
      做法：原本的 <select> 保留在原地（值、onchange、程式讀寫都照舊），上面疊一個可打字的框；
      選好後把值寫回 <select> 並觸發 change，所以各頁原本的邏輯完全不用改。
      只套用在 id 含 client／cust／dealer／company 的下拉，或標了 data-ss 的下拉；標 data-no-ss 的不套。
   2) 數字欄（type=number，且 min≥0）在手機上直接跳數字鍵盤。
   index.html 與 quote/index.html 共用這一檔。 */
(function () {
  if (window.__npUiEnh) return; window.__npUiEnh = true;
  var ID_RE = /client|cust|dealer|company/i;
  var css = '.ss-wrap{position:relative;display:inline-block;vertical-align:middle;min-width:140px;}'
    + '.ss-wrap.ss-blk{display:block;}'
    + 'select.ss-hidden{position:absolute !important;left:0;top:0;width:1px !important;height:1px !important;opacity:0 !important;pointer-events:none !important;}'
    + '.ss-inp{width:100% !important;box-sizing:border-box;padding-right:26px !important;margin:0 !important;cursor:text;}'
    + '.ss-arr{position:absolute;right:9px;top:50%;transform:translateY(-50%);font-size:11px;color:#8a7a5a;cursor:pointer;user-select:none;}'
    + '.ss-pop{position:fixed;z-index:30000;background:#fff;border:1px solid #d9cfb8;border-radius:8px;box-shadow:0 8px 22px rgba(0,0,0,.14);max-height:280px;overflow:auto;font-size:14px;}'
    + '.ss-it{padding:8px 11px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}'
    + '.ss-it.act{background:#f3ead6;}.ss-it.on{font-weight:700;}.ss-it.dis{color:#aaa;cursor:default;}'
    + '.ss-none{padding:9px 11px;color:#999;}';
  var st = document.createElement('style'); st.textContent = css; (document.head || document.documentElement).appendChild(st);
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function want(sel) {
    if (sel.__ss || sel.multiple || sel.size > 1 || sel.hasAttribute('data-no-ss')) return false;
    return sel.hasAttribute('data-ss') || ID_RE.test(sel.id || '');
  }
  function textOf(sel) { var o = sel.options[sel.selectedIndex]; return o ? o.text : ''; }
  function enhance(sel) {
    if (!want(sel) || !sel.parentNode) return;
    sel.__ss = true;
    var blk = getComputedStyle(sel).display === 'block' || /width:\s*100%/.test(sel.getAttribute('style') || '');
    var wrap = document.createElement('span'); wrap.className = 'ss-wrap' + (blk ? ' ss-blk' : '');
    var cs = sel.style; ['flex', 'width', 'minWidth', 'maxWidth', 'margin', 'marginTop', 'marginBottom'].forEach(function (k) { if (cs[k]) wrap.style[k] = cs[k]; });
    sel.parentNode.insertBefore(wrap, sel); wrap.appendChild(sel);
    sel.classList.add('ss-hidden'); sel.tabIndex = -1;
    var inp = document.createElement('input'); inp.type = 'text'; inp.autocomplete = 'off';
    inp.className = (sel.className || '').replace(/\bss-hidden\b/, '') + ' ss-inp'; inp.placeholder = '打字搜尋，或點開選';
    if (sel.getAttribute('style')) inp.setAttribute('style', sel.getAttribute('style'));
    var arr = document.createElement('span'); arr.className = 'ss-arr'; arr.textContent = '▾';
    var pop = document.createElement('div'); pop.className = 'ss-pop'; pop.hidden = true;
    wrap.appendChild(inp); wrap.appendChild(arr); document.body.appendChild(pop);
    var items = [], act = -1;
    function sync() { if (!document.body.contains(sel)) { pop.remove(); return; } if (document.activeElement !== inp) inp.value = textOf(sel); inp.disabled = sel.disabled; }
    sel.__ssSync = sync;
    function place() { var r = inp.getBoundingClientRect(); pop.style.left = r.left + 'px'; pop.style.minWidth = r.width + 'px'; var below = window.innerHeight - r.bottom; if (below < 200 && r.top > below) { pop.style.top = ''; pop.style.bottom = (window.innerHeight - r.top + 2) + 'px'; } else { pop.style.bottom = ''; pop.style.top = (r.bottom + 2) + 'px'; } }
    function mark() { for (var i = 0; i < pop.children.length; i++) pop.children[i].classList.toggle('act', i === act); var a = pop.children[act]; if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest' }); }
    function render(q) {
      q = String(q || '').trim().toLowerCase(); items = [];
      for (var i = 0; i < sel.options.length; i++) { var o = sel.options[i]; if (o.hidden) continue; if (!q || o.text.toLowerCase().indexOf(q) >= 0 || String(o.value).toLowerCase().indexOf(q) >= 0) items.push(o); }
      pop.innerHTML = items.length ? items.map(function (o, i) { return '<div class="ss-it' + (o.value === sel.value ? ' on' : '') + (o.disabled ? ' dis' : '') + '" data-i="' + i + '">' + (esc(o.text) || '&nbsp;') + '</div>'; }).join('') : '<div class="ss-none">找不到符合的項目</div>';
      act = -1; for (var k = 0; k < items.length; k++) { if (items[k].value === sel.value && !q) { act = k; break; } }
      if (act < 0 && q) { for (var j = 0; j < items.length; j++) { if (!items[j].disabled) { act = j; break; } } }
      mark();
    }
    function open() { if (sel.disabled) return; render(''); place(); pop.hidden = false; try { inp.select(); } catch (e) {} }
    function close() { pop.hidden = true; sync(); }
    function pick(o) { if (!o || o.disabled) return; var ch = sel.value !== o.value; sel.value = o.value; close(); inp.blur(); if (ch) sel.dispatchEvent(new Event('change', { bubbles: true })); }
    inp.addEventListener('focus', open);
    inp.addEventListener('click', function () { if (pop.hidden) open(); });
    arr.addEventListener('mousedown', function (e) { e.preventDefault(); if (pop.hidden) { inp.focus(); } else close(); });
    inp.addEventListener('input', function () { render(inp.value); place(); pop.hidden = false; });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (pop.hidden) open(); act = Math.min(items.length - 1, act + 1); mark(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); act = Math.max(0, act - 1); mark(); }
      else if (e.key === 'Enter') { if (!pop.hidden && items[act]) { e.preventDefault(); pick(items[act]); } }
      else if (e.key === 'Escape') { if (!pop.hidden) { e.preventDefault(); e.stopPropagation(); close(); } }
      else if (e.key === 'Tab') close();
    });
    pop.addEventListener('mousedown', function (e) { e.preventDefault(); var d = e.target.closest('.ss-it'); if (d) pick(items[+d.dataset.i]); });
    inp.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== inp) close(); }, 150); });
    window.addEventListener('scroll', function (e) { if (!pop.hidden && e.target !== pop && !pop.contains(e.target)) place(); }, true);
    window.addEventListener('resize', function () { if (!pop.hidden) place(); });
    new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    sel.addEventListener('change', sync);
    sync();
  }
  function scan() {
    var ss = document.querySelectorAll('select'); for (var i = 0; i < ss.length; i++) enhance(ss[i]);
    var ns = document.querySelectorAll('input[type=number]:not([inputmode])');
    // 只套在不會填負數的欄（有 min 且 ≥0）：手機數字鍵盤沒有負號，避免擋到要填負數的調整欄
    for (var j = 0; j < ns.length; j++) { var mn = ns[j].getAttribute('min'); if (mn === null || !(+mn >= 0)) continue; var st2 = String(ns[j].step || ''); ns[j].setAttribute('inputmode', (st2 === '' || st2 === '1') ? 'numeric' : 'decimal'); }
  }
  var pend = false;
  function later() { if (pend) return; pend = true; setTimeout(function () { pend = false; scan(); }, 120); }
  function start() {
    scan();
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    // 程式直接改 select.value（沒觸發 change）時，顯示文字也要跟上
    setInterval(function () { var ss = document.querySelectorAll('select.ss-hidden'); for (var i = 0; i < ss.length; i++) if (ss[i].__ssSync) ss[i].__ssSync(); }, 700);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
