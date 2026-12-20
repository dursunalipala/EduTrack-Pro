import test from "node:test";
import assert from "node:assert/strict";
import {createHmac,createHash} from "node:crypto";
import {createDoorHandler,tuyaHeaders} from "./handler.mjs";
const owner="b947b258-c535-4cb1-94ea-7e8d73fade9d", key="12345678-9abc-4def-9999-123456789abc";
const env={SUPABASE_URL:"https://auth.invalid",SUPABASE_ANON_KEY:"anon",SUPABASE_SERVICE_ROLE_KEY:"service",ELIT_DOOR_OWNER_ID:owner,ELIT_DOOR_WORKSPACE_ID:"bd7ea9a8-f1b7-4c32-9c8c-44725374ac6b",
 ELIT_DOOR_TUYA_CLIENT:"synthetic-client",ELIT_DOOR_TUYA_SECRET:"synthetic-secret",ELIT_DOOR_TUYA_DEVICE:"synthetic-door",ELIT_DOOR_TUYA_SWITCH_CODE:"switch_1",ELIT_DOOR_TUYA_TRIGGER_VALUE:"true",ELIT_DOOR_TUYA_EXPECTED_INCHING:"AQAB",ELIT_DOOR_CONTROL_MODE:"verified_native_single_trigger",ELIT_DOOR_CONTROL_ENABLED:"true"};
const req=(action,extra={},origin="https://takip.elitkoleji.com.tr")=>new Request("https://edge.invalid",{method:"POST",headers:{origin,authorization:"Bearer fixture","content-type":"application/json"},body:JSON.stringify({action,...extra})});
const setup=(options={})=>{
 const calls=[], commands=[];
 const handler=createDoorHandler({env:k=>({...env,...options.config})[k],transport:async(u,o)=>{
  calls.push(u);
  if(u.includes("/auth/v1/user"))return Response.json({id:options.user??owner});
  if(u.includes("/workspace_members?"))return Response.json(options.membership??(options.user?[{role:"member"}]:[{role:"owner"}]));
  if(u.includes("/hr_employees?"))return Response.json(options.employee?[{id:1}]:[]);
  if(u.includes("elit_door_reserve"))return Response.json(options.reserve??true);
  if(u.includes("elit_door_finish"))return Response.json(true);
  if(u.includes("/token?"))return Response.json({success:true,result:{access_token:"fixture-token"}});
  if(u.endsWith("/status"))return Response.json({success:true,result:options.points??[{code:"switch_1",value:false},{code:"switch_inching",value:"AQAB"}]});
  if(u.endsWith("/commands")){commands.push(JSON.parse(o.body));if(options.timeout)throw Error("timeout");return Response.json({success:true,result:true});}
  throw Error("unexpected request");
 }});return {handler,calls,commands};
};
test("non-staff member denied before any audit or Tuya call",async()=>{const x=setup({user:key});assert.equal((await x.handler(req("open",{key}))).status,403);assert.equal(x.calls.length,3);});
test("foreign origin denied",async()=>{const x=setup();assert.equal((await x.handler(req("open",{key},"https://example.test"))).status,403);assert.equal(x.calls.length,0);});
test("no physical command without verified single-trigger mode",async()=>{const x=setup({config:{ELIT_DOOR_CONTROL_MODE:""}});assert.equal((await x.handler(req("open",{key}))).status,503);assert.equal(x.calls.length,2);});
test("caller cannot supply another device or arbitrary payload",async()=>{const x=setup();assert.equal((await x.handler(req("open",{key,device:"other"}))).status,400);assert.equal(x.commands.length,0);});
test("inspection does not reach vendor",async()=>{const x=setup();assert.deepEqual(await (await x.handler(req("inspect"))).json(),{enabled:true});assert.equal(x.calls.length,2);});
test("duplicate or rate-limited never reaches vendor",async()=>{const x=setup({reserve:false});assert.equal((await x.handler(req("open",{key}))).status,409);assert.equal(x.calls.length,3);});
test("one open request sends one verified trigger, no close/reset",async()=>{const x=setup();assert.deepEqual(await (await x.handler(req("open",{key}))).json(),{accepted:true});assert.deepEqual(x.commands,[{commands:[{code:"switch_1",value:true}]}]);});
test("close and other operations are not exposed",async()=>{const x=setup();assert.equal((await x.handler(req("close",{key}))).status,400);assert.equal(x.commands.length,0);});
test("uncertain transport attempts command exactly once",async()=>{const x=setup({timeout:true});assert.deepEqual(await (await x.handler(req("open",{key}))).json(),{code:"unknown"});assert.equal(x.commands.length,1);});
test("official request signing shape matches independent HMAC",async()=>{const cfg={client:"id",secret:"key"},path="/v1.0/devices/id/commands",body="{}",t=1700000000000,n="nonce",tok="fixture";const h=await tuyaHeaders(cfg,path,"POST",body,tok,t,n);const b=createHash("sha256").update(body).digest("hex");assert.equal(h.sign,createHmac("sha256","key").update("idfixture"+t+n+"POST\n"+b+"\n\n"+path).digest("hex").toUpperCase());});

test("wrong or missing automatic-off configuration never sends a command",async()=>{for(const points of [[],[{code:"switch_1",value:false},{code:"switch_inching",value:"AAAB"}],[{code:"switch_1",value:true},{code:"switch_inching",value:"AQAB"}]]){const x=setup({points});assert.deepEqual(await (await x.handler(req("open",{key}))).json(),{code:"not_sent"});assert.equal(x.commands.length,0);}});

test("active staff member is eligible; browser cannot self-assign",async()=>{const x=setup({user:key,employee:true});assert.deepEqual(await (await x.handler(req("inspect"))).json(),{enabled:true});assert.equal(x.commands.length,0);});
test("no active membership denies even if HR status is active",async()=>{const x=setup({user:key,employee:true,membership:[]});assert.equal((await x.handler(req("open",{key}))).status,403);assert.equal(x.commands.length,0);});
