const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');fs.mkdirSync('screenshots',{recursive:true});
const waitSite=require('./wait-site.cjs');
(async()=>{
 const site='https://hub-google.github.io/FoodiePin/';await waitSite(site);
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1280,height:900},locale:'zh-TW'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const shot=name=>page.screenshot({path:'screenshots/FP-'+name+'.png',fullPage:true});
 try{
   await page.goto(site+'?regression='+Date.now(),{waitUntil:'domcontentloaded'});
   const store=await page.evaluate(async()=>{const {query}=await import('./js/foodradar-client.js');const rows=await query('stores',null,'');return rows.find(s=>s.name&&s.total_menu_items>0);});
   assert(store?.name);
   // Isolated browser storage fixture uses a real FR store; no cloud account or production record is created.
   await page.evaluate(s=>localStorage.setItem('foodiepin_bookmarks',JSON.stringify([{id:'regression-local',name:s.name,city:s.city||'',category:'驗收用本機收藏',mapsUrl:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(s.name),timestamp:new Date().toISOString()}])),store);
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('.nav-item').nth(1).click();await page.locator('.food-item').first().waitFor();
   assert((await page.locator('.food-item h3').first().innerText())===store.name);
   await shot('local-collection');
   await page.locator('.food-item button').first().click();await page.locator('.fr-store').first().waitFor({timeout:240000});
   assert((await page.locator('#fr-status').innerText()).includes('FR 批次'));
   await page.locator('.fr-store button').first().click();await page.locator('.fr-menu-item').first().waitFor({timeout:240000});
   await shot('collection-menu');
   await page.locator('.nav-item').nth(2).click();await page.locator('#auth-email').waitFor();
   await shot('login-page');
   // Negative live authentication only: no real account or bookmark created, no third-party AI quota consumed.
   await page.locator('#auth-email').fill('fp-regression-nonexistent@example.invalid');
   await page.locator('#auth-password').fill('not-a-real-password');
   const requests=[];
   page.on('requestfailed',r=>{if(r.url().includes('foodiepin-gas-bridge.ber-at.workers.dev'))requests.push('request failed: '+r.failure()?.errorText);});
   page.on('response',r=>{if(r.url().includes('foodiepin-gas-bridge.ber-at.workers.dev'))requests.push('HTTP '+r.status());});
   await page.locator('#btn-login').click();
   await page.waitForFunction(()=>/登入失敗|帳號服務暫時無法使用/.test(document.getElementById('auth-status')?.textContent||''),null,{timeout:65000});
   const outcome=await page.locator('#auth-status').innerText();
   await shot('login-result');
   console.log('Live auth status: '+outcome+'; network: '+requests.join(', '));
   assert(/登入失敗/.test(outcome),'Production authentication unavailable: '+outcome);
   await page.locator('.nav-item').nth(0).click();
   await page.setViewportSize({width:390,height:844});await shot('mobile');
   assert.equal(errors.length,0,errors.join(';'));
   console.log('PASS: FP local collection restoration (fixture), real FR lookup from collection, live invalid-login rejection, mobile viewport. Positive auth, AI extraction, cloud sync not tested.');
 }catch(e){await shot('regression-failure');throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
