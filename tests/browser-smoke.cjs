const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const waitSite=require('./wait-site.cjs');
const fs=require('node:fs');fs.mkdirSync('screenshots',{recursive:true});
(async()=>{
 await waitSite('https://hub-google.github.io/FoodiePin/');
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1280,height:900},locale:'zh-TW'});
 try{
   await page.goto('https://hub-google.github.io/FoodiePin/?verify='+Date.now(),{waitUntil:'domcontentloaded'});
   // Read a real store from the canonical FR source, never inject fake restaurant data.
   const store=await page.evaluate(async()=>{
      const {query}=await import('./js/foodradar-client.js');
      const stores=await query('stores',null,'');
      return stores.find(s=>s.name&&s.store_uuid&&s.total_menu_items>0);
   });
   assert(store?.name,'No real FR stores');
   await page.locator('#fr-search-input').fill(store.name);
   await page.locator('#fr-search-btn').click();
   await page.locator('.fr-store').first().waitFor({timeout:280000});
   assert((await page.locator('#fr-status').innerText()).includes('FR 批次'));
   await page.locator('#fr-catalog-panel').scrollIntoViewIfNeeded();
   await page.screenshot({path:'screenshots/FP-restaurants.png',fullPage:true});
   await page.locator('.fr-store button').first().click();
   await page.locator('.fr-menu-item').first().waitFor({timeout:280000});
   await page.locator('#fr-menu').scrollIntoViewIfNeeded();
   await page.screenshot({path:'screenshots/FP-menu.png',fullPage:true});
   console.log('PASS: FP real FR SQLite search and menu');
 }catch(e){await page.screenshot({path:'screenshots/FP-failure.png',fullPage:true});throw e;}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
