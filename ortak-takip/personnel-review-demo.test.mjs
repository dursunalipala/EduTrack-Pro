import test from "node:test";
import assert from "node:assert/strict";
import {advanceDemo,createPersonnelReviewDemo,sampleCandidates} from "./personnel-review-demo.mjs";
test("overdue samples exclude future or awaiting-review tasks",()=>{
 assert.deepEqual(sampleCandidates("2026-12-21").map(x=>x.title),["Haftalık rapor teslimi"]);
});
test("requires evidence and both votes; duplicate or invalid transitions cannot close",()=>{
 let s=advanceDemo(null,"reset");
 assert.equal(advanceDemo(s,"submit",{choice:"plan"}),s);
 s=advanceDemo(s,"start");
 assert.equal(advanceDemo(s,"review",{checked:false}),s);
 s=advanceDemo(s,"review",{checked:true});
 assert.equal(advanceDemo(s,"submit",{choice:"deduction"}),s);
 s=advanceDemo(s,"submit",{choice:"plan"});
 s=advanceDemo(s,"vote",{member:1});
 assert.equal(advanceDemo(s,"vote",{member:1}),s);
 assert.equal(advanceDemo(s,"close"),s);
 assert.equal(advanceDemo(advanceDemo(s,"vote",{member:2}),"close").stage,"closed");
});
test("mount is owner-only, routes a sample to meeting view, retains no cross-account data",()=>{
 class SampleHost{
  isConnected=true;html="";hidden=true;nodes={};selectors={};batched=[];
  set innerHTML(v){this.html=v;this.nodes={};this.selectors={};this.batched=[];
   for(const x of v.matchAll(/data-(act|go|vote)="([^"]+)"/g)){
    const b={dataset:{[x[1]]:x[2]}};this.nodes[x[2]]=b;this.batched.push(b);
   }
  }
  replaceChildren(){this.innerHTML="";}
  querySelectorAll(s){return this.batched.filter(b=>Object.keys(b.dataset).some(k=>s.includes("[data-"+k+"]")));}
  querySelector(s){return this.selectors[s];}
 }
 const hr=new SampleHost(),meeting=new SampleHost(),state={role:"manager",user:{id:"first"},view:"hr"};
 const render=()=>app.mount(state.view==="hr"?hr:meeting,state.view);
 const app=createPersonnelReviewDemo({state,render});
 render();assert.equal(hr.hidden,true);assert.equal(hr.html,"");
 state.role="owner";render();assert.match(hr.html,/Personel Disiplin İncelemesi/);
 hr.nodes.start.onclick();hr.selectors["#demoDefence"]={checked:true};hr.nodes.review.onclick();
 hr.selectors["#demoChoice"]={value:"plan"};hr.nodes.submit.onclick();assert.equal(state.view,"meetings");
 assert.match(meeting.html,/0\/2 örnek onay/);meeting.nodes["1"].onclick();meeting.nodes["2"].onclick();meeting.nodes.close.onclick();
 assert.match(meeting.html,/Örnek karar kesinleşti/);
 state.user.id="another";render();assert.equal(meeting.hidden,true);assert.equal(meeting.html,"");
});
