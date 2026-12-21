import test from "node:test";
import assert from "node:assert/strict";
import {overdueBuckets,istanbulDay,createPersonnelOverdue} from "./personnel-overdue.mjs";
const late={id:"aa",title:"<örnek>",status:"devam_ediyor",school_unit:"aksam",due_date:"2026-12-19",executor_id:"person",assigned_to:"lead",last_delegated_at:"2026-12-19T21:10:00Z"};
test("Istanbul due date, separated review and unassigned, duplicate and closed suppression",()=>{
 const today=istanbulDay(new Date("2026-12-20T21:05:00Z"));assert.equal(today,"2026-12-21");
 const b=overdueBuckets([late,late,{...late,id:"ab",executor_id:null},{...late,id:"ac",status:"kontrol_bekliyor"},
  ...["tamamlandi","iptal","taslak"].map((status,i)=>({...late,id:"closed"+i,status})),
  {...late,id:"today",due_date:today},{...late,id:"later",due_date:"2026-12-22"},{...late,id:"missing",due_date:null},{...late,id:"trash",deleted_at:"x"}],today);
 assert.deepEqual(Object.values(b).map(x=>x.map(t=>t.id)),[["aa"],["ab"],["ac"]]);
 assert.equal(b.assigned[0].days,2);assert.equal(b.assigned[0].transferredAfterDue,true);
 assert.equal(b.assigned[0].executor_id,"person");
});
function dom(){
 const nodes={}; const node=()=>({isConnected:true,replaceChildren(){this.innerHTML="";},querySelector(s){return nodes[s]??=node();}});
 return node();
}
test("owner reads only scoped task/profile fields; non-owner, lock and account switch block display",async()=>{
 let state={role:"manager",view:"hr",user:{id:"one"},profiles:[{id:"person",full_name:"Örnek Personel"}]};
 let unlocked=true, verified=0, switches=false;
 const calls=[];
 const methods=["select","eq","is","lt","in","order","range"];
 function from(table){
  calls.push(["from",table]);
  const chain={then(resolve){if(switches){state.user={id:"new"};switches=false;}resolve({data:table==="tasks"?[late]:[{id:"lead",full_name:"Örnek Üst"}]})}};
  for(const method of methods)chain[method]=(...args)=>{calls.push([table,method,...args]);return chain};
  return chain;
 }
 const app=createPersonnelOverdue({sb:{from},WS:"test-ws",state,esc:v=>v.replaceAll("<","&lt;"),isUnlocked:()=>unlocked,requireActiveSession:async()=>{verified++;}});
 let root=dom();
 await app.mount(root);assert.equal(root.hidden,true);assert.deepEqual(calls,[]);
 state.role="owner";unlocked=false;
 await app.mount(root);assert.equal(root.hidden,true);assert.equal(verified,0);
 unlocked=true;
 await app.mount(root);
 assert.ok(calls.some(x=>JSON.stringify(x)===JSON.stringify(["tasks","eq","workspace_id","test-ws"])));
 assert.ok(calls.some(x=>JSON.stringify(x)===JSON.stringify(["profiles","in","id",["lead"]])));
 assert.ok(!calls.some(x=>["insert","update","delete"].includes(x[1])));
 const list=root.querySelector('[data-overdue-group="0"]').innerHTML;
 assert.match(list,/Örnek Personel/);assert.match(list,/Örnek Üst/);assert.match(list,/&lt;örnek/);assert.match(list,/son tarihten sonra/);
 root=dom();switches=true;await app.mount(root);
 assert.equal((root.querySelector("[data-overdue-list]").innerHTML??""),"");
});
