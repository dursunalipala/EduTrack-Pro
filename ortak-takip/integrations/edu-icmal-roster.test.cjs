const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
for(const file of ['OrtakTakipIcmalV2.gs','edu-icmal-sheet-v2.gs']) {
  const c=vm.createContext({});
  const merge=file==='edu-icmal-sheet-v2.gs'?fs.readFileSync(__dirname+'/edu-icmal-merge.gs','utf8')+'\n':'';
  vm.runInContext(merge+fs.readFileSync(__dirname+'/'+file,'utf8')+'\nglobalThis.fields=EDU_V2_FIELDS;',c);
  const blank=Object.fromEntries(c.fields.map(k=>[k,'']));
  const rows=(n,start=0)=>Array.from({length:n},(_,i)=>({id:'00000000-0000-4000-8000-'+(i+start).toString(16).padStart(12,'0'),values:{...blank}}));
  const map=rr=>new Map(rr.map(r=>[r.id,{}]));
  const guard=(a,b,p={})=>c.eduV2AssertRoster_(map(a),b,p);
  test(file+' accepts matched addition regardless of order',()=>{
    let a=rows(300);
    assert.doesNotThrow(()=>guard(a,[...a].reverse(),{['EDU_V2_'+a[0].id]:'checkpoint'}));
  });
  test(file+' rejects unmatched addition and duplicate ID',()=>{
    let a=rows(300);
    assert.throws(()=>guard(a,a.slice(0,299)),/kayıt kümesi/);
    assert.throws(()=>guard(a,[...a.slice(0,299),a[0]]),/kayıt kümesi/);
  });
  test(file+' rejects removal of a known ID even if both sides match',()=>{
    const old=rows(299),a=rows(299,1);
    assert.throws(()=>guard(a,a,{['EDU_V2_'+old[0].id]:'checkpoint'}),/kayıt kümesi/);
  });
  test(file+' rejects malformed or out-of-bounds snapshots',()=>{
    const a=rows(299);
    assert.throws(()=>guard(a,[...a.slice(0,298),{id:a[298].id,values:{}}]),/kayıt kümesi/);
    const big=rows(401);assert.throws(()=>guard(big,big),/kayıt kümesi/);
  });
  test(file+' holds a conflicting field of a newly linked row',()=>{
    const p=c.eduV2Plan({...blank,notes:'A'},{...blank,notes:'B'},{},x=>'test:'+x);
    assert.equal(p.conflicts.notes,'no_baseline');
    assert.equal(Object.keys(p.inbound).length+Object.keys(p.outbound).length,0);
  });
}
