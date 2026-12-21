export function meetingMinutesPdfSpec(c,verifyUrl,dt){
 const text=x=>String(x??"");
 const paras=text(c.text).replace(/\r\n?/g,"\n").split(/\n\s*\n/).map(text=>({text,margin:[0,0,0,9]}));
 const rows=c.signatures.map(a=>[{text:text(a.name),bold:true},dt(a.approvedAt),{text:text(a.id),fontSize:8,color:"#304b63"}]);
 return {
  pageSize:"A4",pageMargins:[42,40,42,43],
  info:{title:"Toplantı Tutanağı",author:text(c.issuer),subject:"Ortak Takip · Uygulama içi onay belgesi"},
  defaultStyle:{font:"Roboto",fontSize:10.5,lineHeight:1.3,color:"#18334a"},
  styles:{section:{fontSize:13,bold:true,color:"#123f56",margin:[0,14,0,6]},muted:{fontSize:8.5,color:"#39566d"}},
  footer:(page,total)=>({columns:[{text:"Ortak Takip · Belgeyi doğrula",style:"muted",link:verifyUrl,decoration:"underline"},{text:page+" / "+total,alignment:"right",style:"muted"}],margin:[42,11]}),
  content:[
   {text:text(c.issuer),fontSize:13,bold:true,color:"#155776",margin:[0,0,0,8]},
   {text:"Toplantı Tutanağı",fontSize:25,bold:true,margin:[0,0,0,3]},
   {text:text(c.title),fontSize:15,bold:true,margin:[0,0,0,11]},
   {table:{widths:[118,"*"],body:[
    [{text:"Belge kimliği",bold:true},text(c.id)],
    [{text:"Sürüm",bold:true},text(c.version)],
    [{text:"Toplantı",bold:true},dt(c.meetingAt)],
    [{text:"Kesinleştiren",bold:true},text(c.finalName)+" · "+dt(c.finalAt)]
   ]},layout:"lightHorizontalLines"},
   {text:"Onaylanan tutanak",style:"section"},...paras,
   {text:"Katılımcı onay kayıtları",style:"section"},
   {table:{headerRows:1,widths:["*",126,173],body:[
    ["Katılımcı","Onay tarihi","Onay kimliği"].map(text=>({text,bold:true,fillColor:"#e6f0f5"})),...rows
   ]},layout:"lightHorizontalLines"},
   {text:"Onaylar Ortak Takip hesapları üzerinden kaydedilmiştir. Bu belge güvenli elektronik imza veya ıslak imza yerine geçmez.",style:"muted",margin:[0,13,0,6]},
  ]
 };
}
export function createMeetingModule({sb,WS,state,esc,toast,onAskAI,loadPdfMake}){
 const types={board:"Yönetim Kurulu",partners:"Ortaklar",school_management:"Okul Yönetimi",teachers:"Öğretmenler Kurulu",department:"Zümre / Kurul",mem:"MEM Müdürler Toplantısı",other:"Diğer"};
 let rows=[],selected=null,focusRow=null,focusCertificate=null,focusSection=null,detailPane=null,focusInvite=false,jumpToDetail=false,archiveEnabled=false,showArchive=false,archivedRows=[],loading=false,problem="",aiOpen=false;
 const statusNames={requested:"Talep Edildi",scheduled:"Planlandı",in_progress:"Devam Ediyor",minutes_pending:"Tutanak Bekleniyor",completed:"Tamamlandı",cancelled:"İptal Edildi"};
 const agendaNames={proposed:"Öneri",accepted:"Gündeme alındı",approved:"Onaylandı",rejected:"Kabul edilmedi",discussed:"Görüşüldü",deferred:"Ertelendi",done:"Tamamlandı",pending:"Bekliyor",completed:"Tamamlandı"};
 const archiveCall=(p_action,p_meeting=null)=>sb.rpc("meeting_archive_v1",{p_action,p_meeting});
 const decisionNames={draft:"Taslak",approved:"Onaylandı",in_progress:"Devam Ediyor",awaiting_review:"Kontrol Bekliyor",completed:"Tamamlandı",cancelled:"İptal Edildi"};
 const canManage=()=>["owner","manager"].includes(state.role);
 const invitePath=id=>"/?view=toplanti-davet&meeting="+encodeURIComponent(id);
 const shareDrafts=new Map();
 const shareModes={
  invite:["Toplantı daveti","Sizi toplantıya davet ediyoruz. Katılım durumunuzu bağlantıdan bildirebilir misiniz?"],
  rsvp_reminder:["Katılım hatırlatması","Davet yanıtınız henüz ulaşmadı. Katılıp katılamayacağınızı bağlantıdan bildirebilir misiniz?"],
  agenda:["Gündem paylaşımı","Toplantı gündemi Ortak Takip’te. Görüşülecek maddeleri bağlantıdan inceleyebilirsiniz."],
  schedule:["Güncel tarih / yer bilgisi","Toplantının güncel tarih ve yer bilgisi aşağıda. Lütfen takviminizi kontrol edin."],
  cancel:["Toplantı iptali","Bu toplantı iptal edilmiştir."],
  decision_review:["Karar taslağı onay hatırlatması","Görüşe açık karar taslağını inceleyip onayınızı, düzenleme önerinizi veya itirazınızı iletebilirsiniz."],
  minutes_review:["Tutanak onay hatırlatması","Oylamaya açık tutanak sürümünü inceleyip yanıtınızı Ortak Takip’ten verebilir misiniz?"],
  revision:["Düzenleme / itiraz takibi","Düzenleme ve itiraz takibi için toplantı kaydını inceleyebilirsiniz."],
  final:["Onaylı tutanağı paylaş","Nihai onaylı toplantı tutanağını yetkili Ortak Takip hesabınızla açabilirsiniz."],
  follow_up:["Karar ve iş takibi","Toplantı kararlarını ve varsa kayıtlı hedef tarihleri bağlantıdan kontrol edebilirsiniz."],
  custom:["Özel mesaj",""]
 };
 const sectionTargets={agenda:"meetingAgenda",decisions:"meetingDecisions",minutes:"meetingMinutes"};
 const panes={meetingAgenda:"Gündem",meetingDecisions:"Kararlar",meetingCollaboration:"Davet / Yoklama",meetingMinutes:"Tutanak / PDF",meetingShare:"Paylaşım",meetingManagement:"İşlemler"};
 function selectPane(host,target){
  const wrap=[...host.querySelectorAll("[data-meeting-pane]")];
  if(!wrap.some(p=>p.dataset.meetingPane===target))return;
  detailPane=target;
  for(const p of wrap)p.hidden=p.dataset.meetingPane!==target;
  for(const b of host.querySelectorAll("[data-meeting-jump]")){
   const active=b.dataset.meetingJump===target;
   b.classList.toggle("primary",active);b.setAttribute("aria-pressed",String(active));
  }
 }
 function sharePath(id,route,cert){
  if(route==="rsvp")return invitePath(id);
  if(route==="certificate"&&validMeetingId(cert))return "/?view=tutanak&meeting="+encodeURIComponent(id)+"&belge="+encodeURIComponent(cert);
  return "/?view=toplanti-paylasim&meeting="+encodeURIComponent(id)+(sectionTargets[route]?"&bolum="+encodeURIComponent(route):"");
 }
 const validMeetingId=id=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id||"");
 const e=x=>esc(String(x??""));
 const fmt=x=>x?new Date(x).toLocaleString("tr-TR",{dateStyle:"medium",timeStyle:"short"}):"Tarih belirlenmedi";
 const canCreate=()=>["owner","manager","member"].includes(state.role);
 const settle=async(run,millis,fallback)=>{
  let timer;
  try{return await Promise.race([Promise.resolve().then(run),new Promise(resolve=>{timer=setTimeout(()=>resolve(fallback),millis);})]);}
  catch{return fallback;}
  finally{clearTimeout(timer);}
 };
 async function refresh(){
  if(loading)return;loading=true;
  const unavailable={data:null,error:{message:"Toplantı listesi zamanında alınamadı."}};
  const [{data,error},archive]=await Promise.all([
   settle(()=>sb.from("meetings").select("id,title,type,status,starts_at,location,meeting_url,description,created_by").eq("workspace_id",WS).order("created_at",{ascending:false}).limit(100),9000,unavailable),
   state.role==="owner"?settle(()=>archiveCall("capability"),2200,null):null
  ]);
  archiveEnabled=archive?.data?.enabled===true;
  loading=false;problem=error?.message||"";rows=data||[];if(focusRow?.id===selected&&!rows.some(x=>x.id===selected))rows.unshift(focusRow);
  if(!problem&&canManage())state.meetingDigest={loaded:true,requested:rows.filter(x=>x.status==="requested").length,minutesPending:rows.filter(x=>x.status==="minutes_pending").length,overdue:rows.filter(x=>x.status==="scheduled"&&x.starts_at&&new Date(x.starts_at)<new Date()).length,upcoming:rows.filter(x=>x.status==="scheduled"&&x.starts_at&&new Date(x.starts_at)>=new Date()&&new Date(x.starts_at)<=new Date(Date.now()+7*86400000)).length};
  else state.meetingDigest=null;
  paint();
 }
 function view(){return '<section id="meetingRoot" class="meeting-module"><div class="meeting-loading">Toplantılar yükleniyor…</div></section>'}
 function paint(){
  const root=document.getElementById("meetingRoot");if(!root)return;
  root.innerHTML=selected?'<div id="meetingDetail" class="meeting-detail"></div>':'<div class="meeting-toolbar"><div><h2>Toplantı ve Karar Merkezi</h2><p>Toplantı talepleri, gündemler, kararlar ve MEM talimatları</p></div>'+(canCreate()?'<button class="btn primary" id="meetingNew">+ Toplantı Talebi</button>':'')+(archiveEnabled?'<button class="btn sm" type="button" id="meetingArchiveToggle" aria-expanded="'+showArchive+'">'+(showArchive?'Silinenleri kapat':'Silinen toplantılar')+'</button>':'')+'</div>'+
  (problem?'<div class="meeting-alert">Toplantı verileri henüz kullanılamıyor. Veritabanı kurulumu ve erişim izinleri kontrol edilmeli.<small>'+e(problem)+'</small><button type="button" class="btn sm" id="meetingRetry">Tekrar dene</button></div>':'')+
  '<div class="meeting-stats"><div><b>'+rows.length+'</b><span>Toplantı</span></div><div><b>'+rows.filter(x=>x.status==="requested").length+'</b><span>Talep</span></div><div><b>'+rows.filter(x=>x.status==="scheduled").length+'</b><span>Planlanan</span></div><div><b>'+rows.filter(x=>x.type==="mem").length+'</b><span>MEM</span></div></div>'+
  '<section class="meeting-ai-panel" aria-label="Toplantı karar asistanı"><div class="meeting-ai-head"><div><strong>✦ Toplantı ve Karar Asistanı</strong><p>Açık toplantı talepleri ve bekleyen tutanaklar</p></div><button type="button" class="btn sm" id="meetingAiToggle" aria-expanded="'+aiOpen+'">'+(aiOpen?'Daralt −':'Önerileri göster +')+'</button></div>'+
  '<div class="meeting-ai-stats"><span><b>'+rows.filter(x=>x.status==="requested").length+'</b> talep</span><span><b>'+rows.filter(x=>x.status==="minutes_pending").length+'</b> tutanak bekliyor</span><span><b>'+rows.filter(x=>x.status==="scheduled"&&x.starts_at&&new Date(x.starts_at)<new Date()).length+'</b> tarihi geçmiş plan</span></div>'+
  (aiOpen?'<div class="meeting-ai-body">'+(rows.filter(x=>["requested","minutes_pending"].includes(x.status)||(x.status==="scheduled"&&x.starts_at&&new Date(x.starts_at)<new Date())).slice(0,5).map(x=>'<div class="meeting-ai-item"><div><strong>'+e(x.title)+'</strong><small>'+e(statusNames[x.status]||x.status)+' · '+e(fmt(x.starts_at))+'</small></div><button type="button" class="btn sm" data-meeting-ai-open="'+e(x.id)+'">İncele</button></div>').join("")||'<p class="meeting-muted">Şu anda öncelikli toplantı kaydı görünmüyor.</p>')+'<p class="meeting-muted">Bu liste kayıt durumlarından hesaplanır. Kararlar otomatik değiştirilmez.</p></div>':'')+'</section>'+
  '<div class="meeting-cards">'+(rows.length?rows.map(x=>'<article class="meeting-card"><div class="meeting-card-head"><strong>'+e(x.title)+'</strong><span>'+e(types[x.type]||x.type)+'</span></div><p>'+e(fmt(x.starts_at))+' · '+e(x.location||"Yer belirtilmedi")+'</p><p>Durum: '+e(statusNames[x.status]||x.status)+'</p><div class="meeting-actions"><button class="btn sm" data-meeting-open="'+e(x.id)+'">Toplantıyı aç</button>'+(x.meeting_url?'<a class="btn sm" target="_blank" rel="noopener noreferrer" href="'+e(x.meeting_url)+'">Toplantıya katıl</a>':'')+'</div></article>').join(""):'<div class="meeting-empty">Henüz erişebildiğiniz bir toplantı kaydı bulunmuyor.</div>')+'</div>'+
  (showArchive&&archiveEnabled?'<section class="meeting-share"><h3>Silinen toplantılar</h3><p class="meeting-muted">Bu kayıtlar ana listede görünmez ve geri alınabilir.</p>'+(archivedRows.length?archivedRows.map(x=>'<div class="meeting-archive-row"><strong>'+e(x.title)+'</strong><button type="button" class="btn sm" data-restore-meeting="'+e(x.id)+'">Geri yükle</button></div>').join(""):'<p>Silinen toplantı yok.</p>')+'</section>':'');
  root.querySelector("#meetingRetry")?.addEventListener("click",refresh);
  root.querySelector("#meetingAiToggle")?.addEventListener("click",()=>{aiOpen=!aiOpen;paint()});
  root.querySelectorAll("[data-meeting-ai-open]").forEach(b=>b.addEventListener("click",()=>openDetail(b.dataset.meetingAiOpen)));
  root.querySelector("#meetingNew")?.addEventListener("click",openForm);
  root.querySelectorAll("[data-meeting-open]").forEach(b=>b.addEventListener("click",()=>openDetail(b.dataset.meetingOpen)));
  root.querySelector("#meetingArchiveToggle")?.addEventListener("click",async()=>{
   if(showArchive){showArchive=false;paint();return}
   const r=await archiveCall("list");if(r.error){toast("Silinen toplantılar yüklenemedi.");return}
   archivedRows=r.data?.rows||[];showArchive=true;paint();document.querySelector(".meeting-archive-row")?.scrollIntoView({block:"nearest"});
  });
  root.querySelectorAll("[data-restore-meeting]").forEach(b=>b.onclick=async()=>{
   b.disabled=true;const r=await archiveCall("restore",b.dataset.restoreMeeting);
   if(r.error){b.disabled=false;toast("Toplantı geri yüklenemedi.");return}
   archivedRows=archivedRows.filter(x=>x.id!==b.dataset.restoreMeeting);toast("Toplantı geri yüklendi.");await refresh();
  });
  if(selected){if(focusInvite)loadInvite(selected);else loadDetail(selected);}
 }
 function openForm(){
  const root=document.getElementById("meetingRoot");if(!root)return;
  root.insertAdjacentHTML("beforeend",'<div class="meeting-dialog"><form id="meetingForm"><h3>Yeni toplantı talebi</h3><label>Başlık<input name="title" required minlength="3" maxlength="240"></label><label>Tür<select name="type">'+Object.entries(types).map(([k,v])=>'<option value="'+k+'">'+e(v)+'</option>').join("")+'</select></label><label>Tarih / Saat<input type="datetime-local" name="starts_at"></label><label>Yer<input name="location" maxlength="250"></label><label>Google Meet / Toplantı bağlantısı<input name="meeting_url" type="url" placeholder="https://meet.google.com/..."></label><label>Açıklama<textarea name="description" rows="3"></textarea></label><div class="meeting-actions"><button type="button" class="btn" id="meetingCancel">Vazgeç</button><button class="btn primary" type="submit">Talebi kaydet</button></div></form></div>');
  const form=root.querySelector("#meetingForm");root.querySelector("#meetingCancel").onclick=()=>root.querySelector(".meeting-dialog")?.remove();
  form.onsubmit=async ev=>{ev.preventDefault();const f=new FormData(form);const raw=String(f.get("starts_at")||"");const url=String(f.get("meeting_url")||"").trim();if(url&&!/^https:\/\//i.test(url)){toast("HTTPS bağlantısı girin");return}
   const record={workspace_id:WS,created_by:state.user.id,title:String(f.get("title")).trim(),type:f.get("type"),status:"requested",description:String(f.get("description")||""),location:String(f.get("location")||""),meeting_url:url||null,starts_at:raw?new Date(raw).toISOString():null};
   const {error}=await sb.from("meetings").insert(record);if(error){toast("Toplantı kaydedilemedi: "+error.message);return}toast("Toplantı talebi kaydedildi");selected=null;await refresh();
  };
 }
 async function openDetail(id){focusInvite=false;focusCertificate=null;focusSection=null;detailPane=null;selected=id;jumpToDetail=true;paint()}
 async function loadDetail(id){
  const el=document.getElementById("meetingDetail");if(!el)return;
  if(!el.firstChild)el.innerHTML='<p role="status">Toplantı yükleniyor…</p><button type="button" class="btn sm" data-meeting-loading-back>← Toplantılar</button>';
  const back=el.querySelector("[data-meeting-loading-back]");if(back)back.onclick=()=>{selected=null;focusRow=null;paint();};
  const [ag,de,di]=await Promise.all([sb.from("meeting_agenda").select("id,title,status").eq("meeting_id",id).order("sort_order"),sb.from("meeting_decisions").select("id,decision_text,status,due_date").eq("meeting_id",id),sb.from("meeting_directives").select("id,directive_text,status,due_date").eq("meeting_id",id)]);
  if(!el.isConnected||selected!==id)return;
  const currentMeeting=rows.find(x=>x.id===id);
  const items=(list,field,names,kind)=>list.map(x=>'<li'+(kind==="decision"?' data-task-decision="'+e(x.id)+'"':'')+'><span>'+e(x[field])+'</span><div class="meeting-item-actions"><small class="meeting-pill">'+e(names[x.status]||"Durum belirtilmedi")+'</small>'+
   (canManage()&&(kind==="agenda"||(kind==="decision"&&x.status==="draft"))?'<button type="button" class="btn sm" hidden data-revise-kind="'+kind+'" data-revise-id="'+e(x.id)+'" aria-label="'+(kind==="agenda"?"Gündem maddesini düzenle":"Karar taslağını düzenle")+'">Düzenle</button>':'')+'</div></li>').join("");
  const failed=ag.error||de.error||di.error;
  const paneIds=["meetingAgenda","meetingDecisions","meetingCollaboration","meetingMinutes",...(canManage()?["meetingShare"]:[]),...(archiveEnabled?["meetingManagement"]:[])];
  el.innerHTML='<div class="meeting-card-head"><div><h3 tabindex="-1" id="meetingDetailTitle">'+e(currentMeeting?.title||"Toplantı ayrıntıları")+'</h3><span>'+e(statusNames[currentMeeting?.status]||"")+'</span></div><button type="button" class="btn sm" id="meetingClose">← Toplantılar</button></div>'+
   '<nav class="meeting-jump" aria-label="Toplantı bölümleri">'+paneIds.map(key=>'<button type="button" class="btn sm" aria-pressed="false" data-meeting-jump="'+key+'">'+panes[key]+'</button>').join("")+'</nav>'+
   (failed?'<p class="meeting-alert" role="status">Bazı toplantı bilgileri yüklenemedi. Toplantıyı yeniden açın.</p>':'')+
   '<div data-meeting-pane="meetingAgenda"><section class="meeting-minutes" id="meetingAgenda"><h4>Gündem önerileri</h4>'+(ag.data?.length?'<ul class="meeting-items">'+items(ag.data,"title",agendaNames,"agenda")+'</ul>':'<p>Henüz gündem önerisi yok.</p>')+'<form id="meetingAgendaForm"><input aria-label="Yeni gündem önerisi" name="title" required minlength="3" maxlength="240" placeholder="Yeni gündem önerisi"><button class="btn primary">Gündem ekle</button></form></section>'+
   '<details class="meeting-minutes"><summary>MEM talimatları'+(di.data?.length?' · '+di.data.length:'')+'</summary>'+(di.data?.length?'<ul class="meeting-items">'+items(di.data,"directive_text",decisionNames)+'</ul>':'<p>Talimat kaydı yok.</p>')+'</details></div>'+
   '<div data-meeting-pane="meetingDecisions"><section class="meeting-minutes" id="meetingDecisions"><h4>Kararlar</h4>'+(de.data?.length?'<ul class="meeting-items">'+items(de.data,"decision_text",decisionNames,"decision")+'</ul>':'<p>Henüz karar kaydı yok.</p>')+(canManage()?'<form id="meetingDecisionForm"><label>Yeni karar taslağı<textarea name="decision_text" required minlength="3" rows="2"></textarea></label><label>Son tarih<input name="due_date" type="date"></label><button class="btn primary">Karar taslağını kaydet</button></form>':'')+'</section></div>'+
   paneIds.slice(2).map(key=>'<div data-meeting-pane="'+key+'" hidden></div>').join("");
  const pane=key=>el.querySelector('[data-meeting-pane="'+key+'"]');
  const show=key=>selectPane(el,key);
  const initial=focusCertificate?"meetingMinutes":sectionTargets[focusSection]||(["completed","minutes_pending"].includes(currentMeeting?.status)?"meetingMinutes":"meetingAgenda");
  show(paneIds.includes(detailPane)?detailPane:initial);
  el.querySelectorAll("[data-meeting-jump]").forEach(button=>button.onclick=()=>show(button.dataset.meetingJump));
  if(jumpToDetail){jumpToDetail=false;el.scrollIntoView({block:"start"});el.querySelector("#meetingDetailTitle")?.focus({preventScroll:true});}
  el.querySelectorAll("[data-revise-id]").forEach(button=>button.onclick=()=>{
   const kind=button.dataset.reviseKind;
   const item=(kind==="agenda"?ag.data:de.data)?.find(x=>x.id===button.dataset.reviseId);
   if(item)editMeetingItem(id,kind,item,button,el);
  });
   if(canManage()&&de.data?.length)attachDecisionTasks(id,el,de.data).catch(()=>{if(el.isConnected&&selected===id)toast("Karardan görev seçenekleri yüklenemedi.");});
   collaboration(id,el,de.data||[],currentMeeting).catch(()=>{if(selected===id)toast("Katılımcı ve karar bilgileri yüklenemedi.");});
  minutesReview(id,el).catch(()=>{if(selected===id)toast("Tutanak bilgileri yüklenemedi.");});
  if(currentMeeting&&canManage())renderShareComposer(id,el,currentMeeting).catch(()=>{if(el.isConnected&&selected===id)toast("Paylaşım alanı yüklenemedi.");});
  const meeting=rows.find(x=>x.id===id);
  if(meeting&&typeof onAskAI==="function"){
   const aiBtn=document.createElement("button");aiBtn.type="button";aiBtn.className="btn sm";aiBtn.textContent="✦ Yapay Zekâ ile Toplantıyı Değerlendir";
   pane("meetingAgenda").prepend(aiBtn);
   aiBtn.onclick=()=>{
    const agenda=(ag.data||[]).map(x=>x.title).join("; ");
    const decisions=(de.data||[]).map(x=>x.decision_text).join("; ");
    const prompt=["Aşağıdaki toplantı için gündem düzeni, toplantı tutanağı taslağı ve kararların takip planını öner. Yalnızca verilen bilgilere dayan, alınmamış kararları alınmış gibi gösterme.","Toplantı: "+meeting.title,"Tür: "+(types[meeting.type]||meeting.type),"Açıklama: "+(meeting.description||"Belirtilmedi"),"Gündem: "+(agenda||"Henüz yok"),"Kayıtlı kararlar: "+(decisions||"Henüz yok")].join("\\n").slice(0,1450);
    onAskAI(prompt);
   };
  }
  if(canManage()){
   const m=rows.find(x=>x.id===id);
   const actions=document.createElement("div");actions.className="meeting-actions";
   if(m?.status==="requested")actions.innerHTML='<button class="btn primary" data-meeting-status="scheduled">Toplantıyı planla</button><button class="btn" data-meeting-status="cancelled">Talebi iptal et</button>';
   else if(m?.status==="scheduled")actions.innerHTML='<button class="btn primary" data-meeting-status="in_progress">Toplantıyı başlat</button><button class="btn" data-meeting-status="cancelled">İptal et</button>';
   else if(m?.status==="in_progress")actions.innerHTML='<button class="btn primary" data-meeting-status="minutes_pending">Toplantıyı bitir</button>';
   el.querySelector(".meeting-card-head")?.after(actions);
   actions.querySelectorAll("[data-meeting-status]").forEach(btn=>btn.onclick=async()=>{
    const status=btn.dataset.meetingStatus;
    if(status==="cancelled"&&!confirm("Toplantı iptal edilsin mi?"))return;
    btn.disabled=true;
    const {error}=await sb.from("meetings").update({status}).eq("id",id).eq("workspace_id",WS);
    if(error){toast("Durum değiştirilemedi: "+error.message);btn.disabled=false;return}
    toast("Toplantı durumu güncellendi");await refresh();
   });
   const decisionForm=el.querySelector("#meetingDecisionForm");
   if(decisionForm)decisionForm.onsubmit=async event=>{
    event.preventDefault();const btn=decisionForm.querySelector("button");btn.disabled=true;
    const form=new FormData(decisionForm);
    const record={meeting_id:id,decision_text:String(form.get("decision_text")||"").trim(),due_date:form.get("due_date")||null,status:"draft"};
    const {error}=await sb.from("meeting_decisions").insert(record);
    btn.disabled=false;if(error){toast("Karar kaydedilemedi: "+error.message);return}
    toast("Karar taslağı kaydedildi");await loadDetail(id);
   };
  }
  if(archiveEnabled&&currentMeeting){
   const ops=document.createElement("details");ops.className="meeting-minutes meeting-management";ops.id="meetingManagement";
   ops.innerHTML='<summary>Toplantı işlemleri</summary><p>Silinen toplantı ana listeden kaldırılır; tutanak, karar ve katılımcı kayıtları korunur.</p><button class="btn meeting-danger" type="button">Toplantıyı sil</button>';
   ops.open=true;pane("meetingManagement").append(ops);const button=ops.querySelector("button");button.onclick=async()=>{
    if(!confirm("“"+currentMeeting.title+"” toplantısı silinenlere taşınsın mı? Daha sonra geri yükleyebilirsiniz."))return;
    button.disabled=true;const r=await archiveCall("archive",id);
    if(r.error){button.disabled=false;toast(r.error.message||"Toplantı silinemedi.");return}
    selected=null;focusRow=null;showArchive=false;toast("Toplantı silinenlere taşındı.");await refresh();
   };
  }
  el.querySelector("#meetingClose").onclick=()=>{selected=null;paint()};
  el.querySelector("#meetingAgendaForm").onsubmit=async ev=>{ev.preventDefault();const title=new FormData(ev.target).get("title");const {error}=await sb.from("meeting_agenda").insert({meeting_id:id,proposed_by:state.user.id,title:String(title).trim()});if(error)toast(error.message);else{toast("Gündem önerisi eklendi");loadDetail(id)}};
 }

 async function attachDecisionTasks(id,host,decisions){
  const container=host.querySelector("#meetingDecisions");
  if(!container)return;
  const rpc=(p_action,p_data={})=>sb.rpc("meeting_decision_task_v1",{p_meeting:id,p_action,p_data});
  const response=await settle(()=>rpc("read"),8000,{error:true});
  if(!container.isConnected||selected!==id)return;
  if(response.error||!response.data?.canCreate)return;
  const data=response.data;
  if(!data.items?.length){
   const note=document.createElement("p");note.className="meeting-muted";note.textContent="Göreve dönüştür seçeneği, kararın nihai onayından sonra görünür.";container.querySelector("h4")?.after(note);
  }
  const taskLink=(task,removed)=>{
   const el=document.createElement(removed?"span":"a");el.className=removed?"meeting-pill":"btn sm";
   el.textContent=removed?"Bağlı görev silinmiş":"Bağlı görevi aç";
   if(!removed)el.href="/?task="+encodeURIComponent(task);
   return el;
  };
  for(const row of container.querySelectorAll("[data-task-decision]")){
   const item=data.items?.find(x=>x.id===row.dataset.taskDecision), d=decisions.find(x=>x.id===row.dataset.taskDecision);
   if(!item||!d)continue;
   const actions=row.querySelector(".meeting-item-actions");
   if(item.task){actions.append(taskLink(item.task,item.removed));continue;}
   const open=document.createElement("button");open.type="button";open.className="btn sm";open.textContent="Göreve dönüştür";actions.append(open);
   open.onclick=()=>{
    if(!row.isConnected||selected!==id)return;
    let form=row.querySelector(".meeting-decision-task-form");if(form){form.querySelector("input")?.focus();return;}
    form=document.createElement("form");form.className="meeting-decision-task-form";
    form.innerHTML='<label>Görev başlığı<input name="taskTitle" maxlength="240" required></label><label>Görev açıklaması<textarea name="taskDescription" rows="4" maxlength="12000"></textarea></label>'+
    '<label>Sorumlu<select name="taskAssignee" required></select></label><label>Son tarih<input name="taskDue" type="date" required></label>'+
    '<p class="meeting-muted">Başlık ve açıklama Görev Takibi’nde yetkili yöneticilere ve seçtiğiniz sorumluya görünür. Özel toplantı bilgilerini gerekiyorsa çıkarın. Görev kaydedilince normal görev bildirimi oluşur.</p>'+
    '<div class="meeting-actions"><button type="submit" class="btn primary">Görevi oluştur ve ata</button><button type="button" class="btn" data-task-cancel>Vazgeç</button></div><p role="status" class="meeting-muted"></p>';
    row.append(form);
    const field=k=>form.elements.namedItem(k);
    field("taskTitle").value=d.decision_text.trim().replace(/\s+/g," ").slice(0,120);
    field("taskDescription").value=d.decision_text;
    field("taskDue").value=d.due_date||"";
    const assignee=field("taskAssignee");assignee.add(new Option("Sorumlu seçin",""));
    for(const p of data.assignees||[])assignee.add(new Option(p.name,p.id));
    if(item.suggested&&data.assignees.some(p=>p.id===item.suggested))assignee.value=item.suggested;
    const status=form.querySelector("[role=status]"),submit=form.querySelector("[type=submit]");
    if(!data.assignees?.length){submit.disabled=true;status.textContent="Görev alabilecek aktif bir hesap bulunamadı.";}
    form.querySelector("[data-task-cancel]").onclick=()=>{form.remove();open.focus();};
    field("taskTitle").focus();
    form.onsubmit=async event=>{
     event.preventDefault();if(submit.disabled||!row.isConnected||selected!==id)return;
     const title=field("taskTitle").value.trim(),description=field("taskDescription").value.trim(),due=field("taskDue").value;
     if(title.length<3||!assignee.value||!due){status.textContent="Başlık, sorumlu ve son tarih zorunludur.";return}
     submit.disabled=true;status.textContent="Görev oluşturuluyor…";
     try{
      const r=await rpc("create",{decision:d.id,title,description,assignee:assignee.value,due});
      if(!row.isConnected||selected!==id)return;
      if(r.error||!validMeetingId(r.data?.task)){status.textContent=r.error?.message||"Görev oluşturulamadı.";return}
      open.replaceWith(taskLink(r.data.task,false));form.remove();
      toast(r.data.existing?"Bu karar zaten bir göreve bağlı.":"Görev oluşturuldu ve sorumluya atandı.");
     }catch{if(form.isConnected)status.textContent="Görev oluşturulamadı. Yeniden deneyin.";}
     finally{if(form.isConnected)submit.disabled=false;}
    };
   };
  }
 }
 async function renderShareComposer(id,host,m){
  const panel=document.createElement("section");panel.className="meeting-share";panel.id="meetingShare";
  panel.innerHTML='<h4>Bildirim ve paylaşım</h4><p role="status">Paylaşım seçenekleri yükleniyor…</p>';host.querySelector('[data-meeting-pane="meetingShare"]').append(panel);
  const active=()=>panel.isConnected&&selected===id;
  const rpc=(p_action,p_data={})=>sb.rpc("meeting_share_v1",{p_meeting:id,p_action,p_data});
  const result=await settle(()=>rpc("read"),8000,{error:true});
  if(!active())return;
  if(result.error){panel.querySelector("p").textContent="Paylaşım seçenekleri yüklenemedi veya bu toplantıyı paylaşma yetkiniz yok.";return}
  const options=result.data?.templates||{},certificate=result.data?.certificate;
  if(!Object.keys(options).length){panel.querySelector("p").textContent="Bu toplantı için paylaşım seçeneği yok.";return}
  panel.innerHTML='<h4>Bildirim ve paylaşım</h4><p class="meeting-muted">Bir senaryo seçin, mesajı düzenleyin, sonra paylaşım yolunu belirleyin. Taslaklar kendiliğinden gönderilmez.</p>'+
   '<div class="meeting-share-fields"><label>Mesaj senaryosu<select data-share-mode aria-describedby="meetingShareHint"></select></label><p id="meetingShareHint" class="meeting-muted"></p>'+
   '<label>Başlık<input data-share-subject maxlength="120"></label><label>Mesaj önizlemesi<textarea data-share-body rows="6" maxlength="1600"></textarea></label>'+
   '<p class="meeting-muted">Uygun toplantı bağlantısı mesaja otomatik eklenir. Taslak ve belge bağlantıları yalnızca yetkili hesaplarda açılır.</p></div>'+
   '<div class="meeting-actions"><button type="button" class="btn sm" data-share-out="whatsapp">WhatsApp</button><button type="button" class="btn sm" data-share-out="email">E-posta</button><button type="button" class="btn sm" data-share-out="copy">Mesajı kopyala</button><button type="button" class="btn sm" data-share-out="link">Bağlantıyı kopyala</button></div>'+
   '<form data-share-send><label>Uygulama içi bildirim alıcısı<select data-share-recipient required></select></label><button type="submit" class="btn primary">Bildirimi gönder</button></form><p role="status" aria-live="polite" data-share-status></p>';
  const pick=k=>panel.querySelector("[data-share-"+k+"]");
  const mode=pick("mode"),subject=pick("subject"),body=pick("body"),recipient=pick("recipient"),form=pick("send"),send=form.querySelector("button"),status=pick("status");
  const draft=shareDrafts.get(id)||{mode:null,entries:{}};shareDrafts.set(id,draft);
  if(shareDrafts.size>25)shareDrafts.delete(shareDrafts.keys().next().value);
  for(const [k,[label]] of Object.entries(shareModes)){
   if(!options[k])continue;
   const it=new Option(label+(options[k].available?"":" · Bu durumda kapalı"),k);it.disabled=!options[k].available;mode.add(it);
  }
  const valid=k=>!!options[k]?.available;
  const defaultMode=valid(draft.mode)?draft.mode:valid("invite")?"invite":valid("minutes_review")?"minutes_review":valid("final")?"final":valid("cancel")?"cancel":"custom";
  let sending=false;
  const sync=()=>{send.disabled=sending||!recipient.value||subject.value.trim().length<3||body.value.trim().length<3||!valid(mode.value);};
  const preserve=()=>{draft.mode=mode.value;draft.entries[mode.value]={subject:subject.value,body:body.value};sync();};
  const refresh=()=>{
   const k=mode.value, group=options[k], preset=shareModes[k];if(!preset||!group)return;
   const lines=[preset[1]];
   if(["invite","rsvp_reminder","agenda","schedule"].includes(k)){
    if(m.starts_at)lines.push("Tarih: "+fmt(m.starts_at));
    if(m.location)lines.push("Yer: "+m.location);
   }
   const saved=draft.entries[k];
   subject.value=saved?.subject??(preset[0]+" | "+m.title).slice(0,120);
   body.value=saved?.body??lines.filter(Boolean).join("\n\n").slice(0,1600);
   recipient.replaceChildren(new Option(group.recipients.length?"Alıcı seçin":"Uygun alıcı yok",""));
   for(const p of group.recipients)recipient.add(new Option(p.name,p.id));
   recipient.disabled=!group.recipients.length;
   panel.querySelector("#meetingShareHint").textContent=
    k==="invite"?"Önce Davet / Yoklama bölümünden kişiyi davet edin. Bu panel davet kaydı oluşturmaz.":
    ["decision_review","minutes_review"].includes(k)?"Hatırlatma yalnızca oylamaya katılmaya yetkili ve henüz yanıt vermemiş kişilere gider. Bu panel oylama başlatmaz.":
    k==="final"?"Yalnızca kesinleşmiş ve doğrulanabilir belge için paylaşım bağlantısı eklenir.":
    "Uygulama içi gönderimde yalnızca bu senaryo için uygun toplantı katılımcıları listelenir.";
   draft.mode=k;status.textContent="";sync();
  };
  mode.value=defaultMode;refresh();mode.onchange=refresh;subject.oninput=preserve;body.oninput=preserve;recipient.onchange=sync;
  const link=()=>new URL(sharePath(id,options[mode.value].route,certificate),location.origin).href;
  const copy=async text=>{try{await navigator.clipboard.writeText(text);status.textContent="Kopyalandı.";}catch{
   const field=document.createElement("textarea");field.readOnly=true;field.setAttribute("aria-label","Kopyalanacak içerik");field.value=text;panel.append(field);field.focus();field.select();status.textContent="Seçili içeriği el ile kopyalayabilirsiniz.";
  }};
  panel.querySelectorAll("[data-share-out]").forEach(button=>button.onclick=()=>{
   if(!valid(mode.value))return;
   const href=link(),text=body.value.trim()+"\n\n"+href, full=subject.value.trim()+"\n\n"+text;
   if(button.dataset.shareOut==="whatsapp")window.open("https://wa.me/?text="+encodeURIComponent(full),"_blank","noopener,noreferrer");
   else if(button.dataset.shareOut==="email")location.href="mailto:?subject="+encodeURIComponent(subject.value.trim())+"&body="+encodeURIComponent(text);
   else void copy(button.dataset.shareOut==="link"?href:full);
  });
  form.onsubmit=async event=>{
   event.preventDefault();if(send.disabled||!active())return;
   const name=recipient.selectedOptions[0]?.textContent||"seçili alıcı";
   if(!confirm("“"+subject.value.trim()+"” bildirimi "+name+" adlı alıcıya şimdi gönderilsin mi?"))return;
   sending=true;sync();status.textContent="Gönderiliyor…";
   try{
    const sent=await rpc("send",{scenario:mode.value,recipient:recipient.value,subject:subject.value.trim(),body:body.value.trim()});
    if(active())status.textContent=sent.error?(sent.error.message||"Bildirim gönderilemedi."):(sent.data?.duplicate?"Bu bildirim zaten gönderildi.":"Bildirim gönderildi.");
   }catch{if(active())status.textContent="Bildirim gönderilemedi.";}
   finally{sending=false;if(active())sync();}
  };
 }
 function editMeetingItem(id,kind,item,button,host){
  if(button.hidden||selected!==id)return;
  host.querySelector(".meeting-item-edit")?.remove();
  const agenda=kind==="agenda", old=agenda?item.title:item.decision_text;
  const form=document.createElement("form");form.className="meeting-item-edit";
  form.innerHTML='<label>'+(agenda?'Gündem maddesi':'Karar taslağı')+'<textarea name="revisionText" rows="4" required minlength="3" maxlength="'+(agenda?240:12000)+'"></textarea></label>'+
   (agenda?'':'<label>Son tarih<input name="revisionDue" type="date"></label>')+
   '<div class="meeting-actions"><button class="btn primary" type="submit">Değişikliği kaydet</button><button class="btn" type="button" data-edit-cancel>Vazgeç</button></div><p class="meeting-muted" role="status"></p>';
  button.closest("li").append(form);const input=form.elements.namedItem("revisionText"), due=form.elements.namedItem("revisionDue"), status=form.querySelector("[role=status]");
  input.value=old;if(due)due.value=item.due_date||"";input.focus();
  form.querySelector("[data-edit-cancel]").onclick=()=>{form.remove();button.focus();};
  form.onsubmit=async event=>{
   event.preventDefault();const next=input.value.trim(),when=due?.value||null,submit=form.querySelector("button[type=submit]");
   if(submit.disabled)return;
   if(next===old&&(item.due_date||null)===when){status.textContent="Değişiklik yok.";return;}
   const minuteInput=host.querySelector("#meetingMinutesForm textarea[name=draft_text]");
   if(minuteInput&&minuteInput.value!==minuteInput.defaultValue){status.textContent="Önce açık tutanak taslağındaki değişikliği kaydedin.";return;}
   if(host.querySelectorAll(".meeting-item-edit").length!==1)return;
   submit.disabled=true;status.textContent="Kaydediliyor…";
   try{
    const result=await sb.rpc("meeting_revise_item_v1",{p_meeting:id,p_kind:kind,p_id:item.id,p_data:{text:next,expectedText:old,due:when,expectedDue:item.due_date||null}});
    if(!form.isConnected||selected!==id)return;
    if(result.error){status.textContent=result.error.message||"Değişiklik kaydedilemedi.";return;}
    const reset=result.data?.minutesReset||result.data?.decisionReset;
    toast(reset?"Değişiklik kaydedildi. Önceki oylama kapandı; güncel metni yeniden onaya sunun.":"Değişiklik kaydedildi. Tutanak metni otomatik değiştirilmedi.");
    await loadDetail(id);
    if(selected===id)document.getElementById(agenda?"meetingAgenda":"meetingDecisions")?.scrollIntoView({block:"start"});
   }catch{if(form.isConnected)status.textContent="Değişiklik kaydedilemedi. Tekrar deneyin.";}
   finally{if(form.isConnected)submit.disabled=false;}
  };
 }
 async function minutesReview(id,host){
  const panel=document.createElement("section");panel.className="meeting-minutes";panel.id="meetingMinutes";
  panel.innerHTML='<h4>Toplantı tutanağı</h4><p role="status">Yükleniyor…</p>';host.querySelector('[data-meeting-pane="meetingMinutes"]').append(panel);
  const active=()=>panel.isConnected&&selected===id;
  const rpc=(action,p_data={})=>sb.rpc("meeting_minutes_review_v1",{p_meeting:id,p_action:action,p_data});
  const loaded=await rpc("read");
  if(!active())return;
  if(loaded.error){panel.querySelector("p").textContent="Tutanak bilgileri yüklenemedi. Ekranı yeniden açın.";return}
  const model=loaded.data||{}, review=model.review, saved=model.draft||"";
  const isFinal=model.finalText!==null&&model.finalText!==undefined;
  const canEdit=!!model.manage&&!isFinal;
  if(canEdit)host.querySelectorAll("[data-revise-id]").forEach(button=>button.hidden=false);
  const needsRevision=canEdit&&(review?.votes||[]).some(z=>z.choice==="change"||z.choice==="oppose");
  const mine=review?.votes.find(z=>z.id===state.user.id);
  const labels={pending:"Yanıt bekleniyor",approve:"Onayladı",change:"Düzenleme istedi",oppose:"İtiraz etti"};
  panel.innerHTML='<h4>Toplantı tutanağı</h4>'+
   (needsRevision?'<div class="meeting-alert" role="status"><strong>Düzenleme önerisi veya itiraz var.</strong><p>Gerekçeler aşağıda. Gündemi ve karar taslaklarını düzenleyebilir, tutanak metnini burada güncelleyebilirsiniz. Yeni sürümü daha sonra yeniden onaya sunun.</p><div class="meeting-actions"><button type="button" class="btn sm" data-revise-jump="meetingAgenda">Gündemi düzenle</button><button type="button" class="btn sm" data-revise-jump="meetingDecisions">Kararları düzenle</button></div></div>':'')+
   (isFinal?'<details class="meeting-approved"><summary>'+(model.legacy?'Önceki akışta onaylı tutanak':'Onaylı tutanak metnini göster')+'</summary><p class="meeting-minute-text">'+e(model.finalText)+'</p></details>':
    (canEdit?'<form id="meetingMinutesForm"><label>Tutanak taslağı<textarea name="draft_text" rows="7" maxlength="30000" required placeholder="Tutanak taslağını buraya yazın.">'+e(saved)+'</textarea></label><div class="meeting-actions"><button class="btn" type="submit">Taslağı kaydet</button></div></form>':'')+
    (canEdit||review?'<p class="meeting-muted">Taslak, tüm katılımcılar aynı sürümü onayladıktan ve yönetici kesinleştirdikten sonra nihai olur.</p>':'<p class="meeting-muted">Henüz onaya açılmış tutanak yok.</p>')+
    (canEdit?'<div class="meeting-actions"><button class="btn primary" type="button" data-min-publish '+(!model.ready||!saved?'disabled':'')+'>'+(review?'Yeniden onaya sun':'Katılanların onayına sun')+'</button></div>'+
    (!model.ready?'<p class="meeting-muted">Onaya sunmak için toplantıyı bitirin, yoklamayı tamamlayın ve en az iki kişiyi “Katıldı” olarak işaretleyin.</p>':''):'')+
    (review?'<div class="meeting-approved"><strong>Sürüm '+e(review.version)+' · '+e(review.approved)+'/'+e(review.total)+' onay</strong><p class="meeting-minute-text">'+e(review.draft)+'</p>'+
     (model.manage?'<ul>'+review.votes.map(z=>'<li>'+e(z.name)+': '+e(labels[z.choice]||z.choice)+(z.note?' · '+e(z.note):'')+'</li>').join("")+'</ul>':'')+
     (mine&&review.status==="open"?'<p>Yanıtınız: '+e(labels[mine.choice])+'</p><label>Düzenleme önerisi veya itiraz gerekçesi<textarea data-min-note rows="3" maxlength="4000">'+e(mine.note||"")+'</textarea></label><div class="meeting-actions"><button type="button" class="btn" data-min-vote="approve">Onaylıyorum</button><button type="button" class="btn" data-min-vote="change">Düzenleme öner</button><button type="button" class="btn" data-min-vote="oppose">İtiraz et</button></div>':'')+
     (canEdit?'<div class="meeting-actions"><button class="btn primary" type="button" data-min-final '+(!model.ready||!model.rosterMatches||review.total<2||review.approved!==review.total?'disabled':'')+'>Tutanağı kesinleştir</button></div>':'')+'</div>':''));
  if(isFinal&&!model.legacy){
   const linked=focusCertificate;
   renderCertificate(id,panel,linked).catch(()=>{if(active())toast("Belge doğrulaması tamamlanamadı.");});
  }else if(focusCertificate){
   panel.innerHTML='<h4>Belge doğrulama</h4><p role="status">Kesinleşmiş belge bulunamadı veya erişim yetkiniz yok.</p>';
  }else if(!isFinal){
   panel.insertAdjacentHTML("beforeend",'<p class="meeting-muted">Onaylı PDF, tutanak kesinleştikten sonra bu bölümde görünür.</p>');
  }
  panel.querySelectorAll("[data-revise-jump]").forEach(button=>button.onclick=()=>{selectPane(host,button.dataset.reviseJump);host.querySelector("#"+button.dataset.reviseJump)?.scrollIntoView({block:"start"});});
  const minutesForm=panel.querySelector("#meetingMinutesForm"), source=minutesForm?.elements.namedItem("draft_text");
  const publish=panel.querySelector("[data-min-publish]"), final=panel.querySelector("[data-min-final]");
  let working=false;
  const dirty=()=>!!source&&source.value.trim()!==saved;
  const sync=()=>{
   if(publish)publish.disabled=working||dirty()||!model.ready||!saved;
   if(final)final.disabled=working||dirty()||!model.ready||!model.rosterMatches||review.total<2||review.approved!==review.total;
  };
  source?.addEventListener("input",sync);
  const perform=async(action,extra,message)=>{
   if(!active()||working)return;
   working=true;sync();
   try{
    const {data,error}=await rpc(action,{reviewId:review?.id||null,...extra});
    if(!active())return;
    if(error){toast(error.message||"Tutanak işlemi tamamlanamadı.");return}
    toast(data?.duplicate?"Bu sürüm zaten onaya açık.":message);
    await loadDetail(id);
   }catch{if(active())toast("Tutanak işlemi tamamlanamadı. Tekrar deneyin.");}
   finally{working=false;if(active())sync();}
  };
  if(minutesForm)minutesForm.onsubmit=event=>{
   event.preventDefault();const draft=source.value.trim();
   if(draft.length<10){toast("Tutanak en az 10 karakter olmalıdır.");return}
   if(dirty()&&review&&!confirm("Yeni taslak kaydedilince önceki sürümün oylaması kapanır. Yeni sürümü ayrıca onaya sunmanız gerekir."))return;
   perform("save",{draft,savedAt:model.savedAt},"Tutanak taslağı kaydedildi. Onaya gönderilmedi.");
  };
  if(publish)publish.onclick=()=>{
   if(dirty()||!model.ready||!confirm("Kayıtlı taslak toplantıya katılanlara uygulama içi bildirimle gönderilsin mi?"))return;
   perform("publish",{savedAt:model.savedAt},"Tutanak taslağı katılımcı onayına sunuldu.");
  };
  panel.querySelectorAll("[data-min-vote]").forEach(button=>button.onclick=()=>{
   if(dirty()){toast("Önce taslak değişikliklerinizi kaydedin veya geri alın.");return}
   const choice=button.dataset.minVote,note=choice==="approve"?"":panel.querySelector("[data-min-note]").value.trim();
   if(choice!=="approve"&&note.length<3){toast("Düzenleme önerinizi veya itiraz gerekçenizi yazın.");return}
   perform("vote",{choice,note},"Yanıtınız kaydedildi. Tutanak kesinleşmedi.");
  });
  if(final)final.onclick=()=>{
   if(!dirty()&&confirm("Tüm katılımcıların onayladığı bu sürüm kesinleştirilsin mi?"))perform("finalize",{},"Tutanak nihai olarak onaylandı.");
  };
   if(minutesForm){
    const source=minutesForm.elements.namedItem("draft_text"), ai=document.createElement("details");
    ai.style.cssText="margin:12px 0;padding:12px;border:1px solid #cedbe4;border-radius:12px";
    ai.innerHTML='<summary style="cursor:pointer;font-weight:700;padding:7px 0">✦ Yapay zekâ ile düzenle</summary>'+
     '<p class="meeting-muted">Yalnızca tutanak kutusundaki metin OpenAI’ye gönderilir. Öğrenci, veli ve personelin kişisel veya hassas bilgilerini önce çıkarın.</p>'+
     '<label>Düzenleme biçimi<select data-draft-style><option value="formal">Resmî dile çevir</option><option value="concise">Kısalt ve sadeleştir</option><option value="structured">Gündem, karar ve takip olarak ayır</option></select></label>'+
     '<label style="display:flex;align-items:flex-start;gap:8px"><input type="checkbox" data-draft-consent style="width:auto;flex:none;margin-top:4px">Yalnızca metni düzenlemek için OpenAI’ye göndermeye izin veriyorum.</label>'+
     '<div class="meeting-actions"><button class="btn" type="button" data-draft-generate disabled>Öneri oluştur</button><button class="btn" type="button" data-draft-format>Yerel biçimlendir</button></div><p class="meeting-muted">Yerel biçimlendirme yalnızca boşlukları ve liste görünümünü düzeltir. Metin cihazdan çıkmaz.</p>'+
     '<p class="meeting-muted" role="status" aria-live="polite" data-draft-status></p>'+
     '<div data-draft-preview hidden><label>Önizleme<textarea data-draft-result readonly rows="8"></textarea></label><div class="meeting-actions"><button class="btn primary" type="button" data-draft-use>Taslağa uygula</button><button class="btn" type="button" data-draft-discard>Vazgeç</button></div></div>';
    minutesForm.after(ai);
    const find=k=>ai.querySelector("[data-draft-"+k+"]");
    const go=find("generate"), consent=find("consent"), preview=find("preview"), output=find("result"), status=find("status");
    let original="",busy=false;
    const current=()=>minutesForm.isConnected&&selected===id&&canManage();
    const toggle=()=>{go.disabled=busy||!consent.checked;};
    consent.addEventListener("change",toggle);
    go.onclick=async()=>{
     if(!current()||busy||!consent.checked)return;
     const draft=source.value.trim();
     if(draft.length<10||draft.length>12000){status.textContent="Düzenlemek için tutanak kutusuna 10–12.000 karakter yazın.";return}
     original=source.value;const style=find("style").value;
     busy=true;toggle();preview.hidden=true;output.value="";
     status.textContent="Öneri hazırlanıyor…";
     try{
      const result=await sb.functions.invoke("ortak-takip-meeting-draft",{body:{meetingId:id,style,draft,allowAI:true}});
      if(!current())return;
      if(result.error){
       let msg="Öneri alınamadı. Taslağınız değişmedi.";
       try{const failure=await result.error.context?.json();if(typeof failure?.error==="string")msg=failure.error;}catch{}
       if(current())status.textContent=msg;return;
      }
      if(typeof result.data?.text!=="string"||result.data.text.trim().length<10||result.data.text.length>30000)throw Error("invalid suggestion");
      output.value=result.data.text.trim();preview.hidden=false;
      status.textContent="Öneriyi inceleyin. Henüz hiçbir değişiklik kaydedilmedi.";
     }catch{if(current())status.textContent="Öneri alınamadı. Mevcut taslak değişmedi; tekrar deneyebilirsiniz.";}
     finally{busy=false;if(current())toggle();}
    };
    find("format").onclick=()=>{
     if(!current()||busy)return;
     original=source.value;
     if(!original.trim()){status.textContent="Önce tutanak taslağını yazın.";return}
     const formatted=original.replace(/\r\n?/g,"\n").split("\n").map(line=>line.trim().replace(/^([0-9]{1,3})\s*[.)-]\s*(?=\S)/,"$1. ").replace(/^[•*]\s*(?=\S)/,"• ").replace(/[ \t]{2,}/g," ")).join("\n").replace(/\n{3,}/g,"\n\n").trim();
     if(formatted===original){preview.hidden=true;output.value="";status.textContent="Metnin boşluk ve liste biçimi zaten düzenli.";return}
     output.value=formatted;preview.hidden=false;status.textContent="Yerel biçim önizlemesi. Henüz kaydedilmedi.";
    };
    find("discard").onclick=()=>{preview.hidden=true;output.value="";status.textContent="Öneri kapatıldı. Mevcut taslak değişmedi.";};
    find("use").onclick=()=>{
     if(!current()||preview.hidden||!output.value)return;
     if(source.value!==original){status.textContent="Taslak bu sırada değişti. Yeni metnin üzerinden tekrar öneri oluşturun.";return}
     source.value=output.value;preview.hidden=true;output.value="";
     source.dispatchEvent(new Event("input"));status.textContent="Öneri taslağa alındı. Kalıcı olması için Taslağı kaydet’e basın.";source.focus();
    };
   }
 }
 async function renderCertificate(id,panel,linked){
  const section=document.createElement("section");section.className="meeting-certificate";
  section.innerHTML='<h4>Dijital onay belgesi</h4><p role="status">Belge doğrulanıyor…</p>';
  if(linked){panel.replaceChildren(section);panel.scrollIntoView({block:"start"});}else panel.insertBefore(section,panel.children[1]||null);
  const result=await settle(()=>sb.rpc("meeting_minutes_certificate_v1",{p_meeting:id,p_certificate:linked||null}),8000,{error:true});
  if(!section.isConnected||selected!==id)return;
  const c=result.data;
  if(result.error||!c||c.kind!=="in_app_approval"){
   section.querySelector("p").textContent=result.error?"Belge doğrulanamadı. Toplantıyı tekrar açın.":linked?"Belge bulunamadı veya erişim yetkiniz yok.":"Bu hesap için paylaşılabilir bir onay belgesi yok.";
   return;
  }
  const url=new URL("/",location.origin);
  url.searchParams.set("view","tutanak");url.searchParams.set("meeting",id);url.searchParams.set("belge",c.id);
  const stamp=value=>value?new Date(value).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",dateStyle:"medium",timeStyle:"short"})+" (TSİ)":"Belirtilmedi";
  const attestations=c.signatures.map(a=>'<li><strong>'+e(a.name)+'</strong><span>Onay: '+e(stamp(a.approvedAt))+'</span><small>Onay kimliği: '+e(a.id)+'</small></li>').join("");
  const doc='<div class="meeting-cert-head"><strong>'+e(c.issuer)+'</strong><h2>Toplantı Tutanağı</h2><p>'+e(c.title)+'</p></div>'+
   '<div class="meeting-cert-meta"><p><strong>Belge kimliği:</strong> '+e(c.id)+'</p><p><strong>Sürüm:</strong> '+e(c.version)+'</p><p><strong>Toplantı:</strong> '+e(stamp(c.meetingAt))+'</p><p><strong>Kesinleştiren:</strong> '+e(c.finalName)+' · '+e(stamp(c.finalAt))+'</p></div>'+
   '<h3>Katılımcı onayları</h3><ul class="meeting-cert-signers">'+attestations+'</ul>'+
   '<p class="meeting-cert-note">Onaylar Ortak Takip hesapları üzerinden kaydedilmiştir. Bu belge güvenli elektronik imza veya ıslak imza yerine geçmez.</p>';
  section.innerHTML='<h4>Dijital onay belgesi</h4><p role="status" class="meeting-cert-status">Ortak Takip’te doğrulandı · '+e(c.signatures.length)+' katılımcı onayı</p>'+
   '<div class="meeting-actions"><button type="button" class="btn primary" data-certificate-print>PDF hazırla</button><button type="button" class="btn" data-certificate-share>Paylaş</button><button type="button" class="btn" data-certificate-copy>Bağlantıyı kopyala</button></div>'+
   '<div data-certificate-pdf-actions class="meeting-actions" hidden></div><p data-certificate-pdf-status class="meeting-muted" role="status" aria-live="polite"></p>'+
   '<details class="meeting-cert-disclosure"><summary>Belge bilgileri ve katılımcı onayları</summary>'+doc+'</details>'+
   (linked?'<details class="meeting-cert-disclosure"><summary>Onaylanan tutanağı oku</summary><p class="meeting-minute-text">'+e(c.text)+'</p></details>':'')+
   '<p class="meeting-muted">Bağlantı yalnızca yetkili hesaplarda açılır. PDF dosyasını sadece yetkili kişilere iletin.</p>';
  const status=section.querySelector("[role=status]");
  const showLink=()=>{
   const input=document.createElement("input");input.readOnly=true;input.setAttribute("aria-label","Belge bağlantısı");input.value=url.href;
   section.append(input);input.focus();input.select();status.textContent="Bağlantıyı seçip kopyalayabilirsiniz.";
  };
  const copy=async()=>{try{await navigator.clipboard.writeText(url.href);status.textContent="Belge bağlantısı kopyalandı.";}catch{showLink();}};
  section.querySelector("[data-certificate-copy]").onclick=copy;
  section.querySelector("[data-certificate-share]").onclick=async()=>{
   if(!navigator.share){await copy();return;}
   try{await navigator.share({title:"Ortak Takip | Onaylı toplantı tutanağı",url:url.href});}
   catch(err){if(err?.name!=="AbortError")await copy();}
  };
  const pdfButton=section.querySelector("[data-certificate-print]");
  const pdfArea=section.querySelector("[data-certificate-pdf-actions]"), pdfStatus=section.querySelector("[data-certificate-pdf-status]");
  pdfButton.onclick=async()=>{
   if(pdfButton.disabled)return;
   pdfButton.disabled=true;pdfStatus.textContent="PDF hazırlanıyor…";
   try{
    const maker=await settle(()=>loadPdfMake(),15000,null);
    if(!section.isConnected||selected!==id)return;
    if(!maker)throw Error("PDF kitaplığı yüklenemedi.");
    const spec=meetingMinutesPdfSpec(c,url.href,stamp);
    const blob=await settle(()=>new Promise(resolve=>maker.createPdf(spec).getBlob(resolve)),18000,null);
    if(!section.isConnected||selected!==id)return;
    if(!blob||blob.size<1024||(await blob.slice(0,5).text())!=="%PDF-")throw Error("Geçerli PDF oluşturulamadı.");
    const blobUrl=URL.createObjectURL(blob);
    const preview=document.createElement("a");preview.className="btn";preview.href=blobUrl;preview.target="_blank";preview.rel="noopener";preview.textContent="PDF’yi aç / yazdır";
    const save=document.createElement("a");save.className="btn primary";save.href=blobUrl;save.download="Elit-Koleji-Tutanak-"+String(c.id).slice(0,8)+".pdf";save.textContent="PDF indir";
    pdfArea.replaceChildren(preview,save);pdfArea.hidden=false;
    pdfStatus.textContent="PDF hazır. Yazdırmak için PDF’yi açıp görüntüleyicinin Yazdır seçeneğini kullanın.";
    pdfButton.hidden=true;
    const observe=new MutationObserver(()=>{if(!section.isConnected){observe.disconnect();setTimeout(()=>URL.revokeObjectURL(blobUrl),60000);}});
    observe.observe(document.body,{childList:true,subtree:true});
   }catch{if(section.isConnected)pdfStatus.textContent="PDF hazırlanamadı. Bağlantınızı kontrol edip yeniden deneyin.";}
   finally{if(section.isConnected)pdfButton.disabled=false;}
  };
  if(state.role==="owner"){
   const host=panel.closest(".meeting-detail");
   if(host)void attachMinutesTasks(id,c,section,host).catch(()=>{if(section.isConnected&&selected===id)toast("Tutanaktan görev hazırlama alanı yüklenemedi.");});
  }
  if(linked)panel.scrollIntoView({block:"start"});
 }
 async function attachMinutesTasks(id,certificate,section,host){
  const rpc=(p_action,p_data={})=>sb.rpc("meeting_minutes_task_v1",{p_meeting:id,p_certificate:certificate.id,p_action,p_data});
  const result=await settle(()=>rpc("read"),8000,{error:true});
  if(!section.isConnected||selected!==id||result.error||!result.data?.items?.length)return;
  const target=host.querySelector("#meetingDecisions");if(!target)return;
  const box=document.createElement("section");box.id="meetingMinutesTasks";box.className="meeting-approved meeting-minutes-task-items";
  box.innerHTML='<h4>Onaylı tutanaktan görevler</h4><p class="meeting-muted">İşin yanından görev hazırlayın. Sorumlu ve tarih seçilip kaydedilene kadar kimseye görev atanmaz.</p>';
  target.prepend(box);
  const shortcut=document.createElement("button");shortcut.type="button";shortcut.className="btn";shortcut.textContent="Tutanaktaki işlerden görev hazırla";
  shortcut.onclick=()=>{selectPane(host,"meetingDecisions");box.scrollIntoView({block:"start"});box.querySelector("button,a")?.focus({preventScroll:true});};
  section.querySelector("[data-certificate-print]")?.parentElement?.append(shortcut);
  const linked=(task,removed)=>{
   const el=document.createElement(removed?"span":"a");
   el.className=removed?"meeting-pill":"btn sm";el.textContent=removed?"Bağlı görev silinmiş":"Bağlı görevi aç";
   if(!removed)el.href="/?task="+encodeURIComponent(task);
   return el;
  };
  for(const item of result.data.items){
   const row=document.createElement("article");row.className="meeting-minutes-task-row";
   row.innerHTML='<div class="meeting-card-head"><strong>Madde '+e(item.number)+' · '+e(item.title)+'</strong></div>';
   box.append(row);const head=row.firstElementChild;
   if(item.task){head.append(linked(item.task,item.removed));continue;}
   const open=document.createElement("button");open.type="button";open.className="btn sm";open.textContent="Görev hazırla";head.append(open);
   open.onclick=()=>{
    if(!row.isConnected||selected!==id)return;
    if(row.querySelector("form")){row.querySelector("select").focus();return;}
    const form=document.createElement("form");form.className="meeting-decision-task-form";row.append(form);
    form.innerHTML='<label>Görev başlığı<input name="title" maxlength="240" required></label><label>Görev açıklaması<textarea name="description" rows="4" maxlength="12000"></textarea></label>'+
     '<label>Sorumlu<select name="assignee" required></select></label><label>Son tarih<input name="due" type="date" required></label>'+
     '<details><summary>Onaylı tutanak maddesi</summary><p class="meeting-minute-text"></p></details>'+
     '<p class="meeting-muted">Görev açıklaması atadığınız kişiye ve yetkili yöneticilere görünür. Paylaşılmaması gereken ayrıntıları çıkarabilirsiniz.</p>'+
     '<div class="meeting-actions"><button class="btn primary" type="submit">Görevi oluştur ve ata</button><button class="btn" type="button" data-close-task-form>Vazgeç</button></div><p role="status" aria-live="polite"></p>';
    const field=key=>form.elements.namedItem(key);
    field("title").value=item.title;field("description").value=item.excerpt;
    form.querySelector("details p").textContent=item.excerpt;
    const picker=field("assignee");picker.add(new Option("Sorumlu seçin",""));
    for(const p of result.data.assignees||[])picker.add(new Option(p.name,p.id));
    const status=form.querySelector("[role=status]"),submit=form.querySelector("[type=submit]");
    if(!result.data.assignees?.length){submit.disabled=true;status.textContent="Görev alabilecek aktif bir hesap bulunamadı.";}
    form.querySelector("[data-close-task-form]").onclick=()=>{if(!form.dataset.saving){form.remove();open.focus();}};
    picker.focus();
    form.onsubmit=async event=>{
     event.preventDefault();
     if(submit.disabled||!row.isConnected||selected!==id)return;
     const title=field("title").value.trim(),description=field("description").value.trim(),assignee=picker.value,due=field("due").value;
     if(title.length<3||!assignee||!due){status.textContent="Başlık, sorumlu ve son tarih zorunludur.";return;}
     submit.disabled=true;form.dataset.saving="true";status.textContent="Görev oluşturuluyor…";
     try{
      const saved=await rpc("create",{item:item.number,title,description,assignee,due});
      if(!row.isConnected||selected!==id)return;
      if(saved.error||!validMeetingId(saved.data?.task)){status.textContent=saved.error?.message||"Görev oluşturulamadı.";return;}
      open.replaceWith(linked(saved.data.task,saved.data.removed));form.remove();
      toast(saved.data.existing?"Bu madde zaten bir göreve bağlı.":"Görev oluşturuldu ve sorumluya atandı.");
     }catch{if(form.isConnected)status.textContent="Görev oluşturulamadı. Yeniden deneyin.";}
     finally{if(form.isConnected){submit.disabled=false;delete form.dataset.saving;}}
    };
   };
  }
 }
  async function collaboration(id,host,decisions,people){
   const panel=document.createElement("section");panel.className="meeting-minutes";panel.id="meetingCollaboration";
   panel.innerHTML='<h4>Davet ve yoklama</h4><p role="status">Yükleniyor…</p>';host.querySelector('[data-meeting-pane="meetingCollaboration"]').append(panel);
   const status=panel.querySelector("p");
   const rpc=(action,p_data={})=>sb.rpc("meeting_collaboration_v1",{p_meeting:id,p_action:action,p_data});
   const result=await rpc("read");
   if(!panel.isConnected||selected!==id)return;
   if(result.error){status.textContent="Davet ve karar bilgileri yüklenemedi.";return}
   const model=result.data, participants=model.participants||[],reviews=model.reviews||[];
   const choiceNames={pending:"Yanıt bekleniyor",invite:"Davetli",invited:"Yanıt bekleniyor",accepted:"Katılacak",declined:"Katılamaz",unknown:"Yoklama alınmadı",present:"Katıldı",absent:"Katılmadı",excused:"Mazeretli",approve:"Onayladı",change:"Düzenleme önerdi",oppose:"İtiraz etti"};
   status.textContent="";
   const el=(tag,s)=>{const x=document.createElement(tag);if(s)x.textContent=s;return x};
   const bar=parent=>{const x=el("div");x.className="meeting-actions";parent.append(x);return x};
   const button=(p,label,f)=>{const b=el("button",label);b.type="button";b.className="btn sm";b.onclick=f;p.append(b);return b};
   const perform=async(action,data,b)=>{
    const feedback=b?.closest(".meeting-review-queue")?host.querySelector("#meetingDecisions > [role=status]")||status:status;
    const controls=[...panel.querySelectorAll("button"),...host.querySelectorAll(".meeting-review-queue button")].map(x=>[x,x.disabled]);controls.forEach(([x])=>x.disabled=true);
    if(b)b.disabled=true;feedback.textContent="İşleniyor…";
    try{const r=await rpc(action,data);if(r.error)throw r.error;if(!panel.isConnected||selected!==id)return;
     toast(r.data?.duplicate?"Bu kişi zaten davetli.":"İşlem kaydedildi.");await loadDetail(id);
    }catch(e){feedback.textContent=e.message||"İşlem kaydedilemedi.";controls.forEach(([x,disabled])=>{x.disabled=disabled});}
   };
   const inviteOpen=["requested","scheduled"].includes(people?.status);
   const attendanceOpen=["in_progress","minutes_pending","completed"].includes(people?.status);
   panel.append(el("h5","Toplantı daveti ve katılım"));
   const me=participants.find(p=>p.id===state.user?.id);
   if(me){
    panel.append(el("p","Davet yanıtınız: "+choiceNames[me.invitation]));
    if(inviteOpen){const a=bar(panel);button(a,"Katılacağım",e=>perform("rsvp",{choice:"accepted"},e.currentTarget));button(a,"Katılamayacağım",e=>perform("rsvp",{choice:"declined"},e.currentTarget));}
   }
   if(model.manage){
    if(inviteOpen){
     const l=el("label","Davet edilecek ekip üyesi"), picker=el("select");
     picker.append(new Option("Kişi seçin",""));l.append(picker);panel.append(l);
     const b=button(bar(panel),"Davet gönder",e=>{if(!picker.value||!confirm("Seçili kişiye uygulama içi toplantı daveti gönderilsin mi?"))return;perform("invite",{userId:picker.value},e.currentTarget)});
     button(bar(panel),"Davet bağlantısını kopyala",async()=>{const url=new URL(invitePath(id),location.origin).href;try{await navigator.clipboard.writeText(url);toast("Davet bağlantısı kopyalandı.");}catch{const a=el("a","Davet bağlantısını aç");a.href=url;panel.append(a);}});
     b.disabled=true;picker.onchange=()=>{b.disabled=!picker.value};
     const r=await sb.from("workspace_members").select("user_id").eq("workspace_id",WS).eq("is_active",true).is("archived_at",null);
     if(!panel.isConnected)return;
     const ids=[...new Set((r.data||[]).map(x=>x.user_id))].filter(u=>u!==state.user?.id&&!participants.some(p=>p.id===u));
     if(r.error)status.textContent="Davet listesi yüklenemedi.";
     else if(ids.length){
      const pr=await sb.from("profiles").select("id,full_name").in("id",ids);
      if(!panel.isConnected)return;
      if(pr.error)status.textContent="Davet listesi yüklenemedi.";
      else for(const p of (pr.data||[]).filter(p=>p.full_name).sort((a,b)=>a.full_name.localeCompare(b.full_name,"tr")))picker.add(new Option(p.full_name,p.id));
     }
    }
    if(attendanceOpen&&!me)button(bar(panel),"Kendimi katıldı işaretle",e=>perform("attendance",{userId:state.user.id,choice:"present"},e.currentTarget));
    for(const p of participants){
     const row=el("div");row.style.cssText="padding:8px 0;border-bottom:1px solid #e2e8f0";panel.append(row);
     row.append(el("p",p.name+" · "+choiceNames[p.invitation]+" · "+choiceNames[p.attendance]));
     if(attendanceOpen){
      const a=bar(row),s=el("select");s.setAttribute("aria-label",p.name+" katılım durumu");
      for(const v of ["unknown","present","absent","excused"])s.add(new Option(choiceNames[v],v));s.value=p.attendance;a.append(s);
      button(a,"Katılımı kaydet",e=>perform("attendance",{userId:p.id,choice:s.value},e.currentTarget));
     }
    }
   }
   const decisionPanel=host.querySelector("#meetingDecisions");
   const reviewStatus=el("p");reviewStatus.setAttribute("role","status");decisionPanel.append(reviewStatus);
   if(!reviews.length&&!model.manage)decisionPanel.append(el("p","İncelemenize açık karar taslağı yok."));
   const queue=el("details");queue.className="meeting-review-queue";
   const reviewLabel=el("summary","Karar inceleme alanı · "+(model.manage?decisions.filter(d=>d.status==="draft"||reviews.some(r=>r.decision===d.id)).length:reviews.length));
   queue.append(reviewLabel);queue.open=!model.manage&&reviews.some(r=>r.status==="open");decisionPanel.append(queue);
   for(const d of decisions){
    const r=reviews.find(x=>x.decision===d.id);
    if(!r&&(!model.manage||d.status!=="draft"))continue;
    const card=el("article");card.style.cssText="padding:12px;margin:10px 0;border:1px solid #dbe4ec;border-radius:12px";queue.append(card);
    card.append(el("strong",r?.status==="final"?"Nihai karar · Sürüm "+r.version:r?"Görüşe açık · Sürüm "+r.version:"Karar taslağı"));
    const text=el("p",r?.draft||d.decision_text);text.style.whiteSpace="pre-wrap";card.append(text);
    if(r?.due)card.append(el("p","Hedef tarih: "+r.due));
    if(r&&model.manage)for(const v of r.responses||[]){card.append(el("p",v.name+" · "+choiceNames[v.choice]+(v.note?" — "+v.note:"")));}
    const own=r?.responses?.find(x=>x.id===state.user?.id);
    if(own&&r.status==="open"){
     const lab=el("label","Görüş veya önerilen metin"), note=el("textarea");note.rows=3;note.maxLength=4000;note.value=own.note||"";lab.append(note);card.append(lab,el("p","Yanıtınız: "+choiceNames[own.choice]));
     const a=bar(card);
     for(const [k,label] of [["approve","Onaylıyorum"],["change","Düzenleme öner"],["oppose","İtiraz et"]])button(a,label,e=>{if(k!=="approve"&&note.value.trim().length<3){toast("Önerinizi veya itiraz gerekçenizi yazın.");note.focus();return}perform("vote",{reviewId:r.id,choice:k,note:note.value.trim()},e.currentTarget)});
    }
    if(model.manage&&d.status==="draft"&&attendanceOpen){
     const a=bar(card);
     button(a,"Karar taslağını düzenle",()=>{const target=[...host.querySelectorAll("[data-revise-kind=decision]")].find(x=>x.dataset.reviseId===d.id&&!x.hidden);if(target){target.scrollIntoView({block:"center"});target.click();}else toast("Bu karar taslağı düzenlemeye açık değil.");});
     button(a,r?"Yeniden onaya sun":"Katılanlara sun",e=>{if(!confirm("Kayıtlı karar taslağı yoklamada Katıldı olarak işaretlenen kişilere gönderilsin mi? Yeni sürüm önceki yanıtları taşımaz."))return;perform("publish",{decisionId:d.id,previousReviewId:r?.id||null},e.currentTarget);});
     if(r?.status==="open"){
      const ready=r.responses.length>0&&r.responses.every(x=>x.choice==="approve");
      const b=button(a,"Nihai onay ver",e=>{if(ready&&confirm("Katılımcıların onayladığı bu sürüm nihai karar olarak kaydedilsin mi?"))perform("finalize",{reviewId:r.id},e.currentTarget)});
      b.disabled=!ready;
      if(!ready)card.append(el("p","Nihai onay için bu sürümdeki tüm katılımcı yanıtları onay olmalı."));
     }
    }
   }
  }

 async function openInvite(id){
  if(!validMeetingId(id))return false;
  const uid=state.user?.id;
  const {data,error}=await settle(()=>sb.from("meetings").select("id,title,type,status,starts_at,location,meeting_url,description,created_by").eq("workspace_id",WS).eq("id",id).maybeSingle(),8000,{error:true});
  if(error||!data||!uid||state.user?.id!==uid||!document.getElementById("meetingRoot"))return false;
  focusInvite=true;focusCertificate=null;focusSection=null;focusRow=data;selected=id;jumpToDetail=true;
  rows=[data,...rows.filter(x=>x.id!==id)];paint();return true;
 }
 async function loadInvite(id){
  const el=document.getElementById("meetingDetail"), m=rows.find(x=>x.id===id);
  if(!el||!m)return;
  const active=()=>el.isConnected&&focusInvite&&selected===id;
  const rpc=(action,data={})=>sb.rpc("meeting_collaboration_v1",{p_meeting:id,p_action:action,p_data:data});
  el.innerHTML='<div class="meeting-card-head"><h3 id="meetingInviteHeading" tabindex="-1">Toplantı davetine yanıt ver</h3><button class="btn sm" type="button" data-invite-close>Kapat</button></div><p data-rsvp-body role="status">Davet yükleniyor…</p>';
  el.querySelector("[data-invite-close]").onclick=()=>{focusInvite=false;selected=null;focusRow=null;paint();};
  if(jumpToDetail){jumpToDetail=false;el.scrollIntoView({block:"start"});el.querySelector("#meetingInviteHeading")?.focus({preventScroll:true});}
  const res=await settle(()=>rpc("read"),8000,{error:true});
  if(!active())return;
  const mine=res.data?.participants?.find(p=>p.id===state.user?.id);
  const body=document.createElement("section");body.className="meeting-invite-response";el.querySelector("[data-rsvp-body]").replaceWith(body);
  if(!mine||res.error){body.innerHTML='<p role="status">'+(res.error?"Davet yüklenemedi. Bağlantıyı yeniden açın.":"Bu hesap için toplantı daveti bulunamadı.")+'</p>';return;}
  const labels={accepted:"Katılacağım",declined:"Katılamayacağım",invited:"Henüz yanıt verilmedi"};
  const open=["requested","scheduled"].includes(m.status);
  body.innerHTML='<p class="meeting-invite-title">'+e(m.title)+'</p><p>'+e(fmt(m.starts_at))+' · '+e(m.location||"Yer belirtilmedi")+'</p>'+
   '<p role="status" data-rsvp-status>Yanıtınız: '+e(labels[mine.invitation]||"Henüz yanıt verilmedi")+'</p>'+
   (open?'<div class="meeting-actions"><button class="btn primary" type="button" data-rsvp-choice="accepted">Katılacağım</button><button class="btn" type="button" data-rsvp-choice="declined">Katılamayacağım</button></div>':'<p>Bu toplantı için davet yanıtları kapalı.</p>')+
   '<div class="meeting-actions"><button class="btn sm" type="button" data-rsvp-details>Toplantı ayrıntıları</button></div>';
  body.querySelector("[data-rsvp-details]").onclick=()=>openDetail(id);
  const controls=[...body.querySelectorAll("[data-rsvp-choice]")], status=body.querySelector("[data-rsvp-status]");
  for(const b of controls)b.onclick=async()=>{
   const choice=b.dataset.rsvpChoice;if(!active()||b.disabled||!["accepted","declined"].includes(choice))return;
   controls.forEach(z=>z.disabled=true);status.textContent="Yanıt kaydediliyor…";
   try{
    const result=await rpc("rsvp",{choice});
    if(!active())return;
    if(result.error){status.textContent=result.error.message||"Yanıt kaydedilemedi.";return;}
    status.textContent="Yanıtınız kaydedildi: "+labels[choice]+".";
    controls.forEach(z=>z.setAttribute("aria-pressed",String(z.dataset.rsvpChoice===choice)));
   }catch{if(active())status.textContent="Yanıt kaydedilemedi. Tekrar deneyin.";}
   finally{if(active())controls.forEach(z=>z.disabled=false);}
  };
 }
 async function openNotification(id,certificate=null,section=null){
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id||""))return false;
  const {data,error}=await sb.from("meetings").select("id,title,type,status,starts_at,location,meeting_url,description,created_by").eq("workspace_id",WS).eq("id",id).maybeSingle();
  if(error||!data||!document.getElementById("meetingRoot"))return false;
  focusInvite=false;focusCertificate=certificate;focusSection=Object.hasOwn(sectionTargets,section)?section:null;detailPane=null;focusRow=data;if(!rows.some(x=>x.id===id))rows.unshift(data);
  selected=id;jumpToDetail=true;paint();return true;
 }
 return {view,mount:refresh,openNotification,openInvite};
}
