/* Ortak Takip: RLS-bound lookup. No contact data leaves the browser for the optional AI summary. */
const sourceLabel={appointment:"Randevu",student:"Öğrenci kaydı",guardian:"Veli bağlantısı",candidate:"İK başvurusu",staff:"Personel kaydı"};
const aiField={appointment:"appointments",student:"students",guardian:"guardians",candidate:"candidates",staff:"staff"};
const statusLabel={
 appointment:{beklemede:"Beklemede",randevu:"Randevu",ilk_randevu:"İlk randevu",cevap_yok:"Cevap yok",dusunecek:"Düşünecek",erteleme:"Ertelendi",baska_okula_kayit:"Başka okula kayıt",kayit:"Kayıt",on_kayit:"Ön kayıt",olumsuz:"Olumsuz",ulasılamadi:"Ulaşılamadı",ulasilamadi:"Ulaşılamadı",takip:"Takip",iptal:"İptal"},
 student:{active:"Aktif kayıt",draft:"Ön kayıt / taslak",passive:"Pasif",withdrawn:"Ayrıldı",graduated:"Mezun",archived:"Arşiv"},
 guardian:{active:"Aktif öğrenciyle bağlantı",draft:"Ön kayıt / taslak bağlantısı",passive:"Pasif kayıt bağlantısı",withdrawn:"Geçmiş bağlantı",graduated:"Mezun kaydı bağlantısı",archived:"Arşiv bağlantısı"},
 candidate:{new:"Yeni başvuru",call:"Arama",interview:"Görüşme",offer:"Teklif",hired:"İşe alındı",rejected:"Olumsuz",waiting:"Bekliyor"},
 staff:{active:"Aktif görev",historical:"Geçmiş / planlanan görev"}
};
const labelStatus=r=>statusLabel[r.source]?.[r.record_status]||"";
const dateTR=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||"")?v.split("-").reverse().join("."):"";
const isSource=r=>r&&Object.hasOwn(sourceLabel,r.source)&&typeof r.match_key==="string"&&typeof r.record_id==="string";
export function groupRelationshipMatches(rows){
 const buckets=new Map();
 for(const r of rows.filter(isSource)){
  if(!buckets.has(r.match_key))buckets.set(r.match_key,[]);
  buckets.get(r.match_key).push(r);
 }
 return [...buckets.values()].flatMap(list=>{
   // Never combine duplicate authoritative profiles. A shared number is not identity.
   const ambiguous=["student","guardian","staff"].some(type=>new Set(list.filter(r=>r.source===type).map(r=>r.record_id)).size>1);
   if(!ambiguous)return [list];
   const records=new Map();
   for(const r of list){
    const k=r.source+":"+r.record_id;
    if(!records.has(k))records.set(k,[]);
    records.get(k).push(r);
   }
   return [...records.values()];
 });
}
export function relationshipFacts(records){
 const facts={appointments:0,students:0,guardians:0,candidates:0,staff:0};
 const keys=new Set();
 for(const r of records.filter(isSource)){
  const k=[r.source,r.record_id,r.school].join(":");
  if(!keys.has(k)){keys.add(k);facts[aiField[r.source]]++}
 }
 return facts;
}
export function createPersonRelationship({sb,WS,state,esc,requireActiveSession,onOpenAppointment}){
 let account=null,query="",groups=[],selected=-1,status="",ai="",aiStatus="",loading=false,aiLoading=false,rev=0,aiRev=0,excess=false;
 function reset(){account=state.user?.id||null;query="";groups=[];selected=-1;status=ai=aiStatus="";loading=aiLoading=excess=false;rev++;aiRev++}
 function ready(){if(account!==state.user?.id)reset()}
 function panel(){
  ready();
  return '<section class="panel" id="relationshipPanel"><h3>Kişi ve kurum ilişkisi</h3><p class="muted">Ad, soyad veya tam telefonla arayın. Randevu, öğrenci, veli ve İK kayıtlarından yalnızca erişiminiz olanlar gösterilir.</p>'+
   '<form data-rel-form style="display:flex;gap:8px;flex-wrap:wrap;align-items:end"><label style="flex:1 1 210px">Ad, soyad veya telefon<input name="query" type="search" maxlength="100" autocomplete="off" value="'+esc(query)+'" placeholder="Örn. ad soyad veya 05…"></label><button type="submit" class="btn primary" '+(loading?"disabled":"")+'>Ara</button><button type="button" class="btn" data-rel-clear>Temizle</button></form><div data-rel-results></div></section>';
 }
 function results(){
  if(!status&&!groups.length)return "";
  let x='<p role="status">'+esc(status)+'</p>';
  if(excess)x+='<p class="muted">İlk 60 kayıt gösteriliyor. Tam telefonla veya daha uzun bir adla aramayı daraltın.</p>';
  if(!groups.length)return x;
  if(groups.length>1)x+='<p class="muted">Birden fazla eşleşme var. Aynı telefon farklı kişilere ait olabilir; kartı açmadan önce doğru kaydı seçin.</p>';
  x+='<div style="display:grid;gap:8px">'+groups.map((rows,i)=>{
   const r=rows[0],types=[...new Set(rows.map(y=>sourceLabel[y.source]))],schools=[...new Set(rows.map(y=>y.school).filter(Boolean))];
   const hint=r.phone_hint?" · Telefon sonu "+r.phone_hint:" · Telefon doğrulanmadı";
   return '<button type="button" class="btn" style="text-align:left;white-space:normal;overflow-wrap:anywhere" data-rel-select="'+i+'" aria-pressed="'+(selected===i)+'"><strong>'+esc(r.full_name)+'</strong><br><span class="small">'+esc(types.join(" · ")+hint+(schools.length?" · "+schools.join(", "):""))+'</span></button>';
  }).join("")+'</div>';
  if(selected<0||!groups[selected])return x;
  const rows=groups[selected];
  x+='<article style="margin-top:16px;border:1px solid #cbd5e1;border-radius:12px;padding:14px" data-rel-card><h3>Kurum ilişki kartı · '+esc(rows[0].full_name)+'</h3><p class="muted">Bu kart görülebilen kayıtlara dayanır; kimlik doğrulaması değildir.</p>'+
   '<ul style="padding-inline-start:20px">'+rows.map((r,i)=>'<li style="margin:8px 0;overflow-wrap:anywhere">'+esc([sourceLabel[r.source],r.school,labelStatus(r),dateTR(r.record_date)].filter(Boolean).join(" · "))+(r.source==="appointment"?'<button type="button" class="btn small" data-rel-appointment="'+i+'">Randevuyu aç</button>':"")+'</li>').join("")+'</ul>'+
   '<p class="muted small">Yapay zekâya ad, telefon, kurum adı veya not gönderilmez; yalnızca kayıt türleri ve adetleri gider.</p>'+
   '<div class="actions"><button type="button" data-rel-ai class="btn primary" '+(aiLoading?"disabled":"")+'>'+(aiLoading?"Özet hazırlanıyor…":"Yapay zekâ ile özetle")+'</button><button type="button" class="btn" data-rel-print>Yazdır / PDF</button></div>'+
   (aiStatus?'<p role="status">'+esc(aiStatus)+'</p>':'')+(ai?'<h4>Yapay zekâ özeti</h4><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(ai)+'</p>':'')+'</article>';
  return x;
 }
 function bind(){
  ready();
  const root=document.getElementById("relationshipPanel");if(!root)return;
  const form=root.querySelector("[data-rel-form]");
  const input=form.elements.query, submit=form.querySelector('[type="submit"]'), out=root.querySelector("[data-rel-results]");
  const current=()=>state.view==="appointments"&&state.appointmentsModule?.tab==="relation"&&account===state.user?.id;
  const draw=()=>{if(!root.isConnected)return;input.value=query;submit.disabled=loading;out.innerHTML=results()};
  const repaint=()=>{if(current())document.getElementById("relationshipPanel")?._relRedraw?.()};
  root._relRedraw=draw;draw();
  function clearResults(){status=ai=aiStatus="";groups=[];selected=-1;loading=aiLoading=excess=false;rev++;aiRev++}
  input.addEventListener("input",()=>{query=input.value;clearResults();draw()});
  root.querySelector("[data-rel-clear]").onclick=()=>{query="";clearResults();draw();input.focus()};
  form.onsubmit=async ev=>{
   ev.preventDefault();query=input.value.trim();clearResults();
   if(query.length<3||( /^[+()0-9 .-]+$/.test(query)&&query.replace(/[^0-9]/g,"").length<8)){
    status="En az 3 harf veya tam telefon numarası girin.";draw();return;
   }
   const run=++rev,owner=account;
   loading=true;status="Kayıtlar aranıyor…";draw();
   try{
    await requireActiveSession();
    const r=await sb.rpc("ortak_person_relationship_lookup",{p_workspace:WS,p_query:query});
    if(run!==rev||owner!==state.user?.id||!current())return;
    if(r.error)throw r.error;
    const rows=Array.isArray(r.data)?r.data:[];excess=rows.length>60;
    groups=groupRelationshipMatches(rows.slice(0,60));
    status=groups.length?groups.length+" eşleşme bulundu. İlişki kartı için bir kayıt seçin.":"Erişebildiğiniz kayıtlarda eşleşme bulunamadı.";
    if(groups.length===1)selected=0;
   }catch{if(run===rev&&owner===state.user?.id&&current())status="Arama yapılamadı. Bağlantınızı ve oturumunuzu kontrol edin."}
   finally{if(run===rev&&owner===state.user?.id){loading=false;repaint()}}
  };
  out.onclick=async ev=>{
   const select=ev.target.closest("[data-rel-select]");
   if(select){selected=Number(select.dataset.relSelect);ai=aiStatus="";aiLoading=false;aiRev++;draw();out.querySelector("[data-rel-card]")?.scrollIntoView({block:"nearest"});return}
   const chosen=groups[selected];if(!chosen)return;
   const appointment=ev.target.closest("[data-rel-appointment]");
   if(appointment){const r=chosen[Number(appointment.dataset.relAppointment)];if(r?.source==="appointment")await onOpenAppointment(r.record_id);return}
   if(ev.target.closest("[data-rel-print]")){
    const w=window.open("","_blank","popup");
    if(!w){aiStatus="Yazdırma penceresi engellendi.";draw();return}
    w.opener=null;
    const d=w.document;d.title="Kurum ilişki kartı";d.body.style.cssText="font:16px system-ui;margin:32px;color:#17365c";
    const add=(tag,value,parent=d.body)=>{const el=d.createElement(tag);el.textContent=value;parent.append(el);return el};
    add("h1","Kurum ilişki kartı");add("h2",chosen[0].full_name);
    add("p","Kurum içi kullanım · "+new Date().toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul"}));
    add("p","Görülebilen kayıtlara dayanır; kimlik doğrulaması değildir.");
    const ul=d.createElement("ul");d.body.append(ul);
    for(const r of chosen)add("li",[sourceLabel[r.source],r.school,labelStatus(r),dateTR(r.record_date)].filter(Boolean).join(" · "),ul);
    if(ai){add("h3","Yapay zekâ özeti");add("p",ai)}
    w.focus();w.print();return;
   }
   if(!ev.target.closest("[data-rel-ai]")||aiLoading)return;
   const round=++aiRev,owner=account,facts=relationshipFacts(chosen);
   ai="";aiStatus="";aiLoading=true;draw();
   try{
    await requireActiveSession();
    const a=await sb.functions.invoke("ortak-person-relationship-ai",{body:{workspace:WS,confirmed:true,facts}});
    if(round!==aiRev||owner!==state.user?.id||!current())return;
    if(a.error||typeof a.data?.summary!=="string")throw Error();
    ai=a.data.summary.trim();if(!ai)throw Error();
   }catch{if(round===aiRev&&owner===state.user?.id&&current())aiStatus="Yapay zekâ özeti alınamadı. Kaynak kartını yazdırabilirsiniz."}
   finally{if(round===aiRev&&owner===state.user?.id){aiLoading=false;repaint()}}
  };
 }
 return {panel,bind,reset};
}
