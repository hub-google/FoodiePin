const assert=require('node:assert/strict');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
module.exports=async function waitSite(site){
  for(let attempt=0;attempt<90;attempt++){
    try{
      const [a,b,c]=await Promise.all([
        fetch(site+'?verify='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(16000)}),
        fetch('https://fafagoback.github.io/FoodRadar/consumer-bridge.html?verify='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(16000)}),
        fetch(site+'js/app.js?verify='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(16000)})
      ]);
      if(a.ok&&b.ok&&c.ok){
        const [html,bridge,app]=await Promise.all([a.text(),b.text(),c.text()]);
        if(html.includes('fp-supabase-v3')&&html.includes('fr-catalog-v1')&&bridge.includes('consumer-bridge.js')&&app.includes("FP_Bookmarks"))return;
      }
    }catch(e){}
    await sleep(5000);
  }
  assert.fail('FoodiePin Supabase/FR latest GitHub Pages version was not deployed in 7.5 min');
};
