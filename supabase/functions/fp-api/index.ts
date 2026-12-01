import { createClient } from "npm:@supabase/supabase-js@2.119.2";
const ORIGIN = "https://hub-google.github.io";
const BASE = Deno.env.get("SUPABASE_URL")!;
const PUBLIC_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const ADMIN_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(BASE,ADMIN_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const visitor = createClient(BASE,PUBLIC_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin","X-Content-Type-Options":"nosniff"}});
const fail=(error:string,status=400)=>json({success:false,error},status);
const norm=(v:unknown,max=5000)=>String(v??"").trim().slice(0,max);
const maps=(name:string,clue:string,city:string)=>"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent([name,clue,city].filter(Boolean).join(" "));
function extract(text:string){
 const lines=[/店名\s*[:：]\s*([^\n\r#]+)/,/📍\s*([^\n\r#]+)/,/🏠\s*([^\n\r#]+)/,/【([^】]+)】/];
 let name="";for(const p of lines){const m=text.match(p);if(m?.[1]){name=m[1].trim();break;}}
 const clue=(text.match(/(?:地址|地點)\s*[:：]\s*([^\n\r#]+)/)?.[1]||"").trim();
 if(!name||name.length<2)return null;
 return {name:name.slice(0,180),city_region:"自動偵測",category:"美食",location_clue:clue.slice(0,200),is_fallback:false};
}
async function getUser(req:Request){
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 if(!token||token===PUBLIC_KEY||token.split(".").length!==3)return null;
 const {data,error}=await visitor.auth.getUser(token);
 return !error?data.user:null;
}
async function migrate(body:Record<string,unknown>){
 const email=norm(body.email,300).toLowerCase(),password=String(body.password??"");
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||password.length<1||password.length>500)return fail("請填寫正確帳密");
 const check=await admin.rpc("FP_LegacyVerify",{p_email:email,p_password:password});
 if(check.error)return fail("舊帳號驗證暫時無法使用",503);
 if(check.data!==true)return fail("帳號或密碼不正確，或舊帳號已完成遷移",401);
 const created=await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{fp_migrated:true}});
 if(created.error||!created.data.user)return fail("此 Email 已有帳號，請先使用一般登入，再以舊密碼領回舊收藏",409);
 const linked=await admin.rpc("FP_LegacyFinalize",{p_email:email,p_password:password,p_uid:created.data.user.id});
 if(linked.error||linked.data!==true)return fail("帳號已建立，但舊收藏尚未連結；請登入後按「領回舊版收藏」",503);
 const sign=await visitor.auth.signInWithPassword({email,password});
 if(sign.error||!sign.data.session)return fail("帳號已建立，請使用登入功能重新登入",503);
 return json({success:true,session:sign.data.session});
}
async function claim(req:Request,body:Record<string,unknown>){
 const user=await getUser(req);
 if(!user?.email)return fail("請先登入",401);
 const password=String(body.password??"");
 if(password.length<1||password.length>500)return fail("請輸入舊版密碼");
 const checked=await admin.rpc("FP_LegacyVerify",{p_email:user.email.toLowerCase(),p_password:password});
 if(checked.error)return fail("帳號驗證暫時無法使用",503);
 if(checked.data!==true)return fail("舊版密碼不正確或帳號已領回",401);
 const linked=await admin.rpc("FP_LegacyFinalize",{p_email:user.email.toLowerCase(),p_password:password,p_uid:user.id});
 if(linked.error||linked.data!==true)return fail("領回收藏失敗",503);
 return json({success:true,message:"舊版帳號及可驗證擁有權的收藏已連結"});
}
async function getGeminiKey(){
 const key=Deno.env.get("GEMINI_API_KEY");
 if(key)return key;
 const v=await admin.rpc("FP_GeminiKey");
 return typeof v.data==="string"?v.data:"";
}
async function apifyText(url:URL){
 const secret=await admin.rpc("FP_ApifyKey");
 const key=Deno.env.get("APIFY_TOKEN")||(typeof secret.data==="string"?secret.data:"");
 if(!key)return {text:"",reason:"此服務尚未設定 Apify Token；請直接貼上貼文內容"};
 let actor="",data:Record<string,unknown>={};
 if(/(^|\.)instagram\.com$/.test(url.hostname)){actor="apify~instagram-scraper";data={directUrls:[url.href],resultsLimit:1,resultsType:"posts"};}
 else if(/(^|\.)(facebook\.com|fb\.com)$/.test(url.hostname)){actor="apify~facebook-posts-scraper";data={startUrls:[{url:url.href}],resultsLimit:1};}
 else return {text:"",reason:"這個社群連結目前無法自動擷取，請貼上貼文文字"};
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),45000);
 try{
  const res=await fetch("https://api.apify.com/v2/acts/"+actor+"/run-sync-get-dataset-items",{method:"POST",headers:{"content-type":"application/json","Authorization":"Bearer "+key},body:JSON.stringify(data),signal:c.signal});
  if(!res.ok)return {text:"",reason:"貼文擷取服務無法取得內容，請貼上貼文文字"};
  const items=await res.json();const row=Array.isArray(items)?items[0]:null;
  return {text:norm(row?.caption||row?.text,12000)+(row?.locationName?"\n地點："+norm(row.locationName,300):""),reason:""};
 }catch{return {text:"",reason:"貼文擷取逾時，請貼上貼文文字"};}
 finally{clearTimeout(timer);}
}
async function parse(req:Request,body:Record<string,unknown>){
 let text=norm(body.text,12000),image=norm(body.image,3500000),mime=norm(body.mimeType,100);
 if(!text&&!image)return fail("請輸入貼文文字或上傳圖片");
 if(image&&!/^image\/(jpeg|png|webp)$/.test(mime))return fail("圖片僅支援 JPEG、PNG、WebP");
 if(image&&image.length>2700000)return fail("圖片超過 2MB，請縮小後重試",413);
 const user=await getUser(req);
 const ip=norm(req.headers.get("cf-connecting-ip")||req.headers.get("x-forwarded-for")||"unknown",100).split(",")[0];
 const keyMaterial=new TextEncoder().encode(ip+"|"+(user?.id||"guest")+"|foodiepin");
 const digest=await crypto.subtle.digest("SHA-256",keyMaterial);
 const key=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
 const check=await admin.rpc("FP_AIRateLimit",{p_key:"fp:"+key,p_max:user?120:30,p_seconds:3600});
 if(check.error||check.data!==true)return fail("解析使用量暫時過高，請稍後再試",429);
 let note="";
 if(!image&&/^https?:\/\//i.test(text)){
   let url:URL;try{url=new URL(text);}catch{return fail("無效的網址");}
   if(!["https:","http:"].includes(url.protocol))return fail("不支援的網址");
   const extracted=await apifyText(url);
   if(!extracted.text)return fail(extracted.reason||"無法取得貼文內容");
   text=extracted.text;
 }
 let parsed=!image?extract(text):null;
 if(!parsed){
  const gemini=await getGeminiKey();
  if(!gemini)return fail("AI 服務尚未設定 Gemini API 金鑰，請輸入含「店名：」的貼文文字",503);
  const prompt="請從提供的美食貼文或圖片，辨識真實店名與地址。只輸出合法 JSON，包含 name、city_region、category、location_clue 四個字串欄位；不能捏造店名或地址。找不到店名時 name 為空字串。\n"+text;
  const parts:unknown[]=[{text:prompt}];
  if(image)parts.push({inline_data:{mime_type:mime,data:image}});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),40000);
  try{
   const res=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent",{
    method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":gemini},
    body:JSON.stringify({contents:[{parts}],generationConfig:{responseMimeType:"application/json",temperature:0,maxOutputTokens:600}}),signal:controller.signal
   });
   if(!res.ok)return fail("Gemini 解析失敗（HTTP "+res.status+"）",502);
   const data=await res.json();
   const candidate=data?.candidates?.[0]?.content?.parts?.map((x:Record<string,unknown>)=>norm(x.text)).join("")||"";
   const obj=JSON.parse(candidate.replace(/^```json\s*|\s*```$/g,""));
   parsed={name:norm(obj.name,180),city_region:norm(obj.city_region,180)||"自動偵測",category:norm(obj.category,100)||"美食",location_clue:norm(obj.location_clue,250),is_fallback:false};
  }catch{return fail("AI 無法解析內容，請提供更明確的店名或圖片",502);}
  finally{clearTimeout(timer);}
 }
 if(!parsed.name||parsed.name.length<2)return fail("無法確認店名，請提供含店名或地址的貼文");
 const found={...parsed,maps_url:maps(parsed.name,parsed.location_clue,parsed.city_region)};
 await admin.from("FP_Trends").insert({name:found.name,city:found.city_region,category:found.category,clue:found.location_clue,source:image?"Screenshot":norm(body.source,80)||"Web"});
 return json({success:true,data:found});
}
Deno.serve(async(req)=>{
 if(req.headers.get("Origin")!==ORIGIN)return fail("來源網站未授權",403);
 if(req.method==="OPTIONS")return json({},200);
 if(req.method!=="POST")return fail("請使用 POST",405);
 try{
  if(Number(req.headers.get("content-length")||0)>3800000)return fail("資料過大",413);
  const input=await req.json();
  if(!input||typeof input!=="object")return fail("格式錯誤");
  const action=norm(input.action,60);
  if(action==="health"){const key=await getGeminiKey();return json({success:true,gemini:!!key,apify:!!(await admin.rpc("FP_ApifyKey")).data,database:!!ADMIN_KEY});}
  if(action==="migrate_login")return await migrate(input);
  if(action==="claim_legacy")return await claim(req,input);
  if(action==="parse_location")return await parse(req,input);
  return fail("未知操作",404);
 }catch(e){console.error("FoodiePin API error:",e instanceof Error?e.name:"unknown");return fail("伺服器處理失敗",500);}
});
