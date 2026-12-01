import { supabase, fpApi } from './fp-client.js';
const $ = id => document.getElementById(id);
const GUEST_KEY='fp-guest-bookmarks-v1', CACHE_PREFIX='fp-user-cache-v1:', LEGACY_KEY='foodiepin_bookmarks';
const safeParse=(value,fallback=[])=>{try{const v=JSON.parse(value);return Array.isArray(v)?v:fallback;}catch{return fallback;}};
let session=null;
let bookmarks=safeParse(localStorage.getItem(GUEST_KEY));
let recovery=false,parsing=false,syncing=false;
function status(id,message,error=false){const el=$(id);if(!el)return;el.textContent=message;el.style.color=error?'#fca5a5':'var(--text-muted)';}
function button(label,klass,handler){const b=document.createElement('button');b.type='button';b.className=klass;b.textContent=label;b.addEventListener('click',handler);return b;}
function showSection(name){
  for(const section of document.querySelectorAll('main section,body>.container section'))section.style.display=section.id==='section-'+name?'block':'none';
  const tabs=[...document.querySelectorAll('.bottom-nav .nav-item')];
  ['home','list','profile'].forEach((n,i)=>tabs[i]?.classList.toggle('active',n===name));
}
window.showSection=showSection;
function createCard(b){
  const div=document.createElement('div');div.className='food-item card glass';
  const info=document.createElement('div');info.className='food-info';
  const h=document.createElement('h3');h.textContent=b.name||'未命名收藏';
  const p=document.createElement('p');p.textContent=[b.city,b.category].filter(Boolean).join(' | ');
  info.append(h,p);div.append(info);
  const map=document.createElement('a');map.className='maps-link';map.textContent='📍';map.target='_blank';map.rel='noopener noreferrer';
  const target=String(b.mapsUrl||'');map.href=/^https:\/\/www\.google\.com\/maps\//.test(target)?target:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(b.name||'');
  div.append(map);
  const lookup=button('查 FR 菜單','btn-ghost',()=>{showSection('home');window.dispatchEvent(new CustomEvent('foodiepin:fr-lookup',{detail:{name:b.name}}));});
  lookup.style.width='auto';div.append(lookup);
  const del=button('刪除','btn-ghost',async()=>{if(!confirm('確定刪除這筆收藏？'))return;await deleteBookmark(b);});
  del.style.width='auto';div.append(del);
  return div;
}
function renderBookmarks(){
  const container=$('food-list-container');container.replaceChildren();
  if(!bookmarks.length){const p=document.createElement('p');p.style.textAlign='center';p.style.color='var(--text-muted)';p.textContent='目前沒有收藏，可以從首頁解析美食資訊。';container.append(p);}
  for(const b of bookmarks)container.append(createCard(b));
  const old=safeParse(localStorage.getItem(LEGACY_KEY));
  $('btn-import-legacy').hidden=old.length===0||!session;
  $('old-bookmark-count').textContent=old.length?('偵測到此裝置舊版收藏 '+old.length+' 筆（需確認後匯入）'):'';
}
function storeGuest(){localStorage.setItem(GUEST_KEY,JSON.stringify(bookmarks));renderBookmarks();}
function userCacheKey(){return CACHE_PREFIX+session?.user?.id;}
function renderAuth(){
  const header=$('header-auth');header.replaceChildren();
  $('auth-unlogged').style.display=session?'none':'block';
  $('auth-logged').style.display=session?'block':'none';
  $('password-reset-panel').hidden=!recovery;
  if(session){
    const e=document.createElement('span');e.textContent=session.user?.email||'已登入';e.style.fontSize='.8rem';header.append(e);
    header.append(button('登出','btn-ghost',handleLogout));
    $('logged-email').textContent='已登入：'+(session.user?.email||'');
  }else{
    header.append(button('登入','btn-ghost',()=>showSection('profile')));
    header.append(button('註冊','btn-primary',()=>showSection('profile')));
  }
  renderBookmarks();
}
async function refreshSession(){
  const result=await supabase.auth.getSession();
  const next=result.data.session;
  const was=session?.user?.id;
  session=next;
  if(session){
    if(was!==session.user.id){bookmarks=safeParse(localStorage.getItem(CACHE_PREFIX+session.user.id));}
  }else if(was){bookmarks=safeParse(localStorage.getItem(GUEST_KEY));}
  renderAuth();
  if(session)await syncBookmarks();
}
async function register(){
  const email=$('auth-email').value.trim(),password=$('auth-password').value,confirmPassword=$('auth-confirm-password').value;
  if(!email||!password)return status('auth-status','請填寫電子郵件與密碼',true);
  if(password.length<6)return status('auth-status','密碼至少需要 6 個字元',true);
  if(password!==confirmPassword)return status('auth-status','兩次密碼輸入不一致',true);
  await authAction(async()=>{
    const {data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}});
    if(error)throw error;
    if(data.session){status('auth-status','註冊完成，已登入');await refreshSession();}
    else status('auth-status','註冊已送出。請至信箱完成驗證，再返回登入。');
  });
}
async function login(){
  const email=$('auth-email').value.trim(),password=$('auth-password').value;
  if(!email||!password)return status('auth-status','請填寫電子郵件與密碼',true);
  await authAction(async()=>{
    let result=await supabase.auth.signInWithPassword({email,password});
    if(result.error && [400,401,422].includes(result.error.status)){
      const migrated=await fpApi('migrate_login',{email,password});
      result=await supabase.auth.setSession({access_token:migrated.session.access_token,refresh_token:migrated.session.refresh_token});
    }
    if(result.error)throw result.error;
    status('auth-status','登入成功');await refreshSession();showSection('list');
  });
}
async function authAction(fn){
  const buttons=[$('btn-login'),$('btn-register')];buttons.forEach(b=>b.disabled=true);status('auth-status','處理中…');
  try{await fn();}
  catch(e){status('auth-status','登入／註冊失敗：'+String(e.message||e),true);}
  finally{buttons.forEach(b=>b.disabled=false);}
}
async function handleLogout(){
  const uid=session?.user?.id;
  await supabase.auth.signOut();
  if(uid)localStorage.removeItem(CACHE_PREFIX+uid);
  session=null;bookmarks=safeParse(localStorage.getItem(GUEST_KEY));
  status('auth-status','');renderAuth();showSection('home');
}
async function resetEmail(){
  const email=$('auth-email').value.trim();
  if(!email)return status('auth-status','先輸入電子郵件',true);
  const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
  status('auth-status',error?'密碼重設寄送失敗：'+error.message:'如果帳號存在，重設密碼通知將寄至信箱。',!!error);
}
async function changePassword(){
  const password=$('new-password').value;
  if(password.length<6)return status('password-status','密碼至少需要 6 個字元',true);
  const {error}=await supabase.auth.updateUser({password});
  status('password-status',error?'更新失敗：'+error.message:'密碼已更新',!!error);
  if(!error){recovery=false;renderAuth();}
}
async function claimLegacy(){
  if(!session)return status('sync-status','請先登入',true);
  const password=$('legacy-password').value;
  if(!password)return status('sync-status','請輸入舊版 FP 密碼',true);
  try{
    await fpApi('claim_legacy',{password});
    $('legacy-password').value='';
    status('sync-status','舊帳號資料已核對，正在載入可驗證擁有權的收藏…');
    await syncBookmarks();
  }catch(e){status('sync-status','領回失敗：'+String(e.message||e),true);}
}
function asRecord(b){
  const id=String(b.clientId||b.client_record_id||b.id||crypto.randomUUID());
  const time=new Date(b.timestamp||Date.now());
  return {client_record_id:id,name:String(b.name||'').trim().slice(0,300),city:String(b.city||''),category:String(b.category||''),maps_url:String(b.mapsUrl||''),created_at:Number.isFinite(time.getTime())?time.toISOString():new Date().toISOString()};
}
async function syncBookmarks(){
  if(!session||syncing)return;
  syncing=true;status('sync-status','正在同步…');
  try{
    const uid=session.user.id;
    let {data:remote,error}=await supabase.from('FP_Bookmarks').select('id,user_id,client_record_id,name,city,category,maps_url,created_at').eq('user_id',uid).order('created_at',{ascending:false}).limit(2000);
    if(error)throw error;
    const existing=new Set((remote||[]).map(x=>String(x.client_record_id||x.id)));
    // Do not re-upload previously synced rows from an outdated browser cache. This prevents deleted cloud bookmarks from reappearing.
    const candidates=[...bookmarks.filter(b=>b.pending===true),...safeParse(localStorage.getItem(GUEST_KEY))];
    const fresh=new Map();
    for(const item of candidates){const record=asRecord(item);if(!record.name||existing.has(record.client_record_id)||fresh.has(record.client_record_id))continue;fresh.set(record.client_record_id,{...record,user_id:uid});}
    if(fresh.size){
      const write=await supabase.from('FP_Bookmarks').upsert([...fresh.values()],{onConflict:'user_id,client_record_id'});
      if(write.error)throw write.error;
      const fetched=await supabase.from('FP_Bookmarks').select('id,user_id,client_record_id,name,city,category,maps_url,created_at').eq('user_id',uid).order('created_at',{ascending:false}).limit(2000);
      if(fetched.error)throw fetched.error;remote=fetched.data;
    }
    bookmarks=(remote||[]).map(r=>({id:r.id,clientId:r.client_record_id||r.id,name:r.name,city:r.city,category:r.category,mapsUrl:r.maps_url,timestamp:r.created_at}));
    localStorage.setItem(userCacheKey(),JSON.stringify(bookmarks));
    localStorage.removeItem(GUEST_KEY);
    status('sync-status','已同步 '+bookmarks.length+' 筆收藏');
  }catch(e){status('sync-status','同步失敗，保留本機資料：'+String(e.message||e),true);}
  finally{syncing=false;renderBookmarks();}
}
async function deleteBookmark(b){
  if(session){
    const {error}=await supabase.from('FP_Bookmarks').delete().eq('id',b.id).eq('user_id',session.user.id);
    if(error)return status('sync-status','刪除失敗：'+error.message,true);
  }
  bookmarks=bookmarks.filter(x=>x.id!==b.id);
  if(session)localStorage.setItem(userCacheKey(),JSON.stringify(bookmarks));
  else localStorage.setItem(GUEST_KEY,JSON.stringify(bookmarks));
  renderBookmarks();
}
async function importOldLocal(){
  if(!session)return status('sync-status','請先登入',true);
  const old=safeParse(localStorage.getItem(LEGACY_KEY));
  if(!old.length)return;
  if(!confirm('將此裝置舊版 '+old.length+' 筆收藏匯入目前帳號？'))return;
  const seen=new Set(bookmarks.map(x=>String(x.clientId||x.id)));
  for(const b of old){const id=String(b.id||crypto.randomUUID());if(!seen.has(id)&&b.name)bookmarks.push({...b,id,clientId:id,pending:true});}
  await syncBookmarks();
  if($('sync-status').textContent.startsWith('已同步')){localStorage.removeItem(LEGACY_KEY);localStorage.removeItem('foodiepin_user');localStorage.removeItem('foodiepin_token');renderBookmarks();}
}
async function saveParsed(data){
 const record={id:crypto.randomUUID(),clientId:crypto.randomUUID(),pending:true,name:data.name,city:data.city_region||'',category:data.category||'美食',mapsUrl:data.maps_url,timestamp:new Date().toISOString()};
 bookmarks.unshift(record);
 if(session){
   localStorage.setItem(userCacheKey(),JSON.stringify(bookmarks));
   await syncBookmarks();
   return $('sync-status').textContent.startsWith('已同步')?'已儲存至雲端':'已存本機，待雲端恢復後同步';
 }
 storeGuest();return '已儲存至此裝置；登入後可同步';
}
async function parseAndSave(file=null){
 if(parsing)return;
 const text=$('input-text').value.trim();
 if(!text&&!file)return status('parse-status','請輸入貼文文字或選擇圖片',true);
 parsing=true;$('btn-parse').disabled=true;status('parse-status','正在解析中…');
 try{
   let image='',mimeType='';
   if(file){
      if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('只支援 JPEG、PNG、WebP 圖片');
      if(file.size>2000000)throw Error('圖片請縮小至 2MB 以下');
      image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file);});
      mimeType=file.type;
   }
   const res=await fpApi('parse_location',{text,image,mimeType,source:file?'Screenshot':'Web'});
   const data=res.data;
   $('parse-result').style.display='block';$('result-name').textContent=data.name;
   $('result-details').textContent=[data.city_region,data.category,data.location_clue].filter(Boolean).join(' | ');
   $('result-maps').href=data.maps_url;
   const message=await saveParsed(data);
   $('save-status').style.display='inline-block';$('save-status').textContent=message;
   status('parse-status','解析完成：'+data.name);
   window.dispatchEvent(new CustomEvent('foodiepin:fr-lookup',{detail:{name:data.name}}));
 }catch(e){status('parse-status','解析失敗：'+String(e.message||e),true);}
 finally{parsing=false;$('btn-parse').disabled=false;}
}
function setupPwa(){
 let deferred=null;const banner=$('install-banner'),iosModal=$('ios-install-modal');
 const isIOS=/iPhone|iPad|iPod/i.test(navigator.userAgent);
 const dismissed=Number(localStorage.getItem('foodiepin_banner_closed')||0);
 if(isIOS&&!navigator.standalone&&Date.now()-dismissed>86400000)banner.style.display='flex';
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;if(Date.now()-dismissed>86400000)banner.style.display='flex';});
 $('btn-close-banner').addEventListener('click',()=>{banner.style.display='none';localStorage.setItem('foodiepin_banner_closed',String(Date.now()));});
 $('btn-install-now').addEventListener('click',async()=>{if(deferred){await deferred.prompt();deferred=null;banner.style.display='none';}else if(isIOS){iosModal.style.display='flex';banner.style.display='none';}else status('parse-status','可透過瀏覽器選單安裝 FoodiePin');});
}
async function shareItem(){
 const url=$('result-maps').href;
 if(navigator.share){try{await navigator.share({title:$('result-name').textContent,url});}catch{}}
 else{try{await navigator.clipboard.writeText(url);status('parse-status','地圖連結已複製');}catch{status('parse-status','無法複製，請開啟地圖連結');}}
}
$('btn-parse').addEventListener('click',()=>parseAndSave());
$('btn-upload').addEventListener('click',()=>$('file-input').click());
$('file-input').addEventListener('change',e=>{const file=e.target.files?.[0];if(file){$('upload-preview').src=URL.createObjectURL(file);$('upload-preview').hidden=false;parseAndSave(file);}e.target.value='';});
$('btn-login').addEventListener('click',login);
$('btn-register').addEventListener('click',register);
$('btn-reset-email').addEventListener('click',resetEmail);
$('btn-change-password').addEventListener('click',changePassword);
$('btn-claim-legacy').addEventListener('click',claimLegacy);
$('btn-import-legacy').addEventListener('click',importOldLocal);
$('btn-logout').addEventListener('click',handleLogout);
$('btn-sync').addEventListener('click',syncBookmarks);
$('btn-share-item').addEventListener('click',shareItem);
$('btn-share-list').addEventListener('click',async()=>{const t=bookmarks.map(x=>x.name+' - '+x.city+' ('+x.mapsUrl+')').join('\n');if(navigator.share){try{await navigator.share({title:'FoodiePin 美食收藏',text:t});}catch{}}else{try{await navigator.clipboard.writeText(t);status('list-status','收藏已複製');}catch{status('list-status','無法複製收藏',true);}}});
const params=new URLSearchParams(location.search),share=params.get('text')||params.get('title');
if(share)$('input-text').value=share;
setupPwa();
supabase.auth.onAuthStateChange((event)=>{if(event==='PASSWORD_RECOVERY'){recovery=true;showSection('profile');}if(['SIGNED_IN','SIGNED_OUT','TOKEN_REFRESHED','PASSWORD_RECOVERY'].includes(event))setTimeout(()=>{refreshSession().catch(console.error);},0);});
refreshSession().catch(e=>status('auth-status','帳號服務初始化失敗：'+e.message,true));
