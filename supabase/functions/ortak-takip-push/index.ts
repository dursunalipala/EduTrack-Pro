
import { sendPushNotification } from "npm:@mmmike/web-push@1.5.0/send";
const base=Deno.env.get("SUPABASE_URL")||"https://gnwliizxuryfnpqrynym.supabase.co";
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default;
const workspace="bd7ea9a8-f1b7-4c32-9c8c-44725374ac6b";
const origins=new Set(["https://takip.elitkoleji.com.tr","https://ortak-takip.onrender.com"]);
const cors={"Access-Control-Allow-Headers":"authorization,apikey,content-type,x-ortak-token",
 "Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Origin":"https://takip.elitkoleji.com.tr","Vary":"Origin"};
const result=(data,status=200,origin=null)=>new Response(JSON.stringify(data),{
 status,headers:{"Content-Type":"application/json; charset=utf-8",...cors,
 ...(origin&&origins.has(origin)?{"Access-Control-Allow-Origin":origin}:{})}
});
const headers={apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"};
async function db(path,options={}){
 const resp=await fetch(base+path,{...options,headers:{...headers,...(options.headers||{})}});
 const raw=await resp.text();let data;
 try{data=raw?JSON.parse(raw):null}catch{data={message:raw.slice(0,180)}}
 if(!resp.ok)throw Error("Database "+resp.status+" "+String(data?.message||data?.error||"").slice(0,160));
 return data;
}
async function config(){
 const arr=await db("/rest/v1/rpc/ortak_push_vapid_config",{method:"POST",body:"{}"});
 const value=Array.isArray(arr)?arr[0]:arr;
 if(!value?.public_key||!value?.private_key)throw Error("Bildirim anahtarları kurulu değil");
 return {publicKey:value.public_key,privateKey:value.private_key};
}
async function authorizedUser(req){
 const jwt=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
 if(jwt.length<20)throw Error("Oturum gerekli");
 const response=await fetch(base+"/auth/v1/user",{headers:{apikey:service,Authorization:"Bearer "+jwt}});
 if(!response.ok)throw Error("Oturum geçersiz. Yeniden giriş yapın.");
 const user=await response.json();
 if(!user?.id)throw Error("Giriş gerekli");
 const members=await db("/rest/v1/workspace_members?select=is_active,archived_at&workspace_id=eq."+
  encodeURIComponent(workspace)+"&user_id=eq."+encodeURIComponent(user.id));
 if(!members?.[0]?.is_active||members[0].archived_at)throw Error("Aktif çalışma alanı yetkisi gerekli");
 return user;
}
function allowedEndpoint(endpoint){
 try{
 const u=new URL(endpoint);const h=u.hostname.toLowerCase();
 return u.protocol==="https:"&&!u.username&&!u.password&&u.port===""&&
 (h==="fcm.googleapis.com"||h==="fcm-xm.googleapis.com"||h==="updates.push.services.mozilla.com"||
 h==="web.push.apple.com"||h.endsWith(".push.apple.com")||h.endsWith(".notify.windows.com"));
 }catch{return false}
}
async function deliver(){
 const rows=await db("/rest/v1/rpc/claim_ortak_push_batch",{method:"POST",body:JSON.stringify({max_records:35})});
 if(!rows?.length)return {processed:0,sent:0,gone:0,failed:0};
 const vapid=await config();
 let sent=0,gone=0,failed=0;
 for(const row of rows){
   try{
    if(!allowedEndpoint(row.endpoint))throw Error("Geçersiz push servis adresi");
    const text={"assignment":"Yeni görev atandı","transfer":"Görev ataması değişti",
     "due_changed":"Görev tarihi değişti","due_soon":"Görev tarihi yaklaşıyor",
     "overdue":"Görev gecikti","submitted":"Görev kontrolünüzü bekliyor",
     "approved":"Görev onaylandı","completed":"Görev tamamlandı",
     "returned":"Düzeltme istendi","meeting_invite":"Toplantı daveti","meeting_shared_update":"Toplantı bildirimi","appointment_overdue":"Geciken randevu","test_push":"Bildirim testi"}[row.kind]||"Ortak Takip bildirimi";
    const message={title:"Ortak Takip · "+text,
     body:row.kind==="meeting_shared_update"?"Toplantı mesajını görmek için bildirimi açın.":row.kind==="meeting_invite"?"Katılım durumunuzu bildirmek için daveti açın.":row.kind==="test_push"?"Telefon bildirimleriniz çalışıyor.":String(row.title||"Görev").slice(0,130),
     url:row.task_id?"/?task="+encodeURIComponent(row.task_id):"/",
     id:row.notification_id};
    if(row.kind==="meeting_shared_update"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.notification_id||"")){
     message.url="/?view=toplanti-bildirim&bildirim="+encodeURIComponent(row.notification_id);
    }
    if(row.kind==="meeting_invite"){
     try{
      const notifications=await db("/rest/v1/user_notifications?select=payload&id=eq."+encodeURIComponent(row.notification_id)+"&kind=eq."+row.kind);
      const payload=notifications?.[0]?.payload||{},meeting=payload.meeting_id;
      const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
      if(typeof meeting==="string"&&uuid.test(meeting)){
       const enc=encodeURIComponent(meeting),route=row.kind==="meeting_invite"?"rsvp":payload.route;
       if(route==="rsvp")message.url="/?view=toplanti-davet&meeting="+enc;
       else if(route==="certificate"&&typeof payload.certificate_id==="string"&&uuid.test(payload.certificate_id))message.url="/?view=tutanak&meeting="+enc+"&belge="+encodeURIComponent(payload.certificate_id);
       else message.url="/?view=toplanti-paylasim&meeting="+enc+(["agenda","decisions","minutes"].includes(route)?"&bolum="+route:"");
      }
     }catch{/* Keep normal delivery if an old or inaccessible notification has no route. */}
    }
    const ok=await sendPushNotification({endpoint:row.endpoint,
     keys:{p256dh:row.p256dh,auth:row.auth_key}},message,{
      publicKey:vapid.publicKey,privateKey:vapid.privateKey,subject:"mailto:info@elitkoleji.com.tr"});
    if(!ok){
      gone++;
      await db("/rest/v1/push_subscriptions?id=eq."+encodeURIComponent(row.subscription_id),{
       method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({enabled:false})});
      await db("/rest/v1/push_deliveries?id=eq."+encodeURIComponent(row.delivery_id),{
       method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({status:"gone",error:"Push aboneliği sonlanmış"})});
    }else{
      sent++;
      await db("/rest/v1/push_deliveries?id=eq."+encodeURIComponent(row.delivery_id),{
       method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({status:"sent",sent_at:new Date().toISOString(),error:null})});
    }
   }catch(err){
    failed++;
    await db("/rest/v1/push_deliveries?id=eq."+encodeURIComponent(row.delivery_id),{
     method:"PATCH",headers:{"Prefer":"return=minimal"},
     body:JSON.stringify({status:"failed",error:String(err?.message||err).slice(0,180),
       retry_after:new Date(Date.now()+120000).toISOString()})});
   }
 }
 return {processed:rows.length,sent,gone,failed};
}
async function isDispatch(req){
 const token=req.headers.get("X-Ortak-Token");
 if(!token||token.length<40)return false;
 return await db("/rest/v1/rpc/verify_ortak_notification_token",{
 method:"POST",body:JSON.stringify({provided:token})})===true;
}
Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 if(req.method==="OPTIONS"){
  if(origin&&!origins.has(origin))return result({error:"Origin not allowed"},403,origin);
  return new Response(null,{status:204,headers:{...cors,...(origin?{"Access-Control-Allow-Origin":origin}:{})}});
 }
 if(req.method!=="POST")return result({error:"Only POST"},405,origin);
 if(origin&&!origins.has(origin))return result({error:"Origin not allowed"},403,origin);
 try{
  const body=await req.json().catch(()=>({}));
  if(body.action==="dispatch"){
   if(!await isDispatch(req))return result({error:"Forbidden"},403,origin);
   return result(await deliver(),200,origin);
  }
  const user=await authorizedUser(req);
  if(body.action==="config"){
    const {publicKey}=await config();return result({publicKey},200,origin);
  }
  if(body.action==="subscribe"){
   const sub=body.subscription;
   if(!sub||typeof sub.endpoint!=="string"||!allowedEndpoint(sub.endpoint)||
      typeof sub.keys?.p256dh!=="string"||typeof sub.keys?.auth!=="string"||
      !/^[\w-]{70,180}$/.test(sub.keys.p256dh)||!/^[\w-]{15,150}$/.test(sub.keys.auth))
       return result({error:"Desteklenmeyen bildirim aboneliği"},400,origin);
   const existing=await db("/rest/v1/push_subscriptions?select=recipient_id,p256dh,auth_key&endpoint=eq."+
     encodeURIComponent(sub.endpoint));
   if(existing.length&&(existing[0].p256dh!==sub.keys.p256dh||existing[0].auth_key!==sub.keys.auth))
    return result({error:"Bildirim aboneliği değişmiş; yeniden etkinleştirin"},409,origin);
   const others=await db("/rest/v1/push_subscriptions?select=id&recipient_id=eq."+
    encodeURIComponent(user.id)+"&enabled=eq.true");
   if(!existing.length&&others.length>=6)return result({error:"En fazla 6 cihaz kullanılabilir"},400,origin);
   const saved=await db("/rest/v1/push_subscriptions?on_conflict=endpoint",{
    method:"POST",headers:{"Prefer":"resolution=merge-duplicates,return=representation"},
    body:JSON.stringify({workspace_id:workspace,recipient_id:user.id,
     endpoint:sub.endpoint,p256dh:sub.keys.p256dh,auth_key:sub.keys.auth,
     enabled:true,updated_at:new Date().toISOString(),
     ...(!existing.length||existing[0].recipient_id!==user.id?{created_at:new Date().toISOString()}:{})})});
   return result({ok:true,devices:saved.length},200,origin);
  }
  if(body.action==="unsubscribe"){
   const endpoint=String(body.endpoint||"");
   if(!endpoint||endpoint.length>2000)return result({error:"Endpoint gerekli"},400,origin);
   await db("/rest/v1/push_subscriptions?recipient_id=eq."+encodeURIComponent(user.id)+
    "&endpoint=eq."+encodeURIComponent(endpoint),{
    method:"PATCH",headers:{"Prefer":"return=minimal"},
    body:JSON.stringify({enabled:false})});
   return result({ok:true},200,origin);
  }
  if(body.action==="test"){
   const active=await db("/rest/v1/push_subscriptions?select=id&workspace_id=eq."+
    encodeURIComponent(workspace)+"&recipient_id=eq."+encodeURIComponent(user.id)+"&enabled=eq.true");
   if(!active.length)return result({error:"Önce bu cihazda bildirimleri etkinleştirin"},400,origin);
   const recent=await db("/rest/v1/user_notifications?select=id&recipient_id=eq."+
    encodeURIComponent(user.id)+"&kind=eq.test_push&created_at=gte."+
    encodeURIComponent(new Date(Date.now()-120000).toISOString())+"&limit=1");
   if(recent.length)return result({error:"Yeni test için 2 dakika bekleyin"},429,origin);
   await db("/rest/v1/user_notifications",{
    method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({
     workspace_id:workspace,recipient_id:user.id,kind:"test_push",
     title:"Telefon bildirim testi",payload:{title:"Telefon bildirim testi"}})});
   const dispatch=await deliver();
   return result({ok:true,delivery:dispatch},200,origin);
  }
  return result({error:"Bilinmeyen işlem"},400,origin);
 }catch(e){return result({error:String(e?.message||e).slice(0,180)},500,origin)}
});
