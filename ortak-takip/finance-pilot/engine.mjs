export const units = Object.freeze(['Anaokulu','İlkokul','Akşam Lisesi']);
const require = (test,message)=>{if(!test)throw new Error(message);};
const same=(a,b)=>a===b;
const str=(v)=>String(v??'').trim();
const cents=(v)=>Number.isSafeInteger(v)&&v>=0&&v<=1e12;
function sum(a){const x=a.reduce((s,v)=>s+v,0);require(Number.isSafeInteger(x),'Toplam güvenli hesaplama sınırını aştı.');return x;}
export function money(s){
 const x=str(s).replace(/\s/g,'');
 require(/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(x),'Tutarı 1.234,56 biçiminde girin.');
 const [l,r='']=x.split(',');const n=Number(l.replace(/\./g,''))*100+Number(r.padEnd(2,'0'));require(cents(n),'Tutar sınır dışında.');return n;
}
export function day(x){
 require(/^\d{4}-\d{2}-\d{2}$/.test(x),'Tarihi YYYY-AA-GG biçiminde girin.');
 const d=new Date(x+'T00:00:00Z');
 require(!Number.isNaN(+d)&&d.toISOString().slice(0,10)===x,'Geçersiz tarih.');
 return x;
}
export function makePlan(net,n,start){
 require(cents(net)&&net>0&&Number.isInteger(n)&&n>=1&&n<=24&&net>=n,'Tutar ve taksit sayısı geçersiz.');day(start);
 const [y,m,d]=start.split('-').map(Number);
 return Array.from({length:n},(_,i)=>{
  const last=new Date(Date.UTC(y,m+i,0)).getUTCDate();
  const date=new Date(Date.UTC(y,m-1+i,Math.min(d,last))).toISOString().slice(0,10);
  return {no:i+1,due:date,amount:Math.floor(net/n)+(i<net%n?1:0)};
 });
}
export const fresh=()=>({contracts:[],payments:[],refunds:[],expenses:[],bank:[]});
const cId=x=>str(x).toUpperCase();
const bounded=(s,n)=>str(s).length>0&&str(s).length<=n;
export function contract(db,rec){
 const id=cId(rec.id),student=str(rec.student);
 require(/^[A-Z0-9-]{1,24}$/.test(id)&&bounded(student,70)&&units.includes(rec.unit),'Sözleşme no, örnek öğrenci ve kurum zorunlu.');
 require(!db.contracts.some(c=>c.id===id),'Bu sözleşme numarası mevcut.');
 require(cents(rec.gross)&&cents(rec.discount)&&rec.gross>rec.discount,'İndirim, brüt tutardan az olmalı.');
 require(bounded(rec.term,16),'Öğretim dönemi zorunlu.');
 const net=rec.gross-rec.discount; const signed=day(rec.signed); require(signed<=rec.first,'İlk vade sözleşme tarihinden önce olamaz.');
 db.contracts.push({id,student,unit:rec.unit,term:str(rec.term),signed,gross:rec.gross,discount:rec.discount,net,plan:makePlan(net,rec.count,rec.first)});
 return id;
}
export function balance(db,id,asOf='9999-12-31'){
 const c=db.contracts.find(x=>x.id===id);require(c,'Sözleşme bulunamadı.');day(asOf);
 const payments=db.payments.filter(p=>p.contractId===id&&p.date<=asOf);
 const refunds=db.refunds.filter(r=>r.contractId===id&&r.date<=asOf);
 const schedule=c.plan.map(t=>{
  const paid=sum(payments.flatMap(p=>p.alloc.filter(a=>a.no===t.no).map(a=>a.amount)))-sum(refunds.flatMap(p=>p.alloc.filter(a=>a.no===t.no).map(a=>a.amount)));
  return {...t,paid,open:t.amount-paid,overdue:t.due<asOf?t.amount-paid:0};
 });
 return {schedule,paid:sum(schedule.map(t=>t.paid)),open:sum(schedule.map(t=>t.open)),overdue:sum(schedule.map(t=>t.overdue))};
}
const channels=['Nakit','Havale','POS','VİNOV'];
function latest(db,id){return [...db.payments,...db.refunds].filter(r=>r.contractId===id).reduce((x,r)=>r.date>x?r.date:x,'');}
function addPayment(db,{id,date,amount,channel,ref,bankKey=null}){
 day(date);ref=str(ref);
 const c=db.contracts.find(x=>x.id===id);require(c&&date>=c.signed,'Tahsilat, sözleşme tarihinden önce olamaz.');
 require(date>=latest(db,id),'Pilot geriye dönük finans hareketi kabul etmez.');
 require(cents(amount)&&amount>0&&channels.includes(channel)&&bounded(ref,90),'Tutar, ödeme aracı ve fiş/dekont no zorunlu.');
 require(!db.payments.some(p=>p.ref.toLocaleLowerCase('tr-TR')===ref.toLocaleLowerCase('tr-TR')),'Fiş/dekont numarası zaten işlendi.');
 const b=balance(db,id);
 require(amount<=b.open,'Tutar açık borcu aşıyor; avans bu pilotta desteklenmiyor.');
 let rest=amount;const alloc=[];
 for(const t of b.schedule){const n=Math.min(rest,t.open);if(n>0){alloc.push({no:t.no,amount:n});rest-=n;}}
 const p={id:'P-'+(db.payments.length+1),contractId:id,date,amount,channel,ref,alloc,bankKey};
 db.payments.push(p);return p;
}
export function payment(db,p){require(p.bankKey==null,'Ekstre kaydını bankadan onaylayın.');return addPayment(db,p);}
export function refund(db,{paymentId,amount,date,reason}){
 const p=db.payments.find(x=>x.id===paymentId);require(p,'Tahsilat bulunamadı.');day(date);
 require(date>=latest(db,p.contractId),'İade, son finans hareketinden önce olamaz.');
 require(cents(amount)&&amount>0&&bounded(reason,160),'İade tutarı ve gerekçesi zorunlu.');
 const prev=db.refunds.filter(r=>r.paymentId===paymentId);
 require(amount<=p.amount-sum(prev.map(r=>r.amount)),'İade, kalan tahsilatı aşıyor.');
 let rest=amount;const alloc=[];
 for(const a of [...p.alloc].reverse()){
  const available=a.amount-sum(prev.flatMap(r=>r.alloc.filter(v=>v.no===a.no).map(v=>v.amount)));
  const n=Math.min(available,rest);if(n>0){alloc.push({no:a.no,amount:n});rest-=n;}
 }
 const r={id:'R-'+(db.refunds.length+1),paymentId,contractId:p.contractId,date,amount,reason:str(reason),alloc};db.refunds.push(r);return r;
}
export function expense(db,{unit,date,category,amount,ref}){
 require(units.includes(unit)&&bounded(category,55)&&bounded(ref,70)&&cents(amount)&&amount>0,'Gider bilgileri geçersiz.');day(date);
 require(!db.expenses.some(e=>e.unit===unit&&e.ref===str(ref)),'Bu gider belge numarası kurumda mevcut.');
 db.expenses.push({unit,date,category:str(category),amount,ref:str(ref)});
}
export function parseBank(text){
 require(str(text).length<=150000,'Dosya çok büyük.');const lines=str(text).split(/\r?\n/);
 require(lines[0]?.toLocaleLowerCase('tr-TR')==='tarih;banka;referans;tutar','Başlık: tarih;banka;referans;tutar');
 require(lines.length>1&&lines.length<=201,'Bir seferde 1–200 satır.');
 return lines.slice(1).map((l,i)=>{
   try{const [date,bank,ref,amt,...extra]=l.split(';').map(str);
    require(extra.length===0&&bounded(bank,50)&&bounded(ref,70),'Geçersiz banka veya referans alanı.');
    day(date);const amount=money(amt);require(amount>0,'Tutar sıfır olamaz.');
    const key=JSON.stringify([bank.toLocaleLowerCase('tr-TR'),ref.toLocaleLowerCase('tr-TR')]);
    return {date,bank,ref,amount,key};
   }catch(e){throw Error('Satır '+(i+2)+': '+e.message);}
 });
}
export function stageBank(db,text){
 const rows=parseBank(text), map=new Map(db.bank.map(r=>[r.key,r]));
 let duplicates=0;const additions=[];
 for(const r of rows){
  const old=map.get(r.key);
  if(old){require(same(old.date,r.date)&&same(old.amount,r.amount),'Aynı banka referansı farklı tutar/tarihle geldi; hiçbir satır eklenmedi.');duplicates++;continue;}
  map.set(r.key,r);additions.push({...r,matched:null});
 }
 db.bank.push(...additions);return {added:additions.length,duplicates};
}
export function matchBank(db,key,id){
 const r=db.bank.find(x=>x.key===key);require(r&&!r.matched,'Ekstre satırı bulunamadı veya zaten işlendi.');
 require(!db.payments.some(p=>p.channel==='Havale'&&p.ref.toLowerCase()===r.ref.toLowerCase()),'Aynı referansla elle işlenmiş kayıt var; mevcut fişi bağlayın.');
 const p=addPayment(db,{id,date:r.date,amount:r.amount,channel:'Havale',ref:r.bank+' / '+r.ref,bankKey:key});
 r.matched=p.id;return p;
}
export function linkExistingBank(db,key,paymentId){
 const r=db.bank.find(x=>x.key===key),p=db.payments.find(x=>x.id===paymentId);
 require(r&&!r.matched&&p&&!p.bankKey&&p.channel==='Havale','Eşlenmemiş havale ile ekstre satırı seçin.');
 require(p.amount===r.amount&&p.date===r.date,'Elle işlenen havale ile ekstre tutarı ve tarihi aynı olmalı.');
 p.bankKey=key;r.matched=p.id;return p;
}
export function report(db,unit,asOf,start='0001-01-01'){
 day(asOf);day(start);require(start<=asOf,'Başlangıç, bitişten sonra olamaz.');
 const cs=db.contracts.filter(c=>c.signed<=asOf&&(!unit||c.unit===unit));
 const ids=new Set(cs.map(c=>c.id));
 const inPeriod=(r)=>r.date>=start&&r.date<=asOf;
 const cashIn=sum(db.payments.filter(r=>ids.has(r.contractId)&&inPeriod(r)).map(r=>r.amount));
 const refunds=sum(db.refunds.filter(r=>ids.has(r.contractId)&&inPeriod(r)).map(r=>r.amount));
 const expenses=sum(db.expenses.filter(r=>(!unit||r.unit===unit)&&inPeriod(r)).map(r=>r.amount));
 const bs=cs.map(c=>balance(db,c.id,asOf));
 return {cashIn,refunds,expenses,netCash:cashIn-refunds-expenses,open:sum(bs.map(b=>b.open)),overdue:sum(bs.map(b=>b.overdue))};
}
