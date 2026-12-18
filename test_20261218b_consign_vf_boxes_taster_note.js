/* 2026-12-18b（廠務內嵌報價頁 recipe/quote/）寄售驗收單「配送總箱數」（前端 js/09_verify_form.js／08_ownbrand.js／06_verify_mgmt.js）離線測試
   Molly 2026-12-18：至美蒔光 CS-7 那張要填「經手人 阿軒、箱數 3」，但寄售驗收單沒有箱數欄，
   存留底時 boxes 又寫死 ''，所以驗收單列表永遠顯示「0 箱」。
    A) 視窗多一格「配送總箱數」（選填，數字）
    B) 印出來的驗收單：有填才印「箱數 N 箱」；沒填＝版面跟原本一模一樣
    C) 產生 → 留底 record.boxes 存得到（沒填存空字串，不是 0）
    D) 從留底重開帶回箱數：驗收管理（vmEditForm）、進出貨明細（csReopenVerify）、廠務待出貨（csFxPendingVerify）
    E) 經手人、備註、批號／製造日期照舊（備註留底沒有欄位，重開是空的＝已知限制）
*/
const { chromium } = require('/opt/node-tools/node_modules/playwright');

const PRODUCTS = [
  { sku_id: '蜜香紅茶荔枝琴酒|100ml', name: '蜜香紅茶荔枝琴酒', volume: '100ml', list_price: 250, active: 'Y' },
  { sku_id: '茉莉香片脆梅琴酒|100ml', name: '茉莉香片脆梅琴酒', volume: '100ml', list_price: 250, active: 'Y' },
];
const CUSTOMERS = [{ customer_id: '7', name: '至美蒔光', default_discount: 0.75, billing_day: 5, active: 'Y' }];
const DEALERS = [{ key: '經銷商－至美蒔光', label: '至美蒔光', enabled: true, discount: 0.75, closeDay: 5 }];
const MAP = [{ kind: 'consign_client', qs_name: '7', factory_name: '經銷商－至美蒔光', note: '' }];
const D = n => { const t = new Date(); t.setDate(t.getDate() + n); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
const PENDING = [
  { orderNo: '261219-001', dealer: '經銷商－至美蒔光', customer_id: '7', status: '待製作', deliveryDate: D(1), actualDeliveryDate: '', nextSeq: 1, lot: '', pm: 'Molly',
    items: [{ sku_id: '蜜香紅茶荔枝琴酒|100ml', name: '蜜香紅茶荔枝琴酒', vol: '100ml', qty: 15, ordered: 15, shipped: 0 }] },
];
const LEDGER = [
  { movement_id: 'CM-20261218-0009', date: '2026-12-18', customer_id: 7, sku_id: '茉莉香片脆梅琴酒|100ml', type: 'in', qty: 3, note: '[FXC:CI-B9|261218-001#1] 廠務 261218-001 第1次', created_at: '2026-12-18T15:00:00+08:00' },
  { movement_id: 'CM-20261218-0008', date: '2026-12-18', customer_id: 7, sku_id: '茉莉香片脆梅琴酒|100ml', type: 'in', qty: 2, note: '[FXC:CI-B8|261218-001#2] 廠務 261218-001 第2次', created_at: '2026-12-18T17:00:00+08:00' },
  { movement_id: 'CM-20261218-0001', date: '2026-12-18', customer_id: 7, sku_id: '蜜香紅茶荔枝琴酒|100ml', type: 'in', qty: 15, note: '[FXC:CI-B1|261210-001#1] 廠務 261210-001 第1次／Molly：訂單出貨 第 1 次', created_at: '2026-12-18T13:00:00+08:00' },
];
// 既有留底：明細那一批 boxes=4、廠務待出貨先開的那張 boxes=6
const VF0 = [
  { id: 'VFA', created_at: '2026-12-18T13:05:00+08:00', no: 'CS-7-20261218130000', lot: '', ship_date: '2026-12-18', pm: '阿軒', boxes: 4, client: '至美蒔光', note: '共 3 箱',
    items: [{ name: '蜜香紅茶荔枝琴酒', lot: 'Lot 9', vol: '100ml', mfg: '2026-12-04', thisShip: 15, ordered: 15, shipped: 0, taster: 0 }] },
  { id: 'VFB', created_at: '2026-12-18T09:00:00+08:00', no: 'CS-7-20' + '261219' + '900101', lot: '', ship_date: D(1), pm: 'Molly', boxes: 6, client: '至美蒔光',
    items: [{ name: '蜜香紅茶荔枝琴酒', lot: 'Lot 9', vol: '100ml', mfg: '2026-12-04', thisShip: 15, ordered: 15, shipped: 0, taster: 0 }] },
];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || '/opt/pw-browsers/chromium' });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  const isNoise = t => /Failed to load resource|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|favicon/i.test(t);
  page.on('console', m => { if (m.type() === 'error' && !isNoise(m.text())) errors.push('CONSOLE: ' + m.text()); });
  page.on('dialog', d => d.accept());
  await page.goto('http://localhost:8877/quote/index.html');
  await page.waitForFunction(() => { const s = document.getElementById('login-user'); return !s || !/載入中/.test(s.innerHTML); }, { timeout: 15000 }).catch(() => {});
  await page.evaluate(({ PRODUCTS, CUSTOMERS, LEDGER, DEALERS, MAP, PENDING, VF0 }) => {
    { const lo = document.getElementById('login-overlay'); if (lo) lo.style.display = 'none'; }
    AUTH_TOKEN = 'test-token';
    window.CALLS = []; window.TOASTS = []; window.DOCS = [];
    window.confirm = () => true; window.alert = () => {};
    window.toast = (msg, type) => { window.TOASTS.push([String(msg), type || '']); };
    window.open = () => ({ document: { open() {}, write(h) { window.DOCS.push(String(h)); }, close() {} } });
    window.VF = VF0.map(f => JSON.parse(JSON.stringify(f))); window.VF_SEQ = 0;
    const isWrite = a => ['saveVerifyForm', 'deleteVerifyForm', 'replaceVerifyForm'].includes(a);
    // ⚠ 這支測試的重點：後端照單全收 record.boxes（線上後端 verify_forms 本來就有 boxes 欄）
    const put = r => { const id = 'VFN' + (++window.VF_SEQ);
      window.VF.push({ id, created_at: '2026-12-18T16:00:0' + window.VF_SEQ + '+08:00', no: r.no, lot: r.lot || '', ship_date: r.shipDate, pm: r.pm || '', boxes: (r.boxes === '' || r.boxes == null) ? '' : Number(r.boxes), items: r.items, client: r.client, note: r.note });
      return id; };
    window.ORDERS = [{ orderNo: '261218-001', items: [
        { product: '蜜香紅茶荔枝琴酒V2', qty: 15 }, { product: '茉莉香片脆梅琴酒V2', qty: 3, sample: { bottleType: '500ml伏特加瓶', qty: 1 } } ] },
      { orderNo: '261219-001', items: [ { product: '蜜香紅茶荔枝琴酒V2', qty: 15, sample: { bottleType: '500ml伏特加瓶', qty: 2 } } ] }];
    window.fxPost = async (b) => { window.CALLS.push({ action: 'fxPost:' + b.action }); return b.action === 'getOrders' ? { ok: true, orders: window.ORDERS } : { ok: true }; };
    window.apiCall = async (payload) => {
      window.CALLS.push(JSON.parse(JSON.stringify(payload)));
      if (isWrite(payload.action) && typeof rcClear === 'function') rcClear();
      switch (payload.action) {
        case 'getOwnbrandProducts': return { ok: true, products: PRODUCTS };
        case 'getOwnbrandTiers':    return { ok: true, tiers: [], terms: {} };
        case 'getConsignCustomers': return { ok: true, customers: CUSTOMERS, discounts: [] };
        case 'getConsignInventory': return { ok: true, inventory: [], deposit_held_by_customer: {} };
        case 'getConsignLedger':    return { ok: true, rows: LEDGER };
        case 'listVerifyForms':     return { ok: true, records: window.VF.slice().reverse(), summary: {} };
        case 'getVerifyKey':        return { ok: true, k: 'K-' + payload.no };
        case 'saveVerifyForm':      return { ok: true, id: put(payload.record) };
        case 'deleteVerifyForm':    window.VF = window.VF.filter(f => f.id !== payload.id); return { ok: true };
        case 'replaceVerifyForm':   { const had = window.VF.some(f => f.id === payload.replace_id); const id = put(payload.record);
                                      window.VF = window.VF.filter(f => f.id !== payload.replace_id);
                                      return had ? { ok: true, id, replaced: true, old_id: payload.replace_id } : { ok: true, id, replaced: false, warn: '找不到要取代的那筆舊留底' }; }
        case 'getFactoryConsignDealers': return { ok: true, configured: true, dealers: DEALERS, map: MAP, lastSync: '2026-12-18T13:10:00+08:00', since: '2026-09-16 00:00:00' };
        case 'getFactoryConsignPending': return { ok: true, configured: true, orders: PENDING, unmapped: {}, at: '2026-12-18T16:00:00+08:00' };
        default: return { ok: true, quotes: [], orders: [], records: [], shipments: [], rows: [] };
      }
    };
  }, { PRODUCTS, CUSTOMERS, LEDGER, DEALERS, MAP, PENDING, VF0 });

  const results = []; const check = (n, c) => results.push([c ? 'PASS' : 'FAIL', n]);
  const metaOf = () => page.evaluate(() => {
    const html = buildConsignVerifyDocHtml(csVfCollect(), { preview: true });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return { meta: [...doc.querySelectorAll('.meta div')].map(d => d.textContent.trim()), html };
  });

  // ---- A) 表單有箱數格 ----
  await page.evaluate(() => openConsignVerifyForm({ no: 'CS-7-20261218133719', client: '至美蒔光', shipDate: '2026-12-18', handler: '', note: '',
    rows: [{ name: '蜜香紅茶荔枝琴酒', vol: '100ml', qty: 15 }, { name: '茉莉香片脆梅琴酒', vol: '100ml', qty: 3 }] }));
  const a1 = await page.evaluate(() => { const e = document.getElementById('cs-vf-boxes');
    return { has: !!e, type: e && e.type, val: e && e.value, labels: [...document.querySelectorAll('#cs-vf-body .fl label')].map(l => l.textContent.replace(/\s+/g, '')) }; });
  check('A1 視窗多一格「配送總箱數」（數字、選填、預設空白）', a1.has && a1.type === 'number' && a1.val === '' && a1.labels.some(l => /配送總箱數選填/.test(l)));
  check('A2 客戶／單號／日期／經手人／備註都還在，備註還在', a1.labels.filter(l => /^(客戶|單號|日期)$/.test(l)).length === 3 && a1.labels.some(l => /^經手人選填$/.test(l)) && a1.labels.some(l => /^備註選填$/.test(l)));

  // ---- B) 有填才印 ----
  const b0 = await metaOf();
  check('B1 沒填箱數 → meta 只有 客戶／經手人／備註（跟原本一樣）', b0.meta.length === 3 && /^客戶/.test(b0.meta[0]) && /^經手人/.test(b0.meta[1]) && /^備註/.test(b0.meta[2]) && b0.html.indexOf('箱數') < 0);
  await page.evaluate(() => { const e = document.getElementById('cs-vf-boxes'); e.value = '3'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  const b1 = await metaOf();
  check('B2 填 3 → 驗收單印出「箱數 3 箱」，排在經手人後面', b1.meta.length === 4 && /箱數/.test(b1.meta[2]) && /3\s*箱/.test(b1.meta[2]) && /經手人/.test(b1.meta[1]));

  // ---- C) 產生 → 留底存得到 ----
  await page.evaluate(() => { document.getElementById('cs-vf-handler').value = '阿軒'; document.getElementById('cs-vf-note').value = '共 3 箱；另附禮盒組 18 組'; window.CALLS = []; });
  await page.waitForTimeout(200);
  await page.evaluate(() => generateConsignVerifyPdf());
  await page.waitForTimeout(600);
  const c1 = await page.evaluate(() => { const sv = window.CALLS.find(c => c.action === 'saveVerifyForm'); return sv && sv.record; });
  check('C1 留底 record.boxes = 3（數字）、record.note 有存，經手人、單號、品項照舊', !!c1 && c1.boxes === 3 && c1.note === '共 3 箱；另附禮盒組 18 組' && c1.pm === '阿軒' && c1.no === 'CS-7-20261218133719' && c1.items.length === 2 && c1.items[0].thisShip === 15);
  check('C2 後端收到的那筆留底 boxes 也是 3（不再是寫死的 0）', await page.evaluate(() => { const f = window.VF.find(x => x.no === 'CS-7-20261218133719'); return f && f.boxes === 3; }));

  // 不填箱數 → 存空字串（不要變成 0，列表才分得出「沒填」和「0 箱」）
  await page.evaluate(() => { window.CALLS = []; openConsignVerifyForm({ no: 'CS-7-20261218140000', client: '至美蒔光', shipDate: '2026-12-18', handler: '', note: '', rows: [{ name: '蜜香紅茶荔枝琴酒', vol: '100ml', qty: 1 }] }); });
  await page.waitForTimeout(200);
  await page.evaluate(() => generateConsignVerifyPdf());
  await page.waitForTimeout(600);
  check('C3 沒填箱數 → record.boxes 存空字串（不是 0）', await page.evaluate(() => { const sv = window.CALLS.find(c => c.action === 'saveVerifyForm'); return sv && sv.record.boxes === ''; }));

  // ---- D) 從留底重開帶回 ----
  await page.evaluate(() => { VM_DATA = { forms: window.VF.slice() }; window.TOASTS = []; return vmEditForm('VFA'); });
  await page.waitForTimeout(300);
  const d1 = await page.evaluate(() => ({ edit: CONSIGN_VF_EDIT_ID, boxes: document.getElementById('cs-vf-boxes').value, pm: document.getElementById('cs-vf-handler').value,
    lot: document.querySelector('#cs-vf-rows input[data-k="lot"]').value, note: document.getElementById('cs-vf-note').value, open: document.getElementById('cs-vf-overlay').style.display }));
  check('D1 驗收管理「編輯／重印」→ 箱數 4、經手人 阿軒、批號 Lot 9 都帶回', d1.open === 'flex' && d1.edit === 'VFA' && d1.boxes === '4' && d1.pm === '阿軒' && d1.lot === 'Lot 9');
  check('D1b 備註跟著留底帶回（共 3 箱）', d1.note === '共 3 箱');
  await page.evaluate(() => closeConsignVerifyForm(true));

  await page.evaluate(() => gotoPage('consign'));
  await page.waitForTimeout(300);
  await page.evaluate(async () => { await initConsignPage(true); document.getElementById('cs-customer').value = '7'; onSelectConsignCustomer(); });
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.TOASTS = []; const b = [...document.querySelectorAll('#cs-ledger-body .cs-vfbtn')].find(x => x.dataset.no === 'CS-7-20261218130000'); if (b) b.click(); });
  await page.waitForTimeout(600);
  const d2 = await page.evaluate(() => ({ edit: CONSIGN_VF_EDIT_ID, boxes: (document.getElementById('cs-vf-boxes') || {}).value, no: CONSIGN_VF_DATA && CONSIGN_VF_DATA.no }));
  check('D2 進出貨明細「查看驗收單」→ 箱數 4 帶回、單號不變', d2.edit === 'VFA' && d2.boxes === '4' && d2.no === 'CS-7-20261218130000');
  await page.evaluate(() => closeConsignVerifyForm(true));

  await page.evaluate(() => { window.TOASTS = []; const b = document.querySelector('#cs-fxpending-body .cs-pvfbtn'); if (b) b.click(); });
  await page.waitForTimeout(600);
  const d3 = await page.evaluate(() => ({ edit: CONSIGN_VF_EDIT_ID, boxes: (document.getElementById('cs-vf-boxes') || {}).value }));
  check('D3 廠務待出貨「查看驗收單」→ 箱數 6 帶回', d3.edit === 'VFB' && d3.boxes === '6');
  await page.evaluate(() => closeConsignVerifyForm(true));

  // ---- E) 試飲瓶自動帶入（沒留底的批次才帶；只帶第 1 次出貨） ----
  const openBatch = async (no) => { await page.evaluate((no) => { window.TOASTS = []; const b = [...document.querySelectorAll('#cs-ledger-body .cs-vfbtn')].find(x => x.dataset.no === no); if (b) b.click(); else window.__nobtn = no; }, no); await page.waitForTimeout(700); };
  const batchNos = await page.evaluate(() => CS_LED_BATCHES.map(b => b.no + '|' + b.fxOrder + '#' + b.fxSeq));
  const bt1 = batchNos.find(s => /\|261218-001#1$/.test(s)), bt2 = batchNos.find(s => /\|261218-001#2$/.test(s));
  check("E0 明細分得出 261218-001 第 1 次、第 2 次兩批（batch 記得 fxSeq）", !!bt1 && !!bt2);
  await openBatch(bt1.split('|')[0]);
  const e1 = await page.evaluate(() => ({ edit: CONSIGN_VF_EDIT_ID, rows: (CONSIGN_VF_DATA.rows || []).map(r => r.name + '/' + r.vol + 'x' + r.qty + (r.taster ? 'T' : '')) }));
  check('E1 第 1 次（沒留底）→ 自動多一列「茉莉香片脆梅琴酒(試飲)／500ml×1」並標試飲', e1.edit === null && e1.rows.indexOf('茉莉香片脆梅琴酒(試飲)/500mlx1T') >= 0 && e1.rows.length === 2);
  const e1doc = await page.evaluate(() => buildConsignVerifyDocHtml(csVfCollect(), { preview: true }));
  check('E2 印出來那列有「試飲」標示', /茉莉香片脆梅琴酒\(試飲\)/.test(e1doc) && /試飲/.test(e1doc));
  await page.evaluate(() => closeConsignVerifyForm(true));
  await openBatch(bt2.split('|')[0]);
  const e3 = await page.evaluate(() => (CONSIGN_VF_DATA.rows || []).filter(r => r.taster).length);
  check('E3 第 2 次出貨不重複帶試飲瓶', e3 === 0);
  await page.evaluate(() => closeConsignVerifyForm(true));
  await openBatch('CS-7-20261218130000');
  const e4 = await page.evaluate(() => ({ edit: CONSIGN_VF_EDIT_ID, t: (CONSIGN_VF_DATA.rows || []).filter(r => r.taster).length }));
  check('E4 已有留底的批次 → 照留底，不另外加試飲列', e4.edit === 'VFA' && e4.t === 0);
  await page.evaluate(() => closeConsignVerifyForm(true));
  await page.evaluate(() => { window.CALLS = []; const b = document.querySelector('#cs-fxpending-body .cs-pvfbtn'); if (b) b.click(); });
  await page.waitForTimeout(600);
  const e5 = await page.evaluate(() => ({ edit: CONSIGN_VF_EDIT_ID, t: (CONSIGN_VF_DATA.rows || []).filter(r => r.taster).length }));
  check('E5 廠務待出貨已有留底（VFB）→ 照留底，不另外加', e5.edit === 'VFB' && e5.t === 0);
  await page.evaluate(() => closeConsignVerifyForm(true));
  check('E6 名稱／容量換算：去 V2、取瓶型容量', await page.evaluate(() => csTasterName('蜜香紅茶荔枝琴酒V2') === '蜜香紅茶荔枝琴酒(試飲)' && csVolOfBottle('500ml伏特加瓶') === '500ml' && csVolOfBottle('雷神瓶 1L') === '1L' && csVolOfBottle('') === ''));

  check('00 零 JS 例外／console error', errors.length === 0);
  results.forEach(r => console.log(r[0], r[1]));
  const fails = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fails}/${results.length} PASS${fails ? ' — ' + fails + ' FAIL' : ''}`);
  if (errors.length) console.log('errors:', errors.slice(0, 5));
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
