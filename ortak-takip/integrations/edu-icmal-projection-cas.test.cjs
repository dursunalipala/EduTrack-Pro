const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const c=vm.createContext({});
vm.runInContext(fs.readFileSync(__dirname+"/edu-icmal-projection-cas.gs","utf8"),c);
const keys=Array.from({length:40},(_,i)=>"f"+i);
const fields=Object.fromEntries(keys.map(k=>[k,"seed"]));
const id=x=>"00000000-0000-4000-8000-"+String(x).padStart(12,"0");
const raw=(i,rev)=>"ICMAL1|"+JSON.stringify({id:id(i),rev,fields});
const range={sheetId:9,startRowIndex:1,endRowIndex:20,startColumnIndex:1,endColumnIndex:2};
const j=x=>JSON.parse(JSON.stringify(x));
test("the same request finds the unchanged record wherever it has moved",()=>{
 const a=c.eduCasBuild_(range,[raw(1,1),raw(2,1)],raw(1,1),{f4:"new"},keys);
 const b=c.eduCasBuild_(range,[raw(2,1),raw(1,1)],raw(1,1),{f4:"new"},keys);
 assert.deepEqual(j(a),j(b));
 assert.equal(a.request.findReplace.find,raw(1,1));assert.equal(a.request.findReplace.matchEntireCell,true);
 const v=JSON.parse(a.replacement.slice(7));assert.equal(v.id,id(1));assert.equal(v.rev,2);
 assert.equal(v.fields.f4,"new");assert.equal(v.fields.f5,"seed");
});
test("stale observations and no-op patches do not emit a write",()=>{
 assert.equal(c.eduCasBuild_(range,[raw(1,2)],raw(1,1),{f4:"new"},keys).status,"stale");
 assert.equal(c.eduCasBuild_(range,[raw(1,1)],raw(1,1),{f4:"seed"},keys).status,"unchanged");
});
test("duplicate record IDs, bad bounds and unmapped fields fail closed",()=>{
 assert.throws(()=>c.eduCasBuild_(range,[raw(1,1),raw(1,2)],raw(1,1),{f4:"new"},keys));
 assert.throws(()=>c.eduCasBuild_({...range,endColumnIndex:3},[raw(1,1)],raw(1,1),{f4:"new"},keys));
 assert.throws(()=>c.eduCasBuild_(range,[raw(1,1)],raw(1,1),{invalid:"new"},keys));
});
test("only exact zero and one-cell replies are accepted",()=>{
 assert.equal(c.eduCasResult_({replies:[{findReplace:{}}]}),"stale");
 assert.equal(c.eduCasResult_({replies:[{findReplace:{occurrencesChanged:1,valuesChanged:1}}]}),"updated");
 assert.throws(()=>c.eduCasResult_({replies:[{findReplace:{occurrencesChanged:2,valuesChanged:2}}]}));
 assert.throws(()=>c.eduCasResult_({replies:[{}]}));
});
