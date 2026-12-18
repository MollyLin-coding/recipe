/* 2026-12-18a 出貨登記：負庫存要在前端就擋下、後端擋下時錯誤要留在畫面上（index.html showShipModal／spCalc／spFail）
   Molly 2026-12-18：至美蒔光 261218-001 按「儲存出貨紀錄」完全沒反應。
   查出來的根因有兩層：
     1) 前端的庫存檢核寫 `stk >= 0 && q > stk`，庫存是負數時整段跳過 → 前端放行、送到後端才被擋
     2) 後端回 ok:false 只用 toast 顯示 2.2 秒就消失（訊息又長），看起來就像「按了沒反應」
   這支測的就是這兩點：
     A) 自有酒款（tracked）庫存為負 → 紅框立刻說明、按儲存不會送出 addShipment
     B) 代工品項（不扣庫存）不受影響，照樣送得出去
     C) 後端回 ok:false → 錯誤留在紅框裡、視窗不關、沒有寫入
   跑法：在 repo 根目錄起 `python3 -m http.server 8877`，再 `node test_20261218a_ship_stock_guard.js`
*/
const { chromium } = require('/opt/node-tools/node_modules/playwright');

const ORDER_OWN = {
  orderNo: '261218-001', client: '經銷商－至美蒔光', orderType: '', deliveryDate: '2026-12-18', shipBatches: 0,
  items: [
    { product: '蜜香紅茶荔枝琴酒V2', bottleType: '100ml山形香水瓶', volume: '100ml', qty: 15, shipped: 0 },
    { product: '包種茶青梅甜酒V2', bottleType: '100ml山形香水瓶', volume: '100ml', qty: 4, shipped: 0 },
  ],
};
const ORDER_OEM = {
  orderNo: '261218-900', client: 'OEM-測試', orderType: '', deliveryDate: '2026-12-18', shipBatches: 0,
  items: [{ product: '代工酒A', bottleType: '500ml伏特加瓶', volume: '500ml', qty: 10, shipped: 0 }],
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || '/opt/pw-browsers/chromium' });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  const isNoise = t => /Failed to load resource|ERR_|favicon|supabase/i.test(t);
  page.on('console', m => { if (m.type() === 'error' && !isNoise(m.text())) errors.push('CONSOLE: ' + m.text()); });
  page.on('dialog', d => d.accept());
  await page.goto('http://localhost:8877/index.html');
  await page.waitForTimeout(1500);

  await page.evaluate(({ ORDER_OWN, ORDER_OEM }) => {
    window.CALLS = []; window.TOASTS = [];
    window.curUser = { username: 'Molly', role: 'admin' };
    window._mgmtOrders = [ORDER_OWN, ORDER_OEM];
    window.toast = (msg, dur) => { window.TOASTS.push(String(msg)); };
    window.loadOrderMgmt = () => {}; window.showShipDateAlerts = () => {};
    window.vfCanOpen = () => false;
    // 後端：getShipments 回未出貨量與庫存；addShipment 由 window.NEXT_ADD 決定回什麼
    window.NEXT_ADD = { ok: true, seq: 1, allShipped: true, stockDeducted: [] };
    const fake = async (p) => {
      window.CALLS.push(JSON.parse(JSON.stringify(p)));
      if (p.action === 'getShipments') {
        const own = p.orderNo === '261218-001';
        return own
          ? { ok: true, remain: [{ product: '蜜香紅茶荔枝琴酒V2', bottleType: '100ml山形香水瓶', volume: '100ml', remain: 15 },
                                 { product: '包種茶青梅甜酒V2', bottleType: '100ml山形香水瓶', volume: '100ml', remain: 4 }],
              stockInfo: { '蜜香紅茶荔枝琴酒V2': { tracked: true, stock: -37 }, '包種茶青梅甜酒V2': { tracked: true, stock: 121 } } }
          : { ok: true, remain: [{ product: '代工酒A', bottleType: '500ml伏特加瓶', volume: '500ml', remain: 10 }], stockInfo: {} };
      }
      if (p.action === 'addShipment') return window.NEXT_ADD;
      return { ok: true };
    };
    window.api = fake; window.apiBusy = fake;
  }, { ORDER_OWN, ORDER_OEM });

  const results = []; const check = (n, c) => results.push([c ? 'PASS' : 'FAIL', n]);
  const warnOf = () => page.evaluate(() => { const w = document.getElementById('sp_warn'); return { show: w ? w.style.display : '(no el)', text: w ? w.textContent : '' }; });
  const closeModal = () => page.evaluate(() => { document.querySelectorAll('.modal-bg').forEach(m => m.remove()); });

  // ---- A) 自有酒款、庫存為負 ----
  await page.evaluate(() => showShipModal(0));
  await page.waitForTimeout(400);
  const a0 = await page.evaluate(() => [...document.querySelectorAll('.sp-q')].map(el => ({ p: el.dataset.p, v: el.value, stk: el.dataset.stk, trk: el.dataset.trk })));
  check('A1 出貨視窗帶出兩款、數量預設＝未出貨量，且每格都有 data-trk（是否扣庫存）', a0.length === 2 && a0[0].v === '15' && a0[1].v === '4' && a0[0].stk === '-37' && a0[0].trk === '1' && a0[1].trk === '1');
  const a1 = await warnOf();
  check('A2 一打開就紅框示警：蜜香庫存 −37 不夠出 15（舊版完全不提示）', a1.show === 'block' && /蜜香紅茶荔枝琴酒V2/.test(a1.text) && /-37|−37/.test(a1.text) && /負庫存/.test(a1.text));
  await page.evaluate(() => { window.CALLS = []; window.TOASTS = []; document.getElementById('sp_sub').click(); });
  await page.waitForTimeout(500);
  const a2 = await page.evaluate(() => ({ called: window.CALLS.some(c => c.action === 'addShipment'), toasts: window.TOASTS.join('|'), open: !!document.querySelector('.modal-bg') }));
  check('A3 按「儲存出貨紀錄」→ 前端就擋住，不送 addShipment、視窗不關、有提示', !a2.called && a2.open && /不可超過未出貨量或成品庫存/.test(a2.toasts));
  // 改成只出庫存夠的那一款 → 可以送出
  await page.evaluate(() => { const el = [...document.querySelectorAll('.sp-q')].find(x => x.dataset.p === '蜜香紅茶荔枝琴酒V2'); el.value = '0'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(200);
  const a3 = await warnOf();
  check('A4 把不夠的那款改成 0 → 紅框收掉', a3.show === 'none');
  await page.evaluate(() => { window.CALLS = []; document.getElementById('sp_sub').click(); });
  await page.waitForTimeout(600);
  const a4 = await page.evaluate(() => { const c = window.CALLS.find(x => x.action === 'addShipment'); return c ? JSON.parse(c.lines) : null; });
  check('A5 只送庫存夠的那一款（包種 4 瓶）', !!a4 && a4.length === 1 && a4[0].product === '包種茶青梅甜酒V2' && a4[0].qty === 4);
  await closeModal();

  // ---- B) 代工品項不扣庫存，不受影響 ----
  await page.evaluate(() => { window.CALLS = []; showShipModal(1); });
  await page.waitForTimeout(400);
  const b0 = await page.evaluate(() => [...document.querySelectorAll('.sp-q')].map(el => ({ stk: el.dataset.stk, trk: el.dataset.trk })));
  const b1 = await warnOf();
  check('B1 代工品項 data-trk=0、stock=-1 不當成負庫存，沒有紅框', b0.length === 1 && b0[0].trk === '0' && b0[0].stk === '-1' && b1.show === 'none');
  await page.evaluate(() => { window.CALLS = []; document.getElementById('sp_sub').click(); });
  await page.waitForTimeout(600);
  check('B2 代工品項照樣送得出去', await page.evaluate(() => window.CALLS.some(c => c.action === 'addShipment')));
  await closeModal();

  // ---- C) 後端擋下時，錯誤要留在畫面上 ----
  await page.evaluate(() => {
    window.NEXT_ADD = { ok: false, error: '成品庫存不足，本次出貨未登記：「A酒」需 5、現有 -1；「B酒」需 3、現有 0', shortages: ['「A酒」需 5、現有 -1', '「B酒」需 3、現有 0'] };
    window.CALLS = []; window.TOASTS = []; showShipModal(1);
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('sp_sub').click());
  await page.waitForTimeout(700);
  const c1 = await warnOf();
  const c2 = await page.evaluate(() => ({ open: !!document.querySelector('.modal-bg'), toasts: window.TOASTS.join('|') }));
  check('C1 後端 ok:false → 紅框顯示「登記失敗，這次沒有寫入任何出貨紀錄」並逐條列出不足的酒款', c1.show === 'block' && /登記失敗/.test(c1.text) && /沒有寫入任何出貨紀錄/.test(c1.text) && /「A酒」需 5/.test(c1.text) && /「B酒」需 3/.test(c1.text));
  check('C2 視窗不關（資料還在，可以直接改數量重送）、toast 也有講失敗', c2.open && /登記失敗/.test(c2.toasts));
  await closeModal();

  check('00 零 JS 例外／console error', errors.length === 0);
  results.forEach(r => console.log(r[0], r[1]));
  const fails = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fails}/${results.length} PASS${fails ? ' — ' + fails + ' FAIL' : ''}`);
  if (errors.length) console.log('errors:', errors.slice(0, 5));
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
