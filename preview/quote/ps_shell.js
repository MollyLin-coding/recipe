/* 廠務 通路報價單頁（階段 5 C，2026-12-12 Molly：報價系統完全停用）
   ・畫面與計算沿用報價系統 15_pricesheet.js（同一份程式，報價單長相不變）
   ・價格、級距、寄售條款改讀廠務（qeMasters：客戶與價目的公版酒牌價＋quote_settings）
   ・權限：admin、PM 可開；「寄售折數」切換只給 admin（Molly 12/12：寄售條件改價限 admin），PM 一律標準折數 */
const PS_ENV = (new URLSearchParams(location.search).get('env') || '') === 'sbx' || /\/preview\//.test(location.pathname) ? 'sbx' : 'prod';
const PS_SESS = (() => { try { return JSON.parse(sessionStorage.getItem('np_sess') || 'null') || {}; } catch (e) { return {}; } })();
const PS_URL = 'https://lzbkbzrhwbnajoxkbcle.supabase.co/functions/v1/' + (PS_ENV === 'sbx' ? 'factory-api-sbx' : 'factory-api');
var USER_NAME = PS_SESS.u || '';
var OWNBRAND_PRODUCTS = [], OWNBRAND_TIERS = [], CONSIGN_TERMS = {}, OWNBRAND_USER_EMAILS = {}, OWNBRAND_LEGACY = [];
var currentPage = 'pricesheet';
let PS_LOADED = false;
function toast(msg, type) {
  const t = document.getElementById('toast'); document.getElementById('toast-msg').textContent = msg;
  t.className = 'toast' + (type === 'err' ? ' err' : ''); t.style.display = 'block';
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.style.display = 'none'; }, 3500);
}
async function psPost(body) {
  if (!PS_SESS.t) throw new Error('沒有廠務登入：請從廠務 APP 開這一頁');
  const r = await fetch(PS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, body, { token: PS_SESS.t })) });
  let d; try { d = JSON.parse(await r.text()); } catch (e) { throw new Error('廠務後台回應異常'); }
  if (d && d.ok === false && d.error === 'SESSION_EXPIRED') throw new Error('廠務登入已過期，請回廠務 APP 重新登入');
  if (!d || d.ok === false) throw new Error((d && d.error) || '讀取失敗');
  return d;
}
async function loadOwnbrandData(force) {
  if (PS_LOADED && !force) return;
  const d = await psPost({ action: 'qeMasters' });
  OWNBRAND_PRODUCTS = d.ownbrand_products || []; OWNBRAND_TIERS = d.tiers || []; CONSIGN_TERMS = d.terms || {};
  OWNBRAND_USER_EMAILS = d.user_emails || {}; OWNBRAND_LEGACY = d.legacy_customers || [];
  PS_LOADED = true;
}
function psClose() {
  try { if (parent !== window) { parent.postMessage({ ps: 'close' }, location.origin); return; } } catch (e) {}
  location.href = '../';
}
(function boot() {
  // 放在廠務 APP 的分頁裡（iframe）時，不用自己的頁首（廠務本身就有側欄、標題）
  try { if (parent !== window) document.querySelector('.qe-top').style.display = 'none'; } catch (e) {}
  document.getElementById('qe-env').textContent = PS_ENV === 'sbx' ? '沙盒' : '正式';
  if (PS_ENV !== 'sbx') document.getElementById('qe-env').style.background = '#1B4D2E';
  if (PS_SESS.r !== 'admin') { const w = document.getElementById('ps-consign-wrap'); if (w) w.remove(); }   // PM：寄售折數固定標準
  window.addEventListener('resize', psFit);
  loadPriceSheet(false);
})();
