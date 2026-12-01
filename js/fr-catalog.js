import {query} from './foodradar-client.js';
const $=id=>document.getElementById(id);
const input=$('fr-search-input'),status=$('fr-status'),results=$('fr-results'),menu=$('fr-menu');
let seq=0,menuSeq=0;
const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=String(value??'');return el;};
const money=v=>Number(v)>0?'$'+Number(v).toLocaleString('zh-TW',{maximumFractionDigits:2}):'價格未提供';
function button(label,fn){
  const el=text('button',label);el.type='button';el.className='btn-ghost';el.style.width='auto';el.addEventListener('click',fn);return el;
}
function link(label,url){
  const a=text('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
}
async function showMenu(store){
  const token=++menuSeq;
  menu.hidden=false;menu.replaceChildren(text('h3',store.name),text('p','正在讀取 FR 菜單…'));
  try{
    const rows=await query('menu',store.store_uuid);
    if(token!==menuSeq)return;
    const list=document.createElement('div');
    for(const p of rows){
      const row=text('p',(p.product_name||'餐點')+'　'+money(p.eff_price??p.effective_price));
      row.className='fr-menu-item';list.append(row);
    }
    menu.replaceChildren(text('h3',store.name),text('p','FR 已收錄 '+rows.length+' 項餐點'),list);
    if(!rows.length)menu.append(text('p','這家店目前沒有已收錄菜單'));
  }catch(e){if(token===menuSeq)menu.replaceChildren(text('p','FR 菜單讀取失敗：'+e.message));}
}
async function search(){
  const keyword=input.value.trim(),token=++seq;
  ++menuSeq;menu.hidden=true;results.replaceChildren();
  if(!keyword){status.textContent='請輸入店名或地址';return;}
  status.textContent='正在搜尋 FR 正式 SQLite…';
  try{
    const [meta,stores]=await Promise.all([query('metadata'),query('stores',null,keyword)]);
    if(token!==seq)return;
    status.textContent='FR 批次 '+meta.latest_batch+'｜找到 '+stores.length+' 家餐廳';
    if(!stores.length){status.textContent+='（未收錄不代表餐廳不存在）';return;}
    const render=(from,to)=>{
      for(const s of stores.slice(from,to)){
        const card=document.createElement('div');card.className='card glass fr-store';
        card.append(text('h3',s.name),text('p',[s.address,s.rating_value?'★ '+s.rating_value:''].filter(Boolean).join('｜')));
        const maps='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([s.name,s.address].filter(Boolean).join(' '));
        card.append(button('查看 FR 菜單',()=>showMenu(s)),document.createTextNode(' '),link('Google Maps',maps));
        results.append(card);
      }
    };
    render(0,50);
    if(stores.length>50){let shown=50;const more=button('顯示更多餐廳',()=>{more.remove();render(shown,shown+50);shown+=50;if(shown<stores.length)results.append(more);});results.append(more);}
  }catch(e){if(token===seq)status.textContent='FR 資料讀取失敗：'+e.message;}
}
$('fr-search-btn').addEventListener('click',search);
input.addEventListener('keydown',e=>{if(e.key==='Enter')search();});
window.addEventListener('foodiepin:fr-lookup',e=>{
  input.value=String(e.detail?.name||'');$('fr-catalog-panel').scrollIntoView({block:'start'});search();
});
