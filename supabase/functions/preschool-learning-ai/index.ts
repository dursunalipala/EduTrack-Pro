import {createClient} from "npm:@supabase/supabase-js@2.95.0";
Deno.serve(async req=>{
const origin=req.headers.get("origin")||"",allowed=["https://takip.elitkoleji.com.tr","https://ortak-takip.onrender.com"].includes(origin),headers={"Access-Control-Allow-Origin":allowed?origin:"https://takip.elitkoleji.com.tr","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
const reply=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers});
if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
if(!allowed||req.method!=="POST")return reply({error:"İstek reddedildi"},403);
try{
const url=Deno.env.get("SUPABASE_URL")!,sb=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:req.headers.get("authorization")||""}},auth:{persistSession:false}});
const u=await sb.auth.getUser();if(u.error||!u.data.user)return reply({error:"Oturum gerekli"},401);
const raw=await req.text();if(raw.length>3000)return reply({error:"İstek çok büyük"},413);
const {classId,enrollmentId,kind,age,theme,allowAI}=JSON.parse(raw);
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
if(allowAI!==true||!uuid(classId)||!["daily","weekly","monthly","development"].includes(kind)||(kind==="development"?!uuid(enrollmentId):enrollmentId!=null)||!["2","3","4","5","6","mixed"].includes(age)||!["general","language","cognitive","social","physical","care","art","nature","numbers"].includes(theme))return reply({error:"Geçersiz plan seçimi"},400);
const p=await sb.rpc("preschool_my_plan_permission",{p_class:classId,p_enrollment:enrollmentId??null,p_kind:kind});if(p.error||p.data!==true)return reply({error:"Plan hazırlama yetkiniz yok"},403);
const key=Deno.env.get("OPENAI_API_KEY");if(!key)return reply({error:"AI servisi yapılandırılmamış"},503);
const admin=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const q=await admin.rpc("reserve_ortak_openai_v2_request",{p_workspace:"bd7ea9a8-f1b7-4c32-9c8c-44725374ac6b",p_user:u.data.user.id});if(q.error||!q.data)return reply({error:"Günlük AI limiti veya kota hatası"},429);
const r=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{Authorization:"Bearer "+key,"OpenAI-Project":(Deno.env.get("OPENAI_PROJECT_ID")||"proj_RpriBDwlXpdiPEQHswOQCzoX").trim(),"Content-Type":"application/json"},signal:AbortSignal.timeout(90000),body:JSON.stringify({model:"gpt-6.1-terra",store:false,max_output_tokens:4500,instructions:"Türkçe okul öncesi eğitim planı taslağı hazırla. Yaşa uygun hedefler, etkinlikler, materyaller, farklılaştırma ve değerlendirme önerileri ver. Resmi MEB kazanım kodu uydurma. Bireysel gelişim planında gözlem verisi yoktur; genel destek taslağı üret, tanı koyma ve öğrenci hakkında varsayım yapma. Öğretmen incelemesi gereklidir.",input:JSON.stringify({kind,age,theme}),text:{format:{type:"json_schema",name:"plan",strict:true,schema:{type:"object",additionalProperties:false,required:["title","body"],properties:{title:{type:"string"},body:{type:"string"}}}}}})});
if(!r.ok)return reply({error:"AI servis hatası"},502);
const a=await r.json(),t=a.output?.flatMap((x:any)=>x.content||[]).filter((x:any)=>x.type==="output_text").map((x:any)=>x.text).join("");const result=JSON.parse(t);if(typeof result.title!=="string"||typeof result.body!=="string"||!result.title.trim()||!result.body.trim())return reply({error:"Taslak üretilemedi"},502);return reply({title:result.title.slice(0,200),body:result.body.slice(0,16000)});
}catch{return reply({error:"Plan hazırlanamadı"},500)}
});