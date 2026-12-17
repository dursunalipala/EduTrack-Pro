/* Ortak Takip: RLS-bound lookup. No contact data leaves the browser for the optional AI summary. */
const sourceLabel={appointment:"Randevu",student:"Öğrenci kaydı",guardian:"Veli bağlantısı",candidate:"İK başvurusu",staff:"Personel kaydı",external_list:"Dış liste eşleşmesi"};
const aiField={appointment:"appointments",student:"students",guardian:"guardians",candidate:"candidates",staff:"staff"};
const statusLabel={
 appointment:{beklemede:"Beklemede",randevu:"Randevu",ilk_randevu:"İlk randevu",cevap_yok:"Cevap yok",dusunecek:"Düşünecek",erteleme:"Ertelendi",baska_okula_kayit:"Başka okula kayıt",kayit:"Kayıt",on_kayit:"Ön kayıt",olumsuz:"Olumsuz",ulasılamadi:"Ulaşılamadı",ulasilamadi:"Ulaşılamadı",takip:"Takip",iptal:"İptal"},
 student:{active:"Aktif kayıt",draft:"Ön kayıt / taslak",passive:"Pasif",withdrawn:"Ayrıldı",graduated:"Mezun",archived:"Arşiv"},
 guardian:{active:"Aktif öğrenciyle bağlantı",draft:"Ön kayıt / taslak bağlantısı",passive:"Pasif kayıt bağlantısı",withdrawn:"Geçmiş bağlantı",graduated:"Mezun kaydı bağlantısı",archived:"Arşiv bağlantısı"},
 candidate:{new:"Yeni başvuru",call:"Arama",interview:"Görüşme",offer:"Teklif",hired:"İşe alındı",rejected:"Olumsuz",waiting:"Bekliyor"},
 external_list:{listed:"Listedeki eşleşme, kayıt durumu doğrulanmadı",listed_family:"Bu satırda anne, baba veya veli bilgisi var",listed_current:"Geçerli eğitim yılı listesi",listed_current_family:"Geçerli eğitim yılı listesi, aile bilgisi var",historical:"Geçmiş liste, güncel kayıt doğrulanmadı",directory:"Telefon rehberinde kayıtlı; kurum ilişkisi doğrulanmadı",father:"Kaynakta baba adı",mother:"Kaynakta anne adı",guardian:"Kaynakta veli adı",payer:"Kaynakta ödeme sorumlusu"},
 staff:{active:"Aktif görev",historical:"Geçmiş / planlanan görev"}
};
const statusCode=r=>String(r.record_status||"").replace(/^address:/,"");
const addressMatch=r=>String(r.record_status||"").startsWith("address:");
const labelStatus=r=>statusLabel[r.source]?.[statusCode(r)]||"";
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
  if(!Object.hasOwn(aiField,r.source))continue;
  const k=[r.source,r.record_id,r.school].join(":");
  if(!keys.has(k)){keys.add(k);facts[aiField[r.source]]++}
 }
 return facts;
}
const familyRole={father:"Baba",mother:"Anne",guardian:"Veli",payer:"Ödeme sorumlusu"};
const openLabel={appointment:"Randevuyu aç",student:"Öğrenci kaydını aç",guardian:"Veli kaydını aç",candidate:"İK başvurusunu aç",staff:"Personel kaydını aç"};
export function contactNumber(value){
 const raw=String(value??"").trim();
 if(!/^\+?[0-9 ().-]+$/.test(raw))return "";
 const d=raw.replace(/[^0-9]/g,"");
 if(/^[2-58]\d{9}$/.test(d)&&!raw.startsWith("+"))return "90"+d;
 if(/^0[2-58]\d{9}$/.test(d)&&!raw.startsWith("+"))return "90"+d.slice(1);
 if(/^90[2-58]\d{9}$/.test(d))return d;
 if(/^00[1-9]\d{7,14}$/.test(d)&&!raw.startsWith("+"))return d.slice(2);
 if(raw.startsWith("+")&&/^[1-9]\d{7,14}$/.test(d))return d;
 return "";
}
export function contactEmail(value){
 const raw=String(value??"").trim();
 if(raw.length>254||!/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(raw))return "";
 const [local,domain]=raw.split("@");
 return "mailto:"+encodeURIComponent(local)+"@"+domain;
}
export function createPersonRelationship({sb,WS,state,esc,requireActiveSession,onOpenAppointment,onOpenSource,onPrepareFollowup,onStartAppointment,embedded=false,isCurrent=()=>state.view==="appointments"&&state.appointmentsModule?.tab==="relation"}){
 const panelId=embedded?"appointmentRelationshipPanel":"relationshipPanel";
 let account=null,query="",groups=[],selected=-1,status="",ai="",aiStatus="",loading=false,aiLoading=false,rev=0,aiRev=0,excess=false,detailRev=0,details=[],detailState="",sourceFilter="all",pendingSearch=false,gradeFilter="",currentOnly=false,filtersOpen=false;
 function reset(){account=state.user?.id||null;query="";groups=[];selected=-1;status=ai=aiStatus="";loading=aiLoading=excess=false;sourceFilter="all";pendingSearch=false;gradeFilter="";currentOnly=false;filtersOpen=false;rev++;aiRev++;clearDetails()}
 function ready(){if(account!==state.user?.id)reset()}
 function narrowControls(){
  if(state.role!=="owner")return "";
  const options=Array.from({length:12},(_,i)=>i+1).map(n=>'<option value="'+n+'"'+(gradeFilter===String(n)?' selected':'')+'>'+n+'. sınıf</option>').join("");
  const badge=[currentOnly?"Güncel dönem":"",gradeFilter?gradeFilter+". sınıf":""].filter(Boolean).join(" · ");
  return '<details data-rel-narrow '+(filtersOpen||badge?'open':'')+' style="width:100%;border:1px solid #cbd5e1;border-radius:9px;padding:8px 12px"><summary style="cursor:pointer;font-weight:700">Daralt'+(badge?' · '+esc(badge):'')+'</summary><div class="actions" style="margin-top:8px;align-items:end"><label>Sınıf <select name="rel_grade"><option value="">Tümü</option>'+options+'</select></label><label style="display:inline-flex;align-items:center;gap:6px;min-height:40px"><input type="checkbox" name="rel_current" '+(currentOnly?'checked':'')+'>Yalnız güncel dönem</label><button class="btn" type="submit">Uygula</button></div></details>';
 }
 function panel(){
  ready();
  if(embedded)return '<div id="'+panelId+'"><div data-rel-results></div></div>';
  return '<section class="panel" id="'+panelId+'"><h3>Kişi ve kurum ilişkisi</h3><p class="muted">Ad, soyad, telefon, e-posta veya mahalle adıyla arayın. Sadece adres için: adres: Battalgazi.</p>'+
   '<form data-rel-form style="display:flex;gap:8px;flex-wrap:wrap;align-items:end"><label style="flex:1 1 210px">Ad, soyad, telefon, e-posta veya adres<input name="query" type="search" maxlength="100" autocomplete="off" value="'+esc(query)+'" placeholder="Örn. Kaya, 05… veya adres: Battalgazi"></label><button type="submit" class="btn primary" '+(loading?"disabled":"")+'>Ara</button><button type="button" class="btn" data-rel-clear>Temizle</button>'+narrowControls()+'</form><div data-rel-results></div></section>';
 }
 function clearDetails(){detailRev++;details=[];detailState=""}
 const canViewDetails=r=>state.role==="owner"||(state.role==="manager"&&r.source==="appointment");
 function cardDetails(rows){
  if(!rows.some(canViewDetails))return "";
  if(detailState)return '<p class="muted" role="status">'+esc(detailState)+'</p>';
  const pairs=fields=>'<dl style="margin:8px 0;display:grid;gap:4px">'+fields.filter(([,v])=>v!==null&&v!==undefined&&String(v).trim()).map(([k,v])=>'<div><dt style="display:inline;font-weight:600">'+esc(k)+': </dt><dd style="display:inline;margin:0">'+esc(v)+'</dd></div>').join("")+'</dl>';
  const button=(href,label,external=false)=>'<a class="btn" style="white-space:nowrap;min-height:40px;display:inline-flex;align-items:center" href="'+esc(href)+'"'+(external?' target="_blank" rel="noopener noreferrer"':'')+'>'+label+'</a>';
  const phoneActions=([kind,value])=>{
   const n=contactNumber(value);
   return '<section style="margin:9px 0"><div><strong>'+esc(kind)+'</strong>: '+esc(value)+'</div>'+
    (n?'<div class="actions" style="margin-top:5px;gap:6px;flex-wrap:wrap">'+button("tel:+"+n,"Ara")+button("https://wa.me/"+n,"WhatsApp",true)+button("sms:+"+n,"SMS")+'</div>':'')+'</section>';
  };
  const mailActions=(label,email)=>{
   const href=contactEmail(email);
   return email?'<div style="margin:8px 0;overflow-wrap:anywhere"><strong>'+esc(label)+'</strong>: '+esc(email)+(href?'<div style="margin-top:5px">'+button(href,"E-posta yaz")+'</div>':'')+'</div>':'';
  };
  return details.filter(x=>x?.data&&canViewDetails(x.r)).map(({r,data,index})=>{
   const d=data.details||{};
   const phones=Object.entries(d.phones||{}).flatMap(([kind,ns])=>Array.isArray(ns)?ns.map(n=>[kind==="guardian"?"Veli telefonu":"Telefon",n]):[]);
   if(data.phone)phones.push(["Telefon",data.phone]);
   const links=(xs,format)=>Array.isArray(xs)?xs.map(x=>'<section style="padding:8px 0;border-bottom:1px solid #e2e8f0">'+pairs(format(x))+'</section>').join(""):"";
   const role=familyRole[statusCode(r)];
   const ownerSource=/^[A-Za-z0-9_-]{20,100}$/.test(data.file_id||"")?data.file_id:null;
   const fileHref=ownerSource?(data.list_code==="rehber"?"https://drive.google.com/file/d/"+ownerSource+"/view":"https://docs.google.com/spreadsheets/d/"+ownerSource+"/edit"):"";
   const goto=ownerSource?'<a class="btn" target="_blank" rel="noopener noreferrer" href="'+fileHref+'">Kaynak dosyayı aç ↗</a>':(openLabel[r.source]&&typeof onOpenSource==="function"?'<button type="button" class="btn" data-rel-source="'+index+'">'+openLabel[r.source]+'</button>':"");
   return '<section style="margin:12px 0;padding:12px;border:1px solid #cbd5e1;border-radius:10px"><h4 style="margin:0">'+esc((role?role+' · ':'' )+sourceLabel[r.source])+'</h4>'+
    phones.map(phoneActions).join("")+mailActions("E-posta",data.email)+pairs([["Eğitim durumu",data.education_status],["İl",data.province],["İlçe",data.district],["İlk temas",dateTR(data.contact_date)],["Sorumlu",data.staff_name],["Sınıf",data.grade],["Şube",data.branch],["Pozisyon",data.position],["Randevu",dateTR(data.appointment_date)],["Saat",data.appointment_time?.slice(0,5)]])+
    links(data.registrations,x=>[["Kurum",x.school],["Eğitim yılı",x.school_year],["Sınıf",x.grade],["Şube",x.section],["Grup",x.group_name],["Okul no",x.student_number],["Durum",labelStatus({source:"student",record_status:x.status})],["Kayıt tarihi",dateTR(x.registration_date)]])+
    links(data.links,x=>[["Bağlantılı öğrenci",x.student],["Yakınlık",x.relationship]])+
    links(data.positions,x=>[["Kurum",x.school],["Görev",x.position_title],["Başlangıç",dateTR(x.start_date)],["Bitiş",dateTR(x.end_date)]])+
    (Array.isArray(d.observations)?d.observations.map(x=>'<section style="padding:8px 0;border-bottom:1px solid #e2e8f0">'+pairs([["Kaynak sekme",x.tab],["Bağlantılı öğrenci",x.student],["Kaynakta ilişki",familyRole[x.relation]],["Sınıf",x.grade],["Şube",x.section],["Okul no",x.school_no],["Eğitim",x.course],["Kayıt tarihi",x.date],["Kayıt türü",x.type]])+mailActions("E-posta",x.email)+mailActions("Veli e-postası",x.guardian_email)+
      (Array.isArray(x.emails)?x.emails.map(v=>mailActions("E-posta",v)).join(""):"")+
      pairs([["Kaynakta yazan adres",x.address],["Veli adresi",x.guardian_address],...(Array.isArray(x.addresses)?x.addresses.map(v=>["Adres",v]):[]),...(Array.isArray(x.family)?x.family.map(v=>[familyRole[v.role]||"Bağlantı",v.name]):[])])+
      (ownerSource&&/^\d{1,10}$/.test(String(x.gid??""))?'<a class="btn" target="_blank" rel="noopener noreferrer" href="https://docs.google.com/spreadsheets/d/'+ownerSource+'/edit#gid='+String(x.gid)+'">Kaynak sekmeyi aç ↗</a>':'')+'</section>').join(""):"")+
    (goto?'<div class="actions" style="margin-top:10px">'+goto+'</div>':"")+'</section>';
  }).join("");
 }
 async function loadDetails(repaint){
  clearDetails();
  const chosen=groups[selected]?.filter(canViewDetails);
  if(!chosen?.length)return;
  const n=detailRev,uid=account;
  const unique=chosen.filter((r,i,a)=>i===a.findIndex(x=>x.source===r.source&&x.record_id===r.record_id)).slice(0,8);
  detailState="Kayıt ayrıntıları yükleniyor…";repaint();
  try{
   await requireActiveSession();
   if(n!==detailRev||uid!==state.user?.id||!isCurrent())return;
   const all=await Promise.all(unique.map(async (r,index)=>{const res=await sb.rpc("ortak_person_relationship_card",{p_workspace:WS,p_source:r.source,p_record:r.record_id});return {r,index,data:res.error?null:res.data,failed:!!res.error}}));
   if(n!==detailRev||uid!==state.user?.id||!isCurrent())return;
   details=all;detailState=all.some(x=>x.data)?"":all.some(x=>x.failed)?"Kayıt ayrıntıları yüklenemedi. Kartı yeniden açıp deneyin.":"";
   repaint();
  }catch{if(n===detailRev&&uid===state.user?.id&&isCurrent()){detailState="Kayıt ayrıntıları yüklenemedi.";repaint()}}
 }
 const sourceBuckets=rows=>[...new Set(rows.map(r=>r.source==="external_list"?(r.school||"Dış listeler"):"Ortak Takip"))];
 const hasFamily=rows=>rows.some(r=>statusCode(r)==="listed_family"||statusCode(r)==="listed_current_family");
 const isCurrentList=rows=>rows.some(r=>statusCode(r)==="listed_current"||statusCode(r)==="listed_current_family");
 function cardMarkup(rows){
  const external=rows.every(r=>r.source==="external_list");
  let x='<article id="'+panelId+'-card" style="margin-top:16px;border:1px solid #cbd5e1;border-radius:12px;padding:14px" data-rel-card><h3>Kurum ilişki kartı · '+esc(rows[0].full_name)+'</h3><p class="muted">Bu kart görülebilen kayıtlara dayanır; kimlik doğrulaması değildir.</p>'+
   (rows.length>1&&rows.every(r=>r.match_key.startsWith("verified_external:"))?'<p class="muted small">Ad-soyad ve telefon aynı olduğu için bu kayıtlar birlikte gösteriliyor. Kaynak satırları ayrı tutulur.</p>':"")+
   '<ul style="padding-inline-start:20px">'+rows.map((r,i)=>'<li style="margin:8px 0;overflow-wrap:anywhere">'+esc([sourceLabel[r.source],r.school,labelStatus(r),dateTR(r.record_date)].filter(Boolean).join(" · "))+(r.source==="appointment"&&state.role!=="owner"&&typeof onOpenAppointment==="function"?'<button type="button" class="btn small" data-rel-appointment="'+i+'">Randevuyu aç</button>':"")+'</li>').join("")+'</ul>'+cardDetails(rows)+
   (external?'<p class="muted small">Bu özel liste yapay zekâ özetine dahil edilmez.</p>':'<p class="muted small">Yapay zekâya ad, telefon, kurum adı veya not gönderilmez; yalnızca kayıt türleri ve adetleri gider.</p>')+
   '<div class="actions">'+(external?'':'<button type="button" data-rel-ai class="btn primary" '+(aiLoading?"disabled":"")+'>'+(aiLoading?"Özet hazırlanıyor…":"Yapay zekâ ile özetle")+'</button>')+'<button type="button" class="btn" data-rel-print>Yazdır / PDF</button></div>'+
   (!embedded&&state.role==="owner"&&typeof onStartAppointment==="function"?'<div class="actions" style="margin-top:10px"><button type="button" class="btn primary" data-rel-new-draft '+(detailState==="Kayıt ayrıntıları yükleniyor…"?'disabled':"")+'>Bu kişiyle randevu oluştur</button></div>':"")+
   (state.role==="owner"&&typeof onPrepareFollowup==="function"?'<div class="actions" style="margin-top:10px"><button type="button" class="btn" data-rel-followup>Takip görevi hazırla</button></div>':"")+
   (aiStatus?'<p role="status">'+esc(aiStatus)+'</p>':'')+(ai?'<h4>Yapay zekâ özeti</h4><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(ai)+'</p>':'')+'</article>';
  return x;
 }
 function results(){
  if(!status&&!groups.length)return "";
  let x='<p role="status">'+esc(status)+'</p>';
  if(excess)x+='<p class="muted">İlk 60 kayıt gösteriliyor. Adresin bir bölümünü daha ekleyerek ya da tam ad veya telefon yazarak aramayı daraltın.</p>';
  if(!embedded&&(gradeFilter||currentOnly))x+='<p class="muted small">Daraltıldı: '+esc([gradeFilter?gradeFilter+". sınıf":"",currentOnly?"Güncel dönem":""].filter(Boolean).join(" · "))+'</p>';
  if(!groups.length)return x;
  if(groups.length>1)x+='<p class="muted small">Eşleşmeye dokununca kartı hemen altında açılır.</p>';
  const buckets=new Map();
  for(const rows of groups)for(const k of sourceBuckets(rows))buckets.set(k,(buckets.get(k)||0)+1);
  const addressCount=groups.filter(rows=>rows.some(addressMatch)).length;
  const items=groups.map((rows,i)=>({rows,i})).filter(x=>sourceFilter==="all"||(sourceFilter==="@address"?x.rows.some(addressMatch):sourceBuckets(x.rows).includes(sourceFilter)));
  if(!embedded&&(buckets.size>1||addressCount)){
   const filters=[["all",groups.length],...(addressCount?[["@address",addressCount]]:[]),...[...buckets].sort((a,b)=>a[0]==="Genel İcmal"?-1:b[0]==="Genel İcmal"?1:a[0].localeCompare(b[0],"tr"))];
   x+='<div class="actions" role="group" aria-label="Kaynağa göre süz" style="margin:8px 0 12px">'+filters.map(([k,n])=>
     '<button type="button" class="btn '+(sourceFilter===k?'primary':'')+'" data-rel-source-filter="'+esc(k)+'" aria-pressed="'+(sourceFilter===k)+'" style="white-space:normal">'+esc((k==="all"?"Tüm kaynaklar":k==="@address"?"Adres eşleşmeleri":k)+" · "+n)+'</button>').join("")+'</div>';
  }
  x+='<div style="display:grid;gap:8px">'+items.map(({rows,i})=>{
   const r=rows[0],types=[...new Set(rows.map(y=>familyRole[statusCode(y)]||sourceLabel[y.source]))],schools=[...new Set(rows.map(y=>y.school).filter(Boolean))];
   const hint=state.role==="owner"?"":r.phone_hint?" · Telefon sonu "+r.phone_hint:"";
   const specific=[...new Set(rows.filter(y=>!addressMatch(y)&&familyRole[statusCode(y)]).map(y=>familyRole[statusCode(y)]+(statusCode(y)==="payer"?" alanı":" adı")+" eşleşti"))];
   const labels=[rows.some(addressMatch)?"Adres alanında eşleşti":"",specific.join(" · "),types.join(" · ")+hint,schools.join(", "),isCurrentList(rows)?"Güncel dönem listesi":"",hasFamily(rows)?"Aile bilgisi var":"",rows.length>1?rows.length+" kayıt":""].filter(Boolean);
   const open=selected===i;
   return '<div data-rel-row="'+i+'" style="min-width:0"><button type="button" class="btn" style="display:block;width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere" data-rel-select="'+i+'" aria-expanded="'+open+'" aria-pressed="'+open+'"'+(open?' aria-controls="'+panelId+'-card"':'')+'><strong>'+esc(r.full_name)+'</strong><br><span class="small">'+esc(labels.join(" · "))+'</span></button>'+(open?cardMarkup(rows):'')+'</div>';
  }).join("")+'</div>';
  return x;
 }
 function bind(){
  ready();
  const root=document.getElementById(panelId);if(!root)return;
  const form=root.querySelector("[data-rel-form]");
  const input=form?.elements.query, submit=form?.querySelector('[type="submit"]'), out=root.querySelector("[data-rel-results]");
  const current=()=>isCurrent()&&account===state.user?.id;
  const draw=()=>{if(!root.isConnected)return;if(input&&input.value!==query)input.value=query;if(submit)submit.disabled=loading;out.innerHTML=results()};
  const repaint=()=>{if(current())document.getElementById(panelId)?._relRedraw?.()};
  root._relRedraw=draw;draw();
  if(selected>=0&&!detailState&&!details.length)void loadDetails(repaint);
  function clearResults(){status=ai=aiStatus="";groups=[];selected=-1;loading=aiLoading=excess=false;sourceFilter="all";rev++;aiRev++;clearDetails()}
  if(form){
  input.addEventListener("input",()=>{query=input.value;clearResults();draw()});
  const narrow=root.querySelector("[data-rel-narrow]");
  if(narrow)narrow.ontoggle=()=>{filtersOpen=narrow.open};
  root.querySelector("[data-rel-clear]").onclick=()=>{
   query="";gradeFilter="";currentOnly=false;filtersOpen=false;
   if(narrow)narrow.open=false;
   if(form.elements.rel_grade)form.elements.rel_grade.value="";
   if(form.elements.rel_current)form.elements.rel_current.checked=false;
   clearResults();draw();input.focus()
  };
  form.onsubmit=async ev=>{
   ev.preventDefault();query=input.value.trim();clearResults();
   const nextGrade=state.role==="owner"?form.elements.rel_grade?.value||"":"";
   gradeFilter=/^(?:[1-9]|1[0-2])$/.test(nextGrade)?nextGrade:"";
   currentOnly=state.role==="owner"&&!!form.elements.rel_current?.checked;
   const narrowed=Boolean(gradeFilter||currentOnly);
   const summary=narrow?.querySelector("summary");
   if(summary)summary.textContent="Daralt"+(narrowed?" · "+[currentOnly?"Güncel dönem":"",gradeFilter?gradeFilter+". sınıf":""].filter(Boolean).join(" · "):"");
   if(query.length<2||( /^[+()0-9 .-]+$/.test(query)&&query.replace(/[^0-9]/g,"").length<8)){
    status="En az 2 harf, tam telefon, e-posta veya adres girin.";draw();return;
   }
   const run=++rev,owner=account;
   loading=true;status="Kayıtlar aranıyor…";draw();
   try{
    await requireActiveSession();
    const searchMethod=narrowed?"ortak_person_relationship_lookup_narrowed":state.role==="manager"&&!embedded?"ortak_person_relationship_lookup_manager_icmal":"ortak_person_relationship_lookup";
    const r=await sb.rpc(searchMethod,narrowed?{p_workspace:WS,p_query:query,p_grade:gradeFilter?Number(gradeFilter):null,p_current:currentOnly}:{p_workspace:WS,p_query:query});
    if(run!==rev||owner!==state.user?.id||!current())return;
    if(r.error)throw r.error;
    const rows=Array.isArray(r.data)?r.data:[];excess=rows.length>60;
    groups=groupRelationshipMatches(rows.slice(0,60));
    status=groups.length?groups.length+" eşleşme bulundu. İlişki kartı için bir kayıt seçin.":narrowed?"Seçilen dönem veya sınıfta eşleşme bulunamadı. Daha geniş sonuçlar için filtreyi kaldırın.":"Erişebildiğiniz kayıtlarda eşleşme bulunamadı.";
    if(groups.length===1){selected=0;void loadDetails(repaint)}
   }catch{if(run===rev&&owner===state.user?.id&&current())status="Arama yapılamadı. Bağlantınızı ve oturumunuzu kontrol edin."}
   finally{if(run===rev&&owner===state.user?.id){loading=false;repaint()}}
  };
  if(pendingSearch){
   pendingSearch=false;
   const term=query;
   queueMicrotask(()=>{if(root.isConnected&&current()&&input.value===term&&term)void form.onsubmit({preventDefault(){}})});
  }
  }
  out.onclick=async ev=>{
   const filter=ev.target.closest("[data-rel-source-filter]");
   if(filter){
    const key=filter.dataset.relSourceFilter;
    if(key!=="all"&&!groups.some(rows=>key==="@address"?rows.some(addressMatch):sourceBuckets(rows).includes(key)))return;
    sourceFilter=key;selected=-1;ai=aiStatus="";aiLoading=false;aiRev++;clearDetails();draw();return;
   }
   const select=ev.target.closest("[data-rel-select]");
   if(select){
    const next=Number(select.dataset.relSelect);if(!groups[next])return;
    selected=selected===next?-1:next;
    ai=aiStatus="";aiLoading=false;aiRev++;clearDetails();draw();
    if(selected>=0){void loadDetails(repaint);out.querySelector("[data-rel-card]")?.scrollIntoView({block:"nearest"});}
    return;
   }
   const chosen=groups[selected];if(!chosen)return;
   if(ev.target.closest("[data-rel-new-draft]")&&!embedded&&state.role==="owner"&&typeof onStartAppointment==="function"){
    const name=String(chosen[0]?.full_name||"").trim();
    if(name.length<2)return;
    const usable=[];
    for(const {data} of details){
     if(data?.phone)usable.push(data.phone);
     const declared=data?.details?.phones?.phone;
     if(Array.isArray(declared))usable.push(...declared);
    }
    const unique=[...new Set(usable.map(contactNumber).filter(Boolean))];
    onStartAppointment({name,phone:unique.length===1?"+"+unique[0]:""});
    return;
   }
   if(ev.target.closest("[data-rel-followup]")&&state.role==="owner"){onPrepareFollowup?.();return}
   const sourceBtn=ev.target.closest("[data-rel-source]");
   if(sourceBtn){const x=details.find(y=>y.index===Number(sourceBtn.dataset.relSource));if(x?.data)await onOpenSource?.(x.r,x.data);return}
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
   if(!ev.target.closest("[data-rel-ai]")||aiLoading||chosen.every(r=>r.source==="external_list"))return;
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
 function presentRows(rows){
  reset();const data=Array.isArray(rows)?rows:[];
  excess=data.length>60;groups=groupRelationshipMatches(data.slice(0,60));
  status=groups.length?groups.length+" eşleşme bulundu.":"Erişebildiğiniz kayıtlarda eşleşme bulunamadı.";
  if(groups.length===1)selected=0;
 }
 function startSearch(term){
  reset();query=String(term??"").trim().slice(0,100);pendingSearch=Boolean(query);
 }
 return {panel,bind,reset,presentRows,startSearch};
}

export function completedAppointmentPhone(value){
 const raw=String(value??"").trim();
 if(!raw||!/^\+?[0-9 ().-]+$/.test(raw))return "";
 let n=raw.replace(/[^0-9]/g,"");
 if(raw.startsWith("+")){if(!/^90[2-58]\d{9}$/.test(n))return "";n=n.slice(2)}
 else if(n.startsWith("0090")){if(n.length!==14)return "";n=n.slice(4)}
 else if(n.startsWith("90")&&n.length===12)n=n.slice(2);
 else if(n.startsWith("0")&&n.length===11)n=n.slice(1);
 return /^[2-58]\d{9}$/.test(n)?n:"";
}
export function bindAppointmentRelationshipCheck({form,sb,WS,state,requireActiveSession,relation,delay=500,isCurrent}){
 const input=form.elements.namedItem("phone"),message=form.querySelector("[data-appt-relationship-state]");
 const open=form.querySelector("[data-appt-relationship-open]"),body=form.querySelector("[data-appt-relationship-body]");
 if(!input||!message||!open||!body||form.dataset.relationshipBound)return;
 form.dataset.relationshipBound="1";
 let timer=null,revision=0,number="",matches=[];
 const owner=state.user?.id;
 const valid=(version,key)=>form.isConnected&&isCurrent()&&owner===state.user?.id&&version===revision&&completedAppointmentPhone(input.value)===key;
 const set=(text,match=false)=>{message.textContent=text;open.hidden=!match;open.setAttribute("aria-expanded","false");body.hidden=true;body.replaceChildren()};
 function schedule(){
  const next=completedAppointmentPhone(input.value);
  if(number===next)return;
  clearTimeout(timer);number=next;const version=++revision;matches=[];relation.reset();
  if(!next){set("Telefon tamamlanınca mevcut kayıtlar otomatik kontrol edilir.");return}
  set("Mevcut kayıtlar kontrol ediliyor…");
  timer=setTimeout(async()=>{
   if(!valid(version,next))return;
   try{
    await requireActiveSession();if(!valid(version,next))return;
    const response=await sb.rpc("ortak_person_relationship_lookup",{p_workspace:WS,p_query:next});
    if(!valid(version,next))return;
    if(response.error)throw response.error;
    matches=Array.isArray(response.data)?response.data:[];
    const count=groupRelationshipMatches(matches.slice(0,60)).length;
    if(count){set(count===1?"Bu telefonla ilişkili bir kayıt bulundu.":"Bu telefonla birden fazla eşleşme bulundu. Doğru kişiyi kartta seçin.",true)}
    else set("Erişebildiğiniz kayıtlarda bu telefonla eşleşme bulunamadı.");
   }catch{if(valid(version,next))set("Kayıt kontrolü yapılamadı. Randevuyu kaydetmeye devam edebilirsiniz.")}
  },delay);
 }
 input.addEventListener("input",schedule);
 input.addEventListener("blur",schedule);
 open.onclick=()=>{
  if(!matches.length||!valid(revision,number))return;
  if(!body.hidden){body.hidden=true;open.setAttribute("aria-expanded","false");return}
  relation.presentRows(matches);
  body.innerHTML=relation.panel();body.hidden=false;open.setAttribute("aria-expanded","true");relation.bind();
 };
 schedule();
}
