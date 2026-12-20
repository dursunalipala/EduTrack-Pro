const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const origins=new Set(["https://takip.elitkoleji.com.tr","https://ortak-takip.onrender.com"]);
const api="https://openapi.tuyaeu.com";
const enc=new TextEncoder();
const hex=b=>[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,"0")).join("");
export async function tuyaHeaders(cfg,path,method,body="",token="",date=Date.now(),nonce=crypto.randomUUID()){
 const hash=hex(await crypto.subtle.digest("SHA-256",enc.encode(body)));
 const key=await crypto.subtle.importKey("raw",enc.encode(cfg.secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const sign=hex(await crypto.subtle.sign("HMAC",key,enc.encode(cfg.client+token+date+nonce+method+"\n"+hash+"\n\n"+path))).toUpperCase();
 return {client_id:cfg.client,sign,t:String(date),nonce,sign_method:"HMAC-SHA256",...(token?{access_token:token}:{}),...(body?{"Content-Type":"application/json"}:{})};
}
export function createDoorHandler({env,transport=fetch}){
 return async req=>{
  const origin=req.headers.get("origin");
  const headers={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
  if(origins.has(origin))Object.assign(headers,{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version"});
  const respond=(status,data)=>new Response(data===null?null:JSON.stringify(data),{status,headers});
  if(!origins.has(origin))return respond(403,{code:"forbidden"});
  if(req.method==="OPTIONS")return respond(204,null);
  if(req.method!=="POST")return respond(405,{code:"method"});
  const auth=req.headers.get("authorization")||"";
  const base=env("SUPABASE_URL"),anon=env("SUPABASE_ANON_KEY"),service=env("SUPABASE_SERVICE_ROLE_KEY"),owner=env("ELIT_DOOR_OWNER_ID");
  if(!/^Bearer [A-Za-z0-9._-]+$/.test(auth)||!uuid.test(owner||"")||!base||!anon||!service)return respond(403,{code:"forbidden"});
  let user,data;
  const request=(u,o={})=>transport(u,{...o,redirect:"error",signal:AbortSignal.timeout(6000)});
  try{
   const a=await request(base+"/auth/v1/user",{headers:{authorization:auth,apikey:anon}});
   if(!a.ok)return respond(403,{code:"forbidden"});
   user=await a.json();
   if(!uuid.test(user?.id||"")||user.is_anonymous)return respond(403,{code:"forbidden"});
   const workspace=env("ELIT_DOOR_WORKSPACE_ID");
   if(!uuid.test(workspace||""))return respond(403,{code:"forbidden"});
   const scope="workspace_id=eq."+workspace+"&user_id=eq."+user.id;
   const serviceHeaders={authorization:"Bearer "+service,apikey:service};
   const member=await request(base+"/rest/v1/workspace_members?select=role&"+scope+
    "&is_active=eq.true&archived_at=is.null&deactivated_at=is.null&limit=2",{headers:serviceHeaders});
   if(!member.ok)return respond(403,{code:"forbidden"});
   const memberships=await member.json();
   if(!Array.isArray(memberships)||memberships.length!==1||!["owner","manager","member","viewer"].includes(memberships[0]?.role))return respond(403,{code:"forbidden"});
   if(user.id!==owner||memberships[0].role!=="owner"){
    const hr=await request(base+"/rest/v1/hr_employees?select=id&"+scope+"&status=eq.active&limit=1",{headers:serviceHeaders});
    if(!hr.ok)return respond(403,{code:"forbidden"});
    const people=await hr.json();
    if(!Array.isArray(people)||people.length!==1)return respond(403,{code:"forbidden"});
   }
   if(!req.headers.get("content-type")?.startsWith("application/json"))return respond(415,{code:"format"});
   const reader=req.body?.getReader(); if(!reader)return respond(400,{code:"input"});
   let input="",bytes=0; const dec=new TextDecoder(); 
   for(;;){const chunk=await reader.read();if(chunk.done)break;bytes+=chunk.value.byteLength;if(bytes>512){void reader.cancel();return respond(413,{code:"size"});}input+=dec.decode(chunk.value,{stream:true});}
   data=JSON.parse(input+dec.decode());
  }catch{return respond(400,{code:"input"});}
  if(!data||typeof data!=="object"||Array.isArray(data))return respond(400,{code:"input"});
  const cfg={device:env("ELIT_DOOR_TUYA_DEVICE"),client:env("ELIT_DOOR_TUYA_CLIENT"),secret:env("ELIT_DOOR_TUYA_SECRET"),dp:env("ELIT_DOOR_TUYA_SWITCH_CODE"),trigger:env("ELIT_DOOR_TUYA_TRIGGER_VALUE"),inching:env("ELIT_DOOR_TUYA_EXPECTED_INCHING")};
  const enabled=env("ELIT_DOOR_CONTROL_ENABLED")==="true"&&env("ELIT_DOOR_CONTROL_MODE")==="verified_native_single_trigger"&&!!service
   &&/^[a-zA-Z0-9_-]{8,64}$/.test(cfg.device||"")&&/^[a-z][a-z0-9_]{0,47}$/.test(cfg.dp||"")&&cfg.trigger==="true"&&cfg.inching==="AQAB"&&!!cfg.client&&!!cfg.secret;
  if(data.action==="inspect"&&Object.keys(data).length===1)return respond(200,{enabled});
  if(data.action!=="open"||!uuid.test(data.key||"")||Object.keys(data).length!==2)return respond(400,{code:"input"});
  if(!enabled)return respond(503,{code:"disabled"});
  const audit=async (name,body)=>{
   const ans=await request(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:service,authorization:"Bearer "+service,"content-type":"application/json"},body:JSON.stringify(body)});
   if(!ans.ok)throw Error("audit");
   return ans.json();
  };
  const keys={p_actor:user.id,p_request:data.key};
  try{if(await audit("elit_door_reserve_v1",{...keys,p_action:data.action})!==true)return respond(409,{code:"duplicate_or_cooldown"});}
  catch{return respond(503,{code:"audit_unavailable"});}
  let outcome="not_sent";
  try{
   const tp="/v1.0/token?grant_type=1";
   const tr=await request(api+tp,{headers:await tuyaHeaders(cfg,tp,"GET")});
   const token=tr.ok?await tr.json():null;
   if(!token?.success||typeof token.result?.access_token!=="string")throw Error("auth");
   const statusPath="/v1.0/devices/"+cfg.device+"/status";
   const sr=await request(api+statusPath,{headers:await tuyaHeaders(cfg,statusPath,"GET","",token.result.access_token)});
   const snapshot=sr.ok?await sr.json():null;
   const points=snapshot?.success&&Array.isArray(snapshot.result)?snapshot.result:[];
   const point=code=>points.filter(p=>p?.code===code).map(p=>p.value);
   const inching=point("switch_inching"), relay=point(cfg.dp);
   if(inching.length!==1||inching[0]!==cfg.inching||relay.length!==1||relay[0]!==false)throw Error("unsafe_or_ambiguous_device_state");
   const path="/v1.0/devices/"+cfg.device+"/commands";
   const val=cfg.trigger==="true";
   const body=JSON.stringify({commands:[{code:cfg.dp,value:val}]});
   const signed=await tuyaHeaders(cfg,path,"POST",body,token.result.access_token);
   outcome="unknown";
   const rr=await request(api+path,{method:"POST",headers:signed,body});
   if(rr.ok){
    const answer=await rr.json();
    if(answer.success===true&&answer.result===true)outcome="accepted";
    else if(answer.success===false)outcome="rejected";
   }
  }catch{ /* Keep not_sent or unknown; never retry a physical command. */ }
  try{await audit("elit_door_finish_v1",{...keys,p_outcome:outcome});}catch{/* reservation is already durable */}
  return outcome==="accepted"?respond(200,{accepted:true}):respond(outcome==="unknown"?504:502,{code:outcome});
 };
}
