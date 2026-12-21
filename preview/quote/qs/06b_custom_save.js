/* 廠務報價單編輯器（階段 5，2026-12-12）：本檔由報價系統 06b_custom_save.js 複製，標「廠務」的地方是改過的 */
function collectCustomQuote(){
  const v=id=>document.getElementById(id).value;
  const items=[];
  customItems.forEach(id=>{
    const row=document.getElementById(`cr-${id}`); if(!row) return;
    const name=gs(row,'name'); if(!name) return;
    items.push({ name, note:gs(row,'note'), qty:gs(row,'qty'), unit:gs(row,'unit'), price:gs(row,'price'),
      manual:row.querySelector('[data-f="manual"]').checked, free:row.querySelector('[data-f="free"]').checked,
      subval:row.querySelector('[data-f="subval"]').value });
  });
  const pm=s=>parseFloat(String(s).replace(/[^0-9.\-]/g,''))||0;
  const cx=(typeof cxCollect==='function')?cxCollect():{client:{},totals:{}};   // 2026-12-08 純報價／出貨日／額外費用／付款條件
  return {
    quote_no:v('c-no').trim(), tag:v('c-tag').trim(), client:v('c-cli').trim(), contact:v('c-con').trim(),
    quote_date:v('c-dt'), expiry:v('c-ex'), tax_mode:v('c-taxmode'), tax_rate:v('c-taxrate'),
    headers_json:JSON.stringify({ name:v('c-h-name'), qty:v('c-h-qty'), unit:v('c-h-unit'), price:v('c-h-price'), sub:v('c-h-sub') }),
    items_json:JSON.stringify(items),
    totals_json:JSON.stringify({ sub:pm(document.getElementById('c-t-sub').textContent), tax:pm(document.getElementById('c-t-tax').textContent), total:pm(document.getElementById('c-t-tot').textContent), wine:cx.totals.wine, ext:cx.totals.ext }),
    // 客戶統編/發票抬頭/電話/地址/出貨資訊：包成一個 JSON 欄位存放，後端只要新增這一欄即可，不用逐一新增欄位
    client_json:JSON.stringify({
      tax_id:v('c-tax').trim(), invoice_title:v('c-inv').trim(), phone:v('c-ph').trim(), address:v('c-ad').trim(),
      ship_same:document.getElementById('c-shipsame')?document.getElementById('c-shipsame').checked:true,
      ship_contact:v('c-shipcon').trim(), ship_phone:v('c-shipph').trim(), ship_address:v('c-shipad').trim(),
      ...cx.client
    })
  };
}
async function saveCustomToBackend(){
  if(_busy.customSave) return; _busy.customSave=true; btnBusy('c-save-backend',true);
  calcCustom();
  const q=collectCustomQuote();
  // 2026-09-03：客戶名稱必填（跟標準報價單同一條規則，避免報價紀錄／訂單追蹤出現空白客戶）
  if(!q.client){
    toast('請先填寫客戶名稱再儲存','err');
    const _c=document.getElementById('c-cli'); if(_c){ try{ _c.focus(); _c.scrollIntoView({block:'center'}); }catch(e){} }
    _busy.customSave=false; btnBusy('c-save-backend',false); return;
  }
  if(!(parseJsonSafe(q.items_json,[]).length)){ toast('請先填寫內容再儲存','err'); _busy.customSave=false; btnBusy('c-save-backend',false); return; }
  // 2026-12-21：統編欄誤填電話 → 存檔前擋（空白照舊放行）
  { const _tax=(document.getElementById('c-tax')?.value||'').trim();
    if(_tax && !twTaxIdOk(_tax)){ toast(taxIdHint(_tax),'err'); const _t=document.getElementById('c-tax'); if(_t){ try{ _t.focus(); taxIdMark(_t); }catch(e){} } _busy.customSave=false; btnBusy('c-save-backend',false); return; } }
  // 2026-12-08 勾了「取代舊單」→ 單號要像樣；純報價與取代互斥
  const rq=(typeof cxReplaceWanted==='function')?cxReplaceWanted():null;
  if(rq===false){ _busy.customSave=false; btnBusy('c-save-backend',false); return; }
  const wasNew=!CX_EDITING;
  const wasQo=!!CX_WAS_QO;
  try{
    const d=await apiCall({ action:'saveCustomQuote', token:AUTH_TOKEN, quote:q });
    if(!d.ok){ toast(d.error||'儲存失敗','err'); return; }
    const saved=d.quote||q;
    if(saved.quote_no) document.getElementById('c-no').value=saved.quote_no;
    { const _qo=!!parseJsonSafe(saved.client_json,{}).quote_only;
      toast('已儲存：'+(saved.quote_no||'')+(_qo?'（純報價單：不會出現在訂單追蹤，報價紀錄會標「純報價」）':(wasQo?'（已轉回正式單：訂單追蹤會看到這張）':'')),'ok'); }
    FORM_DIRTY=false;
    if(typeof cxAfterSave==='function'){ try{ await cxAfterSave(saved, {wasNew, wasQo}); }catch(e){} }
    CX_EDITING=saved.quote_no||CX_EDITING;
    CX_WAS_QO=!!parseJsonSafe(saved.client_json,{}).quote_only;
    if(typeof cxUpdateVis==='function') cxUpdateVis();
    if(rq && typeof rqRun==='function') await rqRun(rq.old, saved.quote_no, true);   // 自訂單先存好，再取代舊單（中途取消／失敗，這張照樣存著、舊單不動）
    loadMyCustomQuotes();
  }catch(e){ toast(e.message||'儲存失敗','err'); }
  finally{ _busy.customSave=false; btnBusy('c-save-backend',false); }
}
async function loadMyCustomQuotes(){
  const box=document.getElementById('cq-list'); if(!box) return;
  box.innerHTML=sklBlock(3);
  try{
    const d=await readCall({ action:'listCustomQuotes', token:AUTH_TOKEN });
    if(!d.ok){ box.innerHTML=`<div class="rec-empty">${d.error||'載入失敗'}</div>`; return; }
    const qs=(d.quotes||[]).slice().sort((a,b)=>(b.updated_at||'').localeCompare(a.updated_at||''));   // slice()：readCall 回的是快取本尊，不能就地排序污染快取
    window._CQ_CACHE=qs;
    if(!qs.length){ box.innerHTML='<div class="rec-empty">尚無已備份的自訂單</div>'; return; }
    box.innerHTML=`<div class="tbl-scroll"><table class="rec-table mcard"><thead><tr><th>單號 / 案名</th><th>客戶</th><th style="text-align:right">總計</th><th>更新</th><th>操作</th></tr></thead><tbody>`+
      qs.map(q=>{
        const tot=parseJsonSafe(q.totals_json,{}).total||0;
        const qoB=parseJsonSafe(q.client_json,{}).quote_only?' <span class="rec-badge qo">純報價</span>':'';   // 2026-12-08 自訂單備份清單也標純報價
        return `<tr><td><b>${escHtml(q.quote_no||'—')}</b>${qoB}<br><span style="color:#6B6B63;font-size:11.5px">${escHtml(q.tag||'')}</span></td>
        <td>${escHtml(q.client||'—')}</td><td style="text-align:right;font-weight:600">${money(tot)}</td>
        <td>${(q.updated_at||'').slice(0,10)}</td>
        <td class="rec-actions"><button class="rec-act-btn" data-no="${escAttr(q.quote_no||'')}" onclick="recPreviewCustom(this.dataset.no,'custom')">預覽</button>
        <button class="rec-act-btn" onclick="loadCustomQuoteByNo(decodeURIComponent('${encodeURIComponent(q.quote_no||'')}'),false)">載入編輯</button>
        <button class="rec-act-btn" onclick="loadCustomQuoteByNo(decodeURIComponent('${encodeURIComponent(q.quote_no||'')}'),true)">複製成新單</button></td></tr>`;
      }).join('')+'</tbody></table></div>';
  }catch(e){ box.innerHTML=`<div class="rec-empty">${e.message||'載入失敗'}</div>`; }
}
async function loadCustomQuoteByNo(no, asCopy, opts){
  let q=(window._CQ_CACHE||[]).find(x=>x.quote_no===no);
  if(!q){
    const d=await readCall({ action:'listCustomQuotes', token:AUTH_TOKEN });
    q=(d.quotes||[]).find(x=>x.quote_no===no);
  }
  if(!q){ toast('找不到 '+no,'err'); return; }
  // 自訂單頁若已有打到一半的內容（且不是同一張單），先問過再覆蓋，避免誤點清掉未儲存的單
  { const curNo=(document.getElementById('c-no')?.value||'').trim();
    const curCli=(document.getElementById('c-cli')?.value||'').trim();
    const hasRows=(typeof customItems!=='undefined') && customItems.some(id=>{ const r=document.getElementById('cr-'+id); return r&&Array.from(r.querySelectorAll('input,textarea')).some(i=>i.type!=='checkbox'&&(i.value||'').trim()!==''); });
    if((curCli||hasRows) && curNo!==String(no||'') && !confirm('自訂報價單頁還有未儲存的內容，載入「'+no+'」會把它清掉，確定要繼續？')) return; }
  resetCustom(true);
  const set=(id,v)=>{ document.getElementById(id).value=v==null?'':v; };
  set('c-tag',q.tag); set('c-cli',q.client); set('c-con',q.contact);
  set('c-taxmode',q.tax_mode||'inc'); set('c-taxrate',q.tax_rate==null?5:q.tax_rate); // 稅率 0 要保留
  const h=parseJsonSafe(q.headers_json,{});
  set('c-h-name',h.name||''); set('c-h-qty',h.qty||''); set('c-h-unit',h.unit||''); set('c-h-price',h.price||''); set('c-h-sub',h.sub||'');
  // 客戶統編/發票抬頭/電話/地址/出貨資訊（舊單若無 client_json，欄位維持空白，不影響載入）
  const ci=parseJsonSafe(q.client_json,{});
  set('c-tax',ci.tax_id||''); set('c-inv',ci.invoice_title||''); set('c-ph',ci.phone||''); set('c-ad',ci.address||'');
  if(typeof taxIdMark==='function') taxIdMark(document.getElementById('c-tax'));                                  // 2026-12-21
  if(typeof cusTaxCheckOnLoad==='function') cusTaxCheckOnLoad({ clientName:(q.client||'') }, 'c-tax');            // 2026-12-21
  set('c-shipcon',ci.ship_contact||''); set('c-shipph',ci.ship_phone||''); set('c-shipad',ci.ship_address||'');
  { const sc=document.getElementById('c-shipsame'); if(sc) sc.checked=(ci.ship_same!==false); toggleShipSame('c'); }
  if(asCopy){ set('c-no',''); set('c-dt',fmtD(new Date())); set('c-ex',''); }
  else { set('c-no',q.quote_no); set('c-dt',q.quote_date); set('c-ex',q.expiry); }
  document.getElementById('c-rows').innerHTML=''; customItems=[];
  parseJsonSafe(q.items_json,[]).forEach(it=> addCustomRow(it));
  if(customItems.length===0) addCustomRow();
  if(typeof cxLoad==='function'){ cxLoad(ci, asCopy); CX_EDITING=asCopy?null:(q.quote_no||null); cxUpdateVis(); cxOwnerOnlyBlocks(); }   // 2026-12-08
  syncCustomPills(); calcCustom();
  if(opts && opts.noNav) return true;   // 2026-12-02：預覽只載入表單、不切到自訂報價單頁
  gotoPage('custom');
  toast(asCopy?('已複製 '+no+' 為新自訂單'):('已載入 '+no),'ok');
  return true;
}
function loadCustomFromOrders(no){ loadCustomQuoteByNo(no,false); }
/* 報價紀錄頁列出的自訂單：開啟＝載入到自訂報價單頁；預覽＝載入後直接開預覽視窗 */
async function recOpenCustom(no){ await loadCustomQuoteByNo(no,false); }
async function recPreviewCustom(no, backPage){
  /* 2026-12-02 Molly：預覽不進編輯頁——留在原頁、關掉預覽清掉自訂單表單；要改按預覽視窗的「編輯這張」 */
  const from=backPage || (currentPage!=='custom' ? currentPage : null);
  const ok=await loadCustomQuoteByNo(no,false,{noNav:!!from}); if(!ok) return;
  openCustomPreview();
  if(typeof pvSetBackPage==='function') pvSetBackPage(from);
  if(typeof pvSetPreviewOnly==='function') pvSetPreviewOnly(from ? 'custom' : null);
}
