import {createClient} from "npm:@supabase/supabase-js@2.105.0";
Deno.serve(async (req) => {
 const origin=req.headers.get("origin")||"";
 const website="https://takip.elitkoleji.com.tr";
 const accepted=["https://takip.elitkoleji.com.tr","https://ortak-takip.onrender.com"].includes(origin);
 const headers={"Access-Control-Allow-Origin":accepted?origin:website,"Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Content-Type":"application/json","Vary":"Origin"};
 const reply=(result:unknown,status=200)=>new Response(JSON.stringify(result),{status,headers});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(!accepted||req.method!=="POST")return reply({error:"İstek reddedildi."},403);
 try{
  const authorization=req.headers.get("Authorization");
  if(!authorization)return reply({error:"Oturum gerekli."},401);
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!;
  const db=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const user=await db.auth.getUser();
  if(user.error||!user.data.user)return reply({error:"Oturum gerekli."},401);
  const raw=await req.text();if(raw.length>1100)return reply({error:"İstek boyutu geçersiz."},413);
  const b=JSON.parse(raw),ws="bd7ea9a8-f1b7-4c32-9c8c-44725374ac6b";
  const sources=["appointments","students","guardians","candidates","staff"];
  if(!b||Object.keys(b).length!==3||b.workspace!==ws||b.confirmed!==true||!b.facts||typeof b.facts!=="object"
    ||Object.keys(b.facts).length!==sources.length
    ||!sources.every(k=>Number.isInteger(b.facts[k])&&b.facts[k]>=0&&b.facts[k]<=60)
    ||sources.reduce((n,k)=>n+b.facts[k],0)===0)return reply({error:"Özet için geçerli bir kayıt seçiniz."},400);
  const access=await db.rpc("ortak_person_relationship_ai_allowed",{p_workspace:ws});
  if(access.error||access.data!==true)return reply({error:"Bu işlem için yetkiniz yok."},403);
  const key=Deno.env.get("OPENAI_API_KEY");
  if(!key)return reply({error:"Yapay zekâ bağlantısı hazır değil."},503);
  const admin=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const quota=await admin.rpc("reserve_ortak_openai_v2_request",{p_workspace:ws,p_user:user.data.user.id});
  if(quota.error||!quota.data)return reply({error:"Yapay zekâ limiti dolmuş olabilir."},429);
  const counts=Object.fromEntries(sources.map(k=>[k,b.facts[k]]));
  const model=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{Authorization:"Bearer "+key,"OpenAI-Project":(Deno.env.get("OPENAI_PROJECT_ID")||"proj_RpriBDwlXpdiPEQHswOQCzoX").trim(),"Content-Type":"application/json"},signal:AbortSignal.timeout(25000),body:JSON.stringify({
   model:"gpt-6.1-terra",store:false,reasoning:{effort:"none"},max_output_tokens:420,
   instructions:"Türkçe, en çok üç kısa cümle yaz. Sadece yetkili kullanıcının seçtiği kayıt türlerinin sayılarını özetle. appointments=randevu, students=öğrenci kaydı, guardians=veli bağlantısı, candidates=iş başvurusu, staff=personel kaydı. Sıfır olan türü yazma. Sayılar kayıt satırı sayısıdır, kişi sayısı veya kesin kimlik doğrulaması değildir. Kaydın aktifliği, bağın kesinliği, niyet, kişilik, hukuki statü, akademik veya mali durum hakkında çıkarım yapma. Kişiyi puanlama veya sınıflandırma. Kısa, tarafsız ve düz metin yaz.",
   input:JSON.stringify(counts)
  })});
  if(!model.ok)return reply({error:"Yapay zekâ özeti şu anda alınamadı."},502);
  const result=await model.json();
  const response=(result.output||[]).flatMap((i:any)=>i.content||[]).filter((i:any)=>i.type==="output_text"&&typeof i.text==="string").map((i:any)=>i.text).join(" ").trim();
  if(!response)return reply({error:"Özet alınamadı."},502);
  return reply({summary:response.slice(0,1600)});
 }catch{return reply({error:"Özet alınamadı. Kaynak kartı kullanılabilir."},500)}
});
