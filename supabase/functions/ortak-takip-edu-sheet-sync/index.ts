import {createClient} from "https://esm.sh/@supabase/supabase-js@2.95.0";
Deno.serve(async(req)=>{
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
if(req.method!=="POST")return reply({error:"method"},405);
const key=req.headers.get("x-edu-sync-key")||"";
if(!/^[a-f0-9]{64}$/.test(key))return reply({error:"unauthorized"},401);
try{
const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key)))).map(x=>x.toString(16).padStart(2,"0")).join("");
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const input=await req.text();
if(input.length>185000)return reply({error:"too_large"},413);
const body=JSON.parse(input);
if(body?.action==="panel_pilot_v1"){
 if(!["panel-demo","panel-test"].includes(body.id))return reply({error:"invalid_scope"},400);
 if(body.version!=null&&(!Number.isSafeInteger(body.version)||body.version<0))return reply({error:"invalid_input"},400);
 const {data,error}=await db.rpc("edu_icmal_panel_pilot_v1",{p_hash:hash,p_id:body.id,p_version:body.version??null,p_patch:body.patch??null});
 if(error)return reply({error:"service_error"},500);
 if(!data)return reply({error:"unauthorized"},401);
 return reply(data);
}
if(body?.action==="stage_scheduled_v3"){
 if(!Array.isArray(body.items)||body.items.length>15)return reply({error:"invalid_input"},400);
 const {data,error}=await db.rpc("edu_sheet_stage_scheduled_v3",{p_hash:hash,p_items:body.items});
 if(error)return reply({error:"service_error"},500);
 if(!data)return reply({error:"unauthorized"},401);
 return reply({counts:data});
}
if(body?.action==="stage_import_v3"){
 if(typeof body.id!=="string"||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(body.id))return reply({error:"invalid_input"},400);
 const {data,error}=await db.rpc("edu_sheet_stage_import_v3",{p_hash:hash,p_id:body.id,p_expected:body.expected??null,p_patch:body.patch??null});
 if(error)return reply({error:"service_error"},500);
 if(!data)return reply({error:"unauthorized"},401);
 return reply(data);
}
// A workbook integration credential can now stage only. A verified user resolves the draft separately.
if(body?.action==="write_v2")return reply({error:"review_required"},403);
if(body?.action==="snapshot_v2"){
 const {data,error}=await db.rpc("edu_sheet_snapshot_v2",{p_hash:hash});
 if(error)return reply({error:"service_error"},500);
 if(data===null)return reply({error:"unauthorized"},401);
 if(!Array.isArray(data))return reply({error:"invalid_input"},400);
 return reply({records:data});
}
if(body.action==="pending"){
const {data,error}=await db.rpc("edu_sheet_pending_v1",{p_hash:hash});
if(error)return reply({error:"service_error"},500);
return reply({pending:data});
}
if(body.action==="export"&&typeof body.id==="string"&&/^[0-9a-f-]{36}$/i.test(body.id)){
const {data,error}=await db.rpc("edu_sheet_export_v1",{p_hash:hash,p_enrollment_id:body.id});
if(error)return reply({error:"service_error"},500);
if(!data)return reply({error:"not_found"},404);
return reply({record:data});
}
if(body.action==="note_update"){
if(typeof body.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id)||typeof body.expected!=="string"||typeof body.note!=="string"||body.note.length>4000||body.expected.length>4000)return reply({error:"invalid_input"},400);
const {data,error}=await db.rpc("edu_sheet_note_update_v1",{p_hash:hash,p_enrollment_id:body.id,p_expected:body.expected,p_note:body.note});
if(error)return reply({error:"service_error"},500);
return reply({result:data},data==="updated"?200:409);
}
if(body.action==="notes_snapshot"){
const {data,error}=await db.rpc("edu_sheet_notes_snapshot_v1",{p_hash:hash});
if(error)return reply({error:"service_error"},500);
if(data===null)return reply({error:"unauthorized"},401);
return reply({records:data});
}
return reply({error:"unsupported_action"},400);
}catch{return reply({error:"request_failed"},400);}
});