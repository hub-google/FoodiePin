const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');fs.mkdirSync('screenshots',{recursive:true});
const waitSite=require('./wait-site.cjs');
(async()=>{
  const site='https://hub-google.github.io/FoodiePin/';
  await waitSite(site);
  const browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900},locale:'zh-TW'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const shot=name=>page.screenshot({path:'screenshots/FP-'+name+'.png',fullPage:true});
  try{
    await page.goto(site+'?acceptance='+Date.now(),{waitUntil:'domcontentloaded'});
    await page.locator('#header-auth button').first().waitFor({timeout:120000});
    assert((await page.locator('script[src*="app.js"]').getAttribute('type'))==='module');
    const source=await page.evaluate(async()=>await (await fetch('./js/app.js',{cache:'no-store'})).text());
    assert(!/foodiepin-gas-bridge|script.google.com|GAS_URL/.test(source),'Old GAS/Workers dependency found');
    await shot('homepage-supabase');
    // Browser cross-origin call to live Supabase Edge Function, no private credentials exposed.
    const health=await page.evaluate(async()=>{const {fpApi}=await import('./js/fp-client.js');return await fpApi('health');});
    assert(health.success&&health.database,'FP Supabase backend unavailable');
    assert(health.gemini&&health.apify,'Dedicated Gemini/Apify secrets not reachable from FP backend');
    console.log('PASS: FP Edge API health, Gemini & Apify Vault availability, no GAS or Workers');
    // Enforce guest isolation: no anonymous access to actual user's bookmarks.
    const access=await page.evaluate(async()=>{
      const {supabase}=await import('./js/fp-client.js');
      const {data,error}=await supabase.from('FP_Bookmarks').select('id').limit(2);
      return {rows:data?.length||0,error:error?.message||''};
    });
    assert.equal(access.rows,0,'Security failure: guest could read a personal bookmark');
    console.log('PASS: Anonymous RLS yields zero private bookmarks');
    // Test actual server parse route with controlled marker; remove the marker from FP_Trends after QA.
    const name='FP_QA_ACCEPT_20261201';
    await page.locator('#input-text').fill('店名：'+name+'\n地址：台北市');
    await page.locator('#btn-parse').click();
    await page.waitForFunction(n=>document.getElementById('parse-status')?.textContent.includes('解析完成：'+n),name,{timeout:90000});
    assert.equal((await page.locator('#result-name').innerText()).trim(),name);
    await shot('parsed-text');
    await page.locator('.nav-item').nth(1).click();
    await page.locator('.food-item').first().waitFor();
    assert((await page.locator('.food-item h3').first().innerText()).includes(name));
    await shot('guest-bookmarks');
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('#header-auth button').first().waitFor({timeout:120000});
    await page.locator('.nav-item').nth(1).click();
    assert((await page.locator('.food-item h3').first().innerText()).includes(name),'Guest local persistence failed');
    // Real FR restaurant lookup using an actual FR store, without testing a fabricated menu.
    const store=await page.evaluate(async()=>{
      const {query}=await import('./js/foodradar-client.js');const stores=await query('stores',null,'');
      return stores.find(x=>x.name&&x.total_menu_items>0&&x.store_uuid);
    });
    assert(store,'Official FR store not available');
    await page.evaluate(s=>localStorage.setItem('fp-guest-bookmarks-v1',JSON.stringify([{id:'fp-real-store-qa',name:s.name,city:s.city||'',category:'FR test',mapsUrl:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(s.name),timestamp:new Date().toISOString()}])),store);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('#header-auth button').first().waitFor({timeout:120000});
    await page.locator('.nav-item').nth(1).click();
    await page.locator('.food-item').first().waitFor();
    await page.locator('.food-item button').first().click();
    await page.locator('.fr-store').first().waitFor({timeout:240000});
    await page.locator('.fr-store button').first().click();
    await page.locator('.fr-menu-item').first().waitFor({timeout:240000});
    await shot('bookmarks-to-real-FR-menu');
    await page.locator('.nav-item').nth(2).click();
    await page.locator('#auth-email').waitFor();
    await shot('auth-UI');
    await page.locator('#auth-email').fill('fp-regression-noaccount@example.invalid');
    await page.locator('#auth-password').fill('not-real-password');
    await page.locator('#btn-login').click();
    await page.waitForFunction(()=>/登入／註冊失敗/.test(document.getElementById('auth-status')?.textContent||''),null,{timeout:90000});
    assert(!/無法連線|network|fetch/i.test(await page.locator('#auth-status').innerText()),'Auth service unavailable');
    await shot('invalid-password-rejected');
    await page.locator('#auth-email').fill('');
    await page.locator('#btn-reset-email').click();
    assert((await page.locator('#auth-status').innerText()).includes('先輸入電子郵件'));
    await page.locator('.nav-item').nth(0).click();
    await page.setViewportSize({width:390,height:844});
    await shot('mobile-supabase');
    const scroll=await page.evaluate(()=>({width:document.documentElement.scrollWidth,view:document.documentElement.clientWidth}));
    assert(scroll.width<=scroll.view+6,'Mobile horizontal overflow '+JSON.stringify(scroll));
    assert.deepEqual(errors,[],'Javascript page errors: '+errors.join(';'));
    console.log('PASS: FP Supabase API, guest RLS, real parse, bookmark persistence, FR menu, invalid auth, reset validation, responsive UI.');
  }catch(e){await shot('regression-failure');throw e;}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
