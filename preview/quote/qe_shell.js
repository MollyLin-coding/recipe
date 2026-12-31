/* 廠務報價單編輯器（階段 5，2026-12-12 Molly：報價系統完全停用，報價單在廠務完成）
   計算、預覽、存檔格式沿用報價系統的程式（qs/ 底下），這支負責：
   ① 資料改讀廠務（客戶、價目、公版酒、級距）② 畫面重排成 4 段＋即時預覽＋底部總計列
   ③ 選客戶就帶齊（客戶資料、類型、價目按鈕、前標／印刷照價目、付款條件）④ 存檔前跟價目比對 ⑤ Word 下載 */

/* ---------- ① 資料 ---------- */
// 圖檔絕對網址（PDF 列印視窗是空白頁，相對路徑讀不到）
function qeAsset(n) { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'assets/' + n; }
let QE_M = null, QE_M_P = null;
function qeMasters(force) {
  if (QE_M && !force) return Promise.resolve(QE_M);
  if (QE_M_P && !force) return QE_M_P;
  // 2026-12-23：品項自己的量價級距（tier_json，1L 商務瓶用）qeMasters 沒帶 → 從主檔補到公版酒清單上
  QE_M_P = Promise.all([fxPost({ action: 'qeMasters' }), fxPost({ action: 'getMasters' }).catch(() => null)]).then(([d, mm]) => {
    QE_M_P = null;
    if (!d || !d.ok) throw new Error((d && d.error) || '讀不到廠務主檔');
    const tj = {}; ((mm && mm.ok && mm.products) || []).forEach(p => { if (p.tier_json) tj[p.product_id] = p.tier_json; });
    (d.ownbrand_products || []).forEach(p => { if (tj[p.product_id]) p.tier_json = tj[p.product_id]; });
    // 2026-12-30（Molly）：1L 商務瓶（CON）報價單品名用對外名稱「○○ 濃縮茶香檳」；轉訂單時後端 quote_name_map 對回廠務內部名「○○ 濃縮原液」（酒譜照內部名）
    (d.ownbrand_products || []).forEach(p => { if (/^CON\d/i.test(String(p.product_id || '')) && String(p.public_name || '').trim()) p.name = String(p.public_name).trim(); });
    QE_M = d; return d;
  }, e => { QE_M_P = null; throw e; });
  return QE_M_P;
}
const QE_CS_ROUTE = { getConsignCustomers: 'csGetCustomers', saveConsignCustomer: 'csSaveCustomer', saveConsignDiscount: 'csSaveDiscount', deleteConsignDiscount: 'csDeleteDiscount',
  addConsignMovement: 'csAddMovement', addConsignMovements: 'csAddMovements', getConsignInventory: 'csGetInventory', getConsignLedger: 'csGetLedger', getConsignMonthly: 'csGetMonthly',
  factoryConsignSync: 'csFactorySync', getFactoryConsignDealers: 'csGetFactoryDealers', getFactoryConsignPending: 'csGetFactoryPending', saveFactoryMap: 'csSaveFactoryMap' };
async function qeLocalRoute(p) {
  const a = p.action;
  if (a === 'getCompanyData') { const m = await qeMasters(p.refresh); return { ok: true, companies: m.companies, products: m.products, rules: m.rules || [] }; }
  if (a === 'getOwnbrandProducts') { const m = await qeMasters(); return { ok: true, products: m.ownbrand_products }; }
  if (a === 'getOwnbrandTiers') { const m = await qeMasters(); return { ok: true, tiers: m.tiers, terms: m.terms, legacy_customers: m.legacy_customers, user_emails: m.user_emails || {} }; }
  if (a === 'getCustomers') { const m = await qeMasters(); return { ok: true, customers: m.customers, aliases: m.aliases, readOnly: true }; }
  if (a === 'syncCustomerProducts') { await qeMasters(true); return { ok: true }; }
  if (a === 'nextExportVer') { return fxPost({ action: 'qeExportVer', key: p.key, filename: p.filename }); }
  if (a === 'getOrderStatusList' && QE_VIEW === 'customer') return fxPost({ action: 'qsOrderStatusList' });   // v4.64 客戶往來：訂單進度由廠務訂單算
  if (a === 'syncCalendarNow' || a === 'getOrderStatusList') return { ok: true, list: [], rows: [] };
  if (a === 'getVerifyKey') return fxPost({ action: 'qsVerifyKey', no: p.no });
  if (QE_CS_ROUTE[a]) {   // 階段 5 E：寄售帳改走廠務（參數照舊傳）
    const b = Object.assign({}, p); delete b.token; b.action = QE_CS_ROUTE[a];
    const d = await fxPost(b);
    if (!rcIsRead(a)) rcClear();   // 寫入後清讀取快取（同 fxRoute），畫面才會讀到新的
    return d;
  }
  if (a === 'listShipments') return { ok: true, shipments: [] };   // 階段 5 D：QR 驗證碼改由廠務算
  if (a === 'generateQuoteDocument' || a === 'listQuotePdfs') return { ok: false, error: '正式文件改成直接下載 Word' };
  return undefined;
}
function qeSessionExpired() {
  const el = document.getElementById('qe-expired'); if (el) el.style.display = 'flex';
}
// 報價系統其他頁面才有的函式：這裡用不到，放空殼避免出錯
// 進度（報價系統 05_orders 原樣）：只有客戶往來頁（?view=customer）用真的；其他畫面維持空殼，存單流程不受影響
const ORDER_STAGES = [['quoted', '報價中'], ['deposit', '已收訂金'], ['production', '排產中'], ['shipped', '已出貨'], ['invoiced', '已開發票'], ['paid', '已收尾款'], ['closed', '結案'], ['cancelled', '已取消']];
function stageIdx(s) { return { quoted: 1, deposit: 2, production: 3, shipped: 4, invoiced: 5, paid: 6, closed: 7 }[s] || 1; }
function effOrdStatus(st) {
  if (QE_VIEW !== 'customer') return '';
  st = st || {}; const s = st.status || 'quoted';
  if (s === 'cancelled') return s;
  const has = v => String(v == null ? '' : v).trim() !== '';
  let d = 'quoted';
  if (has(st.deposit_date)) d = 'production';
  if (has(st.ship_date_actual)) d = 'shipped';
  if (has(st.invoice_date) || has(st.invoice_no)) d = 'invoiced';
  if (has(st.final_date)) d = 'paid';
  return stageIdx(d) > stageIdx(s) ? d : s;
}
function ordPayFromQuote() { return null; }
function stageLabel(s) { if (QE_VIEW !== 'customer') return s || ''; const f = ORDER_STAGES.find(x => x[0] === s); return f ? f[1] : '報價中'; }
function shpLotText() { return ''; } function tdCacheClear() {} function tdSeed() {} function renderToday() {} function shpEnsureSideData_() {}
function ordPayloads() { return QE_VIEW === 'customer' ? [{ action: 'getQuotes', token: AUTH_TOKEN, filters: {} }, { action: 'listCustomQuotes', token: AUTH_TOKEN }, { action: 'getOrderStatusList', token: AUTH_TOKEN }] : []; } function loadFactoryLinks() { return Promise.resolve(); }
function loadOrderVerifyBadges() {} function monthlyIntervalHit() { return true; } function openOrdEdit() {}
// （階段 5 D 起驗收單模組真的載入了：openVerifyForm、openConsignVerifyForm、vm* 用真的；loadOrders 在下面驗收單段落）

/* ---------- ⑤ Word（標準單）：版面同預覽，Word 自己分頁 ---------- */
async function exportWordStd() {
  if (!editingQuoteNo || (typeof FORM_DIRTY !== 'undefined' && FORM_DIRTY)) {
    if (!confirm(editingQuoteNo ? '這張改過還沒儲存，先儲存再下載 Word？' : '這張還沒儲存（單號還不是正式的），先儲存再下載 Word？')) return;
    await saveQuote();
    if (!editingQuoteNo || FORM_DIRTY) { toast('存檔沒有成功，先不下載', 'err'); return; }
  }
  calc();
  const P = qpBigParts(buildStdDocParts());   // v5.33 Word 字級跟 PDF 一致（放大約 18%）
  const body = `<div style="font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif;color:#22241F">${P.header}${P.topFirst}${P.mkTable(P.thead + '<tbody>' + P.rows.join('') + '</tbody>')}${(P.tailBlocks || []).join('')}</div>`;
  const base = buildExportFilename();
  const ver = await nextExportVer('std|' + (editingQuoteNo || base), base, { quote_no: editingQuoteNo || '', client: document.getElementById('f-cli').value.trim() });
  const fname = sanitizeFilename(base + '_' + ver);
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="UTF-8"><title>${escHtml(fname)}</title><!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]--><style>body{font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif}</style></head><body>${body}</body></html>`;
  const blob = new Blob(['﻿', html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = fname + '.doc'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

/* ---------- ② 畫面 ---------- */
const QE_TYPES = [['bottle', '代工'], ['banquet', '宴會酒水'], ['ownbrand', '公版酒'], ['custom', '自訂品項']];
let QE_KIND = 'bottle';   // bottle＝代工（OEM＋客製前標）／banquet／ownbrand＝公版酒（只剩用我們的標：買斷、寄售月結）／custom
// v5.30（Molly 12/31）：不是貼我們自己的標就算代工。代工底下分「OEM」（客戶自己的酒）與「客製前標」（公版酒貼客戶的標）。
//   客製前標的價格來源系統自己判斷：客戶有專屬價目 → 用他的價目（存成 bottle）；沒有 → 公版牌價依級距打折（存成 ownlabel）。
//   存檔的類型（bottle／ownlabel）、轉訂單加「換前標-」的規則都沒改，舊單照常開。
let QE_LPLAN_SEEN = null;   // v5.33 新單自動判斷的級距方案（換客戶、統編變了要重套）
let QE_SUB = 'oem';       // oem／label，只在 QE_KIND==='bottle' 有意義
function qeHasOwnList() { const cid = $q('qf-company') ? $q('qf-company').value : ''; return !!(cid && typeof productsOf === 'function' && productsOf(cid).length); }
function qeOwnUI() { return QE_KIND === 'ownbrand' || (QE_KIND === 'bottle' && qType === 'ownlabel'); }   // 品項要列公版酒的情況
function qeKindOfType(t, cusTag) { if (t === 'ownlabel') { QE_SUB = 'label'; return 'bottle'; } if (t === 'bottle') { QE_SUB = cusTag === '換前標' ? 'label' : 'oem'; return 'bottle'; } return (t === 'consign' || t === 'ownbrand') ? 'ownbrand' : t; }
function qeSubFix() {   // 代工的子類型或客戶換了：把存檔類型對到正確的價格來源
  if (QE_KIND !== 'bottle') return;
  const want = (QE_SUB === 'label' && !qeHasOwnList()) ? 'ownlabel' : 'bottle';
  if (qType !== want) { setType(want); if (want === 'ownlabel' && typeof loadOwnbrandProducts === 'function') loadOwnbrandProducts().catch(() => {}); }
}
const $q = id => document.getElementById(id);
function qeMove(id, dest) { const e = $q(id); if (e && dest) dest.appendChild(e); return e; }
function qeLayout() {
  const pn = $q('page-new'), pc = $q('page-custom');
  // 標準單：整頁搬進畫面，卡片在 page-new 裡面重排成 3 段（選擇器 #page-new … 照樣有效：清除、未存提醒都靠它）
  $q('qe-std').appendChild(pn);
  const cards = [...pn.querySelectorAll(':scope > .card')];
  const byHead = t => cards.find(c => (c.querySelector('.ch span') || {}).textContent === t);
  const cusCard = byHead('客戶資訊'), infoCard = byHead('報價單資訊'), taxCard = byHead('稅別與總計'), payCard = byHead('付款條件');
  const imgCard = cards.find(c => c.querySelector('#ua')), noteCard = cards.find(c => c.querySelector('#f-note'));
  const sec = (n, t, sub) => { const d = document.createElement('section'); d.className = 'qe-sec'; d.innerHTML = `<h2><span class="n">${n}</span>${t}${sub ? '<small>' + sub + '</small>' : ''}</h2>`; pn.appendChild(d); return d; };
  const det = document.createElement('details'); det.id = 'qe-cusdetail'; det.className = 'qe-det qe-sec'; det.innerHTML = '<summary>客戶資料（已帶入，可修改）</summary>';
  pn.appendChild(det); if (cusCard) det.appendChild(cusCard);
  /* v5.20（Molly 12/31 填單流程優化）段落順序改成填單的人實際的思考順序：
     1 客戶與單型 → 2 出貨日與 Lot（必填的往前放，原本埋在最後一段）→ 3 品項 → 4 金額與付款條件 → 5 備註、圖片與單號（單號日期都是自動的，放最後）。
     欄位只是搬位置，仍在 #page-new 裡面（清除、未存提醒照舊）。 */
  // v5.22（Molly 12/31「報價單資訊位置應該要往上移」）：整張「報價單資訊」卡放第 2 段；卡片裡必填的出貨日、Lot 排前面，自動產生的單號／日期排後面
  const sShip = sec(2, '報價單資訊', '（出貨日、Lot、報價日、承辦人；還沒成交、日期未定的勾「僅報價」就可以先不填出貨日）');
  { const lh0 = document.createElement('div'); lh0.id = 'qe-lothint'; lh0.className = 'qe-hint'; lh0.style.margin = '0 0 8px'; sShip.appendChild(lh0);
    if (infoCard) { sShip.appendChild(infoCard);
      const g1 = infoCard.querySelector('.qf-info1'), g2 = infoCard.querySelector('.qf-info2');
      if (g1 && g2 && g1.parentNode === g2.parentNode) { g2.style.marginTop = '0'; g1.parentNode.insertBefore(g2, g1); g1.style.marginTop = '12px'; } } }
  const s2 = sec(3, '品項'); const chips = document.createElement('div'); chips.id = 'qe-chips'; s2.appendChild(chips);
  // v5.22 包裝配件一鍵加入（Molly 12/31：品項裡沒有禮盒選項，每次都要自己打品名）。品名固定，轉訂單後才認得出是配件、一入提盒才會扣庫存；單價留給填單的人填。
  { const ac = document.createElement('div'); ac.id = 'qe-acc'; ac.className = 'qe-acc';
    ac.innerHTML = '<span>包裝配件：</span>' + QE_ACC_ITEMS.map((a, i) => `<button type="button" class="qe-chip" data-acc="${i}"><b>＋ ${a[0]}</b> <span>${a[2]}</span></button>`).join('');
    ac.addEventListener('click', e => { const b = e.target.closest('[data-acc]'); if (!b) return; const a = QE_ACC_ITEMS[+b.dataset.acc];
      addBotRow({ name: a[1], vol: '', price: '', qty: '' }); FORM_DIRTY = true; if (typeof calc === 'function') calc(); qeLiveSoon();
      const r = $q('r-' + rowId); if (r) { const pi = r.querySelector('[data-f="price"]'); try { r.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (pi) pi.focus(); } catch (x) {} }
      toast('已加入「' + a[1] + '」，請填單價與數量', 'ok'); });
    s2.appendChild(ac); }
  ['ownbrand-card', 'bottle-items-card', 'banquet-items-card', 'banquet-svc-card', 'banquet-addon-card'].forEach(id => qeMove(id, s2));
  const s3 = sec(4, '金額與付款條件', '（額外費用、稅別與總計、訂金尾款）'); qeMove('ext-card', s3); if (taxCard) s3.appendChild(taxCard); if (payCard) s3.appendChild(payCard);
  const s4 = sec(5, '備註與圖片', '（備註會印在報價單上的「備註」框）');
  if (noteCard) s4.appendChild(noteCard); if (imgCard) s4.appendChild(imgCard); qeMove('storage-card', s4);
  // 用不到的收進隱藏區塊（還在 page-new 裡，程式照樣讀得到）：公司報價檔下拉、類型卡、單號膠囊
  const hid = document.createElement('div'); hid.style.display = 'none'; pn.appendChild(hid);
  ['company-card'].forEach(id => qeMove(id, hid));
  [...pn.querySelectorAll(':scope > .pills, :scope > .tsw, :scope > #own-submodes')].forEach(e => hid.appendChild(e));
  // 自有品牌兩種：一次性採購／公版酒客製標（放在品項段最上面）
  const sm = document.createElement('div'); sm.id = 'qe-ownsub'; sm.className = 'qe-sub';
  sm.innerHTML = '<button type="button" data-s="oem">OEM（客戶自己的酒）</button><button type="button" data-s="label">客製前標（公版酒貼客戶的標）</button>';
  $q('qe-types').after(sm);   // v5.20：買斷／客製貼標是「單型」的一部分，跟著類型放在第 1 段（原本在品項段，選完類型還要往下找）
  sm.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { QE_KIND_PICKED = true; QE_SUB = b.dataset.s; qeSubFix(); qeSync(); } });
  // 自訂單：整頁放進「自訂」區
  $q('qe-custom').appendChild(pc);
  const cc = [...pc.querySelectorAll(':scope > .card')];
  const cHead = t => cc.find(c => (c.querySelector('.ch span') || {}).textContent === t);
  const hid2 = document.createElement('div'); hid2.style.display = 'none'; pc.appendChild(hid2);
  [cHead('公司報價檔'), cHead('我的自訂單（後台備份）')].forEach(e => e && hid2.appendChild(e));
  [...pc.querySelectorAll(':scope > .pills')].forEach(e => hid2.appendChild(e));
  qeRowLabels();
  new MutationObserver(qeRowLabels).observe($q('itbody-bot'), { childList: true });
}
// 手機版品項列：每格加小標（桌機隱藏），不然只剩一排沒有標題的格子
const QE_FL = { name: '品名', lot: '批次', vol: '容量ml', lp: '原價', disc: '折數', price: '單價', pdisc: '折數', ded: '扣前標費', logo: '瓶身印刷', qty: '瓶數', mark: '代工', gift: '贈品' };
function qeRowLabels() {
  document.querySelectorAll('#itbody-bot .itr > [data-f]').forEach(el => {
    const f = el.dataset.f; if (!QE_FL[f]) return;
    const w = document.createElement('label'); w.className = 'qe-fl qe-fl-' + f;
    const sp = document.createElement('span'); sp.textContent = f === 'price' && typeof colOwn !== 'undefined' && colOwn ? '計價' : QE_FL[f];
    el.parentNode.insertBefore(w, el); w.appendChild(sp); w.appendChild(el);
  });
}
// v5.22 包裝配件：[按鈕字, 帶入的品名, 說明]。品名跟廠務扣庫存的規則對應（含「品牌提盒」的出貨會扣一入提盒庫存），改品名要一起改後端 ACC_STOCK
const QE_ACC_ITEMS = [['一入提盒', '南坡萬品牌提盒', '單瓶提盒・出貨扣庫存'], ['四入禮盒', '四入禮盒含ISO杯', '四瓶＋ISO 杯']];
// v5.20 每種單型一句話說明（選的時候不用猜）
const QE_TYPE_DESC = { bottle: '', banquet: '活動、宴會現場供酒：桶裝、杯數與調酒師服務。',
  ownbrand: '用我們自己的標出貨的公版酒（買斷）。要貼客戶的標請改選「代工 → 客製前標」。', custom: '品名、數量、單價都自己填，不套價目表。' };
function qeTypeButtons() {
  $q('qe-types').innerHTML = QE_TYPES.map(([k, n]) => `<button type="button" data-k="${k}">${n}</button>`).join('');
  { const d = document.createElement('div'); d.id = 'qe-typedesc'; d.className = 'qe-typedesc'; ($q('qe-ownsub') || $q('qe-types')).after(d);
    // v5.33 客製前標的級距方案（企業／婚禮・個人）：有統編預設企業，可改
    const lp = document.createElement('div'); lp.id = 'qe-lplan'; lp.className = 'qe-sub'; lp.style.display = 'none'; lp.style.alignItems = 'center';
    lp.innerHTML = '<span style="font-size:13px;color:#7d6e5d">級距方案</span><button type="button" data-p="corp">企業（85／75／65 折）</button><button type="button" data-p="wed">婚禮・個人（9／8／7 折）</button><span id="qe-lplan-note" style="font-size:12px;color:#7d6e5d"></span>';
    d.after(lp);
    lp.addEventListener('click', e => { const b = e.target.closest('button'); if (b && typeof obLabelSetPlan === 'function') obLabelSetPlan(b.dataset.p); }); }
  $q('qe-types').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { QE_KIND_PICKED = true; qeSetKind(b.dataset.k); } });
}
function qeSetKind(k, quiet, keepQType) {   // keepQType：開舊單時只切畫面，不動已存的類型
  QE_KIND = k;
  const custom = k === 'custom';
  $q('qe-std').style.display = custom ? 'none' : '';
  $q('qe-custom').style.display = custom ? '' : 'none';
  gotoPage(custom ? 'custom' : 'new');
  // 自訂單：報價日／有效日沒填就帶今天／一個月後（跟標準單一樣；開舊單時 loadCustomQuoteByNo 會蓋回原值）
  if (custom) {
    const dt = $q('c-dt'), ex = $q('c-ex');
    if (dt && !dt.value) dt.value = todayStr();
    if (ex && !ex.value && dt && dt.value) { const [y, m, d] = dt.value.split('-').map(Number); const last = new Date(y, m + 1, 0).getDate(); const t = new Date(y, m, Math.min(d, last)); ex.value = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }
    if (typeof syncCustomPills === 'function') syncCustomPills();
  }
  if (!custom && !keepQType) {
    const t = k === 'ownbrand' ? (qType === 'consign' ? 'consign' : 'ownbrand')   // 寄售月結單（consign）歸在公版酒，類型不改
      : k === 'bottle' ? ((QE_SUB === 'label' && !qeHasOwnList()) ? 'ownlabel' : 'bottle') : k;
    if (qType !== t) setType(t);
  }
  if (!quiet && $q('qe-cus').value) qeApplyCustomer($q('qe-cus').value, true);
  qeSync();
}
function qeSync() {
  const k = QE_KIND;
  [...$q('qe-types').children].forEach(b => b.classList.toggle('on', b.dataset.k === k));
  $q('qe-ownsub').style.display = k === 'bottle' ? 'flex' : 'none';   // v5.30 這一排改成代工的「OEM／客製前標」
  [...$q('qe-ownsub').children].forEach(b => b.classList.toggle('on', b.dataset.s === QE_SUB));
  { const td = $q('qe-typedesc'); if (td) td.textContent = k === 'bottle'
      ? (QE_SUB === 'oem' ? 'OEM：客戶自己的酒。選了客戶會列出他的價目，點一下就帶入。'
        : (qType === 'ownlabel' ? '客製前標：公版牌價，依整張單酒款合計公升數自動打折（前標印製免費）。另外談好的優惠，直接改那一列的折數。' : '客製前標：這位客戶有專屬價目，點品項帶入。'))
      : (QE_TYPE_DESC[k] || ''); }
  { const lp = $q('qe-lplan'); if (lp && typeof obLabelPlan === 'function') {
      const on = k === 'bottle' && qType === 'ownlabel'; lp.style.display = on ? 'flex' : 'none';
      if (on) { const p = obLabelPlan(); [...lp.querySelectorAll('button')].forEach(b => b.classList.toggle('on', b.dataset.p === p));
        $q('qe-lplan-note').textContent = p === 'legacy' ? '舊單：折數照原本的，選了才套現行級距' : (OB_LABEL_PLAN === 'auto' ? '（依有沒有統編自動判斷，可改）' : '');
        if (OB_LABEL_PLAN === 'auto') { if (QE_LPLAN_SEEN && QE_LPLAN_SEEN !== p) obLabelRetier(null); QE_LPLAN_SEEN = p; } else QE_LPLAN_SEEN = null; } } }
  { const ac = $q('qe-acc'); if (ac) ac.style.display = (k === 'bottle' || (k === 'ownbrand' && qType !== 'consign')) ? '' : 'none'; }
  qeCbShow(); qeCusSum();
  qeChips(); qeBar(); qeLiveSoon();
  const ed = k === 'custom' ? (typeof CX_EDITING !== 'undefined' && CX_EDITING) : editingQuoteNo;
  $q('qe-title').textContent = ed ? '改報價單 ' + ed : '開報價單';
  const cli = k === 'custom' ? $q('c-cli').value : $q('f-cli').value;
  $q('qe-no').textContent = ed ? (cli || '') : ((k === 'custom' ? '單號存檔時產生' : (($q('f-no').value || '') + '（單號存檔時確定）')) + (cli ? '・' + cli : ''));
}

/* v5.23 ② 客戶資料那一列直接顯示重點（不用展開才知道帶了什麼），缺的標紅 */
function qeCusSum() {
  const sm = document.querySelector('#qe-cusdetail > summary'); if (!sm) return;
  const cu = QE_KIND === 'custom', v = id => String(($q(id) || {}).value || '').trim();
  const name = v(cu ? 'c-cli' : 'f-cli');
  if (!name) { sm.textContent = '客戶資料（還沒選客戶；新客戶可以點開直接填）'; return; }
  const f = [['聯絡人', v(cu ? 'c-con' : 'f-con')], ['電話', v(cu ? 'c-ph' : 'f-ph')], ['統編', v(cu ? 'c-tax' : 'f-tax')], ['抬頭', v(cu ? 'c-inv' : 'f-inv')]];
  sm.innerHTML = '客戶資料：<b>' + escHtml(name) + '</b>　' + f.map(([k, x]) => x ? `${k} ${escHtml(x)}` : `<span style="color:#c0392b">缺${k}</span>`).join('・') + '　<span style="color:#9a8c7a;font-weight:400">（點開修改）</span>';
}
/* ---------- ③ 選客戶 ---------- */
// 使用者自己點過類型（或開舊單）就不再依客戶類型自動切換
let QE_KIND_PICKED = false;
const QE_TYPE_OF_TAG = { '代工': 'bottle', '換前標': 'bottle', '買斷': 'ownbrand', '寄售': 'ownbrand', '零售': 'ownbrand' };
// v5.20 客戶清單可以打字找（比對名稱、發票抬頭、別名；不分大小寫）。只有一位符合時按 Enter 直接選。
function qeCusMatch(c, kw) {
  if (!kw) return true;
  const al = ((QE_M && QE_M.aliases) || []).filter(a => a.customer_id === c.customer_id).map(a => a.alias);
  return [c.name, c.invoice_title, c.contact].concat(al).some(x => String(x || '').toLowerCase().indexOf(kw) >= 0);
}
/* v5.22 選客戶下拉（Molly 12/31：原本是瀏覽器原生的長清單，40 位客戶要一路捲）。
   一個欄位：點一下展開、打字即時篩選、每列右邊標客戶類型、最近選過的排最上面、鍵盤 ↑↓ Enter Esc 都能用。 */
let QE_CB_I = -1;
function qeCbRecent() { try { return JSON.parse(localStorage.getItem('qe_cus_recent') || '[]').filter(x => typeof x === 'string'); } catch (e) { return []; } }
function qeCbRemember(cid) { try { const r = [cid].concat(qeCbRecent().filter(x => x !== cid)).slice(0, 5); localStorage.setItem('qe_cus_recent', JSON.stringify(r)); } catch (e) {} }
function qeCbRows(kw) {
  const m = QE_M; if (!m) return [];
  const order = ['代工', '換前標', '買斷', '寄售', '零售', ''];
  const cmp = (a, b) => { const A = /^[\x00-\x7f]/.test(a.name), B = /^[\x00-\x7f]/.test(b.name); return A !== B ? (A ? -1 : 1) : a.name.localeCompare(b.name, A ? 'en' : 'zh-Hant', { sensitivity: 'base' }); };
  const act = m.customers.filter(c => c.active !== 'N' && qeCusMatch(c, kw));
  const rows = [];
  if (!kw) { const rc = qeCbRecent().map(id => act.find(c => c.customer_id === id)).filter(Boolean); if (rc.length) { rows.push({ head: '最近用過' }); rc.forEach(c => rows.push({ c })); } }
  order.forEach(g => { const l = act.filter(c => (order.includes(c.tags) ? c.tags : '') === g).sort(cmp); if (!l.length) return; rows.push({ head: g === '換前標' ? '客製前標' : (g || '其他') }); l.forEach(c => rows.push({ c })); });
  return rows;
}
function qeCbOpen(fromFocus) {
  const inp = $q('qe-cusq'), box = $q('qe-cblist'), sel = $q('qe-cus'); if (!inp || !box) return;
  const cur = qeCustomer(sel.value);
  if (fromFocus && cur) { try { inp.select(); } catch (e) {} }
  let kw = String(inp.value || '').trim().toLowerCase();
  if (cur && kw === String(cur.name).toLowerCase()) kw = '';   // 欄位裡是目前選的客戶名稱＝沒有在找，列全部
  const rows = qeCbRows(kw); let n = 0;
  box.innerHTML = rows.map(r => r.head ? `<div class="qe-cbh">${escHtml(r.head)}</div>`
    : `<button type="button" class="qe-cbi${cur && r.c.customer_id === cur.customer_id ? ' cur' : ''}" data-i="${n++}" data-id="${escAttr(r.c.customer_id)}"><b>${escHtml(r.c.name)}</b>${r.c.invoice_title && r.c.invoice_title !== r.c.name ? `<small>${escHtml(r.c.invoice_title)}</small>` : ''}<span>${escHtml(r.c.tags || '未分類')}</span></button>`).join('')
    + (n ? '' : '<div class="qe-cbh" style="color:#c0392b">找不到符合的客戶</div>')
    + `<button type="button" class="qe-cbi new" data-i="${n}" data-id="__new"><b>＋ 不在清單（新客戶，手動填）</b></button>`;
  box.hidden = false; QE_CB_I = (kw && n === 1) ? 0 : -1; qeCbHi();
}
function qeCbHi() { [...$q('qe-cblist').querySelectorAll('.qe-cbi')].forEach(b => { const on = +b.dataset.i === QE_CB_I; b.classList.toggle('hi', on); if (on) { try { b.scrollIntoView({ block: 'nearest' }); } catch (e) {} } }); }
function qeCbClose() { const box = $q('qe-cblist'); if (box) box.hidden = true; qeCbShow(); }
function qeCbKey(ev) {
  const box = $q('qe-cblist'), items = [...box.querySelectorAll('.qe-cbi')];
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); if (box.hidden) { qeCbOpen(); return; } QE_CB_I = Math.max(0, Math.min(items.length - 1, QE_CB_I + (ev.key === 'ArrowDown' ? 1 : -1))); qeCbHi(); }
  else if (ev.key === 'Enter') { ev.preventDefault(); const b = items.find(x => +x.dataset.i === QE_CB_I); if (b) qeCbPick(b.dataset.id); }
  else if (ev.key === 'Escape') { qeCbClose(); $q('qe-cusq').blur(); }
}
function qeCbPick(cid) {
  const sel = $q('qe-cus'); sel.value = cid;
  if (cid && cid !== '__new') qeCbRemember(cid);
  $q('qe-cblist').hidden = true; $q('qe-cusq').blur();
  qeApplyCustomer(cid); qeCbShow();
}
function qeCbClear() { const sel = $q('qe-cus'); sel.value = ''; qeApplyCustomer(''); const inp = $q('qe-cusq'); inp.value = ''; inp.focus(); qeCbOpen(); }
// 欄位顯示目前選的客戶（別的程式直接改 <select> 的值時也跟著更新）
function qeCbShow() {
  const inp = $q('qe-cusq'), sel = $q('qe-cus'); if (!inp || !sel) return;
  const open = $q('qe-cblist') && !$q('qe-cblist').hidden;
  const c = qeCustomer(sel.value), x = $q('qe-cbx');
  if (!open) inp.value = c ? c.name : (sel.value === '__new' ? '（新客戶，手動填在下面「客戶資料」）' : '');
  inp.classList.toggle('picked', !!(c || sel.value === '__new'));
  if (x) x.hidden = !(c || sel.value === '__new');
}
function qeFillCustomers(kw) {
  const m = QE_M; if (!m) return;
  kw = String(kw || '').trim().toLowerCase();
  const order = ['代工', '換前標', '買斷', '寄售', '零售', ''];
  const groups = {};
  m.customers.filter(c => c.active !== 'N' && qeCusMatch(c, kw)).forEach(c => { const g = order.includes(c.tags) ? c.tags : ''; (groups[g] = groups[g] || []).push(c); });
  const cmp = (a, b) => { const A = /^[\x00-\x7f]/.test(a.name), B = /^[\x00-\x7f]/.test(b.name); return A !== B ? (A ? -1 : 1) : a.name.localeCompare(b.name, A ? 'en' : 'zh-Hant', { sensitivity: 'base' }); };
  $q('qe-cus').innerHTML = '<option value="">— 選客戶（從客戶與價目）—</option>' + order.filter(g => groups[g]).map(g =>
    `<optgroup label="${g || '其他'}">${groups[g].sort(cmp).map(c => `<option value="${escAttr(c.customer_id)}">${escHtml(c.name)}</option>`).join('')}</optgroup>`).join('')
    + '<option value="__new">＋ 不在清單（新客戶，手動填）</option>';
}
function qeCustomer(cid) { return QE_M && QE_M.customers.find(c => c.customer_id === cid); }
function qeApplyCustomer(cid, keepType) {
  const hint = $q('qe-cushint');
  if (cid === '__new' || !cid) {
    hint.innerHTML = cid ? '請在下面「客戶資料」填客戶名稱（新客戶記得之後到「客戶與價目」建檔）' : '';
    $q('qe-cusdetail').open = !!cid; qeSync(); return;
  }
  const c = qeCustomer(cid); if (!c) return;
  if (!keepType && !QE_KIND_PICKED) {
    const k = QE_TYPE_OF_TAG[c.tags] || 'bottle';
    if (k === 'bottle' && (c.tags === '換前標' || c.tags === '代工')) QE_SUB = c.tags === '換前標' ? 'label' : 'oem';
    if (QE_KIND !== 'custom' && QE_KIND !== k) qeSetKind(k, true);
  }
  if (QE_KIND === 'custom') {
    const set = (id, v) => { const e = $q(id); if (e) e.value = v == null ? '' : String(v); };
    set('c-cli', c.name); set('c-con', c.contact); set('c-tax', c.tax_id); set('c-inv', c.invoice_title); set('c-ph', c.phone); set('c-ad', c.address);
    if (c.ship_contact || c.ship_phone || c.ship_address) { $q('c-shipsame').checked = false; toggleShipSame('c'); set('c-shipcon', c.ship_contact); set('c-shipph', c.ship_phone); set('c-shipad', c.ship_address); }
    if (c.quote_tax_mode === 'exc' || c.quote_tax_mode === 'inc') { $q('c-taxmode').value = c.quote_tax_mode; }
    const comp = c.company_id; if (comp && $q('qfc-company')) { $q('qfc-company').value = comp; try { onSelectCompanyCustom(); } catch (e) {} }
    calcCustom();
  } else {
    // 公司報價檔（價目、含稅預設、預設付款條件）：直接用客戶對應的公司，不靠統編猜（海越三個品牌共用統編）
    const cs = $q('qf-company');
    if (cs) { const want = c.company_id || ''; if (String(cs.value || '') !== want) { cs.value = want; onSelectCompany(true); } }
    const set = (id, v) => { const e = $q(id); if (e) e.value = v == null ? '' : String(v); };
    set('f-cli', c.name); set('f-con', c.contact); set('f-tax', c.tax_id); set('f-inv', c.invoice_title); set('f-ph', c.phone); set('f-ad', c.address);
    const same = $q('f-shipsame');
    if (c.ship_contact || c.ship_phone || c.ship_address) { if (same) { same.checked = false; toggleShipSame('f'); } set('f-shipcon', c.ship_contact); set('f-shipph', c.ship_phone); set('f-shipad', c.ship_address); }
    else if (same && !same.checked) { same.checked = true; toggleShipSame('f'); }
    if (!c.company_id && (c.quote_tax_mode === 'exc' || c.quote_tax_mode === 'inc')) setTaxMode(c.quote_tax_mode);
    { const s = $q('f-cuspick'); if (s) s.value = cid; }
    if (typeof cusApplyPayHabit === 'function') cusApplyPayHabit(c.pay_habit);
    if (typeof qfApplyLastPay === 'function') qfApplyLastPay(c.name);
    if (typeof psSyncLegacyBox === 'function') psSyncLegacyBox();
    qeSubFix();   // v5.30 客戶的公司報價檔帶好之後，才知道他有沒有專屬價目
    upNo(); calc();
  }
  FORM_DIRTY = true;
  const bits = [];
  bits.push(c.tags === '換前標' ? '客製前標' : (c.tags || '未分類'));
  bits.push(c.quote_tax_mode === 'exc' ? '未稅' : '含稅');
  if (c.pay_habit) bits.push('付款習慣：' + escHtml(c.pay_habit));
  hint.innerHTML = '已帶入聯絡資料・' + bits.join('・') + (c.note ? `<div class="qe-note">客戶備註：${escHtml(c.note)}</div>` : '');
  qeLotHint(c);
  qeSync();
}
// Lot：不自動填（批號填錯印出去很麻煩），給建議值一鍵帶入
let QE_ORDERS = null, QE_QUOTES = null;
/* v5.23 ①「帶入上一張」：回購的客戶不用重點一遍品項。開新單選了客戶，就列出他最近一張報價單，按一下整張帶進來當底稿
   （品項、單價、付款條件、額外費用都帶；單號、報價日重編成今天；出貨日清空要重填；Lot 重新帶上一批＋1）。跟清單上的「複製成新單」同一套做法。 */
function qeLastHint(names, norm) {
  const box = $q('qe-lasthint'); if (!box) return; box.innerHTML = '';
  if ((typeof editingQuoteNo !== 'undefined' && editingQuoteNo) || QE_KIND === 'custom') return;
  const l = (QE_QUOTES || []).filter(x => names.has(norm(x.clientName)) && x.status !== '已刪除' && x.quoteType !== 'custom' && x.quoteType !== 'consign').sort((a, b) => String(b.quoteNo).localeCompare(String(a.quoteNo)));
  if (!l.length) return;
  const q = l[0];
  box.innerHTML = `上一張報價單 <b>${escHtml(q.quoteNo)}</b>（${escHtml(String(q.quoteDate || '').slice(5, 10).replace('-', '/'))}・${money(q.grandTotal || 0)}${q.status === '純報價' ? '・僅報價' : ''}）　<button type="button" class="qe-link" onclick="qeUseLast('${escAttr(q.quoteNo)}')">整張帶入當底稿</button>`;
}
async function qeUseLast(no) {
  const has = (typeof botItems !== 'undefined' ? botItems : []).some(id => { const r = $q('r-' + id); return r && gs(r, 'name'); });
  if (has && !confirm('這張已經填了品項，帶入上一張會把目前填的內容換掉。確定要帶入？')) return;
  let d = null; try { d = await readCall({ action: 'getQuoteById', token: AUTH_TOKEN, quoteNo: no }); } catch (e) {}
  if (!d || !d.ok) { toast((d && d.error) || '讀不到 ' + no, 'err'); return; }
  const cid = $q('qe-cus').value;
  loadQuoteIntoForm(d.quote);
  QE_KIND_PICKED = true; qeSetKind(qeKindOfType(qType, (qeCustomer(cid) || {}).tags), true, true);
  await detachAsNewQuote_();
  { const sd = $q('f-shipdate'); if (sd) sd.value = ''; const lt = $q('f-tag-lot'); if (lt) { lt.value = ''; delete lt.dataset.autoLot; } }
  $q('qe-cus').value = cid; FORM_DIRTY = true;
  const c = qeCustomer(cid); if (c) qeLotHint(c);
  qeSync(); toast('已帶入 ' + no + ' 當底稿：請確認品項、數量，並填這次的預計出貨日', 'ok');
}
async function qeLotHint(c) {
  const box = $q('qe-lothint'); if (!box) return; box.innerHTML = '';
  try {
    if (!QE_ORDERS) {
      const [d, q] = await Promise.all([fxPost({ action: 'getOrders' }), readCall({ action: 'getQuotes', token: AUTH_TOKEN, filters: {} })]);
      QE_QUOTES = (q && q.quotes) || [];
      QE_ORDERS = ((d && d.orders) || []).map(o => ({ client: o.client, lot: o.lot }))
        .concat(((q && q.quotes) || []).map(x => ({ client: x.clientName, lot: String(x.tagLot || '').replace(/^lot\s*/i, '') })));   // 訂單 Lot＋報價單批次標籤都算
    }
    const norm = s => String(s || '').toLowerCase().replace(/^(oem-|全客製-|換前標-|經銷商－)/, '').replace(/[\s　]/g, '');
    const grp = QE_M.customers.filter(x => x.customer_id === c.customer_id || (c.invoice_title && x.invoice_title === c.invoice_title && x.customer_id !== c.customer_id && false));
    const names = new Set([norm(c.name)]);
    QE_M.aliases.filter(a => a.customer_id === c.customer_id).forEach(a => names.add(norm(a.alias)));
    qeLastHint(names, norm);
    let best = -1, width = 0, last = '';
    QE_ORDERS.forEach(o => { if (!names.has(norm(o.client))) return; const m = String(o.lot || '').trim().match(/^(\d+)/); if (m && Number(m[1]) > best) { best = Number(m[1]); width = m[1].length; last = o.lot; } });
    if (best < 0) return;
    const nx = String(best + 1).padStart(width, '0');
    /* v5.19（Molly 12/31「Lot 號要記錄並預設疊加」）：開新單選了客戶，Lot 欄是空的（或還是上一位客戶自動帶的值）就直接帶「上一批＋1」，可以自己改。
       打開舊單、複製舊單、已經手動填過的不動，只給按鈕。 */
    const le = $q(QE_KIND === 'custom' ? 'c-tag' : 'f-tag-lot');
    const isNew = (typeof editingQuoteNo === 'undefined' || !editingQuoteNo);
    if (le && isNew && (!String(le.value || '').trim() || le.value === le.dataset.autoLot)) { qeUseLot(nx); le.dataset.autoLot = le.value;
      box.innerHTML = `已帶入 Lot ${nx}（上一批 Lot ${escHtml(last)}）。不對可以直接改。`; }
    else box.innerHTML = `上一批 Lot ${escHtml(last)}　<button type="button" class="qe-link" onclick="qeUseLot('${nx}')">帶入 Lot ${nx}</button>`;
  } catch (e) {}
}
function qeUseLot(n) { const e = $q(QE_KIND === 'custom' ? 'c-tag' : 'f-tag-lot'); if (e) { e.value = 'Lot ' + n; FORM_DIRTY = true; qeLiveSoon(); } }

/* 品項按鈕：該客戶的價目直接列出來，點一下帶入
   2026-12-21（Molly）：原本 10 款 × 4 容量 40 顆平鋪，要找哪一顆很亂。
   改成先選品名、再選容量；只有一種容量的品項不多這一步，直接帶入。 */
let QE_CHIP_PICK = '';
function qeVolNum(v) { const m = String(v == null ? '' : v).match(/[\d.]+/); return m ? parseFloat(m[0]) : 0; }
function qeGroup(list, nameOf, volOf) {
  const order = [], map = {};
  list.forEach(p => { const n = String(nameOf(p) || ''); if (!map[n]) { map[n] = []; order.push(n); } map[n].push(p); });
  order.forEach(n => map[n].sort((a, b) => qeVolNum(volOf(a)) - qeVolNum(volOf(b))));
  return { order, map };
}
function qeChipsRender(head, list, nameOf, volOf, btnOf) {
  const g = qeGroup(list, nameOf, volOf);
  if (QE_CHIP_PICK && g.order.indexOf(QE_CHIP_PICK) < 0) QE_CHIP_PICK = '';   // 換客戶／換類型就回到品名層
  if (!QE_CHIP_PICK) {
    return '<div class="qe-chiph">' + head + '</div>' + g.order.map(n => {
      const rows = g.map[n];
      if (rows.length === 1) return btnOf(rows[0], escHtml(n));                 // 只有一種容量：直接帶入
      return `<button type="button" class="qe-chip" data-gname="${escAttr(n)}"><b>${escHtml(n)}</b> <span>${rows.length} 種容量 ▸</span></button>`;
    }).join('');
  }
  const rows = g.map[QE_CHIP_PICK] || [];
  return '<div class="qe-chiph">' + escHtml(QE_CHIP_PICK) + ' — 選容量</div>'
    + '<button type="button" class="qe-chip" data-gback="1"><b>◂ 換一款</b></button>'
    + rows.map(p => btnOf(p, escHtml(String(volOf(p) || '')), true)).join('');
}
function qeChips() {
  const box = $q('qe-chips'); if (!box) return;
  if ((QE_KIND === 'bottle' && !qeOwnUI()) || QE_KIND === 'banquet') {
    const cid = $q('qf-company') ? $q('qf-company').value : '';
    const ps = cid && typeof productsOf === 'function' ? productsOf(cid) : [];
    const btnOf = (p, label, volLayer) => {
      const extra = [p.label_fee !== '' && p.label_fee != null && Number(p.label_fee) ? '前標 ' + p.label_fee : '', p.logo_fee !== '' && p.logo_fee != null && Number(p.logo_fee) ? '印刷 +' + p.logo_fee : ''].filter(Boolean).join('・');
      const spec = volLayer ? '' : escHtml(String(p.spec || '')) + 'ml・';   // 第二層按鈕本身就是容量，不再重複印
      return `<button type="button" class="qe-chip" data-pid="${escAttr(p.product_id)}"><b>${label}${volLayer ? 'ml' : ''}</b> <span>${spec}$${escHtml(String(p.unit_price))}${extra ? '・' + escHtml(extra) : ''}</span></button>`;
    };
    box.innerHTML = ps.length
      ? qeChipsRender((QE_KIND === 'banquet' ? '點品項加到下面「加購項目」（價目來自「客戶與價目」）' : '點品項帶入（價目來自「客戶與價目」）'), ps, p => p.name, p => p.spec, btnOf)
      : (cid ? '' : '<div class="qe-chiph">先在上面選客戶，就會列出他的價目</div>');
  } else if (qeOwnUI() && qType !== 'consign') {   // 寄售月結單：品項由月結帶入，不列公版酒膠囊
    const ps = (typeof OWNBRAND_PRODUCTS !== 'undefined' && OWNBRAND_PRODUCTS) || [];
    const btnOf = (p, label, volLayer) => `<button type="button" class="qe-chip" data-sku="${escAttr(p.sku_id)}"><b>${label}</b> <span>${volLayer ? '' : escHtml(p.volume) + '・'}$${escHtml(String(p.list_price))}</span></button>`;
    box.innerHTML = ps.length ? qeChipsRender('點公版酒帶入（折數依量價級距自動算）', ps, p => p.name, p => p.volume, btnOf) : '';
  } else { QE_CHIP_PICK = ''; box.innerHTML = ''; }
}
function qeChipClick(e) {
  const b = e.target.closest('.qe-chip'); if (!b) return;
  if (b.dataset.gname) { QE_CHIP_PICK = b.dataset.gname; qeChips(); return; }   // 選了品名 → 展開容量
  if (b.dataset.gback) { QE_CHIP_PICK = ''; qeChips(); return; }
  if (b.dataset.pid) { quickAddProduct(b.dataset.pid); }
  else if (b.dataset.sku) { const s = $q('ob-product'); if (s) { s.value = b.dataset.sku; quickAddOwnbrand(); } }
  // 空白的第一列（新單預設那一列）帶入後清掉
  qeDropEmptyRows();
  toast('已帶入 ' + (b.querySelector('b') || {}).textContent + (QE_KIND === 'banquet' ? '（加購項目）' : '，請填瓶數'), 'ok');
  setTimeout(() => { const rows = [...document.querySelectorAll('#itbody-bot > div')]; const r = rows[rows.length - 1]; const q = r && r.querySelector('[data-f="qty"]'); if (q) q.focus(); }, 60);
}
function qeDropEmptyRows() {
  if (typeof botItems === 'undefined' || botItems.length < 2) return;
  botItems.slice().forEach(id => {
    const r = $q('r-' + id); if (!r) return;
    const filled = [...r.querySelectorAll('[data-f]')].some(i => i.type !== 'checkbox' && String(i.value || '').trim() && !(i.dataset.f === 'lot' && String(i.value).trim() === 'Lot'));
    if (!filled && botItems.length > 1) delBotRow(id);
  });
}

/* ---------- 底部總計列＋即時預覽 ---------- */
function qeBar() {
  const custom = QE_KIND === 'custom';
  const tot = custom ? ($q('c-t-tot') || {}).textContent : ($q('t-tot') || {}).textContent;
  $q('qe-tot').textContent = tot || '$0';
  let sub = '';
  if (!custom) {
    let n = 0, b = 0;
    (typeof botItems !== 'undefined' ? botItems : []).forEach(id => { const r = $q('r-' + id); if (!r || r.offsetParent === null) return; const nm = gs(r, 'name'); if (nm && !(typeof qpAccUnit === 'function' && qpAccUnit(nm) && !(parseFloat(gs(r, 'vol')) >= 20))) { n++; b += gv(r, 'qty'); } });   // v5.21 提盒、吊卡這類配件不算進「幾款幾瓶」
    if (n) sub = n + ' 款・' + b + ' 瓶';
    if (payTab === 0 && $q('dep-amt')) sub += (sub ? '・' : '') + '訂金 ' + $q('dep-amt').textContent;
  } else if ($q('cx-dep-amt') && (typeof cxPayMode !== 'function' || cxPayMode() === 'ratio')) sub = '訂金 ' + $q('cx-dep-amt').textContent;
  $q('qe-totsub').textContent = sub + (($q(custom ? 'c-taxmode' : 'tp-exc') && (custom ? $q('c-taxmode').value === 'exc' : taxMode === 'exc')) ? '（未稅價＋稅）' : '');
  // v5.20 存檔前就看得到還缺什麼必填（不用按了存檔才被擋）；點一下跳到那一格
  { const miss = [], ms = $q('qe-miss');
    if (!String(($q(custom ? 'c-cli' : 'f-cli') || {}).value || '').trim()) miss.push(['客戶', custom ? 'c-cli' : 'qe-cus']);
    if (!custom && ['bottle', 'ownbrand', 'ownlabel'].indexOf(qType) >= 0 && !($q('f-quoteonly') && $q('f-quoteonly').checked) && !String(($q('f-shipdate') || {}).value || '').trim()) miss.push(['預計出貨日', 'f-shipdate']);
    if (ms) ms.innerHTML = miss.length ? '還缺：' + miss.map(x => `<a onclick="qeGoField('${x[1]}')">${x[0]}</a>`).join('、') : ''; }
  const saved = custom ? !!(typeof CX_EDITING !== 'undefined' && CX_EDITING) : !!editingQuoteNo;
  $q('qe-toorder').style.display = (saved && !FORM_DIRTY && QE_ROLE === 'admin' && qType !== 'consign') ? '' : 'none';   // 寄售月結單是請款單，廠務那邊用「經銷商寄售」結清，不轉訂單
}
function qeGoField(id) { const e = $q(id); if (!e) return; try { e.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => { e.focus(); e.style.outline = '2px solid #c0392b'; setTimeout(() => { e.style.outline = ''; }, 2500); }, 350); } catch (x) {} }
let QE_LIVE_T = 0;
function qeLiveSoon() { clearTimeout(QE_LIVE_T); QE_LIVE_T = setTimeout(qeLive, 350); qeBar(); }
function qeLive() {
  const box = $q('qe-livedoc'); if (!box || box.offsetParent === null) return;
  try { box.innerHTML = QE_KIND === 'custom' ? buildCustomPagesHtml('margin:0 auto 14px;box-shadow:0 2px 10px rgba(0,0,0,.15);') : buildStdPagesHtml('margin:0 auto 14px;box-shadow:0 2px 10px rgba(0,0,0,.15);'); }
  catch (e) { box.innerHTML = '<div style="padding:20px;color:#999">預覽產生中…</div>'; }
  qeFitLive();
}
function qeFitLive() {
  const wrap = $q('qe-live'), doc = $q('qe-livedoc'); if (!wrap || !doc) return;
  const page = doc.querySelector('.cpage') || doc.firstElementChild; if (!page) return;
  const w = page.offsetWidth || 794; const s = Math.min(1, (wrap.clientWidth - 24) / w);
  doc.style.transform = 'scale(' + s + ')'; doc.style.width = w + 'px'; doc.style.height = (doc.scrollHeight) + 'px';
  $q('qe-livesz').style.height = (doc.scrollHeight * s + 20) + 'px';
}
function qePreview() { if (QE_KIND === 'custom') openCustomPreview(); else openPreview(); }
function qeSave() {
  window.QE_SAVED_OK = false;
  if (QE_KIND === 'custom') return saveCustomToBackend().then(qeAfterSave);
  if (!qeCheckDefaults()) return;
  return saveQuote().then(qeAfterSave);
}
function qeAfterSave() { qeSync(); try { parent.postMessage({ qe: 'saved' }, location.origin); } catch (e) {} if (window.QE_SAVED_OK && QE_KIND !== 'custom') { qeOrderSync(); qeNextStep(); } }
/* v5.23 ③ 存檔後直接給下一步（原本只閃一句「已儲存」，要自己找接下來按哪裡） */
function qeNextStep() {
  let b = document.getElementById('qe-nextstep');
  if (!b) { b = document.createElement('div'); b.id = 'qe-nextstep'; b.className = 'qe-nextstep'; document.body.appendChild(b); }
  const no = (typeof editingQuoteNo !== 'undefined' && editingQuoteNo) || '';
  const canOrder = $q('qe-toorder') && $q('qe-toorder').style.display !== 'none';
  b.innerHTML = `<div class="t"><b>✔ 已儲存 ${escHtml(no)}</b><span onclick="this.closest('#qe-nextstep').remove()">✕</span></div><div class="s">接下來要做什麼？</div>
    <div class="bs"><button type="button" class="qe-btn g" onclick="qePdf()">下載 PDF</button>${canOrder ? '<button type="button" class="qe-btn o" onclick="document.getElementById(\'qe-nextstep\').remove();qeToOrder()">轉成訂單</button>' : ''}<button type="button" class="qe-btn g" onclick="qeClose()">關閉，回清單</button></div>`;
  clearTimeout(qeNextStep._t); qeNextStep._t = setTimeout(() => { const e = document.getElementById('qe-nextstep'); if (e) e.remove(); }, 20000);
}
/* v5.19（Molly 12/31）報價單改了，已經轉成的廠務訂單要跟著改。
   原因：以前改完報價單要再回清單按一次「更新訂單」才會同步，沒按訂單就停在舊的（聯發科 Lot 2：補了出貨日和 Lot，訂單兩格還是空的）。
   現在存檔成功就自動同步：還沒轉訂單的不動；純報價不動；訂單已有進度對不上（已出貨／已完成的款被改掉）就不改，並把原因留在畫面上。
   同步規則是後端 quoteToOrder 原本那一套：訂金、尾款、收款日留訂單上的；訂單上已經有 Lot 就留訂單的。 */
function qeSyncNote(title, lines, bad) {
  let b = document.getElementById('qe-syncnote');
  if (!b) { b = document.createElement('div'); b.id = 'qe-syncnote'; b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:84px;z-index:9000;max-width:min(560px,92vw);padding:12px 14px;border-radius:10px;font-size:13px;line-height:1.6;box-shadow:0 10px 30px rgba(0,0,0,.25);'; document.body.appendChild(b); }
  b.style.background = bad ? '#fdecea' : '#eaf6ee'; b.style.border = '1px solid ' + (bad ? '#e74c3c' : '#5FB97E'); b.style.color = bad ? '#a93226' : '#1e6b3a';
  b.innerHTML = '<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;"><b>' + escHtml(title) + '</b><span style="cursor:pointer;font-size:16px;line-height:1;" onclick="this.closest(\'#qe-syncnote\').remove()">✕</span></div>' + (lines || []).filter(Boolean).map(x => '<div>・' + escHtml(x) + '</div>').join('');
  clearTimeout(qeSyncNote._t); if (!bad) qeSyncNote._t = setTimeout(() => { const e = document.getElementById('qe-syncnote'); if (e) e.remove(); }, 9000);
}
async function qeOrderSync() {
  const no = (typeof editingQuoteNo !== 'undefined' && editingQuoteNo) || ''; if (!no) return;
  const qo = $q('f-quoteonly'); if (qo && qo.checked) return;
  let pre = null; try { pre = await fxPost({ action: 'quoteToOrder', quoteNo: no, dryRun: true }); } catch (e) { return; }
  if (!pre) return;
  if (!pre.ok) { if (pre.code === 'CONFLICT') qeSyncNote('報價單存好了，但廠務訂單 ' + (pre.orderNo || '') + ' 沒有跟著改', (pre.conflicts || []).concat(['請跟同仁確認後，到訂單手動調整。']), true); return; }
  if (!pre.update) return;   // 還沒轉成訂單
  let r = null; try { r = await fxPost({ action: 'quoteToOrder', quoteNo: no }); } catch (e) { r = { ok: false, error: String(e && e.message || e) }; }
  if (!r || !r.ok) { qeSyncNote('報價單存好了，但廠務訂單 ' + (pre.orderNo || '') + ' 更新失敗', [(r && r.error) || '連線失敗', '請回報價單清單按「更新訂單」再試一次。'], true); return; }
  const p = pre.payload || {};
  const qLot = (String(($q('f-tag-lot') || {}).value || '').match(/(\d+(?:-\d+)*)/) || [])[1] || '';
  const lotDiff = qLot && p.lot && String(p.lot) !== qLot;
  qeSyncNote('已同步廠務訂單 ' + r.orderNo, ['表訂出貨日：' + (p.deliveryDate || '（沒填）'), 'Lot：' + (p.lot || '（沒填）')].concat(pre.notes || [],
    lotDiff ? ['⚠ Lot 沒有改：訂單上已經是 ' + p.lot + '，報價單寫 ' + qLot + '。要改請到訂單改。'] : []), !!lotDiff);
}
function qePdf() { if (QE_KIND === 'custom') exportCustomPDF(); else exportPDF(); }
function qeWord() { if (QE_KIND === 'custom') exportCustomWord(); else exportWordStd(); }
function qeToOrder() {
  const no = QE_KIND === 'custom' ? CX_EDITING : editingQuoteNo; if (!no) return;
  try { parent.postMessage({ qe: 'toOrder', no }, location.origin); } catch (e) {}
}
// 有沒有沒存的內容：自訂單看自訂單自己的狀態（標準單的 isFormDirty 只看標準單欄位，選客戶時會帶入，不能拿來判斷自訂單）
function qeIsDirty() {
  if (QE_VIEW) return false;   // 驗收單模式：留底在按「產生」時就存好了
  if (FORM_DIRTY) return true;
  if (QE_KIND === 'custom') {
    if (typeof CX_EDITING !== 'undefined' && CX_EDITING) return false;
    return [...document.querySelectorAll('#page-custom [data-f="name"]')].some(e => e.value.trim());
  }
  return typeof isFormDirty === 'function' && isFormDirty();
}
function qeClose() {
  if (QE_CS && QE_CS_MODE === 'quote') { if (qeIsDirty() && !confirm('還有沒儲存的內容，確定要回寄售帳？')) return; FORM_DIRTY = false; qeConsignShow(true); return; }
  if (qeIsDirty() && !confirm('還有沒儲存的內容，確定要關閉？')) return;
  try { if (parent !== window) { parent.postMessage({ qe: 'close' }, location.origin); return; } } catch (e) {}
  location.href = '../';
}

/* ---------- ④ 存檔前：跟價目的前標扣除／瓶身印刷不同就確認（避免漏扣、扣錯報給客戶） ---------- */
function qeCheckDefaults() {
  if (!(qType === 'bottle') || !COMPANY_DATA) return true;
  const diffs = [];
  botItems.forEach(id => {
    const r = $q('r-' + id); if (!r || !r.dataset.pid) return;
    const p = (COMPANY_DATA.products || []).find(x => String(x.product_id) === String(r.dataset.pid)); if (!p) return;
    const want = (v) => (v === '' || v == null) ? 0 : Number(v);
    const ded = colDed ? gv(r, 'ded') : 0, logo = colLogo ? gv(r, 'logo') : 0;
    if (want(p.label_fee) !== ded) diffs.push(`${gs(r, 'name')}：前標扣除 ${ded}（價目 ${want(p.label_fee)}）`);
    if (want(p.logo_fee) !== logo) diffs.push(`${gs(r, 'name')}：瓶身印刷 ${logo}（價目 ${want(p.logo_fee)}）`);
  });
  if (!diffs.length) return true;
  return confirm('這張跟「客戶與價目」設定的不一樣：\n\n' + diffs.slice(0, 8).join('\n') + (diffs.length > 8 ? '\n…共 ' + diffs.length + ' 項' : '') + '\n\n這次是特例就按「確定」存檔；要改的話按「取消」回去修改。\n（要改長期設定，請到「客戶與價目」改該品項）');
}

/* ---------- 開機 ---------- */
let QE_ROLE = '';
/* ---------- 階段 5 D：驗收單（Molly 12/12：報價系統完全停用）----------
   同一頁、不同模式：
   ・?view=verify：驗收管理（廠務側欄「驗收單」分頁內嵌）——客戶回報、驗收單留底、合併出貨單、手動登記客訴
   ・?vfo=訂單編號&vfs=第幾次出貨：從廠務出貨直接開這一次的驗收單（02_core_api 自動帶入），關掉就回廠務
   畫面、計算、PDF 都是原本報價系統的程式；QR 改連廠務的客戶回報頁（09_verify_form verifyQrUrl） */
const QE_P0 = new URLSearchParams(location.search);
const QE_VIEW = QE_P0.get('view') === 'verify' ? 'verify' : QE_P0.get('view') === 'customer' ? 'customer' : (QE_P0.get('vfo') ? 'ship' : '');
const QE_CS = QE_P0.get('view') === 'consign';   // 階段 5 E：寄售帳（編輯器照常開好、藏起來，月結「轉為報價單」直接切過去）
// ORDERS_CACHE（04_company.js 宣告）：驗收管理用的「單號 → 客戶」，原本是報價系統的訂單追蹤，廠務改讀報價單清單（loadOrders）
async function loadOrders(force) {
  if (ORDERS_CACHE && !force) return ORDERS_CACHE;
  const d = await readCall({ action: 'getQuotes', token: AUTH_TOKEN, filters: {} }, !!force);
  ORDERS_CACHE = ((d && (d.quotes || d.data)) || []).map(q => ({ no: q.quoteNo, client: q.clientName || '', items: q.items || [] }));
  return ORDERS_CACHE;
}
function qeVerifyBoot() {
  document.body.classList.add('qe-vmode');
  $q('qe-loading').style.display = 'none';
  $q('qe-vm').style.display = '';
  let embedded = false; try { embedded = parent !== window; } catch (e) {}
  if (QE_VIEW === 'customer') { qeCustomerBoot(embedded); return; }
  if (QE_VIEW === 'verify') {
    $q('qe-title').textContent = '驗收單管理';
    if (embedded) document.querySelector('.qe-top').style.display = 'none';   // 在廠務分頁裡：用廠務自己的標題
    $q('page-verify').classList.add('on');
    loadVerifyMgmt(true);
  } else {
    $q('qe-title').textContent = '出貨驗收單';
    $q('qe-vm').insertAdjacentHTML('afterbegin', '<div id="qe-vwait" style="padding:30px;text-align:center;color:#6b5e4e">開啟這次出貨的驗收單…</div>');
  }
  // 從出貨開的：驗收單視窗關掉後顯示「回廠務」（不直接關：按「產生」時也會關視窗，那時留底還在存、列印視窗剛打開，不能把這頁收掉）
  const _cv = closeVerifyForm;
  closeVerifyForm = function () {
    _cv();
    if (QE_VIEW !== 'ship') return;
    const w = $q('qe-vwait'); if (!w) return;
    w.innerHTML = '<div style="font-size:16px;margin-bottom:14px">驗收單視窗已關閉。</div>'
      + '<button class="qe-btn" onclick="qeClose()">回廠務</button>'
      + '<div style="font-size:12.5px;margin-top:12px">按了「產生」的話：留底已在存，列印視窗會另外打開。要重印或修改，到廠務「驗收單」分頁找這一筆。</div>';
  };
}
/* ---------- v4.64 客戶往來（Molly 12/12「比照報價系統辦理」）----------
   ?view=customer：報價系統「客戶」頁原樣（11_customers.js）。資料：報價單、自訂報價單、驗收單、客戶回報走廠務；
   訂單進度／訂金／尾款／出貨／發票由廠務訂單算（後端 qsOrderStatusList）。只有管理者。
   點報價單＝廠務開預覽；進行中訂單＝開廠務訂單明細；開新單＝廠務開報價單並帶這個客戶；修改客戶＝到「客戶與價目」。 */
function qeCustomerBoot(embedded) {
  if (QE_ROLE !== 'admin') { $q('qe-vm').innerHTML = '<div style="padding:40px;font-size:16px">客戶往來只有管理者可以看。</div>'; return; }
  $q('qe-title').textContent = '客戶往來';
  if (embedded) document.querySelector('.qe-top').style.display = 'none';
  $q('page-customer').classList.add('on');
  const post = (m) => { try { if (parent !== window) { parent.postMessage(m, location.origin); return true; } } catch (e) {} return false; };
  cusGoFactory = function () { if (!post({ qe: 'tab', tab: 'master' })) location.href = '../'; };
  openCusEdit = function () { cusGoFactory(); };
  cusOpenQuote = function (no, src) { post({ qe: 'open', no, kind: src === 'custom' ? 'custom' : '' }); };
  cusGotoOrder = function (no) { post({ qe: 'order', no }); };
  cusNewQuote = function (key) { const c = cusFind(key); if (!c) return; post({ qe: 'new', cus: c.id || '', name: c.name || '' }); };
  loadCustomers(true).catch(e => toast(e.message || '讀取客戶失敗', 'err'));
}
/* ---------- 階段 5 E：寄售帳（Molly 12/12：報價系統寄售帳原樣搬進廠務）----------
   ?view=consign：照報價系統「寄售」頁（寄售客戶、庫存、明細帳、月結、廠務待出貨、寄售驗收單）。
   打開時先自動跟廠務寄售帳同步一次（原本報價系統每小時排程）。月結「轉為報價單」＝切到同一頁的報價單編輯器，存好後按「✕」回寄售帳。 */
let QE_CS_MODE = 'consign';
function qeConsignShow(on) {
  QE_CS_MODE = on ? 'consign' : 'quote';
  document.body.classList.toggle('qe-cmode', !!on);
  $q('qe-cs').style.display = on ? '' : 'none';
  $q('page-consign').classList.toggle('on', !!on);
  let embedded = false; try { embedded = parent !== window; } catch (e) {}
  document.querySelector('.qe-top').style.display = (on && embedded) ? 'none' : '';
  $q('qe-title').textContent = on ? '寄售帳' : '寄售月結報價單';
  if (!on) qeSetKind('ownbrand', true);
  qeSync(); qeLiveSoon();
}
async function qeConsignBoot() {
  qeConsignShow(true);
  await initConsignPage(true).catch(e => toast(e.message || '讀取寄售帳失敗', 'err'));
  // 開頁自動同步廠務寄售帳；有新進帳才重讀
  try {
    const r = await apiCall({ action: 'factoryConsignSync', token: AUTH_TOKEN });
    if (r && r.ok && ((r.inserted || []).length || (r.linked || []).length)) toast('已從廠務同步 ' + ((r.inserted || []).length + (r.linked || []).length) + ' 筆寄售進出', 'ok');
    // 同步是寫入動作，會清掉讀取快取（含公版酒清單）→ 一律重讀一次，明細才認得酒名
    await initConsignPage(true).catch(() => {});
    if (typeof onSelectConsignCustomer === 'function' && typeof CS_CUR !== 'undefined' && CS_CUR) onSelectConsignCustomer();
  } catch (e) {}
  const _toQ = consignMonthlyToQuote;
  consignMonthlyToQuote = function () {
    const n = $q('f-note'); const before = n ? n.value : '';
    _toQ();
    if (qType === 'consign' && n && n.value !== before && /^寄售月結/.test(n.value)) { QE_KIND_PICKED = true; qeConsignShow(false); qeSelectCustomerByName($q('f-cli').value); }   // 真的帶入了才切到報價單
  };
}
async function qeBoot() {
  AUTH_TOKEN = FX_MODE && FX_MODE.token;
  if (!AUTH_TOKEN) { qeSessionExpired(); return; }
  QE_ROLE = FX_MODE.role;
  if (!(QE_ROLE === 'admin' || QE_ROLE === 'PM')) { document.body.innerHTML = '<div style="padding:40px;font-size:16px">報價單只有管理者與 PM 可以開。</div>'; return; }
  setUser(QE_ROLE === 'admin' ? 'owner' : 'general', FX_MODE.user);
  $q('qe-env').textContent = FX_MODE.env === 'sbx' ? '沙盒' : '';
  $q('qe-env').style.display = FX_MODE.env === 'sbx' ? '' : 'none';
  if (QE_VIEW) { qeVerifyBoot(); return; }   // 階段 5 D：驗收單／驗收管理
  qeLayout(); qeTypeButtons();
  $q('qe-cblist').addEventListener('mousedown', e => { const b = e.target.closest('.qe-cbi'); if (b) { e.preventDefault(); qeCbPick(b.dataset.id); } });
  document.addEventListener('mousedown', e => { if (!e.target.closest('#qe-cb')) qeCbClose(); });
  // 表單有任何變動：更新底部總計與預覽
  ['qe-std', 'qe-custom'].forEach(id => { const e = $q(id); e.addEventListener('input', ev => { if (ev.isTrusted) FORM_DIRTY = true; qeLiveSoon(); }); e.addEventListener('change', ev => { if (ev.isTrusted) FORM_DIRTY = true; qeLiveSoon(); }); e.addEventListener('click', () => setTimeout(qeLiveSoon, 0)); });
  $q('qe-chips').addEventListener('click', qeChipClick);
  $q('qe-cus').addEventListener('change', e => qeApplyCustomer(e.target.value));
  window.addEventListener('resize', qeFitLive);
  window.addEventListener('beforeunload', e => { if (FORM_DIRTY) { e.preventDefault(); e.returnValue = ''; } });
  try {
    await qeMasters();
    await loadCompanyData(true);
    if (typeof cusEnsureMaster === 'function') await cusEnsureMaster();
    if (typeof loadOwnbrandData === 'function') loadOwnbrandData().then(() => { if (qeOwnUI()) { loadOwnbrandProducts().catch(() => {}); qeChips(); } }).catch(() => {});
  } catch (e) { toast(e.message || '讀取廠務主檔失敗', 'err'); }
  qeFillCustomers();
  // 網址帶單號：?no=單號（&kind=custom）（&copy=1）
  const P = new URLSearchParams(location.search), no = P.get('no'), copy = P.get('copy') === '1';
  if (no) {
    QE_KIND_PICKED = true;
    if (P.get('kind') === 'custom') { qeSetKind('custom', true); await loadCustomQuoteByNo(no, copy, { noNav: true }); }
    else {
      const d = await readCall({ action: 'getQuoteById', token: AUTH_TOKEN, quoteNo: no });
      if (!d || !d.ok) { toast((d && d.error) || '讀不到 ' + no, 'err'); }
      else {
        loadQuoteIntoForm(d.quote);
        { const cn = String(d.quote.clientName || '').replace(/[\s　]/g, '').toLowerCase(), cu = ((QE_M && QE_M.customers) || []).find(x => String(x.name || '').replace(/[\s　]/g, '').toLowerCase() === cn);
          qeSetKind(qeKindOfType(qType, cu && cu.tags), true, true); }
        if (copy) await detachAsNewQuote_();
      }
    }
    qeSelectCustomerByName(QE_KIND === 'custom' ? $q('c-cli').value : $q('f-cli').value);
    FORM_DIRTY = copy;
  } else {
    qeSetKind('bottle', true);
    const cus = P.get('cus'), cusName = P.get('cusName');   // v4.64 客戶往來「用這客戶開新單」
    if (cus && qeCustomer(cus)) { $q('qe-cus').value = cus; qeApplyCustomer(cus); }
    else if (cusName && $q('f-cli')) { $q('f-cli').value = cusName; }
  }
  if (FX_MODE.user && $q('f-hdl') && !no) $q('f-hdl').value = FX_MODE.user;
  if (QE_CS) qeConsignBoot();
  qeSync(); qeLive();
  $q('qe-loading').style.display = 'none';
  if (no && !copy && P.get('pv') === '1') qePvOpen(no);   // 從廠務清單點一張單：先看報價單本身（跟報價系統「預覽」一樣），要改才按「編輯這張」
}
// ---------- 只看不編輯（廠務報價單清單點一列）：照報價系統 12/02 的做法 ----------
//   預覽視窗＝真正的報價單版面；✕ 直接回廠務清單（不留在填單頁）；「編輯這張」才進編輯；另加「複製成新單」「轉成訂單」
let QE_PV = false;
function qePvOpen(no) {
  QE_PV = true; FORM_DIRTY = false;
  pvSetPreviewOnly(QE_KIND === 'custom' ? 'custom' : 'new');
  const box = document.querySelector('#pov .phbtns');
  if (box && !$q('pv-btn-copy')) {
    const mk = (id, html, fn) => { const b = document.createElement('button'); b.id = id; b.className = 'btn btn-g'; b.style.cssText = 'font-size:12px;padding:6px 13px;color:#fff;border-color:rgba(255,255,255,.45)'; b.innerHTML = html; b.onclick = fn; box.insertBefore(b, box.firstChild.nextSibling); return b; };
    mk('pv-btn-toorder', '<i class="ti ti-truck"></i>轉成訂單', () => { qePvExit(); qeToOrder(); });
    mk('pv-btn-copy', '<i class="ti ti-copy"></i>複製成新單', () => { qePvExit(); try { parent.postMessage({ qe: 'copy', no, kind: QE_KIND === 'custom' ? 'custom' : '' }, location.origin); } catch (e) {} });
  }
  const to = $q('pv-btn-toorder'); if (to) to.style.display = (QE_ROLE === 'admin' && QE_KIND !== 'custom' && qType !== 'consign' && editingQuoteNo) ? '' : 'none';
  const cp = $q('pv-btn-copy'); if (cp) cp.style.display = '';
  qePreview();
}
function qePvExit() {
  QE_PV = false; pvSetPreviewOnly(null); $q('pov').style.display = 'none';
  ['pv-btn-copy', 'pv-btn-toorder'].forEach(id => { const b = $q(id); if (b) b.style.display = 'none'; });
}
{
  const _close = closePreview, _edit = pvEditThis;
  closePreview = function () { if (!QE_PV) return _close(); qePvExit(); FORM_DIRTY = false; try { if (parent !== window) { parent.postMessage({ qe: 'close' }, location.origin); return; } } catch (e) {} location.href = '../'; };
  pvEditThis = function () { if (!QE_PV) return _edit(); qePvExit(); qeSync(); };   // 單已經載在表單裡，關掉預覽就是編輯畫面
}
// 舊單：照客戶名稱（含舊寫法）把上面的客戶下拉選好（只選，不重新帶資料）
function qeSelectCustomerByName(name) {
  if (!QE_M || !name) return;
  const k = s => String(s || '').toLowerCase().replace(/[\s　]/g, '');
  const c = QE_M.customers.find(x => k(x.name) === k(name)) || (QE_M.aliases.find(a => k(a.alias) === k(name)) && qeCustomer(QE_M.aliases.find(a => k(a.alias) === k(name)).customer_id));
  if (c) {
    $q('qe-cus').value = c.customer_id; $q('qe-cushint').textContent = (c.tags === '換前標' ? '客製前標' : (c.tags || '')) + (c.note ? '・客戶備註：' + c.note : '');
    // 舊單：只把價目接上（品項按鈕、級距），不重新帶客戶資料、不動已存的內容
    if (QE_KIND !== 'custom' && c.company_id && typeof companyById === 'function') {
      const cs = $q('qf-company'); if (cs) cs.value = c.company_id;
      SELECTED_COMPANY = companyById(c.company_id) || null;
      if (typeof fillProductSelect === 'function') fillProductSelect('qf-product', c.company_id);
    }
    qeLotHint(c);
  }
}
document.addEventListener('DOMContentLoaded', () => { qeBoot().catch(e => { toast(e.message || '開啟失敗', 'err'); $q('qe-loading').style.display = 'none'; }); });
