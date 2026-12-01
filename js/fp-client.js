import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.2';
export const supabase = createClient("https://unapiwajmgqqtdkixaab.supabase.co", "sb_publishable_L09XC4Tekm6cZaPTTczm3g_Aap-SOSy", {
  auth: { storageKey: 'foodiepin-supabase-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true }
});
const endpoint = "https://unapiwajmgqqtdkixaab.supabase.co/functions/v1/fp-api";
export async function fpApi(action, payload = {}) {
  const {data} = await supabase.auth.getSession();
  const token=data.session?.access_token || "sb_publishable_L09XC4Tekm6cZaPTTczm3g_Aap-SOSy";
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),action==='parse_location'?90000:30000);
  try {
    const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','apikey':"sb_publishable_L09XC4Tekm6cZaPTTczm3g_Aap-SOSy",'Authorization':'Bearer '+token},body:JSON.stringify({action,...payload}),signal:controller.signal});
    const body=await res.json().catch(()=>({success:false,error:'API 未回傳 JSON'}));
    if(!res.ok||body.success===false)throw new Error(String(body.error||'HTTP '+res.status));
    return body;
  } catch(e) {
    if(e?.name==='AbortError')throw new Error('連線逾時，請稍後再試');
    throw e;
  } finally {clearTimeout(timeout);}
}
