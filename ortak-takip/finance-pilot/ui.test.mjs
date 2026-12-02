import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const source=readFileSync(new URL('./index.html',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
test('pilot ekranları ve form akışı',async()=>{
 const map=new Map();
 const el=x=>{if(!map.has(x))map.set(x,{innerHTML:'',textContent:'',listeners:{},addEventListener(k,f){this.listeners[k]=f;},querySelector:()=>null});return map.get(x);};
 const sandbox={TextDecoder,document:{getElementById:el},FormData:class {constructor(form){return Object.entries(form.values);}}};
 vm.runInNewContext(source,sandbox);
 const go=k=>el('nav').listeners.click({target:{dataset:{panel:k}}});
 const submit=(id,values)=>el('panels').listeners.submit({target:{id,values},preventDefault(){}});
 const today=vm.runInNewContext('new Date(Date.now()+10800000).toISOString().slice(0,10)');
 assert.match(el('panels').innerHTML,/Geciken alacak/);
 go('contracts');assert.match(el('panels').innerHTML,/Cari ekstre/);
 submit('contract',{id:'UI-77',student:'<Deneme>',unit:'İlkokul',term:'2026-2027',signed:today,first:today,gross:'90.000',discount:'0',count:'6'});
 assert.match(el('msg').textContent,/taksit planı oluşturuldu/);assert.match(el('panels').innerHTML,/&lt;Deneme&gt;/);
 go('bank');submit('stage',{csv:'tarih;banka;referans;tutar\n'+today+';Banka A;UI-1;1.000,00'});assert.match(el('msg').textContent,/1 hareket/);
 submit('match',{id:'UI-77',key:'0'});assert.match(el('msg').textContent,/eşleşti/);
 go('payments');assert.match(el('panels').innerHTML,/UI-77/);
 go('expenses');assert.match(el('panels').innerHTML,/Ödenen giderler/);
 go('intake');assert.match(el('panels').innerHTML,/Dosya biçimini kontrol et/);
 submit('intake',{file:new Blob(['<html><frameset><frame src="Rapor_dosyalar/sheet001.htm"></frameset></html>'])});
 await new Promise(setImmediate);assert.match(el('msg').textContent,/Hücre verileri ek sayfa dosyasında/);
});

