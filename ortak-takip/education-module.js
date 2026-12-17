import {eduSheetFields} from "./edu-sheet-fields.js?v=1";
export function createEducationModule({sb,WS,state,esc,toast,onOpenRegistrar}){
 const e=x=>esc(String(x??""));let kind="students",seq=0,displayMode="list",pendingSource=null;
 const profileStatuses={active:"Aktif",draft:"Ön kayıt",passive:"Pasif",archived:"Arşivlendi"};
 const fields=[["first_name","Ad"],["last_name","Soyad"],["identity_no","T.C. kimlik no"],["phone","Telefon"],["email","E-posta"],["home_address","Ev adresi"],["work_address","İş adresi"]];
 const view=()=>'<section id="eduRoot"></section>';
 const registrarOrgKey=uid=>"ortak-takip-registrar-org-v1:"+WS+":"+uid;
 function saveRegistrarOrg(uid,id){try{if(id)localStorage.setItem(registrarOrgKey(uid),id);else localStorage.removeItem(registrarOrgKey(uid));}catch{}}
 function savedRegistrarOrg(uid){try{return localStorage.getItem(registrarOrgKey(uid))||"";}catch{return "";}}
 const registrarHome=()=>'<section class="panel" id="registrarHomeRoot"><h2>Kayıt ve Öğrenci İşleri</h2><p class="small muted">Öğrenci ve veli kayıtlarına ulaşmak için kurum seçin.</p><div class="actions" data-reg-schools></div><p role="status" data-reg-status>Kurumlar yükleniyor…</p></section>';
 async function mountRegistrarHome(){
  const box=document.querySelector("#registrarHomeRoot"),uid=state.user?.id;
  if(!box||!uid||!state.educationRegistrar||state.role!=="manager")return;
  const row=box.querySelector("[data-reg-schools]"),note=box.querySelector("[data-reg-status]");
  const live=()=>box.isConnected&&state.user?.id===uid&&state.view==="overview";
  row.replaceChildren();note.textContent="Kurumlar yükleniyor…";
  try{
   const r=await sb.rpc("edu_registrar_v1",{p_workspace:WS,p_action:"setup"});
   if(!live())return;
   if(r.error||!Array.isArray(r.data?.organizations))throw Error();
   for(const org of r.data.organizations){
    const button=document.createElement("button");button.type="button";button.className="btn primary";button.textContent=org.name;
    button.onclick=()=>{if(!live())return;saveRegistrarOrg(uid,org.id);onOpenRegistrar?.();};
    row.append(button);
   }
   note.textContent=r.data.organizations.length?"":"Bu hesapta erişime açık kurum bulunmuyor.";
  }catch{
   if(!live())return;note.textContent="Kurumlar yüklenemedi.";
   const b=document.createElement("button");b.type="button";b.className="btn";b.textContent="Yeniden dene";b.onclick=()=>void mountRegistrarHome();row.append(b);
  }
 }
 function registrationLayout(f,orgName,yearName){
  const grid=f.querySelector(".edu-grid");if(!grid)return;
  const style=document.createElement("style");style.textContent=".edu-registration{max-width:850px;margin:12px auto!important}.edu-reg-head{background:#102744;color:white;padding:16px;border-radius:12px;display:flex;gap:12px;align-items:center}.edu-reg-head b{border:1px solid white;border-radius:8px;padding:10px;font-size:22px}.edu-reg-head small{display:block;color:#dce6f4}.edu-reg-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0}.edu-reg-tabs button{min-height:54px;border:1px solid #cbd5e1;border-radius:9px;background:var(--card,#fff);color:inherit;cursor:pointer;font:inherit}.edu-reg-tabs button[aria-pressed=true]{background:#102744;color:white}.edu-registration [hidden]{display:none!important}.edu-reg-context{padding:10px;border:1px solid #cbd5e1;border-radius:8px;margin:10px 0}.edu-registration .edu-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px}.edu-registration label{display:grid;gap:5px}.edu-registration input,.edu-registration select{min-width:0;width:100%;box-sizing:border-box;min-height:40px}";
  f.classList.add("edu-registration");f.prepend(style);
  const head=document.createElement("div");head.className="edu-reg-head";head.innerHTML='<b>EK</b><div><strong>Öğrenci Kaydı</strong><small>ELİT EĞİTİM KURUMLARI</small></div>';f.prepend(head);
  const context=document.createElement("div");context.className="edu-reg-context";const refreshContext=()=>{context.textContent=[f.elements.organization_id?.selectedOptions[0]?.textContent||orgName,f.elements.year_id?.selectedOptions[0]?.textContent||yearName].filter(Boolean).join(" · ");};refreshContext();f.addEventListener("change",refreshContext);grid.before(context);
  const tabs=document.createElement("div");tabs.className="edu-reg-tabs";tabs.setAttribute("role","group");tabs.setAttribute("aria-label","Kayıt bölümleri");grid.before(tabs);
  const sections=["Öğrenci","Veli","Ücret","Evrak","Diğer","Sözleşme"],icons=["♙","♧","₺","▤","☷","▧"];
  const nodes=[...grid.children];const group=n=>{const key=n.querySelector("input,select")?.name;return n.dataset.regSection!==undefined?Number(n.dataset.regSection):["group_name","status"].includes(key)?4:0};
  const info=document.createElement("p");info.setAttribute("role","status");grid.after(info);
  const messages=["","Veli bilgilerini öğrenci kaydı oluşturulduktan sonra ekleyebilir veya düzenleyebilirsiniz.","Ücret alanları henüz bu forma bağlanmadı.","Evrak yükleme mevcut öğrenci kartından yapılır.","","MEB sözleşme üretimi henüz bu forma bağlanmadı."];
  let current=0;const controls=document.createElement("div");controls.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px 0";const back=document.createElement("button"),forward=document.createElement("button"),step=document.createElement("span");for(const b of [back,forward]){b.type="button";b.className="btn";}back.textContent="‹ Geri";forward.textContent="İleri ›";controls.append(back,step,forward);info.after(controls);back.onclick=()=>show(Math.max(0,current-1));forward.onclick=()=>show(Math.min(5,current+1));function show(i){current=i;step.textContent=(i+1)+" / 6";back.disabled=i===0;forward.disabled=i===5;nodes.forEach(n=>n.hidden=group(n)!==i);[...tabs.children].forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));info.textContent=messages[i];}
  sections.forEach((label,i)=>{const b=document.createElement("button");b.type="button";const symbol=document.createElement("span");symbol.textContent=icons[i];symbol.setAttribute("aria-hidden","true");symbol.style.cssText="display:block;font-size:22px;margin-bottom:4px";b.append(symbol,document.createTextNode(label));b.onclick=()=>show(i);tabs.append(b)});
  f.addEventListener("invalid",ev=>{const n=nodes.find(x=>x.contains(ev.target));if(n)show(group(n));},true);show(0);
 }
 const icmalOrg="7efff17b-3fe0-4eef-92f4-ebcefad09275",icmalYear="373033b8-ce1d-42da-a25d-5f6a4a53606b";
 const icmalEligible=n=>n?.status==="active"&&n.organization_id===icmalOrg&&n.year_id===icmalYear;
 async function openIcmalEdit(host,n,onClose){
  const wrap=document.createElement("section");
  wrap.innerHTML='<h3>2026–2027 İcmal bilgilerini düzenle</h3><p class="small muted">Yalnızca değiştirdiğiniz alanlar kaydedilir. İcmal tutarları muhasebe hareketi oluşturmaz; dosya alanları belge yüklemez.</p><p role="status" aria-live="polite">İcmal bilgileri yükleniyor…</p><button type="button" class="btn" data-close>Kapat</button>';
  host.replaceChildren(wrap);wrap.querySelector("[data-close]").onclick=onClose;
  wrap.scrollIntoView({block:"nearest"});
  const status=wrap.querySelector('[role="status"]');
  const rpc=async(extra={})=>{
   const result=await sb.rpc("edu_sheet_editor_v2",{p_workspace:WS,p_org:n.organization_id,p_enrollment:n.id,...extra});
   if(result.error)throw result.error;return result.data;
  };
  try{
   const initial=await rpc();if(!wrap.isConnected)return;
   if(initial?.status!=="ready"){status.textContent="Bu kayıt İcmal düzenleme kapsamında değil.";return;}
   const baseline=initial.values;
   const form=document.createElement("form");
   const inputs=new Map();
   const captions=["Öğrenci ve kayıt","Aile ve iletişim","İcmal tutarları","Evrak ve dosya","Diğer bilgiler","Sözleşme"];
   for(let i=0;i<captions.length;i++){
    const section=document.createElement("details"), title=document.createElement("summary"), grid=document.createElement("div");
    section.open=i===0; title.textContent=captions[i]; grid.className="edu-grid";
    for(const [key,label,group] of eduSheetFields.filter(f=>f[2]===i)){
     const title=document.createElement("label");title.textContent=label;
     const node=document.createElement("textarea");
     node.rows=key==="notes"||key==="home_address"?3:1;node.name=key;node.value=baseline[key]??"";
     node.maxLength=key==="notes"?4000:1000;node.autocomplete="off";
     if(/_date$/.test(key))node.placeholder="YYYY-AA-GG";
     title.append(node);grid.append(title);inputs.set(key,node);
    }
    section.append(title,grid);form.append(section);
   }
   const save=document.createElement("button");save.type="submit";save.className="btn primary";save.textContent="İcmal bilgilerini kaydet";form.append(save);
   status.before(form);status.textContent="";
   form.onsubmit=async ev=>{
    ev.preventDefault();if(save.disabled)return;
    const patch=Object.fromEntries([...inputs].filter(([key,node])=>node.value!==baseline[key]).map(([key,node])=>[key,node.value]));
    if(!Object.keys(patch).length){status.textContent="Değişiklik yok.";return;}
    save.disabled=true;for(const input of inputs.values())input.readOnly=true;
    try{
     const result=await rpc({p_expected:baseline,p_patch:patch});
     if(!wrap.isConnected)return;
     if(result?.status==="updated"){
      Object.assign(baseline,result.values);for(const [key,node] of inputs)node.value=baseline[key]??"";
      status.textContent="Ortak Takip’e kaydedildi.";return;
     }
     status.textContent=({stale:"Kayıt başka bir yerde değişti. Yazdıklarınızı not edin, kaydı yeniden açıp iki değeri karşılaştırın. Üzerine yazılmadı.",duplicate:"Bu kimlik numarası başka kayıtta kullanılıyor.",unknown_class:"Sınıf ve şube bu dönemde tanımlı değil.",invalid_name:"Adı ve soyadı birlikte girin.",shared_profile:"Öğrenci başka kurumda da aktif. Ortak profil alanı bu ekrandan değiştirilmedi."})[result?.status]||"Değerleri kontrol edin. Kayıt yapılmadı.";
    }catch{if(wrap.isConnected)status.textContent="Kayıt doğrulanamadı. Yeniden denemeden önce kaydı açıp kontrol edin.";}
    finally{save.disabled=false;for(const input of inputs.values())input.readOnly=false;}
   };
  }catch{if(wrap.isConnected)status.textContent="İcmal bilgileri alınamadı.";}
 }
 function icmalButton(n,host,onClose){
  const button=document.createElement("button");button.type="button";button.className="btn";button.textContent="İcmal bilgilerini düzenle";button.onclick=()=>openIcmalEdit(host,n,onClose);return button;
 }
 async function mountRegistrar(root,ownerEntry=false){
  if(!state.educationRegistrar&&!(ownerEntry&&state.role==="owner")){root.textContent="Bu modül için yetkiniz bulunmuyor.";return;}
  const uid=state.user?.id;let rev=0,offset=0,setup;
  const live=()=>root.isConnected&&state.user?.id===uid&&state.view==="education";
  const rpc=async(action,org=null,id=null,input={})=>{const r=await sb.rpc("edu_registrar_v1",{p_workspace:WS,p_action:action,p_org:org,p_enrollment:id,p_input:input});if(r.error)throw r.error;return r.data};
  const errorMessage=err=>err?.code==="23505"?"Aynı kimlik numarası veya kayıt numarası zaten kullanılıyor. Mevcut kaydı kontrol edin.":err?.code==="42501"?"Bu kurum veya kayıt için yetkiniz bulunmuyor.":"İşlem tamamlanamadı. Bilgileri kontrol edip yeniden deneyin.";
  root.innerHTML='<section class="panel"><h2>Öğrenci Kayıt Merkezi</h2><p class="small muted">Kurum seçerek öğrenci kayıtlarını, sınıf ve veli bilgilerini yönetin.</p><div class="edu-grid"><label>Kurum<select data-org></select></label><label>Eğitim yılı<select data-year></select></label></div><form data-search class="edu-grid"><label>Öğrenci bul<input type="search" name="query" maxlength="100" placeholder="Ad, soyad, telefon, okul veya kimlik no"></label><button class="btn">Ara</button></form><div class="actions"><button type="button" class="btn primary" data-new>+ Yeni öğrenci kaydı</button></div><p data-note role="status"></p><div data-edit></div><div data-list></div><div class="actions"><button type="button" class="btn" data-prev hidden>Önceki</button><button type="button" class="btn" data-next hidden>Sonraki</button></div></section>';
  const el=k=>root.querySelector("[data-"+k+"]"), org=el("org"), year=el("year"), note=el("note"), host=el("edit"), list=el("list");
  const choice=(rows,label,blank="Seçiniz")=>'<option value="">'+e(blank)+'</option>'+rows.map(x=>'<option value="'+e(x.id)+'">'+e(label(x))+'</option>').join("");
  const formFields=(profile={},student=false)=>[...fields,...(student?[["birth_date","Doğum tarihi"]]:[])].map(([k,label])=>'<label>'+e(label)+'<input name="'+k+'" value="'+e(profile?.[k])+'" '+(["first_name","last_name"].includes(k)?'required maxlength="100"':k==="identity_no"?'pattern="[0-9]{11}" maxlength="11" inputmode="numeric"':k==="phone"?'type="tel" maxlength="40"':k==="email"?'type="email" maxlength="254"':k==="birth_date"?'type="date"':'maxlength="500"')+'></label>').join("");
  const clear=()=>{++rev;host.replaceChildren();};
  async function loadRows(){
   const v=++rev,inOrg=org.value;list.replaceChildren();el("prev").hidden=true;el("next").hidden=true;
   if(!inOrg){note.textContent="Önce kurum seçin.";return;}
   note.textContent="Kayıtlar yükleniyor…";
   try{const rows=await rpc("list",inOrg,null,{year_id:year.value,query:el("search").elements.query.value.trim(),offset});if(v!==rev||!live())return;
    note.textContent=rows.length?"":"Bu filtrelerle kayıt bulunamadı.";
    for(const row of rows.slice(0,50)){
     const card=document.createElement("article"), b=document.createElement("button");b.type="button";b.className="btn";b.textContent="Kaydı aç";b.onclick=()=>openRow(row.id);
     card.innerHTML='<strong>'+e(row.first_name+" "+row.last_name)+'</strong><p class="small muted">'+e([statuses[row.status]||row.status,row.student_number,row.grade,row.section,setup.years.find(y=>y.id===row.year_id)?.name].filter(Boolean).join(" · "))+'</p>';
     card.append(b);list.append(card);
    }
    el("prev").hidden=offset===0;el("next").hidden=rows.length<=50;
   }catch(err){if(v===rev&&live())note.textContent=errorMessage(err);}
  }
  async function openRow(id){
   const v=++rev,inOrg=org.value;host.textContent="Kayıt açılıyor…";
   try{const record=await rpc("get",inOrg,id);if(v===rev&&live())editStudent(inOrg,record);}
   catch(err){if(v===rev&&live())host.textContent=errorMessage(err);}
  }
  function makeForm(title,html,onSave){
   host.innerHTML='<form><h3>'+e(title)+'</h3><div class="edu-grid">'+html+'</div><div class="actions"><button class="btn primary" type="submit">Kaydet</button><button class="btn" type="button" data-cancel>Kapat</button></div><p role="status"></p></form>';
   const f=host.firstElementChild;f.querySelector("[data-cancel]").onclick=()=>host.replaceChildren();
   f.onsubmit=async ev=>{ev.preventDefault();const b=f.querySelector('[type="submit"]'),status=f.querySelector('[role="status"]');if(!live()||b.disabled)return;b.disabled=true;status.textContent="";
    try{await onSave(Object.fromEntries(new FormData(f)));}catch(err){if(f.isConnected)status.textContent=errorMessage(err);}finally{b.disabled=false;}};
   host.scrollIntoView({block:"nearest"});
   return f;
  }
  function editGuardian(inOrg,id,g,relation=""){
   const form=makeForm(g?"Veli bilgilerini düzenle":"Öğrenciye yeni veli ekle",formFields(g)+(g?'<p>Yakınlık: '+e(g.relationship)+'</p>':'<label>Yakınlık<input name="relationship" list="edu-guardian-relations" placeholder="Anne, baba veya diğer" maxlength="80" required><datalist id="edu-guardian-relations"><option value="Anne"><option value="Baba"><option value="Diğer"></datalist></label>')+(!g?'<label><input type="checkbox" name="portal_requested" value="true"> Veli portalı erişim talebi</label><label><input type="checkbox" name="notifications_requested" value="true"> Bildirim talebi</label><label><input type="checkbox" name="payment_responsible" value="true"> Ödeme sorumlusu</label>':'')+'<p>Portal erişimi ayrıca doğrulanır. Ödeme sorumlusu seçimi tek başına borç veya ödeme planı oluşturmaz.</p>',async d=>{
    if(g)d.guardian_id=g.id;await rpc("save_guardian",inOrg,id,d);if(live()&&form.isConnected){toast("Veli bilgileri kaydedildi.");await openRow(id);}
   });if(!g&&relation)form.elements.relationship.value=relation;
  }
  function editStudent(inOrg,record){
   const n=record?.enrollment,p=record?.student;const start=n?.status||"draft";
   const states=start==="draft"?["draft","active"]:[start];const evening=/akşam|aksam/i.test(setup.organizations.find(o=>o.id===inOrg)?.name||"");const alternative=evening?'<label data-reg-section="0">Alternatif yakının adı soyadı<input name="alternative_contact_name" maxlength="150" value="'+e(n?.alternative_contact_name)+'"></label><label data-reg-section="0">Yakınlık<select name="alternative_contact_relationship">'+["","Anne","Baba","Çocuk","Eş","Kardeş","Diğer"].map(x=>'<option value="'+e(x)+'" '+(x===n?.alternative_contact_relationship?'selected':'')+'>'+e(x||"Seçiniz")+'</option>').join("")+'</select></label><label data-reg-section="0">Alternatif yakın telefonu<input type="tel" name="alternative_contact_phone" maxlength="40" value="'+e(n?.alternative_contact_phone)+'"></label>':"";
   const rd=n?.registry_details||{};const info=(section,label,value)=>'<label data-reg-section="'+section+'">'+e(label)+'<input readonly value="'+e(value??"")+'"></label>';const imported=n?info(0,"Cinsiyet",p?.gender)+info(0,"Kredi",n.credit)+info(1,"Anne adı",rd.mother_name)+info(1,"Anne telefonu",rd.mother_phone)+info(1,"Baba adı",rd.father_name)+info(1,"Baba telefonu",rd.father_phone)+info(2,"İcmal sözleşme tutarı",rd.source_contract_amount)+info(2,"İcmal kırtasiye tutarı",rd.source_stationery_amount)+info(3,"Diploma durumu",rd.diploma_status)+info(3,"Tasdikname durumu",rd.transcript_status)+info(3,"Kimlik durumu",rd.identity_status)+info(3,"Fotoğraf durumu",rd.photo_status)+info(3,"Dosya konumu",rd.archive_location)+info(4,"Kayıt türü",n.registration_type)+info(4,"Memleket",p?.hometown)+info(4,"Referans 1",rd.reference1)+info(4,"Referans 2",rd.reference2)+info(4,"E-Okul",rd.e_okul)+info(4,"Nakil",rd.transfer_status)+info(4,"İcmal notu",rd.notes)+info(5,"İcmal sözleşme durumu",rd.contract_status):"";
   const form=makeForm(n?"Öğrenci kaydını düzenle":"Yeni öğrenci kaydı",
    '<p><strong>'+e(setup.organizations.find(o=>o.id===inOrg)?.name||"")+'</strong></p>'+formFields(p,true)+alternative+imported+
    '<label>Eğitim yılı<select name="year_id" required '+(n?"disabled":"")+'>'+choice(setup.years,y=>y.name)+'</select></label>'+
    '<label>Sınıf / şube<select name="class_id"></select></label><label>Okul numarası<input name="student_number" maxlength="50" value="'+e(n?.student_number)+'"></label><label>Grup<input name="group_name" maxlength="100" value="'+e(n?.group_name)+'"></label>'+
    '<label>Kayıt durumu<select name="status">'+states.map(s=>'<option value="'+e(s)+'">'+e(statuses[s]||s)+'</option>').join("")+'</select></label>',
    async d=>{if(evening){const normalize=v=>String(v||"").replace(/\D/g,"").replace(/^(?:0090|90|0)(?=\d{10}$)/,"");const primary=normalize(d.phone),secondary=normalize(d.alternative_contact_phone);if(secondary&&primary===secondary){toast("Alternatif yakın telefonu öğrenci telefonu ile aynı olamaz.");return;}if(secondary&&!/^5\d{9}$/.test(secondary)){toast("Alternatif yakın için geçerli cep telefonu giriniz.");return;}}if(d.status==="active"&&start==="draft"&&!confirm("Öğrenci kaydı aktifleştirilsin mi?"))return;
     const out=await rpc("save_student",inOrg,n?.id||null,d);const photo=form.querySelector("[data-reg-photo]")?.files?.[0];if(photo&&state.role==="owner"){try{const lookup=await sb.from("edu_enrollments").select("student_id").eq("workspace_id",WS).eq("id",out.id).eq("organization_id",inOrg).single();if(lookup.error||!lookup.data?.student_id)throw Error();await uploadPhoto(lookup.data.student_id,photo);toast("Öğrenci fotoğrafı kaydedildi.");}catch{toast("Öğrenci kaydı oluşturuldu; fotoğraf yüklenemedi. Öğrenci kartından tekrar deneyin.");}}if(live()&&form.isConnected){toast("Öğrenci kaydı kaydedildi.");await loadRows();if(live()&&form.isConnected&&org.value===inOrg)await openRow(out.id);}});
   form.elements.year_id.value=n?.year_id||year.value||setup.active_year||setup.years[0]?.id||"";
   const sync=()=>{form.elements.class_id.innerHTML=choice(setup.classes.filter(c=>c.organization_id===inOrg&&c.year_id===form.elements.year_id.value),c=>c.grade+" / "+c.section,"Belirtilmedi");};
   form.elements.year_id.onchange=sync;sync();form.elements.class_id.value=n?.class_id||"";
   registrationLayout(form,setup.organizations.find(o=>o.id===inOrg)?.name,setup.years.find(y=>y.id===form.elements.year_id.value)?.name);if(state.role==="owner"){attachIdentityReader(form);const panel=form.querySelector(".edu-ocr");const grid=form.querySelector(".edu-grid");grid.prepend(panel);const photoBox=document.createElement("section");photoBox.innerHTML='<h4>Öğrenci profil fotoğrafı</h4><label>Kamera veya galeriden fotoğraf seç<input type="file" accept="image/jpeg,image/png,image/webp" data-reg-photo></label><small>İsteğe bağlı. Kayıt başarıyla kaydedildikten sonra fotoğraf yüklenir.</small>';grid.prepend(photoBox);const tabs=form.querySelector(".edu-reg-tabs");const syncOCR=()=>{panel.hidden=photoBox.hidden=tabs.firstElementChild.getAttribute("aria-pressed")!=="true";};tabs.addEventListener("click",syncOCR);new MutationObserver(syncOCR).observe(tabs.firstElementChild,{attributes:true,attributeFilter:["aria-pressed"]});syncOCR();}const number=form.elements.student_number;number.placeholder="Okul numarası";number.autocomplete="off";const hint=document.createElement("small");hint.textContent="Yeni kayıtta boş bırakılırsa okul numarası otomatik oluşturulur.";number.after(hint);
   if(n){
    if(icmalEligible(n))form.append(icmalButton(n,host,()=>void openRow(n.id)));
    const box=document.createElement("section");box.innerHTML="<h4>Veli bağlantıları</h4>";
    for(const g of record.guardians){const b=document.createElement("button");b.type="button";b.className="btn";b.textContent=g.first_name+" "+g.last_name+" · "+g.relationship;b.onclick=()=>editGuardian(inOrg,n.id,g);box.append(b);if(state.role==="owner"){const verify=document.createElement("button");verify.type="button";verify.className="btn";verify.textContent="Yasal veli olarak doğrula";verify.onclick=async()=>{if(!confirm(g.first_name+" "+g.last_name+" için yasal temsilcilik belgelerini kontrol ettiniz mi? Bu işlem mevcut portal talebinin etkinleşmesine yol açabilir."))return;verify.disabled=true;try{await rpc("verify_legal_guardian",inOrg,n.id,{guardian_id:g.id,confirmed:true});if(live()&&verify.isConnected){toast("Yasal veli doğrulandı.");await openRow(n.id);}}catch(err){if(live())toast(errorMessage(err));}finally{verify.disabled=false;}};box.append(verify);const request=document.createElement("button");request.type="button";request.className="btn";request.textContent="Portal erişimi talep et";request.onclick=async()=>{if(!confirm("Bu öğrenci için "+g.first_name+" "+g.last_name+" adına portal erişimi talep edilsin mi? Doğrulanmış yasal veli ve mevcut hesap varsa erişim etkinleşebilir."))return;request.disabled=true;try{await rpc("request_guardian_portal",inOrg,n.id,{guardian_id:g.id});if(live()&&request.isConnected){toast("Portal erişim talebi kaydedildi.");await openRow(n.id);}}catch(err){if(live())toast(errorMessage(err));}finally{request.disabled=false;}};box.append(request);const accounts=document.createElement("button");accounts.type="button";accounts.className="btn";accounts.textContent="Veli hesap yönetimi";accounts.onclick=()=>{if(confirm("Veli hesap merkezine geçilsin mi? Kaydedilmemiş öğrenci değişiklikleri kaybolabilir.")){const main=document.getElementById("eduRoot");if(main)void guardianCenter(main);}};box.append(accounts);}}
    const add=document.createElement("button");add.type="button";add.className="btn";add.textContent="+ Yeni veli ekle";for(const relation of ["Anne","Baba","Diğer"]){const button=document.createElement("button");button.type="button";button.className="btn";button.textContent="+ "+relation+" ekle";button.onclick=()=>editGuardian(inOrg,n.id,null,relation);box.append(button);}form.querySelector(".edu-grid").append(box);box.dataset.regSection="1";const tabs=form.querySelector(".edu-reg-tabs");const refresh=()=>{box.hidden=tabs.children[1].getAttribute("aria-pressed")!=="true";};new MutationObserver(refresh).observe(tabs.children[1],{attributes:true,attributeFilter:["aria-pressed"]});refresh();
   }
  }
  el("new").disabled=true;note.textContent="Kurumlar yükleniyor…";
  try{setup=await rpc("setup");if(!live())return;
   org.innerHTML=choice(setup.organizations,o=>o.name,"Kurum seçiniz");year.innerHTML=choice(setup.years,y=>y.name,"Tüm yıllar");year.value="";
   const rerun=()=>{clear();offset=0;el("new").disabled=!org.value;void loadRows();};
   org.onchange=()=>{saveRegistrarOrg(uid,org.value);rerun();};year.onchange=rerun;el("search").onsubmit=ev=>{ev.preventDefault();rerun();};
   el("new").onclick=()=>{if(org.value){++rev;editStudent(org.value,null);}};
   el("prev").onclick=()=>{offset=Math.max(0,offset-50);void loadRows();};el("next").onclick=()=>{offset+=50;void loadRows();};
   const preferred=savedRegistrarOrg(uid);org.value=setup.organizations.some(o=>o.id===preferred)?preferred:"";rerun();if(ownerEntry){const close=document.createElement("button");close.type="button";close.className="btn";close.textContent="Kapat";close.onclick=()=>root.remove();root.prepend(close);if(org.value)el("new").click();}
  }catch(err){if(live())note.textContent=errorMessage(err);}
 }
 async function openSheetImportInbox(root){
  const box=document.createElement("section");box.className="panel";
  box.innerHTML='<h2>İcmal aktarım kutusu</h2><p class="small muted">Google Sheets’teki tek taraflı değişiklikler burada incelemeye gelir. Onaylamadan öğrenci kaydına yazılmaz.</p><p role="status" aria-live="polite">Bekleyen taslaklar yükleniyor…</p><div data-sheet-drafts></div><div class="actions"><button type="button" class="btn" data-refresh>Yenile</button><a class="btn" href="?view=ogrenci-kayit">Öğrenci kayıt merkezine dön</a></div>';
  root.replaceChildren(box);
  const note=box.querySelector('[role="status"]'),list=box.querySelector("[data-sheet-drafts]"),b=box.querySelector("[data-refresh]"),uid=state.user?.id;
  const fits=id=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id??"");
  const render=async()=>{
   b.disabled=true;list.replaceChildren();note.textContent="Bekleyen taslaklar yükleniyor…";
   try{
    const r=await sb.rpc("edu_sheet_list_import_v3",{p_workspace:WS});
    if(!box.isConnected||state.user?.id!==uid)return;
    if(r.error||!Array.isArray(r.data))throw Error();
    const rows=r.data.filter(x=>fits(x.id)&&Number.isSafeInteger(x.fields)&&x.fields>0&&x.fields<=40);
    note.textContent=rows.length?rows.length+" aktarım taslağı bekliyor.":"Bekleyen aktarım taslağı yok.";
    for(const x of rows){
     const btn=document.createElement("button");btn.type="button";btn.className="btn";
     btn.textContent=(x.student_number?"Okul no "+x.student_number:"Öğrenci kaydı")+" · "+x.fields+" alanı incele";
     btn.onclick=()=>{history.replaceState(null,"","?view=ogrenci-kayit#icmalDraft="+x.id);openReviewedSheetDraft(root,x.id);};
     list.append(btn);
    }
   }catch{if(box.isConnected)note.textContent="Aktarım kutusu yüklenemedi.";}finally{if(box.isConnected)b.disabled=false;}
  };
  b.onclick=render;await render();
 }
 async function openReviewedSheetDraft(root,draft){
  const section=document.createElement("section");section.className="panel";
  section.innerHTML='<h2>Sheets aktarımını incele</h2><p class="small muted">Gönderilen alanları karşılaştırın. Onaylamadan öğrenci kaydı değişmez.</p><p role="status" aria-live="polite">Taslak yükleniyor…</p><div data-draft-fields></div><div class="actions"><button type="button" class="btn primary" data-apply hidden>Bu değişiklikleri Ortak Takip’e uygula</button><a class="btn" href="?view=ogrenci-kayit">Öğrenci kayıt merkezine dön</a></div>';
  root.replaceChildren(section);
  const status=section.querySelector('[role="status"]'),list=section.querySelector("[data-draft-fields]"),apply=section.querySelector("[data-apply]");
  const uid=state.user?.id, current=()=>section.isConnected&&state.user?.id===uid;
  const call=async action=>{const r=await sb.rpc("edu_sheet_resolve_import_v3",{p_workspace:WS,p_draft:draft,p_action:action});if(r.error)throw Error();return r.data;};
  const unavailable=r=>r?.status==="stale"?"Ortak Takip kaydı değişmiş. Üzerine yazılmadı. Sheets’ten yeni bir taslak hazırlayın.":"Taslak bulunamadı, süresi doldu veya bu hesaba açık değil.";
  try{
   const r=await call("peek");if(!current())return;
   if(r?.status!=="ready"){status.textContent=unavailable(r);return;}
   const entries=Object.entries(r.patch??{});
   if(!entries.length){status.textContent="Uygulanacak değişiklik yok.";return;}
   status.textContent=[r.student,r.student_number].filter(Boolean).join(" · ")+" — "+entries.length+" alan";
   const tags=Object.fromEntries(eduSheetFields.map(([k,label])=>[k,label]));
   for(const [k,value] of entries){
    const row=document.createElement("section"), title=document.createElement("h3"),old=document.createElement("p"),next=document.createElement("p");
    title.textContent=tags[k]??"İcmal alanı";
    old.textContent="Ortak Takip: "+(r.expected?.[k]||"(boş)");
    next.textContent="Google Sheets: "+(value||"(boş)");
    old.style.whiteSpace=next.style.whiteSpace="pre-wrap";row.append(title,old,next);list.append(row);
   }
   apply.hidden=false;apply.onclick=async()=>{
    if(!current()||apply.disabled)return;apply.disabled=true;status.textContent="Çakışma yeniden kontrol ediliyor…";
    try{
     const out=await call("apply");if(!current())return;
     if(out?.status==="updated"){
      list.replaceChildren();apply.hidden=true;status.textContent="Onayladığınız alanlar Ortak Takip’e kaydedildi. Korumalı İcmal saatlik yenilemede güncellenir.";
      history.replaceState(null,"","?view=ogrenci-kayit");
     }else{
      apply.hidden=true;status.textContent=["duplicate","invalid","unknown_class","shared_profile"].includes(out?.status)?"Değerler doğrulanamadı. Hiçbir alan yazılmadı.":unavailable(out);
     }
    }catch{if(current()){apply.hidden=true;status.textContent="Sonuç doğrulanamadı. Tekrar uygulamadan önce öğrenci kaydını kontrol edin.";}}
   };
  }catch{if(current())status.textContent="Aktarım taslağına erişilemedi.";}
 }
 async function mount(){
 const root=document.getElementById("eduRoot");if(!root)return;
 const importHash=new URLSearchParams(location.hash.slice(1));
 const review=importHash.get("icmalDraft");
 if(state.role==="owner"&&state.user?.id==="b947b258-c535-4cb1-94ea-7e8d73fade9d"&&importHash.get("icmalKutu")==="1"){await openSheetImportInbox(root);return;}
 if(state.role==="owner"&&state.user?.id==="b947b258-c535-4cb1-94ea-7e8d73fade9d"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(review??"")){await openReviewedSheetDraft(root,review);return;}
 if(state.role!=="owner"){await mountRegistrar(root);return;}
 const source=pendingSource?.user===state.user?.id?pendingSource:null;pendingSource=null;if(source)kind=source.kind;
 root.innerHTML='<style>#eduRoot{max-width:1100px;margin:auto}#eduRoot .edu-photo-zoom{padding:0;background:transparent;border:1px solid transparent;border-radius:8px;cursor:zoom-in;line-height:0;flex-shrink:0}#eduRoot .edu-photo-zoom:focus-visible{outline:2px solid #2563eb;outline-offset:3px}#eduRoot .edu-photo-zoom img{display:block}#eduRoot .edu-photo-view{box-sizing:border-box;max-width:calc(100vw - 24px);max-height:calc(100dvh - 24px);padding:12px;border:0;border-radius:12px;background:var(--card,#fff);color:inherit;overflow:auto}#eduRoot .edu-photo-view::backdrop{background:rgba(0,0,0,.72)}#eduRoot .edu-photo-view img{width:min(540px,calc(100vw - 52px));max-height:72vh;max-height:72dvh;object-fit:contain;margin:auto;display:block}#eduRoot .edu-photo-view img[hidden]{display:none}#eduRoot .edu-photo-view header{display:flex;justify-content:flex-end;margin-bottom:8px}#eduRoot .edu-photo-view header button{min-height:44px}#eduRoot:has(:is(#eduRegistryPanel,#eduRenewPanel)) :is(#eduList,#eduSearch,#eduFilters,#eduListMode,#eduCardMode){display:none}:is(#eduRegistryPanel,#eduRenewPanel) .edu-view{flex-wrap:wrap;justify-content:flex-start}#eduRegistryPanel .edu-report-scroll{max-width:100%;overflow-x:auto;margin-bottom:14px}#eduRegistryPanel table{width:100%;border-collapse:collapse;font-size:14px}#eduRegistryPanel th,#eduRegistryPanel td{text-align:left;border-bottom:1px solid #cbd5e1;padding:8px;white-space:nowrap}#eduRegistryPanel th{font-weight:700}#eduRoot .edu-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px}#eduRoot label{display:grid;gap:5px}#eduRoot input{width:100%;min-width:0;box-sizing:border-box}#eduRoot article{border:1px solid #cbd5e1;border-radius:12px;padding:14px;overflow-wrap:anywhere}#eduRoot form{margin:16px 0}#eduRoot .edu-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:8px 0 14px}#eduRoot .edu-nav .btn{min-width:0;min-height:44px;font-size:14px;padding:9px 6px;white-space:normal;margin:0}#eduRoot .edu-nav [aria-pressed="true"]{background:#d5eeed;color:#115e68;border-color:#80bdbb}#eduRoot #eduNew{grid-column:1/-1}#eduRoot #eduSearch{display:flex;align-items:end;gap:8px;margin:12px 0}#eduRoot #eduSearch label{flex:1;min-width:0;font-size:13px}#eduRoot #eduSearch .btn{margin:0;min-height:44px}#eduRoot #eduForm:not(:empty){background:var(--card,#fff);border:1px solid #cbd5e1;border-radius:14px;padding:14px;margin:12px 0}#eduRoot input[type=checkbox]{width:auto}#eduRoot .edu-ocr{border:1px solid #cbd5e1;border-radius:10px;padding:10px;margin:12px 0}#eduRoot .edu-ocr summary{cursor:pointer;font-weight:600}#eduRoot .edu-view{display:flex;gap:8px;justify-content:flex-end;margin:8px 0}#eduRoot .edu-view .btn{margin:0;min-height:40px}#eduRoot .edu-view [aria-pressed="true"]{background:#d5eeed;color:#115e68;border-color:#80bdbb}#eduRoot #eduList.edu-list-mode{grid-template-columns:minmax(0,1fr);gap:6px}#eduRoot .edu-list-mode article{padding:8px 12px}#eduRoot .edu-profile-summary{display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer;min-height:44px;list-style:none}#eduRoot .edu-profile-summary::-webkit-details-marker{display:none}#eduRoot .edu-profile-summary small{display:block;font-size:12px;font-weight:400;margin-top:3px}#eduRoot .edu-profile-summary .edu-chevron{flex-shrink:0}#eduRoot details[open]>.edu-profile-summary .edu-chevron{transform:rotate(90deg)}#eduRoot .edu-ocr p{font-size:13px;margin:8px 0}@media(min-width:700px){#eduRoot .edu-nav{grid-template-columns:repeat(3,minmax(0,1fr))}#eduRoot #eduNew{grid-column:auto}}#eduRoot .edu-home-head{display:flex;align-items:center;gap:14px;background:#102744;color:#fff;padding:18px;border-radius:14px;margin-bottom:14px}#eduRoot .edu-home-head b{font-size:25px;border:1px solid #fff;border-radius:9px;padding:8px}#eduRoot .edu-home-head small{display:block;color:#dce6f4;margin-top:4px}#eduRoot .edu-nav .btn{min-height:58px;border-radius:10px}#eduRoot .edu-nav #eduNew{grid-column:1/-1;grid-row:1;background:#102744;color:#fff}#eduRoot .edu-nav #eduRegistry{border-color:#268c9d}#eduRoot .edu-home-label{font-size:13px;font-weight:600;margin:12px 0 4px}</style><header class="edu-home-head"><b>EK</b><div><strong>Öğrenci Yönetim Merkezi</strong><small>Elit Eğitim Kurumları</small></div></header><div class="edu-home-label">Öğrenci Merkezi ana menüsü</div><div class="edu-nav"><button class="btn" id="eduStudents" aria-pressed="'+(kind==="students")+'">Öğrenci listeleri</button><button class="btn" id="eduGuardians" aria-pressed="'+(kind==="guardians")+'">Veli merkezi</button><button class="btn primary" id="eduNew">+ Yeni '+(kind==="students"?"öğrenci":"veli")+' profili</button><button class="btn" id="eduGuardianCenter">Veli Hesapları ve Onayları</button><button class="btn" id="eduSetup">Kurum, sınıf ve şubeler</button><button class="btn" id="eduImport">Toplu aktarım</button><button class="btn" id="eduPhotos">Toplu fotoğraf</button><button class="btn" id="eduRegistry">İcmal ve raporlar</button><button class="btn" id="eduRenew">Dönem aktar / Kayıt yenile</button><button class="btn" id="eduAssistant">Yapay zekâ kayıt asistanı</button></div><form id="eduSearch"><label>Ad, soyad, telefon veya kimlik numarası<input name="q" maxlength="100" autocomplete="off"></label><button class="btn">Ara</button></form>'+(kind==="students"?'<details id="eduFilters" style="margin:8px 0"><summary>Öğrenci filtreleri</summary><div class="edu-grid" style="margin:8px 0"><label>Profil durumu<select name="profile_status"><option value="">Arşiv dışı tümü</option><option value="active">Aktif</option><option value="draft">Ön kayıt</option><option value="passive">Pasif</option><option value="archived">Arşivlendi</option><option value="all">Tümü</option></select></label><label>Eğitim yılı<select name="year"><option value="">Tümü</option></select></label><label>Okul numarası<input name="number" maxlength="50"></label><label>Sınıf<input name="grade" maxlength="50"></label><label>Şube<input name="section" maxlength="50"></label><label>Grup<input name="group" maxlength="100"></label></div><button type="button" class="btn" data-apply>Filtrele</button> <button type="button" class="btn" data-clear>Temizle</button></details>':"")+'<div class="edu-view" role="group" aria-label="Görünüm"><button type="button" class="btn" id="eduListMode">☰ Liste</button><button type="button" class="btn" id="eduCardMode">▦ Kart</button></div><div id="eduForm"></div><div id="eduList" class="edu-grid" aria-live="polite"></div>';
 const dashboard=document.createElement("section");dashboard.className="edu-home-dashboard";dashboard.innerHTML='<style>#eduRoot .edu-home-dashboard{margin:12px 0 20px}#eduRoot .edu-home-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}#eduRoot .edu-home-metrics article{min-height:78px}#eduRoot .edu-home-metrics strong{display:block;font-size:28px;color:inherit}#eduRoot .edu-home-dashboard progress{width:100%;accent-color:#315e86;height:14px}#eduRoot .edu-home-dashboard select{width:100%;min-height:42px}</style><div class="edu-grid"><label>Eğitim yılı<select data-home-year></select></label><label>Kurum<select data-home-org></select></label></div><p role="status" data-home-note>Yönetim verileri yükleniyor…</p><div class="edu-home-metrics" data-home-metrics></div><div data-home-capacity></div>';root.querySelector(".edu-home-head").after(dashboard);
 void (async()=>{const y=dashboard.querySelector("[data-home-year]"),o=dashboard.querySelector("[data-home-org]"),note=dashboard.querySelector("[data-home-note]"),metrics=dashboard.querySelector("[data-home-metrics]"),capacity=dashboard.querySelector("[data-home-capacity]");let revision=0;const all=async(table,fields,scope=q=>q)=>{let rows=[];for(let offset=0;offset<50000;offset+=500){const r=await scope(sb.from(table).select(fields).eq("workspace_id",WS)).order("id").range(offset,offset+499);if(r.error)throw r.error;rows.push(...r.data);if(r.data.length<500)return rows;}throw Error("Veri sınırı");};try{const [years,orgs,setting]=await Promise.all([all("edu_years","id,name,start_date,end_date"),all("hr_organizations","id,name"),readActiveYear()]);if(!dashboard.isConnected)return;y.replaceChildren(new Option("Yıl seçin",""),...years.sort((a,b)=>String(b.name).localeCompare(String(a.name))).map(x=>new Option(x.name,x.id)));o.replaceChildren(new Option("Tüm kurumlar",""),...orgs.map(x=>new Option(x.name,x.id)));y.value=activeYearFor(years,setting);const draw=async()=>{const n=++revision;metrics.replaceChildren();capacity.replaceChildren();if(!y.value){note.textContent="Eğitim yılı seçiniz.";return;}note.textContent="Yönetim verileri yükleniyor…";const scope=q=>{q=q.eq("year_id",y.value);return o.value?q.eq("organization_id",o.value):q;};try{const [en,cl]=await Promise.all([all("edu_enrollments","id,student_id,status,organization_id,class_id,registration_date",scope),all("edu_classes","id,capacity,organization_id,grade,section",scope)]);if(n!==revision||!dashboard.isConnected)return;const active=en.filter(x=>x.status==="active"),count=new Set(active.map(x=>x.student_id)).size,known=cl.length>0&&cl.every(x=>Number(x.capacity)>0),cap=cl.reduce((s,x)=>s+Number(x.capacity||0),0);for(const [label,value] of [["Aktif öğrenci",count],["Sınıf / şube",cl.length],["Toplam kontenjan",known?cap:"—"],["Boş kontenjan",known?Math.max(0,cap-active.length):"—"],["Kayıt yenileme","—"],["Ön kayıt",en.filter(x=>x.status==="draft").length]]){const a=document.createElement("article");a.innerHTML="<strong>"+e(value)+"</strong><small>"+e(label)+"</small>";metrics.append(a);}const h=document.createElement("h3");h.textContent="Kontenjan doluluk oranı";capacity.append(h);for(const [label,rs,cs] of [["Genel",active,cl],...orgs.filter(x=>!o.value||x.id===o.value).map(x=>[x.name,active.filter(z=>z.organization_id===x.id),cl.filter(z=>z.organization_id===x.id)])]){const total=cs.reduce((s,x)=>s+Number(x.capacity||0),0),ok=cs.length>0&&cs.every(x=>Number(x.capacity)>0),p=document.createElement("p");p.textContent=label+" · "+rs.length+(ok?" / "+total+" · %"+Math.round(rs.length/total*100):" · Kontenjan tanımsız");capacity.append(p);if(ok){const bar=document.createElement("progress");bar.max=total;bar.value=Math.min(total,rs.length);bar.setAttribute("aria-label",label+" doluluk");capacity.append(bar);}}const distribution=document.createElement("section");distribution.innerHTML="<h3>Sınıf ve yaş grubu dağılımı</h3>";for(const org of orgs.filter(x=>!o.value||x.id===o.value)){const rows=active.filter(x=>x.organization_id===org.id),classes=cl.filter(x=>x.organization_id===org.id),heading=document.createElement("h4");heading.textContent=org.name+" · "+rows.length+" aktif kayıt";distribution.append(heading);for(const cls of classes.sort((a,b)=>String(a.grade).localeCompare(String(b.grade),"tr",{numeric:true})||String(a.section).localeCompare(String(b.section),"tr"))){const count=rows.filter(x=>x.class_id===cls.id).length,p=document.createElement("p");p.textContent=[cls.grade,cls.section].filter(Boolean).join(" / ")+" · "+count+" öğrenci";distribution.append(p);if(Number(cls.capacity)>0){const bar=document.createElement("progress");bar.max=Number(cls.capacity);bar.value=Math.min(count,bar.max);bar.setAttribute("aria-label",p.textContent);distribution.append(bar);}}}const missing=active.filter(x=>!x.class_id).length;if(missing){const p=document.createElement("p");p.textContent="Şubesi belirtilmemiş: "+missing+" öğrenci";distribution.append(p);}const distDetails=document.createElement("details");distDetails.innerHTML="<summary>Sınıf ve yaş grubu dağılımı</summary>";distribution.firstElementChild.remove();distDetails.append(distribution);capacity.append(distDetails);const trend=document.createElement("section");trend.innerHTML="<h3>Kayıt gelişim grafiği</h3><p>Ay bazında kayıt tarihi bulunan aktif ve ön kayıtlar. Yeni kayıt / yenileme ayrımı henüz doğrulanmadı.</p>";const months=new Map();for(const row of en.filter(x=>["active","draft"].includes(x.status))){const month=String(row.registration_date||"").slice(0,7);if(/^\d{4}-\d{2}$/.test(month))months.set(month,(months.get(month)||0)+1);}const max=Math.max(1,...months.values());const chart=document.createElement("div");chart.style.cssText="display:flex;align-items:end;gap:8px;overflow-x:auto;padding:8px 0";for(const [month,count] of [...months].sort()){const item=document.createElement("div");item.style.cssText="flex:0 0 48px;text-align:center;font-size:11px";const number=document.createElement("div");number.textContent=count;const bar=document.createElement("div");bar.style.cssText="margin:4px auto;width:24px;border-radius:4px 4px 0 0;background:#315e86;height:"+Math.max(3,Math.round(count/max*100))+"px";bar.setAttribute("aria-label",month+" "+count+" kayıt");const label=document.createElement("div");label.textContent=month;item.append(number,bar,label);chart.append(item);}trend.append(chart);if(!months.size)trend.append(document.createTextNode("Tarihli kayıt bulunamadı."));const trendDetails=document.createElement("details");trendDetails.innerHTML="<summary>Kayıt tarihleri · geçmiş dahil</summary>";trendDetails.append(trend);capacity.append(trendDetails);const transition=document.createElement("section");transition.innerHTML="<h3>Dönem geçiş analizi</h3>";const transitionDetails=document.createElement("details");transitionDetails.innerHTML="<summary>Dönem geçiş analizi</summary>";transitionDetails.append(transition);capacity.append(transitionDetails);const current=years.find(x=>x.id===y.value),next=years.filter(x=>x.start_date&&current?.start_date&&x.start_date>current.start_date).sort((a,b)=>String(a.start_date).localeCompare(String(b.start_date)))[0];if(!next){transition.append(document.createTextNode("Sonraki eğitim yılı tanımlanmamış."));}else{const caption=document.createElement("p");caption.textContent=current.name+" → "+next.name;transition.append(caption);try{const [future,orgCodes]=await Promise.all([all("edu_enrollments","id,student_id,status,organization_id",q=>q.eq("year_id",next.id).in("status",["active","draft"])),all("hr_organizations","id,code")]);if(n!==revision||!dashboard.isConnected)return;const codes=new Map(orgCodes.map(x=>[x.id,x.code])),futureByStudent=new Map();for(const x of future){if(!futureByStudent.has(x.student_id))futureByStudent.set(x.student_id,[]);futureByStudent.get(x.student_id).push(x);}const scenarios=[["Anaokulu → Anaokulu","elit-anaokulu","elit-anaokulu"],["Anaokulu → İlkokul","elit-anaokulu","elit-ilkokulu"],["İlkokul → İlkokul","elit-ilkokulu","elit-ilkokulu"],["Akşam Lisesi → Akşam Lisesi","elit-aksam-lisesi","elit-aksam-lisesi"]];for(const [label,from,to] of scenarios){const p=document.createElement("p");const source=active.filter(x=>codes.get(x.organization_id)===from);const matched=new Set(source.filter(x=>(futureByStudent.get(x.student_id)||[]).some(z=>codes.get(z.organization_id)===to)).map(x=>x.student_id));p.textContent=label+" · "+(orgCodes.some(x=>x.code===from)&&orgCodes.some(x=>x.code===to)?matched.size+" eşleşen kayıt":"Kurum kodu doğrulanamadı");transition.append(p);}const detail=document.createElement("small");detail.textContent="Yalnızca sonraki yılda aktif veya ön kaydı bulunan öğrenciler; tahmin değildir.";transition.append(detail);}catch{if(n===revision&&dashboard.isConnected)transition.append(document.createTextNode("Geçiş verileri yüklenemedi."));}}if(n!==revision||!dashboard.isConnected)return;note.textContent="Canlı kayıt verileri · Yenileme ayrımı henüz bağlı değil.";}catch{if(n===revision&&dashboard.isConnected)note.textContent="Yönetim verileri yüklenemedi.";}};y.onchange=o.onchange=()=>void draw();await draw();}catch{if(dashboard.isConnected)note.textContent="Kurum ve eğitim yılı bilgileri yüklenemedi.";}})();
 const nav=root.querySelector(".edu-nav");const tiles=[["eduNew","＋","Yeni öğrenci kaydı"],["eduStudents","♙","Öğrenci listeleri"],["eduSetup","▦","Sınıf ve şubeler"],["eduRenew","↻","Kayıt yenileme"],["eduTransferTile","⇄","Dönem aktarma"],["eduRegistry","▤","İcmal merkezi"],["eduGuardianCenter","♧","Veli merkezi"],["eduDocsTile","▧","Evrak ve sözleşmeler"],["eduFinanceTile","₺","Muhasebe bağlantısı"],["eduReportsTile","▥","Rapor ve analizler"],["eduMapTile","⌖","Öğrenci haritası"],["eduAssistant","✦","Yapay zekâ asistanı"]];const actions={eduTransferTile:()=>renewCenter(root),eduReportsTile:()=>registry(root)};for(const [id,glyph,label] of tiles){let b=root.querySelector("#"+id);if(!b){b=document.createElement("button");b.type="button";b.className="btn";b.id=id;if(actions[id])b.onclick=()=>{actions[id]();root.querySelector("#eduForm").scrollIntoView({block:"start"});};else{b.disabled=true;b.title="Entegrasyon bekliyor";}}b.textContent=label;const icon=document.createElement("span");icon.textContent=glyph;icon.setAttribute("aria-hidden","true");icon.style.cssText="display:block;font-size:25px;line-height:1.2;color:#315e86;margin-bottom:7px";b.prepend(icon);if(b.disabled){const s=document.createElement("small");s.textContent=" · Hazırlanıyor";b.append(s);}nav.append(b);}const extras=document.createElement("div");extras.className="edu-nav";const extraTitle=document.createElement("h4");extraTitle.textContent="Diğer yönetim işlemleri";nav.after(extraTitle,extras);for(const id of ["eduGuardians","eduImport","eduPhotos"]){const b=root.querySelector("#"+id);if(b)extras.append(b);} const tileStyle=document.createElement("style");tileStyle.textContent="#eduRoot .edu-nav{grid-template-columns:repeat(2,minmax(0,1fr))}#eduRoot .edu-nav .btn{min-height:88px;background:var(--card,#fff);border:1px solid #cbd5e1;color:inherit;text-align:center}#eduRoot .edu-nav #eduNew{grid-column:auto;grid-row:auto;background:var(--card,#fff);color:inherit}#eduRoot .edu-nav [aria-pressed=true]{border-color:#315e86;background:#e8f0f8;color:#102744}@media(min-width:800px){#eduRoot .edu-nav{grid-template-columns:repeat(4,minmax(0,1fr))}}";root.append(tileStyle);const analysisDetails=document.createElement("details");analysisDetails.innerHTML="<summary>Kontenjan ve ayrıntılı analizler</summary>";const analysisContent=dashboard.querySelector("[data-home-capacity]");analysisContent.before(analysisDetails);analysisDetails.append(analysisContent);const searchForm=root.querySelector("#eduSearch");dashboard.querySelector("[data-home-metrics]").before(searchForm);tileStyle.textContent+="#eduRoot .edu-home-dashboard details{margin:8px 0;padding:10px;border:1px solid #cbd5e1;border-radius:10px}#eduRoot .edu-home-dashboard summary{cursor:pointer;font-weight:600}";
 root.querySelector("#eduStudents").onclick=()=>{kind="students";mount()};root.querySelector("#eduGuardians").onclick=()=>{kind="guardians";mount()};root.querySelector("#eduNew").onclick=async()=>{if(kind!=="students"){form(root);root.querySelector("#eduForm").scrollIntoView({block:"start"});return;}const host=root.querySelector("#eduForm");host.textContent="Kayıt yetkisi kontrol ediliyor…";try{const res=await sb.rpc("edu_registrar_v1",{p_workspace:WS,p_action:"setup"});if(!host.isConnected)return;if(res.error||!res.data?.organizations?.length){host.replaceChildren();form(root);toast("Birleşik kayıt yetkisi doğrulanamadı; mevcut profil formu açıldı.");return;}const panel=document.createElement("section");host.replaceChildren(panel);await mountRegistrar(panel,true);if(host.isConnected)host.scrollIntoView({block:"start"});}catch{if(host.isConnected){form(root);toast("Birleşik kayıt ekranı açılamadı.");}}};root.querySelector("#eduGuardianCenter").onclick=()=>guardianCenter(root);root.querySelector("#eduSetup").onclick=()=>setup(root);root.querySelector("#eduImport").onclick=()=>bulk(root);root.querySelector("#eduPhotos").onclick=()=>bulkPhotos(root);root.querySelector("#eduRegistry").onclick=()=>registry(root);root.querySelector("#eduRenew").onclick=()=>renewCenter(root);root.querySelector("#eduAssistant").onclick=()=>assistantCenter(root);root.querySelector("#eduSearch").onsubmit=ev=>{ev.preventDefault();load(root,new FormData(ev.target).get("q"))};const filters=root.querySelector("#eduFilters");if(filters){try{await loadStudentYears(root)}catch{toast("Eğitim yılları yüklenemedi.")}if(!root.isConnected)return;filters.querySelector("[data-apply]").onclick=()=>load(root,root.querySelector("#eduSearch input").value);filters.querySelector("[data-clear]").onclick=()=>{filters.querySelectorAll("input,select").forEach(i=>i.value="");load(root,root.querySelector("#eduSearch input").value)}}const setMode=mode=>{displayMode=mode;root.querySelector("#eduListMode").setAttribute("aria-pressed",String(mode==="list"));root.querySelector("#eduCardMode").setAttribute("aria-pressed",String(mode==="card"));root.querySelector("#eduList").classList.toggle("edu-list-mode",mode==="list");for(const a of root.querySelectorAll("#eduList article")){const d=a.querySelector("details");if(d)d.open=mode==="card";const summary=a.querySelector("summary");if(summary)summary.style.cursor=mode==="card"?"default":"pointer";}};root.querySelector("#eduListMode").onclick=()=>setMode("list");root.querySelector("#eduCardMode").onclick=()=>setMode("card");setMode(displayMode);await load(root,"",source?.id);if(source&&root.isConnected){const target=root.querySelector("#eduList article details");if(target){target.open=true;target.querySelector("summary")?.focus();target.scrollIntoView({block:"start"});}}
 }
 async function guardianCenter(root){
 const panel=root.querySelector("#eduForm");panel.innerHTML='<h3>Veli Hesapları ve Onayları</h3><div class="edu-grid"><label>Okul türü<select data-g-org><option value="">Okul seçiniz</option></select></label><label>Sınıf / şube<select data-g-class disabled><option value="">Önce okul seçiniz</option></select></label></div><label>Hesap durumu<select data-g-filter><option value="all">Tüm veliler</option><option value="pending">Bağlantı bekleyenler</option><option value="active">Aktif hesaplar</option><option value="passive">Pasif hesaplar</option></select></label><div class="edu-view"><button type="button" class="btn" data-g-all>Tümünü seç</button><button type="button" class="btn" data-g-none>Seçimi kaldır</button><button type="button" class="btn primary" data-g-approve>Seçilenleri onayla</button></div><p data-g-status role="status"></p><div data-g-list></div>';
 const org=panel.querySelector("[data-g-org]"),cls=panel.querySelector("[data-g-class]"),status=panel.querySelector("[data-g-status]"),list=panel.querySelector("[data-g-list]");const filter=panel.querySelector("[data-g-filter]");filter.onchange=()=>cls.onchange();let revision=0,busy=false;const candidates=new Map(),approve=panel.querySelector("[data-g-approve]");const boxes=()=>[...list.querySelectorAll("input[data-g-candidate]")];panel.querySelector("[data-g-all]").onclick=()=>boxes().forEach(x=>x.checked=true);panel.querySelector("[data-g-none]").onclick=()=>boxes().forEach(x=>x.checked=false);approve.onclick=async()=>{if(busy)return;const chosen=boxes().filter(x=>x.checked).map(x=>candidates.get(x.value)).filter(Boolean);if(!chosen.length){status.textContent="Onaya uygun veli seçiniz.";return}if(!confirm(chosen.length+" veli-öğrenci bağlantısı onaylansın mı?"))return;busy=true;approve.disabled=org.disabled=cls.disabled=filter.disabled=true;let ok=0,fail=0;try{for(const x of chosen){try{const r=await sb.rpc("preschool_find_guardian_account",{p_workspace:WS,p_email:x.email});if(r.error||!r.data||r.data!==x.user)throw Error();const session=await sb.auth.getUser();if(session.error||!session.data?.user?.id)throw Error();const z=await sb.from("preschool_guardian_access").insert({workspace_id:WS,student_id:x.student,guardian_id:x.guardian,user_id:r.data,verified_by:session.data.user.id});if(z.error)throw z.error;ok++}catch{fail++}}await cls.onchange();status.textContent=ok+" bağlantı onaylandı, "+fail+" başarısız."}finally{busy=false;approve.disabled=org.disabled=cls.disabled=filter.disabled=false}};const check=r=>{if(r.error)throw r.error;return r.data||[]};
 try{const schools=check(await sb.from("hr_organizations").select("id,code").eq("workspace_id",WS));for(const x of schools)org.add(new Option(x.code,x.id));}catch{status.textContent="Kurumlar yüklenemedi.";return}
 org.onchange=async()=>{const n=++revision;list.replaceChildren();cls.replaceChildren(new Option("Sınıf seçiniz",""));cls.disabled=true;if(!org.value)return;try{const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());const years=check(await sb.from("edu_years").select("id").eq("workspace_id",WS).lte("start_date",today).gte("end_date",today));if(!years.length)throw Error("Aktif eğitim yılı yok.");const rows=check(await sb.from("edu_classes").select("id,grade,section").eq("workspace_id",WS).eq("organization_id",org.value).in("year_id",years.map(x=>x.id)).order("grade"));if(n!==revision)return;for(const x of rows)cls.add(new Option(x.grade+" "+x.section,x.id));cls.disabled=false;status.textContent=rows.length?"":"Sınıf bulunamadı."}catch(e){if(n===revision)status.textContent=e.message}};
 cls.onchange=async()=>{const n=++revision;list.replaceChildren();candidates.clear();if(!cls.value)return;status.textContent="Öğrenciler yükleniyor…";try{const en=check(await sb.from("edu_enrollments").select("student_id").eq("workspace_id",WS).eq("organization_id",org.value).eq("class_id",cls.value).eq("status","active"));const ids=[...new Set(en.map(x=>x.student_id))];if(!ids.length){status.textContent="Öğrenci bulunamadı.";return}const students=check(await sb.from("edu_students").select("id,first_name,last_name").eq("workspace_id",WS).in("id",ids).order("first_name"));const links=check(await sb.from("edu_student_guardians").select("student_id,guardian_id,relationship,legal_guardian,portal_requested").eq("workspace_id",WS).in("student_id",ids));const gids=[...new Set(links.map(x=>x.guardian_id))];const guardians=gids.length?check(await sb.from("edu_guardians").select("id,first_name,last_name,email,phone").eq("workspace_id",WS).in("id",gids)):[];const access=check(await sb.from("preschool_guardian_access").select("id,student_id,guardian_id,user_id,active").eq("workspace_id",WS).in("student_id",ids));if(n!==revision)return;for(const st of students){const a=document.createElement("article"),h=document.createElement("strong");h.textContent=st.first_name+" "+st.last_name;a.append(h);const ls=links.filter(x=>x.student_id===st.id);for(const l of ls){const g=guardians.find(x=>x.id===l.guardian_id),ac=access.find(x=>x.student_id===st.id&&x.guardian_id===l.guardian_id),p=document.createElement("p");const accountStatus=ac?.active?"active":ac?"passive":l.legal_guardian&&l.portal_requested?"pending":"other";if(filter.value!=="all"&&filter.value!==accountStatus)continue;p.textContent=(g?g.first_name+" "+g.last_name:"Veli")+" · "+(l.relationship||"")+" · "+(!l.legal_guardian?"Yasal veli değil":ac?.active?"Aktif hesap":ac?"Pasif hesap":l.portal_requested?"Hesap bağlantısı bekliyor":"Portal talebi yok");a.append(p);if(l.legal_guardian&&l.portal_requested&&g&&["elit-anaokulu","elit-ilkokulu"].includes(org.selectedOptions[0]?.textContent)){const actions=document.createElement("div");actions.className="edu-view";const action=(title,fn)=>{const b=document.createElement("button");b.type="button";b.className="btn";b.textContent=title;b.onclick=async()=>{if(busy||n!==revision||!confirm(title+" işlemi "+g.first_name+" "+g.last_name+" için yapılsın mı?"))return;busy=true;b.disabled=true;try{await fn()}catch(e){status.textContent=e.message||"İşlem tamamlanamadı."}finally{busy=false;b.disabled=false}};actions.append(b)};if(accountStatus==="pending"&&g.email)action("Hesap daveti gönder",async()=>{const existing=await sb.rpc("preschool_find_guardian_account",{p_workspace:WS,p_email:g.email});if(existing.error)throw existing.error;if(existing.data){status.textContent="Doğrulanmış hesap mevcut; onay kutusunu kullanınız.";return}const r=await sb.functions.invoke("guardian-invite",{body:{workspace_id:WS,student_id:st.id,guardian_id:g.id}});if(r.error||r.data?.status!=="invited")throw Error("Davet gönderilemedi; hesap ve e-posta ayarlarını kontrol ediniz.");status.textContent="Hesap daveti gönderildi."});if(ac?.active&&g.email)action("Şifre yenileme bağlantısı gönder",async()=>{const r=await sb.auth.resetPasswordForEmail(g.email,{redirectTo:"https://takip.elitkoleji.com.tr/veli.html"});if(r.error)throw r.error;status.textContent="Şifre yenileme talebi alındı."});if(ac?.active&&g.phone){let phone=String(g.phone).replace(/\D/g,"");if(phone.length===11&&phone.startsWith("0"))phone="90"+phone.slice(1);else if(phone.length===10)phone="90"+phone;if(/^90[1-9]\d{9}$/.test(phone)){const a=document.createElement("a");a.className="btn";a.target="_blank";a.rel="noopener noreferrer";a.textContent="WhatsApp · Giriş adresi";a.href="https://wa.me/"+phone+"?text="+encodeURIComponent("Elit Koleji Veli Portalı giriş adresiniz: https://takip.elitkoleji.com.tr/veli.html");actions.append(a)}}if(actions.childNodes.length)p.append(actions)}if(ac){const toggle=document.createElement("button");toggle.type="button";toggle.className="btn";toggle.textContent=ac.active?"Pasife al":"Etkinleştir";toggle.disabled=!ac.active&&(!l.legal_guardian||!l.portal_requested);toggle.onclick=async()=>{if(busy||!confirm(ac.active?"Bu öğrenciye veli erişimi kapatılsın mı?":"Bu öğrenciye veli erişimi yeniden açılsın mı?"))return;busy=true;toggle.disabled=true;try{if(!ac.active){const r=await sb.rpc("preschool_find_guardian_account",{p_workspace:WS,p_email:g?.email||""});if(r.error||r.data!==ac.user_id)throw Error("Doğrulanmış hesap eşleşmedi.")}const r=await sb.from("preschool_guardian_access").update({active:!ac.active}).eq("workspace_id",WS).eq("id",ac.id).eq("active",ac.active).select("id");if(r.error)throw r.error;if(r.data?.length!==1)throw Error("İşlem uygulanmadı.");await cls.onchange();status.textContent=ac.active?"Veli bağlantısı pasife alındı.":"Veli bağlantısı etkinleştirildi."}catch(e){status.textContent=e.message;toggle.disabled=false}finally{busy=false}};p.append(toggle)}if(accountStatus==="pending"&&g?.email&&["elit-anaokulu","elit-ilkokulu"].includes(org.selectedOptions[0]?.textContent)){const r=await sb.rpc("preschool_find_guardian_account",{p_workspace:WS,p_email:g.email});if(n!==revision)return;if(!r.error&&r.data){const key=st.id+":"+l.guardian_id; candidates.set(key,{student:st.id,guardian:l.guardian_id,email:g.email,user:r.data});const label=document.createElement("label"),cb=document.createElement("input");cb.type="checkbox";cb.dataset.gCandidate="1";cb.value=key;cb.checked=true;label.append(cb,document.createTextNode("Onaya seç"));p.append(label)}else p.append(document.createTextNode(" · Doğrulanmış hesap bulunamadı"))}}if(!ls.length&&filter.value==="all")a.append(document.createTextNode(" — Veli eşleştirilmemiş"));if(filter.value==="all"||a.querySelector("p"))list.append(a)}status.textContent=students.length+" öğrenci listelendi."}catch(e){if(n===revision)status.textContent="Liste yüklenemedi: "+e.message}};
 panel.scrollIntoView({behavior:"smooth",block:"start"});
 }
 async function load(root,q,exactId){const n=++seq,k=kind,el=root.querySelector("#eduList");el.textContent="Yükleniyor…";let query=sb.from("edu_"+k).select("id,first_name,last_name,phone,email"+(k==="students"?",profile_status":"")).eq("workspace_id",WS).order("last_name").limit(100);const f=root.querySelector("#eduFilters");const fv=key=>f?.querySelector('[name="'+key+'"]')?.value.trim()||"";if(exactId)query=query.eq("id",exactId);if(k==="students"){const ps=fv("profile_status");if(!ps)query=query.neq("profile_status","archived");else if(ps!=="all")query=query.eq("profile_status",ps)}const number=fv("number"),grade=fv("grade"),section=fv("section"),groupFilter=fv("group"),yearFilter=fv("year");if(k==="students"&&(number||grade||section||groupFilter||yearFilter)){try{let eq=sb.from("edu_enrollments").select("student_id").eq("workspace_id",WS).in("status",["active","draft"]);if(yearFilter)eq=eq.eq("year_id",yearFilter);if(number)eq=eq.eq("student_number",number);if(groupFilter)eq=eq.eq("group_name",groupFilter);if(grade||section){let cq=sb.from("edu_classes").select("id").eq("workspace_id",WS);if(grade)cq=cq.eq("grade",grade);if(section)cq=cq.eq("section",section);const cr=await cq.limit(1000);if(cr.error||cr.data.length>=1000)throw Error();if(!cr.data.length){if(n===seq)el.textContent="Kayıt bulunamadı.";return}eq=eq.in("class_id",cr.data.map(x=>x.id))}const er=await eq.limit(1000);if(er.error||er.data.length>=1000)throw Error();const ids=[...new Set(er.data.map(x=>x.student_id))];if(!ids.length){if(n===seq)el.textContent="Kayıt bulunamadı.";return}if(ids.length>200)throw Error("Daha dar bir filtre seçin.");query=query.in("id",ids)}catch(err){if(n===seq)el.textContent=err.message==="Daha dar bir filtre seçin."?err.message:"Filtre uygulanamadı.";return}}q=String(q||"").trim();if(q){
 const digits=q.replace(/\D/g,""), numeric=/^[0-9+\s().-]+$/.test(q)&&!!digits, phone=numeric?localPhone(q):"";
 if(phone){
  let matches;
  try{const {data,error}=await sb.rpc("edu_phone_lookup_v1",{p_workspace:WS,p_type:k,p_national:phone});if(error||!Array.isArray(data))throw Error();matches=data.map(x=>x.profile_id).filter(Boolean)}
  catch{if(n===seq&&root.isConnected)el.textContent="Telefon araması yapılamadı.";return}
  if(n!==seq||!root.isConnected)return;
  if(!matches.length){el.textContent="Kayıt bulunamadı.";return}
  query=query.in("id",matches);
 }else if(numeric&&/^[1-9][0-9]{10}$/.test(digits)){query=query.eq("identity_no",digits)}
 else if(numeric){
  if(digits.length<3||digits.length>9){el.textContent="Tam telefon veya kimlik numarasını girin.";return}
  query=query.ilike("phone","%"+digits+"%");
 }else{
  const safe=q.replace(/[^\p{L}\p{N} +@._-]/gu,"").replace(/_/g,"");
  if(!safe.trim()){el.textContent="Geçerli arama metni girin.";return}
  const parts=safe.split(/\s+/).filter(Boolean);
  if(parts.length>1){for(const part of parts)query=query.or(["first_name","last_name"].map(f=>f+".ilike.*"+part+"*").join(","))}
  else if(safe.includes("@")){query=query.eq("email",safe)}
  else query=query.or(["first_name","last_name"].map(f=>f+".ilike.*"+safe+"*").join(","));
 }
}const {data,error}=await query;if(n!==seq||!root.isConnected)return;el.innerHTML="";if(error){el.textContent="Kayıtlar yüklenemedi.";return}if(!data.length){el.textContent="Kayıt bulunamadı.";return}let enrollments=[],classes=[],lookupFailed=false;if(k==="students"){try{const res=await sb.from("edu_enrollments").select("id,student_id,class_id,organization_id,year_id,group_name,student_number,status,registration_date").eq("workspace_id",WS).in("student_id",data.map(x=>x.id)).in("status",["active","draft"]).order("registration_date",{ascending:false}).limit(1000);if(res.error||res.data.length>=1000)throw Error();enrollments=res.data.filter(x=>!yearFilter||x.year_id===yearFilter);const ids=[...new Set(enrollments.map(x=>x.class_id).filter(Boolean))];if(ids.length){const c=await sb.from("edu_classes").select("id,grade,section").eq("workspace_id",WS).in("id",ids);if(c.error)throw Error();classes=c.data}}catch{lookupFailed=true}}if(n!==seq||!root.isConnected)return;for(const x of data){const a=document.createElement("article");const matches=enrollments.filter(z=>z.student_id===x.id);const active=matches.filter(z=>z.status==="active");const current=active.length?active:matches;const info=lookupFailed?"Okul bilgisi yüklenemedi":current.length?current.map(z=>{const cl=classes.find(c=>c.id===z.class_id);return "Okul no: "+(z.student_number||"—")+" · Sınıf: "+(cl?.grade||"—")+" · Şube: "+(cl?.section||"—")+" · Grup: "+(z.group_name||"—")+(z.status==="draft"?" (Taslak)":"")}).join(" / "):"Okul no: — · Sınıf: — · Şube: — · Grup: —";const detail=document.createElement("details");detail.open=displayMode==="card";const summary=document.createElement("summary");summary.className="edu-profile-summary";summary.innerHTML="<span><strong>"+e(x.first_name+" "+x.last_name)+"</strong><small>"+e(k==="students"?(profileStatuses[x.profile_status]||"")+" · "+info:x.phone||"Telefon yok")+"</small></span><span class=\"edu-chevron\" aria-hidden=\"true\">›</span>";summary.onclick=ev=>{if(displayMode==="card")ev.preventDefault()};if(k==="students"){const img=document.createElement("img");img.alt="";img.loading="lazy";img.style.cssText="width:36px;height:48px;object-fit:contain;border-radius:6px;flex-shrink:0";const zoom=document.createElement("button");zoom.type="button";zoom.className="edu-photo-zoom";zoom.hidden=true;zoom.setAttribute("aria-label","Öğrenci fotoğrafını büyüt");zoom.append(img);summary.prepend(zoom);bindPhotoZoom(zoom,x.id);img.onerror=()=>{zoom.hidden=true};sb.storage.from("edu-student-photos").createSignedUrl(photoPath(x.id),60).then(({data,error})=>{if(!error&&data?.signedUrl&&img.isConnected){img.src=data.signedUrl;zoom.hidden=false}}).catch(()=>{});}detail.append(summary);const body=document.createElement("div");if(k==="students"&&x.phone){const p=document.createElement("p");p.textContent=x.phone;body.append(p)}if(x.email){const p=document.createElement("p");p.textContent=x.email;body.append(p)}detail.append(body);a.append(detail);a.style.minWidth="0";a.style.overflowWrap="anywhere";const group=()=>{const g=document.createElement("div");g.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px";body.append(g);return g};const actions=group();const contact=group();const add=(g,l)=>{l.style.cssText="display:flex;align-items:center;justify-content:center;min-width:0;width:100%;box-sizing:border-box;white-space:normal;overflow-wrap:normal;text-align:center;text-decoration:none;padding:10px 5px;font-size:14px;line-height:1.25;margin:0;min-height:42px";g.append(l)};const family=document.createElement("button");family.type="button";family.className="btn";family.textContent=k==="students"?"Veli bağlantıları":"Bağlı öğrenciler";family.onclick=()=>k==="students"?links(root,x):linkedStudents(root,x);add(actions,family);const edit=document.createElement("button");edit.className="btn";edit.textContent="Düzenle";edit.onclick=()=>editProfile(root,k,x.id);add(actions,edit);const icmal=current.find(icmalEligible);if(icmal){const host=root.querySelector("#eduForm");add(actions,icmalButton(icmal,host,()=>host.replaceChildren()));}const phone=String(x.phone||"").replace(/[^0-9+]/g,"");if(/^\+?[0-9]{7,15}$/.test(phone)){for(const [label,url] of [["Ara","tel:"+phone],["SMS","sms:"+phone],["WhatsApp","https://wa.me/"+(phone.startsWith("0")?"90"+phone.slice(1):phone.replace(/^\+/,""))]]){const l=document.createElement("a");l.className="btn";l.textContent=label;l.href=url;if(label==="WhatsApp"){l.target="_blank";l.rel="noopener noreferrer"}add(contact,l)}}if(x.email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email)){const l=document.createElement("a");l.className="btn";l.textContent="E-posta";l.href="mailto:"+encodeURIComponent(x.email);add(contact,l)}if(!contact.childElementCount)contact.remove();if(k==="students"){const records=group();const gb=document.createElement("button");gb.className="btn";gb.textContent="Grup düzenle";gb.onclick=()=>editGroup(root,x);add(records,gb);const h=document.createElement("button");h.className="btn";h.textContent="Kayıt geçmişi";h.onclick=()=>history(root,x);add(records,h);const doc=document.createElement("button");doc.className="btn";doc.textContent="Belge merkezi";doc.onclick=()=>documents(root,x);add(records,doc);const ar=document.createElement("button");ar.className="btn";ar.textContent="Evrak arşivi";ar.onclick=()=>archive(root,x);add(records,ar)}el.append(a)}}
 function form(root){const k=kind,el=root.querySelector("#eduForm");const field=([f,l])=>'<label>'+l+'<input name="'+f+'" '+(["first_name","last_name"].includes(f)?"required":"")+(f==="identity_no"?' pattern="[0-9]{11}" inputmode="numeric" maxlength="11"':f==="email"?' type="email"':' maxlength="250"')+'></label>';el.innerHTML='<form><h3>'+(k==="students"?"Yeni öğrenci profili":"Yeni veli profili")+'</h3><p data-step aria-live="polite"></p><progress max="3" value="1" style="width:100%"></progress><section data-page="0"><div class="edu-grid">'+fields.slice(0,3).map(field).join("")+(k==="students"?'<label>Doğum tarihi<input name="birth_date" type="date"></label>':'')+'</div></section><section data-page="1" hidden><div class="edu-grid">'+fields.slice(3).map(field).join("")+'</div></section><section data-page="2" hidden><div data-review></div><p>Bu işlem kişi profili oluşturur. Kurum ve sınıf kaydı ayrıca yapılır.</p></section><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:16px"><button type="button" class="btn" data-back>Geri</button><button type="button" class="btn primary" data-next>İleri</button><button type="submit" class="btn primary" data-save hidden>Kaydet</button><button type="button" class="btn" data-cancel>Vazgeç</button></div><p role="status"></p></form>';const f=el.querySelector("form"),pages=[...f.querySelectorAll("[data-page]")],back=f.querySelector("[data-back]"),next=f.querySelector("[data-next]"),save=f.querySelector("[data-save]"),cancel=f.querySelector("[data-cancel]"),status=f.querySelector('[role="status"]');let step=0,busy=false;attachIdentityReader(f);function show(){pages.forEach((p,i)=>{p.hidden=i!==step;p.style.display=i===step?"":"none"});f.querySelector("[data-step]").textContent="Adım "+(step+1)+" / 3 · "+["Kimlik bilgileri","İletişim ve adres","Kontrol ve onay"][step];f.querySelector("progress").value=step+1;back.disabled=step===0;next.hidden=step===2;next.style.display=step===2?"none":"";save.hidden=step!==2;save.style.display=step===2?"":"none";if(step===2){const review=f.querySelector("[data-review]");review.replaceChildren();for(const [key,label] of [...fields,...(k==="students"?[["birth_date","Doğum tarihi"]]:[])]){const p=document.createElement("p");p.textContent=label+": "+(f.elements.namedItem(key)?.value||"—");review.append(p)}}}function valid(i){for(const x of pages[i].querySelectorAll("input:not([type=file])"))if(!x.reportValidity())return false;return true}next.onclick=()=>{if(!busy&&valid(step)){step++;show()}};back.onclick=()=>{if(!busy&&step>0){step--;show()}};cancel.onclick=()=>{if(!busy)el.replaceChildren()};f.onsubmit=async ev=>{ev.preventDefault();if(busy||state.role!=="owner")return;if(step!==2){next.click();return}const row={workspace_id:WS,...(k==="students"?{profile_status:"draft"}:{})};for(const [key,val] of new FormData(f))row[key]=String(val).trim()||null;busy=true;save.disabled=true;back.disabled=true;cancel.disabled=true;try{const {error}=await sb.from("edu_"+k).insert(row);if(error){status.textContent=error.code==="23505"?"Bu kimlik numarası zaten kayıtlı.":"Kayıt kaydedilemedi.";return}toast("Profil kaydedildi");el.replaceChildren();await load(root,"")}catch{status.textContent="Kayıt kaydedilemedi."}finally{busy=false;save.disabled=false;back.disabled=false;cancel.disabled=false}};show()}

 const opts=(rows,label)=>'<option value="">Seçiniz</option>'+rows.map(x=>'<option value="'+e(x.id)+'">'+e(label(x))+'</option>').join("");
 const name=x=>x.first_name+" "+x.last_name;
 const get=async(table,cols)=>{const {data,error}=await sb.from(table).select(cols).eq("workspace_id",WS).limit(1000);if(error)throw Error("Veriler yüklenemedi.");return data||[]};
 function editor(root,title,html,save){const el=root.querySelector("#eduForm");el.innerHTML='<form><h3>'+e(title)+'</h3><div class="edu-grid">'+html+'</div><button class="btn primary">Kaydet</button> <button type="button" class="btn" data-close>Kapat</button><p role="status"></p></form>';const f=el.querySelector("form");el.querySelector("[data-close]").onclick=()=>el.replaceChildren();f.onsubmit=async ev=>{ev.preventDefault();if(state.role!=="owner")return;const b=f.querySelector("button");b.disabled=true;try{await save(Object.fromEntries(new FormData(f)));toast("Kaydedildi");el.replaceChildren()}catch(err){f.querySelector('[role="status"]').textContent=err.message||"İşlem başarısız."}finally{b.disabled=false}}}
 const select=(key,label,options,required=true)=>'<label>'+label+'<select name="'+key+'" '+(required?"required":"")+'>'+options+'</select></label>';
 const input=(key,label,type="text")=>'<label>'+label+'<input name="'+key+'" type="'+type+'" required></label>';
 async function insert(table,row){const {error}=await sb.from(table).insert({workspace_id:WS,...row});if(error)throw Error(error.code==="23505"?"Bu kayıt zaten mevcut.":"Kayıt yapılamadı. Bilgileri kontrol edin.")}
 
 function localPhone(v){
  const digits=String(v??"").replace(/\D/g,"");
  return /^(?:(?:0090|90)0?|0)?[1-9][0-9]{9}$/.test(digits)?digits.slice(-10):"";
 }
 async function linkedStudents(root,guardian){
  const host=root.querySelector("#eduForm"), panel=document.createElement("section");
  host.replaceChildren(panel);
  panel.innerHTML='<h3>Bağlı öğrenciler</h3><p data-guardian></p><p role="status">Öğrenci bağlantıları yükleniyor…</p><button type="button" class="btn" data-close>Kapat</button><div class="edu-grid" data-cards></div>';
  panel.querySelector("[data-guardian]").textContent=name(guardian);
  panel.querySelector("[data-close]").onclick=()=>panel.remove();
  panel.scrollIntoView?.({block:"start",behavior:"smooth"});
  const note=panel.querySelector('[role="status"]'), scope=t=>sb.from(t);
  async function scoped(t,columns,pick){
   const rows=[];
   for(let n=0;panel.isConnected;n+=150){
    const {data,error}=await pick(scope(t).select(columns).eq("workspace_id",WS)).order(t==="edu_student_guardians"?"student_id":"id").range(n,n+149);
    if(error||!Array.isArray(data))throw Error();
    rows.push(...data);if(data.length<150)break;
   }
   return rows;
  }
  try{
   const links=await scoped("edu_student_guardians","student_id,relationship",q=>q.eq("guardian_id",guardian.id));
   if(!panel.isConnected)return;
   const ids=[...new Set(links.map(x=>x.student_id))];
   if(!ids.length){note.textContent="Bu veliye bağlı öğrenci bulunamadı.";return}
   const [years,setting]=await Promise.all([get("edu_years","id,name,start_date,end_date"),readActiveYear()]);
   if(!panel.isConnected)return;
   const active=activeYearFor(years,setting);
   const studs=[],records=[];
   for(let n=0;n<ids.length&&panel.isConnected;n+=60){
    const sub=ids.slice(n,n+60), [a,b]=await Promise.all([
     scoped("edu_students","id,first_name,last_name,profile_status",q=>q.in("id",sub)),
     scoped("edu_enrollments","id,student_id,organization_id,class_id,year_id,status",q=>q.in("student_id",sub).in("status",["active","draft"]))
    ]);
    studs.push(...a);records.push(...b);
   }
   async function identifiers(t,cols,keys){
    const ids=[...new Set(keys.filter(Boolean))], out=[];
    for(let n=0;n<ids.length&&panel.isConnected;n+=60)out.push(...await scoped(t,cols,q=>q.in("id",ids.slice(n,n+60))));
    return new Map(out.map(x=>[x.id,x]));
   }
   const [orgs,classes]=await Promise.all([identifiers("hr_organizations","id,name",records.map(x=>x.organization_id)),identifiers("edu_classes","id,grade,section",records.map(x=>x.class_id))]);
   if(!panel.isConnected)return;
   const yearMap=new Map(years.map(y=>[y.id,y])), cards=panel.querySelector("[data-cards]");
   note.textContent=studs.length+" bağlı öğrenci";
   for(const st of studs.sort((a,b)=>name(a).localeCompare(name(b),"tr"))){
    const card=document.createElement("article"), heading=document.createElement("strong"), rel=document.createElement("p");
    heading.textContent=name(st);
    const ties=[...new Set(links.filter(x=>x.student_id===st.id).map(x=>x.relationship).filter(Boolean))];
    rel.textContent=[...ties,profileStatuses[st.profile_status]].filter(Boolean).join(" · ");card.append(heading,rel);
    const all=records.filter(x=>x.student_id===st.id), thisYear=all.filter(x=>x.year_id===active);
    if(!all.length){const p=document.createElement("p");p.textContent="Aktif veya ön kayıt bulunmuyor.";card.append(p)}
    else{
     const recent=all.slice().sort((a,b)=>String(yearMap.get(b.year_id)?.start_date||"").localeCompare(String(yearMap.get(a.year_id)?.start_date||"")))[0];
     const selected=thisYear.length?thisYear:all.filter(x=>x.year_id===recent.year_id);
     if(!thisYear.length&&active){const p=document.createElement("p");p.textContent="Aktif yılda kayıt yok. Son kayıtlı dönem:";card.append(p)}
     for(const r of selected){
      const p=document.createElement("p"), c=classes.get(r.class_id);
      p.textContent=[orgs.get(r.organization_id)?.name,yearMap.get(r.year_id)?.name,c?c.grade+" / "+c.section:"Sınıf belirtilmemiş",statuses[r.status]].filter(Boolean).join(" · ");card.append(p);
     }
    }
    const open=document.createElement("button");open.type="button";open.className="btn";open.textContent="Öğrenci kartını aç";open.onclick=()=>editProfile(root,"students",st.id);card.append(open);cards.append(card);
   }
  }catch{if(panel.isConnected)note.textContent="Bağlı öğrenciler yüklenemedi."}
 }
 async function links(root,student){try{const [guardians,relations]=await Promise.all([get("edu_guardians","id,first_name,last_name,phone,email,identity_no"),get("edu_student_guardians","student_id,guardian_id,relationship,legal_guardian,payment_responsible")]);if(!root.isConnected)return;const existing=relations.filter(x=>x.student_id===student.id);editor(root,name(student)+" – Veli bağlantıları",'<div>'+existing.map(x=>'<p>'+e(name(guardians.find(g=>g.id===x.guardian_id)||{first_name:"Veli",last_name:""}))+' · '+e(x.relationship)+'</p>').join("")+'</div>'+'<label>Veli Bul<input type="search" data-guardian-search placeholder="Ad, soyad, telefon, T.C. kimlik no veya e-posta"></label><p data-guardian-count aria-live="polite"></p>'+select("guardian_id","Mevcut veli seçiniz",opts(guardians.filter(g=>!existing.some(x=>x.guardian_id===g.id)),g=>name(g)+(g.phone?" · "+g.phone:"")))+select("relationship","Yakınlık",'<option>Anne</option><option>Baba</option><option>Diğer</option>')+'<label>Diğer ise yakınlık derecesi<input name="other_relationship" maxlength="80" placeholder="Örn. Büyükanne, vasi"></label><label><input type="checkbox" name="legal_guardian"> Yasal veli / vasi</label><label><input type="checkbox" name="payment_responsible"> Ödeme sorumlusu</label><label><input type="checkbox" name="pickup_requested"> Teslim alma yetkisi talebi</label><label><input type="checkbox" name="portal_requested"> Veli portalı erişim talebi (yasal veli)</label><label><input type="checkbox" name="notifications_requested"> Okul bildirimlerini alma talebi</label>',async d=>{if(!guardians.some(g=>g.id===d.guardian_id)||existing.some(x=>x.guardian_id===d.guardian_id))throw Error("Yeni bir veli bağlantısı seçiniz.");if(d.portal_requested&&!d.legal_guardian)throw Error("Portal erişimi için yasal veli seçilmelidir.");await insert("edu_student_guardians",{student_id:student.id,guardian_id:d.guardian_id,relationship:d.relationship==="Diğer"?(String(d.other_relationship||"").trim()||"Diğer"):d.relationship,legal_guardian:!!d.legal_guardian,payment_responsible:!!d.payment_responsible,pickup_requested:!!d.pickup_requested,portal_requested:!!d.portal_requested,notifications_requested:!!d.notifications_requested});if(d.portal_requested){try{const r=await sb.from("preschool_guardian_access").select("id,active").eq("workspace_id",WS).eq("student_id",student.id).eq("guardian_id",d.guardian_id);if(r.error)throw r.error;if(r.data.length){alert(r.data.some(x=>x.active)?"Veli mevcut hesabına eşleştirildi.":"Mevcut hesap pasif; yönetimden etkinleştirilmelidir.");return}const person=guardians.find(g=>g.id===d.guardian_id);if(!person?.email){alert("Veli bağlantısı kaydedildi. Portal için e-posta adresi ekleyiniz.");return}const account=await sb.rpc("preschool_find_guardian_account",{p_workspace:WS,p_email:person.email});if(account.error)throw account.error;if(account.data){await insert("preschool_guardian_access",{student_id:student.id,guardian_id:d.guardian_id,user_id:account.data});alert("Mevcut doğrulanmış hesap öğrenciye bağlandı. Çalışan yetkileri değiştirilmedi.");return}const invite=await sb.functions.invoke("guardian-invite",{body:{workspace_id:WS,student_id:student.id,guardian_id:d.guardian_id}});if(invite.error||invite.data?.status!=="invited")throw Error();alert("Veli bağlantısı kaydedildi ve hesap daveti gönderildi.")}catch{alert("Veli bağlantısı kaydedildi. Hesap daveti tamamlanamadı; Veli Hesapları bölümünden kontrol ediniz.")}}});const f=root.querySelector("#eduForm form"),search=f.querySelector("[data-guardian-search]"),sel=f.elements.guardian_id,count=f.querySelector("[data-guardian-count]");const available=guardians.filter(g=>!existing.some(x=>x.guardian_id===g.id));const normalize=x=>String(x||"").toLocaleLowerCase("tr-TR").replace(/\\s+/g," ").trim();const refresh=()=>{const old=sel.value,term=normalize(search.value),digits=term.replace(/\\D/g,"");const matches=available.filter(g=>[name(g),g.email,g.phone,g.identity_no].some(v=>normalize(v).includes(term))||digits.length>=3&&String(g.phone||"").replace(/\\D/g,"").includes(digits));sel.innerHTML=opts(matches,g=>name(g)+(g.phone?" · "+g.phone:""));if(matches.some(g=>g.id===old))sel.value=old;count.textContent=matches.length+" uygun veli bulundu. Kayıt yoksa Veli Kayıtları bölümünden yeni veli ekleyiniz."};search.oninput=refresh;refresh();const add=document.createElement("button");add.type="button";add.className="btn";add.textContent="+ Yeni Veli Ekle";search.closest("label").after(add);add.onclick=()=>{editor(root,"Yeni veli kaydı",'<label>Ad<input name="first_name" required maxlength="100"></label><label>Soyad<input name="last_name" required maxlength="100"></label><label>T.C. kimlik no<input name="identity_no" pattern="[0-9]{11}" maxlength="11" inputmode="numeric"></label><label>Telefon<input name="phone" type="tel"></label><label>E-posta<input name="email" type="email"></label>',async d=>{const email=String(d.email||"").trim().toLowerCase(),identity=String(d.identity_no||"").trim(),phone=String(d.phone||"").replace(/\D/g,"");const current=await get("edu_guardians","id,first_name,last_name,phone,email,identity_no");if(current.some(g=>identity&&g.identity_no===identity||email&&String(g.email||"").trim().toLowerCase()===email||phone.length>=10&&String(g.phone||"").replace(/\D/g,"").slice(-10)===phone.slice(-10)))throw Error("Benzer veli kaydı mevcut. Veli Bul ekranından kontrol ediniz.");await insert("edu_guardians",{first_name:d.first_name.trim(),last_name:d.last_name.trim(),identity_no:identity||null,phone:d.phone.trim()||null,email:email||null});queueMicrotask(()=>{setTimeout(()=>links(root,student),0)})});const back=document.createElement("button");back.type="button";back.className="btn";back.textContent="Veli Bul ekranına dön";root.querySelector("#eduForm form").append(back);back.onclick=()=>links(root,student)};}catch{toast("Veli bağlantıları yüklenemedi.")}}
 const groupInput=(value)=>'<label>Grup (isteğe bağlı)<input name="group_name" maxlength="100" list="eduGroupOptions" value="'+e(value||"")+'" placeholder="Seçin veya yeni grup yazın"></label><datalist id="eduGroupOptions"></datalist>';
 function groupOptions(f,records,org){f.querySelector("datalist").innerHTML=[...new Set(records.filter(x=>x.organization_id===org).map(x=>x.group_name).filter(Boolean))].sort().map(g=>'<option value="'+e(g)+'"></option>').join("")}
 async function editGroup(root,student){try{const [records,orgs,years]=await Promise.all([get("edu_enrollments","id,student_id,organization_id,year_id,status,group_name"),get("hr_organizations","id,name"),get("edu_years","id,name")]);const own=records.filter(x=>x.student_id===student.id&&["active","draft"].includes(x.status));if(!own.length){toast("Önce okul kaydı oluşturun.");return}editor(root,name(student)+" – Grup düzenle",select("enrollment_id","Okul kaydı",opts(own,x=>(orgs.find(o=>o.id===x.organization_id)?.name||"")+" / "+(years.find(y=>y.id===x.year_id)?.name||"")))+groupInput(""),async d=>{const row=own.find(x=>x.id===d.enrollment_id);if(!row)throw Error("Okul kaydı seçin.");const {error}=await sb.from("edu_enrollments").update({group_name:d.group_name.trim()||null}).eq("workspace_id",WS).eq("id",row.id).in("status",["active","draft"]).select("id").single();if(error)throw Error("Grup güncellenemedi.");await load(root,root.querySelector("#eduSearch input").value)});const f=root.querySelector("#eduForm form"),sel=f.elements.enrollment_id;const sync=()=>{const row=own.find(x=>x.id===sel.value);f.elements.group_name.value=row?.group_name||"";groupOptions(f,records,row?.organization_id)};sel.onchange=sync;sync();f.scrollIntoView({block:"nearest"})}catch{toast("Grup bilgileri yüklenemedi.")}}
 function activeYearFor(years,setting,today){
  if(setting&&years.some(y=>y.id===setting))return setting;
  const date=today||new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const hits=years.filter(y=>y.start_date&&y.end_date&&y.start_date<=date&&date<=y.end_date);
  return hits.length===1?hits[0].id:"";
 }
 async function readActiveYear(allowFallback=true){
  try{
   const {data,error}=await sb.from("edu_year_settings").select("active_year_id").eq("workspace_id",WS).maybeSingle();
   if(error)throw Error("Aktif eğitim yılı ayarı okunamadı.");
   return data?.active_year_id||"";
  }catch(err){if(!allowFallback)throw err;return ""}
 }
 async function chooseActiveYear(root){
  const host=root.querySelector("#eduForm"), panel=document.createElement("section");
  host.replaceChildren(panel);panel.innerHTML='<h3>Aktif eğitim yılı</h3><p role="status">Yükleniyor…</p>';
  try{
   let [years,current]=await Promise.all([get("edu_years","id,name,start_date,end_date"),readActiveYear(false)]);
   if(!panel.isConnected)return;
   years.sort((a,b)=>String(b.start_date||"").localeCompare(String(a.start_date||"")));
   const options=opts(years,y=>y.name+" · "+(y.start_date||"—")+" / "+(y.end_date||"—")).replace('>Seçiniz<','>Tarihe göre otomatik<');
   panel.innerHTML='<h3>Aktif eğitim yılı</h3><p>Bu seçim kurumlarınız için varsayılan dönemi belirler; öğrenci kayıtlarını taşımaz, değiştirmez veya silmez. Rapor ekranından başka bir yılı da seçebilirsiniz.</p><form>'+select("default_year","Varsayılan eğitim yılı",options,false)+'<p role="status"></p><button type="submit" class="btn primary">Aktif yıl seçimini kaydet</button> <button type="button" class="btn" data-back>Geri</button></form>';
   const form=panel.querySelector("form"), value=form.elements.namedItem("default_year"), msg=form.querySelector('[role="status"]');
   const title=selected=>{
    const label=years.find(x=>x.id===activeYearFor(years,selected))?.name;
    return label?"Şu an kullanılan dönem: "+label+(selected?".":" (tarihe göre)."):"Tek bir güncel eğitim yılı bulunamadı. Bir yıl seçin.";
   };
   value.value=current;msg.textContent=title(current);
   const back=form.querySelector("[data-back]"),save=form.querySelector('[type="submit"]');
   back.onclick=()=>{if(panel.isConnected)setup(root)};
   form.onsubmit=async ev=>{
    ev.preventDefault();
    if(save.disabled||state.role!=="owner"||!panel.isConnected)return;
    const selected=value.value;
    if(selected&&!years.some(y=>y.id===selected)){msg.textContent="Geçerli bir eğitim yılı seçin.";return}
    if(selected===current){msg.textContent="Seçim zaten kayıtlı. "+title(current);return}
    const next=selected?years.find(y=>y.id===selected).name:"tarihe göre otomatik seçim";
    if(!confirm("Varsayılan eğitim yılı "+next+" olarak değiştirilsin mi? Öğrenci kayıtları değişmez."))return;
    save.disabled=back.disabled=value.disabled=true;
    try{
     const {data,error}=await sb.from("edu_year_settings").upsert({workspace_id:WS,active_year_id:selected||null},{onConflict:"workspace_id"}).select("active_year_id").single();
     if(error||!data)throw Error();
     if(panel.isConnected){
      current=data.active_year_id||"";value.value=current;msg.textContent="Seçim kaydedildi. "+title(current);
      void loadStudentYears(root).catch(()=>{});
     }
    }catch{if(panel.isConnected)msg.textContent="Ayar kaydedilemedi. Yeniden deneyin."}
    finally{save.disabled=back.disabled=value.disabled=false}
   };
  }catch{if(!panel.isConnected)return;panel.innerHTML='<h3>Aktif eğitim yılı</h3><p role="status">Eğitim yılı ayarı yüklenemedi.</p><button type="button" class="btn" data-back>Geri</button>';panel.querySelector("[data-back]").onclick=()=>setup(root)}
 }
 async function loadStudentYears(root){
  const field=root.querySelector('#eduFilters [name="year"]');if(!field)return;
  const previous=field.value;
  const [years,setting]=await Promise.all([get("edu_years","id,name,start_date,end_date"),readActiveYear()]);
  if(!field.isConnected)return;
  const selected=activeYearFor(years,setting);
  field.innerHTML='<option value="">Tüm yıllar ve kayıt açılmamış profiller</option>'+years.map(y=>'<option value="'+e(y.id)+'">'+e(y.name+(y.id===selected?" (aktif)":""))+'</option>').join("");
  field.value=[...field.options].some(x=>x.value===previous)?previous:"";
 }
 async function setup(root){const el=root.querySelector("#eduForm");el.innerHTML='<div class="edu-grid"><button class="btn" data-setup="year">+ Eğitim yılı</button><button class="btn" data-setup="class">+ Sınıf / şube</button><button class="btn" data-setup="enroll">+ Okul kaydı</button><button class="btn" data-manage>Sınıf / şube düzenle</button><button type="button" class="btn" data-active-year>Aktif eğitim yılı</button></div>';el.querySelector("[data-manage]").onclick=()=>manageDefinitions(root);el.querySelector("[data-active-year]").onclick=()=>chooseActiveYear(root);el.querySelectorAll("[data-setup]").forEach(b=>b.onclick=async()=>{try{const k=b.dataset.setup;if(k==="year"){editor(root,"Eğitim yılı",input("name","Eğitim yılı (2026–2027)")+input("start_date","Başlangıç","date")+input("end_date","Bitiş","date"),d=>insert("edu_years",d));return}const [years,orgs,setting]=await Promise.all([get("edu_years","id,name,start_date,end_date"),get("hr_organizations","id,name"),readActiveYear()]);const active=activeYearFor(years,setting);const base=select("organization_id","Kurum",opts(orgs,x=>x.name))+select("year_id","Eğitim yılı",opts(years,x=>x.name+(x.id===active?" (aktif)":"")));if(k==="class"){editor(root,"Sınıf / şube",base+input("grade","Sınıf")+input("section","Şube")+input("capacity","Kontenjan","number"),d=>insert("edu_classes",{...d,capacity:Number(d.capacity)}));el.querySelector('form [name="year_id"]').value=active;return}const [students,classes,groups]=await Promise.all([get("edu_students","id,first_name,last_name"),get("edu_classes","id,grade,section,organization_id,year_id"),get("edu_enrollments","organization_id,group_name")]);editor(root,"Yeni okul kaydı",base+select("student_id","Öğrenci",opts(students,name))+select("class_id","Sınıf / şube",opts(classes,x=>(orgs.find(o=>o.id===x.organization_id)?.name||"")+" / "+(years.find(y=>y.id===x.year_id)?.name||"")+" / "+x.grade+"-"+x.section),false)+input("student_number","Öğrenci numarası")+groupInput(""),async d=>{await insert("edu_enrollments",{...d,group_name:d.group_name.trim()||null,class_id:d.class_id||null,status:"draft"});await load(root,"")});const f=el.querySelector("form");f.elements.year_id.value=active;const sync=()=>{const previous=f.elements.class_id.value;f.elements.class_id.innerHTML=opts(classes.filter(c=>c.organization_id===f.elements.organization_id.value&&c.year_id===f.elements.year_id.value),c=>c.grade+" / "+c.section);if([...f.elements.class_id.options].some(x=>x.value===previous))f.elements.class_id.value=previous;groupOptions(f,groups,f.elements.organization_id.value)};f.elements.organization_id.onchange=sync;f.elements.year_id.onchange=sync;sync()}catch{toast("Tanımlar yüklenemedi.")}})}

 async function manageDefinitions(root){const host=root.querySelector("#eduForm");host.textContent="Yükleniyor…";try{const [years,orgs,classes,records]=await Promise.all([get("edu_years","id,name,start_date,end_date"),get("hr_organizations","id,name"),get("edu_classes","id,organization_id,year_id,grade,section,capacity"),get("edu_enrollments","class_id,status")]);if(records.length>=1000)throw Error("Öğrenci sayısı sınırı aşıldı.");host.innerHTML='<h3>Eğitim yılı ve sınıf yönetimi</h3><button class="btn" data-back>Yeni tanım / geri</button><h4>Eğitim yılları</h4><div data-years></div><h4>Sınıf ve şubeler</h4><div class="edu-grid">'+select("org","Kurum",opts(orgs,x=>x.name),false)+select("year","Eğitim yılı",opts(years,x=>x.name),false)+'</div><div data-classes></div>';host.querySelector("[data-back]").onclick=()=>setup(root);const update=async(table,id,patch)=>{if(state.role!=="owner")throw Error("Yetki yok.");const {error}=await sb.from(table).update(patch).eq("workspace_id",WS).eq("id",id).select("id").single();if(error)throw Error("Tanım güncellenemedi.");setTimeout(()=>{if(root.isConnected)manageDefinitions(root)},0)};const item=(parent,label,action)=>{const row=document.createElement("article");const p=document.createElement("p");p.textContent=label;const b=document.createElement("button");b.className="btn";b.textContent="Düzenle";b.type="button";b.onclick=action;row.append(p,b);parent.append(row)};for(const y of years)item(host.querySelector("[data-years]"),y.name+" · "+y.start_date+" / "+y.end_date,()=>{editor(root,"Eğitim yılını düzenle",input("name","Eğitim yılı")+input("start_date","Başlangıç","date")+input("end_date","Bitiş","date"),async d=>{if(d.start_date>d.end_date||!d.name.trim())throw Error("Geçerli tarih ve ad girin.");await update("edu_years",y.id,d)});const f=host.querySelector("form");for(const k of ["name","start_date","end_date"])f.elements[k].value=y[k]});const org=host.querySelector('[name="org"]'),year=host.querySelector('[name="year"]'),list=host.querySelector("[data-classes]");const draw=()=>{list.replaceChildren();for(const c of classes.filter(x=>(!org.value||x.organization_id===org.value)&&(!year.value||x.year_id===year.value))){const count=records.filter(x=>x.class_id===c.id&&x.status==="active").length;item(list,(orgs.find(o=>o.id===c.organization_id)?.name||"")+" · "+(years.find(y=>y.id===c.year_id)?.name||"")+" · "+c.grade+"-"+c.section+" · "+count+"/"+c.capacity,()=>{editor(root,"Sınıf / şube düzenle",input("grade","Sınıf")+input("section","Şube")+input("capacity","Kontenjan","number"),async d=>{const capacity=Number(d.capacity);if(!Number.isInteger(capacity)||capacity<count||!d.grade.trim()||!d.section.trim())throw Error("Geçerli sınıf, şube ve mevcut öğrenci sayısından az olmayan kontenjan girin.");await update("edu_classes",c.id,{grade:d.grade.trim(),section:d.section.trim(),capacity})});const f=host.querySelector("form");for(const k of ["grade","section","capacity"])f.elements[k].value=c[k]})}if(!list.children.length)list.textContent="Sınıf tanımı bulunamadı."};org.onchange=year.onchange=draw;draw()}catch(err){host.textContent=err.message||"Tanımlar yüklenemedi."}}
 async function bulkPhotos(root){const host=root.querySelector("#eduForm");host.textContent="Yükleniyor…";try{const [orgs,years]=await Promise.all([get("hr_organizations","id,name"),get("edu_years","id,name")]);host.innerHTML='<h3>Toplu öğrenci fotoğrafı</h3><p>Dosya adı okul numarası olmalıdır. Örnek: 125.jpg. En fazla 100 fotoğraf.</p><div class="edu-grid">'+select("organization_id","Kurum",opts(orgs,x=>x.name))+select("year_id","Eğitim yılı",opts(years,x=>x.name))+'</div><input type="file" multiple accept="image/jpeg,image/png,image/webp"><button class="btn" data-preview> Eşleştir ve önizle </button> <button class="btn" data-close>Kapat</button><div data-results></div>';const result=host.querySelector("[data-results]"),file=host.querySelector("input"),org=host.querySelector('[name="organization_id"]'),year=host.querySelector('[name="year_id"]'),preview=host.querySelector("[data-preview]");host.querySelector("[data-close]").onclick=()=>host.replaceChildren();for(const el of [org,year,file])el.onchange=()=>result.replaceChildren();preview.onclick=async()=>{result.replaceChildren();if(!org.value||!year.value||!file.files.length||file.files.length>100){result.textContent="Kurum, eğitim yılı ve 1–100 fotoğraf seçin.";return}preview.disabled=true;try{const scope=[org.value,year.value],files=Array.from(file.files);const q=await sb.from("edu_enrollments").select("student_id,student_number").eq("workspace_id",WS).eq("organization_id",scope[0]).eq("year_id",scope[1]).in("status",["active","draft"]).limit(1000);if(q.error||q.data.length>=1000)throw Error("Kayıtlar eksiksiz alınamadı.");const students=await get("edu_students","id,first_name,last_name,profile_status");if(org.value!==scope[0]||year.value!==scope[1]||!host.contains(result))return;const rows=[],used=new Set();for(const f of files){const number=f.name.replace(/\.[^.]+$/,"").trim();const matches=q.data.filter(x=>x.student_number===number);const student=matches.length===1?students.find(x=>x.id===matches[0].student_id&&x.profile_status!=="archived"):null;const line=document.createElement("p");if(!student||used.has(student.id)){line.textContent=f.name+" — eşleşmedi veya mükerrer";result.append(line);continue}used.add(student.id);const check=document.createElement("input");check.type="checkbox";check.checked=false;line.append(check,document.createTextNode(" "+f.name+" → "+name(student)));result.append(line);rows.push({f,student,check,line})}const save=document.createElement("button");save.className="btn primary";save.textContent="Seçilen fotoğrafları yükle";result.append(save);save.onclick=async()=>{const chosen=rows.filter(x=>x.check.checked);if(!chosen.length||!confirm(chosen.length+" fotoğraf kaydedilecek; mevcut fotoğraflar değiştirilebilir. Onaylıyor musunuz?"))return;save.disabled=preview.disabled=org.disabled=year.disabled=file.disabled=true;try{for(const x of chosen){if(!result.isConnected||state.role!=="owner")break;try{await uploadPhoto(x.student.id,x.f);x.line.append(" — Kaydedildi");x.check.checked=false;x.check.disabled=true}catch(err){x.line.append(" — "+err.message)}}}finally{save.disabled=preview.disabled=org.disabled=year.disabled=file.disabled=false}}}catch(err){result.textContent=err.message}finally{preview.disabled=false}}}catch{host.textContent="Fotoğraf merkezi açılamadı."}}
 const photoPath=id=>WS+"/"+id+"/profile.webp";
 async function compressPhoto(file){if(!file||!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>15*1024*1024)throw Error("JPG, PNG veya WebP (en fazla 15 MB) seçin.");const bitmap=await createImageBitmap(file);try{const canvas=document.createElement("canvas");canvas.width=300;canvas.height=400;const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,300,400);const scale=Math.min(300/bitmap.width,400/bitmap.height,1),w=bitmap.width*scale,h=bitmap.height*scale;ctx.drawImage(bitmap,(300-w)/2,(400-h)/2,w,h);for(const quality of [.75,.6,.45,.3]){const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",quality));if(blob?.type==="image/webp"&&blob.size<=40960)return blob}throw Error("Fotoğraf sıkıştırılamadı.")}finally{bitmap.close()}}
 async function uploadPhoto(id,file){if(state.role!=="owner")throw Error("Yetki yok.");const blob=await compressPhoto(file);const {error}=await sb.storage.from("edu-student-photos").upload(photoPath(id),blob,{upsert:true,contentType:"image/webp",cacheControl:"0"});if(error)throw Error("Fotoğraf yüklenemedi.");return blob.size}

 function openStudentPhoto(id,trigger){
  const root=trigger.closest("#eduRoot");
  if(!root?.isConnected||state.role!=="owner"||root.querySelector(".edu-photo-view"))return;
  const box=document.createElement("dialog");
  box.className="edu-photo-view";box.setAttribute("aria-label","Öğrenci fotoğrafı");
  box.innerHTML='<header><button type="button" class="btn" autofocus>Fotoğrafı kapat</button></header><p role="status">Fotoğraf yükleniyor…</p><img alt="Büyütülmüş öğrenci fotoğrafı" hidden referrerpolicy="no-referrer">';
  const img=box.querySelector("img"),note=box.querySelector('[role="status"]');
  const cleanup=()=>{img.removeAttribute("src");box.remove();if(trigger.isConnected)trigger.focus({preventScroll:true})};
  box.addEventListener("close",cleanup,{once:true});
  const close=()=>{if(box.open)box.close();else cleanup()};
  box.querySelector("button").onclick=close;
  box.addEventListener("click",ev=>{if(ev.target!==box)return;const r=box.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)close()});
  img.onload=()=>{if(box.open){img.hidden=false;note.hidden=true}};
  const fail=()=>{if(box.open){img.hidden=true;note.hidden=false;note.textContent="Fotoğraf açılamadı."}};
  img.onerror=fail;
  root.append(box);try{box.showModal()}catch{cleanup();toast("Fotoğraf görüntüleyici açılamadı.");return}
  void (async()=>{try{
   const {data,error}=await sb.storage.from("edu-student-photos").createSignedUrl(photoPath(id),60);
   if(!box.open||!box.isConnected)return;
   if(error||!data?.signedUrl){fail();return}
   img.src=data.signedUrl;
  }catch{fail()}})();
 }
 function bindPhotoZoom(button,id){
  button.onclick=event=>{event.preventDefault();event.stopPropagation();openStudentPhoto(id,button)};
 }
 function photoEditor(f,id){const box=document.createElement("section");box.innerHTML='<h4>Profil fotoğrafı</h4><button type="button" class="edu-photo-zoom" data-photo-zoom hidden aria-label="Öğrenci fotoğrafını büyüt"><img alt="" style="width:75px;height:100px;object-fit:contain;border-radius:8px"></button><input type="file" accept="image/jpeg,image/png,image/webp"><button type="button" class="btn" data-upload>Fotoğrafı kaydet</button> <button type="button" class="btn" data-remove>Fotoğrafı kaldır</button><p role="status"></p>';f.prepend(box);const img=box.querySelector("img"),file=box.querySelector("input"),status=box.querySelector("p"),upload=box.querySelector("[data-upload]"),remove=box.querySelector("[data-remove]");const zoom=box.querySelector("[data-photo-zoom]");bindPhotoZoom(zoom,id);img.onerror=()=>{zoom.hidden=true};const refresh=async()=>{let url;try{const {data,error}=await sb.storage.from("edu-student-photos").createSignedUrl(photoPath(id),60);if(!error)url=data?.signedUrl}catch{}if(!box.isConnected)return;zoom.hidden=!url;if(url)img.src=url;else img.removeAttribute("src")};refresh();upload.onclick=async()=>{if(!file.files[0]||!confirm("Öğrenci profil fotoğrafı kaydedilsin mi?"))return;upload.disabled=remove.disabled=true;try{const bytes=await uploadPhoto(id,file.files[0]);status.textContent="Kaydedildi: "+Math.ceil(bytes/1024)+" KB";await refresh()}catch(err){status.textContent=err.message}finally{file.value="";upload.disabled=remove.disabled=false}};remove.onclick=async()=>{if(state.role!=="owner"||!confirm("Profil fotoğrafı kaldırılsın mı?"))return;upload.disabled=remove.disabled=true;try{const {error}=await sb.storage.from("edu-student-photos").remove([photoPath(id)]);if(error)throw Error();img.hidden=true;img.removeAttribute("src");status.textContent="Fotoğraf kaldırıldı."}catch{status.textContent="Fotoğraf kaldırılamadı."}finally{upload.disabled=remove.disabled=false}}}
 async function editProfile(root,k,id){try{const {data,error}=await sb.from("edu_"+k).select("*").eq("workspace_id",WS).eq("id",id).single();if(error||!root.isConnected)throw Error();const html=fields.map(([key,label])=>'<label>'+e(label)+'<input name="'+key+'" value="'+e(data[key])+'" '+(["first_name","last_name"].includes(key)?"required":"")+(key==="identity_no"?' pattern="[0-9]{11}" maxlength="11"':key==="email"?' type="email"':'')+'></label>').join("")+(k==="students"?'<label>Doğum tarihi<input type="date" name="birth_date" value="'+e(data.birth_date)+'"></label>':"");editor(root,"Profil düzenle",html,async d=>{for(const key of Object.keys(d))d[key]=d[key].trim()||null;const {error}=await sb.from("edu_"+k).update(d).eq("workspace_id",WS).eq("id",id).select("id").single();if(error)throw Error("Profil güncellenemedi.");await load(root,"")});if(k==="students"){const f=root.querySelector("#eduForm form");photoEditor(f,id);const button=document.createElement("button");button.type="button";button.className="btn";button.textContent="Okul kayıt durumunu düzenle";button.onclick=()=>editEnrollmentStatus(root,data);f.append(button);const label=document.createElement("label");label.textContent="Profil durumu (okul kaydından bağımsız)";const sel=document.createElement("select");for(const [key,value] of Object.entries(profileStatuses)){const o=document.createElement("option");o.value=key;o.textContent=value;sel.append(o)}sel.value=data.profile_status||"active";label.append(sel);f.prepend(label);const change=document.createElement("button");change.type="button";change.className="btn";change.textContent="Profil durumunu kaydet";change.onclick=async()=>{if(state.role!=="owner"||!confirm("Profil durumu "+profileStatuses[sel.value]+" olarak değiştirilsin mi? Okul ve mali kayıtlar değişmez."))return;change.disabled=true;try{const {error}=await sb.from("edu_students").update({profile_status:sel.value}).eq("workspace_id",WS).eq("id",id).select("id").single();if(error)throw Error();toast("Profil durumu güncellendi.");await load(root,"")}catch{toast("Profil durumu güncellenemedi.")}finally{change.disabled=false}};f.append(change)}}catch{toast("Profil açılamadı.")}}
 const statuses={draft:"Ön kayıt",active:"Aktif",withdrawn:"Ayrıldı",transferred:"Nakil",graduated:"Mezun",cancelled:"İptal"};
 async function editEnrollmentStatus(root,student){try{const [orgs,years,res,setting]=await Promise.all([get("hr_organizations","id,name"),get("edu_years","id,name,start_date,end_date"),sb.from("edu_enrollments").select("id,organization_id,year_id,status").eq("workspace_id",WS).eq("student_id",student.id),readActiveYear()]);if(res.error||!root.isConnected)throw Error();const rows=res.data;if(!rows.length){const classes=await get("edu_classes","id,grade,section,organization_id,year_id");editor(root,name(student)+" – Ön kayıt oluştur", "<p>Bu öğrencinin henüz okul kaydı yok. Kurum ve eğitim yılı seçerek ön kayıt oluşturabilirsiniz.</p>"+select("organization_id","Kurum",opts(orgs,x=>x.name))+select("year_id","Eğitim yılı",opts(years,x=>x.name))+select("class_id","Sınıf / şube",opts([],name),false)+'<label>Öğrenci numarası<input name="student_number" required></label>',async d=>{if(d.class_id&&!classes.some(c=>c.id===d.class_id&&c.organization_id===d.organization_id&&c.year_id===d.year_id))throw Error("Sınıf seçimini kontrol edin.");await insert("edu_enrollments",{student_id:student.id,organization_id:d.organization_id,year_id:d.year_id,class_id:d.class_id||null,student_number:d.student_number.trim(),status:"draft"});await load(root,"")});const f=root.querySelector("#eduForm form");const sync=()=>{f.elements.class_id.innerHTML=opts(classes.filter(c=>c.organization_id===f.elements.organization_id.value&&c.year_id===f.elements.year_id.value),c=>c.grade+"-"+c.section)};f.elements.organization_id.onchange=sync;f.elements.year_id.onchange=sync;f.elements.year_id.value=activeYearFor(years,setting);sync();registrationLayout(f,name(student),"");const add=document.createElement("button");add.type="button";add.className="btn";add.textContent="+ Sınıf / şube tanımla";add.onclick=()=>{const org=f.elements.organization_id.value,year=f.elements.year_id.value;if(!org||!year){toast("Kurum ve eğitim yılı seçin.");return}editor(root,"Yeni sınıf / şube",input("grade","Sınıf / yaş grubu")+input("section","Şube")+input("capacity","Kontenjan","number"),async data=>{const capacity=Number(data.capacity);if(!Number.isInteger(capacity)||capacity<0)throw Error("Geçerli kontenjan girin.");await insert("edu_classes",{organization_id:org,year_id:year,grade:data.grade.trim(),section:data.section.trim(),capacity});setTimeout(()=>{if(root.isConnected)editEnrollmentStatus(root,student)},0)})};f.append(add);return}const transitions={draft:["active","cancelled"],active:["withdrawn","transferred","graduated"],withdrawn:[],transferred:[],graduated:[],cancelled:[]};editor(root,name(student)+" – Okul kayıt durumu",select("enrollment_id","Kurum / eğitim yılı",opts(rows,x=>(orgs.find(o=>o.id===x.organization_id)?.name||"")+" / "+(years.find(y=>y.id===x.year_id)?.name||"")+" / "+statuses[x.status]))+select("status","Yeni durum","<option value=''>Seçiniz</option>")+"<p>Geçmiş kayıtlar ve mali hareketler silinmez. Ön kayıt, mevcut taslak durumunun karşılığıdır.</p>",async d=>{const x=rows.find(z=>z.id===d.enrollment_id);if(!x||!transitions[x.status]?.includes(d.status))throw Error("Geçerli durum seçin.");if(!confirm("Okul kaydı "+statuses[d.status]+" olarak değiştirilsin mi?"))throw Error("İşlem iptal edildi.");const {error}=await sb.from("edu_enrollments").update({status:d.status}).eq("workspace_id",WS).eq("id",x.id).eq("status",x.status).select("id").single();if(error)throw Error("Durum güncellenemedi.");await load(root,"")});const f=root.querySelector("#eduForm form");f.elements.enrollment_id.onchange=()=>{const x=rows.find(z=>z.id===f.elements.enrollment_id.value);f.elements.status.innerHTML='<option value="">Seçiniz</option>'+ (transitions[x?.status]||[]).map(k=>'<option value="'+k+'">'+e(statuses[k])+'</option>').join("")};}catch{toast("Kayıt durumları yüklenemedi.")}}
async function history(root,student){try{const [years,orgs,classes,res]=await Promise.all([get("edu_years","id,name"),get("hr_organizations","id,name"),get("edu_classes","id,grade,section"),sb.from("edu_enrollments").select("id,year_id,organization_id,class_id,status,student_number,registration_date").eq("workspace_id",WS).eq("student_id",student.id).order("registration_date",{ascending:false})]);if(res.error||!root.isConnected)throw Error();const el=root.querySelector("#eduForm");el.innerHTML="<h3>"+e(name(student))+" – Kayıt geçmişi</h3>"+(res.data.length?res.data.map(x=>'<article><strong>'+e(orgs.find(o=>o.id===x.organization_id)?.name||"Kurum")+'</strong><p>'+e(years.find(y=>y.id===x.year_id)?.name||"")+' · '+e(classes.find(c=>c.id===x.class_id)?.grade||"")+' '+e(classes.find(c=>c.id===x.class_id)?.section||"")+'</p><p>'+e(statuses[x.status])+' · '+e(x.student_number||"")+' · '+e(x.registration_date)+'</p></article>').join(""):"<p>Henüz okul kaydı yok.</p>")+'<button class="btn" data-close>Kapat</button>';el.querySelector("[data-close]").onclick=()=>el.replaceChildren();el.scrollIntoView({block:"nearest"})}catch{toast("Kayıt geçmişi yüklenemedi.")}}

 async function renewCenter(root){
  const host=root.querySelector("#eduForm"), panel=document.createElement("section");
  host.replaceChildren(panel);panel.id="eduRenewPanel";
  panel.innerHTML='<h3>Dönem aktar / Kayıt yenile</h3><p role="status">Dönem bilgileri yükleniyor…</p><button type="button" class="btn" data-close>Kapat</button>';
  const close=()=>{if(host.contains(panel))host.replaceChildren()};
  panel.querySelector("[data-close]").onclick=close;
  async function all(table,fields,scope=q=>q){
   const rows=[];
   for(let offset=0;panel.isConnected;offset+=200){
    const {data,error}=await scope(sb.from(table).select(fields).eq("workspace_id",WS)).order("id").range(offset,offset+199);
    if(error||!Array.isArray(data))throw Error("Dönem bilgileri okunamadı.");
    rows.push(...data);if(data.length<200)break;
   }
   return rows;
  }
  const key=x=>x.organization_id+":"+x.student_id;
  const yearKey=v=>String(v??"").trim().replace(/[–—−]/g,"-").replace(/\s/g,"");
  const label=(x)=>x.grade+" / "+x.section;
  const yearRead=()=>all("edu_years","id,name,start_date,end_date");
  let revision=0,busy=false;
  try{
   let [years,orgs,setting]=await Promise.all([yearRead(),all("hr_organizations","id,name"),readActiveYear()]);
   if(!panel.isConnected)return;
   const sortYears=()=>years.sort((a,b)=>String(b.start_date||"").localeCompare(String(a.start_date||"")));
   sortYears();
   panel.innerHTML='<h3>Dönem aktar / Kayıt yenile</h3><p>Önizleme kayıt oluşturmaz. Onaydan sonra yalnızca seçilen öğrenciler için yeni dönemde ön kayıt açılır. Eski kayıtlar, ücretler ve sözleşmeler değişmez. Bu ekrandaki yeni işlemler aktarım geçmişine kaydedilir.</p><div class="edu-grid">'+select("org","Kurum",'<option value="all">Tüm kurumlar</option>'+opts(orgs,x=>x.name))+
    select("source","Eski eğitim yılı",opts(years,x=>x.name))+select("target","Yeni eğitim yılı",opts([],x=>x.name))+'</div>'+
    '<div class="edu-view"><button type="button" class="btn" data-year-new>+ Eğitim yılı</button><button type="button" class="btn primary" data-preview>Önizle: Öğrencileri getir</button><button type="button" class="btn" data-history>Aktarım geçmişi</button><button type="button" class="btn" data-close>Kapat</button></div><div data-year-form></div><p role="status" data-note></p><section data-history-box hidden></section><div data-results></div>';
   const el=q=>panel.querySelector(q), field=k=>el('[name="'+k+'"]'), results=el("[data-results]"), yearBox=el("[data-year-form]"), note=el("[data-note]");
   const chosen=k=>field(k).value;
   const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
   field("source").value=activeYearFor(years,setting,today)||(years.length===1?years[0].id:"");
   function targets(selected=""){
    const a=years.find(x=>x.id===chosen("source"));
    field("target").innerHTML=opts(years.filter(x=>a?.start_date&&x.start_date>a.start_date),x=>x.name);
    field("target").value=[...field("target").options].some(x=>x.value===selected)?selected:"";
    const count=field("target").options.length;
    el("[data-preview]").disabled=busy||count<2;
    note.textContent=a&&count<2?"Bu yıldan sonraki bir dönem tanımlı değil. + Eğitim yılı ile ekleyin.":"";
   }
   const reset=()=>{revision++;results.replaceChildren()};
   targets();
   field("source").onchange=()=>{reset();yearBox.replaceChildren();targets()};
   field("target").onchange=()=>{reset();note.textContent=""};
   field("org").onchange=()=>{reset();note.textContent=""};
   el("[data-close]").onclick=()=>{if(!busy)close()};
   el("[data-year-new]").onclick=()=>{
    if(busy)return;
    if(yearBox.firstChild){yearBox.replaceChildren();return}
    const src=years.find(y=>y.id===chosen("source"));
    const first=Number(yearKey(src?.name).slice(0,4))||Number(today.slice(0,4));
    yearBox.innerHTML='<form><h4>Yeni eğitim yılı</h4><p>Bu işlem yalnızca yıl tanımını ekler. Öğrenci aktarmaz ve mevcut dönemi değiştirmez.</p><div class="edu-grid">'+input("name","Eğitim yılı (2027–2028)")+input("start_date","Başlangıç","date")+input("end_date","Bitiş","date")+'</div><button type="submit" class="btn primary">Yılı kaydet</button> <button type="button" class="btn" data-year-cancel>Vazgeç</button><p role="status"></p></form>';
    const form=yearBox.querySelector("form"), info=form.querySelector('[role="status"]');
    form.elements.namedItem("name").value=(first+1)+"–"+(first+2);
    form.querySelector("[data-year-cancel]").onclick=()=>{if(!busy)yearBox.replaceChildren()};
    form.onsubmit=async event=>{
     event.preventDefault();if(busy||state.role!=="owner")return;
     const get=k=>form.elements.namedItem(k).value.trim();
     const labelKey=yearKey(get("name")), start=get("start_date"), end=get("end_date"), nums=labelKey.split("-").map(Number);
     if(!/^\d{4}-\d{4}$/.test(labelKey)||nums[1]!==nums[0]+1||!start||!end||start>=end||Number(start.slice(0,4))!==nums[0]||Number(end.slice(0,4))!==nums[1]){
      info.textContent="Ardışık yılları ve bu yıllara ait geçerli başlangıç / bitiş tarihlerini girin.";return;
     }
     if(src?.start_date&&start<=src.start_date){info.textContent="Başlangıç eski dönemden sonra olmalı.";return}
     if(years.some(x=>yearKey(x.name)===labelKey||x.start_date===start)){info.textContent="Bu eğitim yılı zaten tanımlı.";return}
     const sourceId=chosen("source"), firstDefinition=!years.length;
     busy=true;const blocked=[...panel.querySelectorAll("button,select,input")].filter(x=>!x.disabled);blocked.forEach(x=>x.disabled=true);
     try{
      const liveYears=await yearRead();
      if(!panel.isConnected)return;
      if(liveYears.some(x=>yearKey(x.name)===labelKey||x.start_date===start))throw Error("Bu eğitim yılı zaten tanımlı. Ekranı yeniden açın.");
      if(liveYears.some(x=>x.start_date&&x.end_date&&x.start_date<=end&&start<=x.end_date))throw Error("Tarih aralığı mevcut bir eğitim yılıyla çakışıyor.");
      const {data,error}=await sb.from("edu_years").insert({workspace_id:WS,name:labelKey.replace("-","–"),start_date:start,end_date:end}).select("id,name,start_date,end_date").single();
      if(error||!data)throw Error("Yıl kaydedilemedi. Aynı yılın tanımlı olup olmadığını kontrol edin.");
      if(!panel.isConnected)return;
      years.push(data);sortYears();field("source").innerHTML=opts(years,x=>x.name);field("source").value=firstDefinition?data.id:sourceId;
      yearBox.replaceChildren();reset();
      busy=false;targets(data.id);
      note.textContent=field("target").value===data.id?"Yeni eğitim yılı eklendi ve seçildi. Öğrenciler henüz aktarılmadı.":"Eğitim yılı eklendi. Aktarım için eski ve yeni yılı seçin.";
     }catch(err){if(panel.isConnected)info.textContent=err.message}
     finally{busy=false;blocked.forEach(x=>x.disabled=false);el("[data-preview]").disabled=field("target").options.length<2}
    };
   };

   const historyBox=el("[data-history-box]");
   let historySeq=0;
   async function showHistory(offset=0,message=""){
    const h=++historySeq;
    historyBox.hidden=false;
    historyBox.innerHTML='<h4>Aktarım geçmişi</h4><p role="status">Yükleniyor…</p><button type="button" class="btn" data-history-close>Geçmişi kapat</button>';
    historyBox.querySelector("[data-history-close]").onclick=()=>{if(!busy){historySeq++;historyBox.hidden=true}};
    const banner=historyBox.querySelector('[role="status"]');
    let data;
    try{
     const response=await sb.rpc("edu_transfer_history_v1",{p_workspace:WS,p_offset:offset});
     if(response.error||!Array.isArray(response.data))throw Error();
     data=response.data;
    }catch{if(h===historySeq&&historyBox.isConnected)banner.textContent="Aktarım geçmişi yüklenemedi.";return}
    if(h!==historySeq||!historyBox.isConnected)return;
    banner.textContent=message||(!data.length?"Bu sayfada kayıtlı aktarım yok. Eski sürümde yapılan aktarımlar burada görünmez.":"Sadece bu özellik açıldıktan sonra yapılan aktarımlar listelenir.");
    const when=new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",dateStyle:"short",timeStyle:"short"});
    const list=document.createElement("div");historyBox.append(list);
    const number=v=>Number(v)||0;
    for(const batch of data){
     const article=document.createElement("article"),heading=document.createElement("strong"),status=document.createElement("p");
     heading.textContent=batch.source_label+" → "+batch.target_label;
     const time=new Date(batch.created_at);
     status.textContent=(isNaN(time.valueOf())?"":when.format(time)+" · ")+number(batch.item_count)+" ön kayıt · "+number(batch.undone_count)+" geri alındı";
     article.append(heading,status);list.append(article);
     if(number(batch.undone_count)>=number(batch.item_count))continue;
     const undo=document.createElement("button");undo.type="button";undo.className="btn";undo.textContent="Uygun ön kayıtları geri al";article.append(undo);
     undo.onclick=async()=>{
      if(busy||state.role!=="owner"||h!==historySeq)return;
      if(!confirm("Bu aktarımda yalnızca değiştirilmemiş ve evrak ya da sözleşme bağlanmamış ön kayıtlar iptal edilecek. Diğer kayıtlar korunacak. Onaylıyor musunuz?"))return;
      busy=true;const enabled=[...panel.querySelectorAll("button,select,input")].filter(x=>!x.disabled);enabled.forEach(x=>x.disabled=true);
      banner.textContent="Ön kayıtlar kontrol ediliyor…";
      try{
       const {data:out,error}=await sb.rpc("edu_transfer_undo_v1",{p_workspace:WS,p_batch:batch.id});
       if(error||!out)throw Error(error?.code==="55P03"?"Başka bir kayıt, evrak veya muhasebe işlemi sürüyor. Geri alma yapılmadı; yeniden deneyin.":"Geri alma doğrulanamadı. Aktarım geçmişini yeniden açın.");
       if(!panel.isConnected)return;
       const reasons=[["finalized","ön kayıt durumunda değil"],["edited","sonradan değiştirildi"],["documents","evrak bağlı"],["finance","muhasebe kaydı bağlı"],["missing","kayıt bulunamadı"]].filter(([k])=>number(out[k])>0).map(([k,t])=>number(out[k])+" "+t);
       reset();busy=false;
       await showHistory(offset,number(out.undone)+" ön kayıt geri alındı."+(reasons.length?" Değiştirilmeyenler: "+reasons.join(", ")+".":""));
       if(number(out.undone))void load(root,"").catch(()=>{});
      }catch(err){if(historyBox.isConnected)banner.textContent=err.message}
      finally{busy=false;enabled.forEach(x=>x.disabled=false)}
     };
    }
    for(const [label,next,show] of [["Önceki sayfa",Math.max(0,offset-25),offset>0],["Sonraki sayfa",offset+25,data.length===25]]){
     if(!show)continue;const button=document.createElement("button");button.type="button";button.className="btn";button.textContent=label;historyBox.append(button);button.onclick=()=>{if(!busy)void showHistory(next)};
    }
   }
   el("[data-history]").onclick=()=>{if(!busy)void showHistory()};
   const scope=(q,o)=>o==="all"?q:q.eq("organization_id",o);
   const sourceRows=(o,from)=>all("edu_enrollments","id,student_id,student_number,class_id,group_name,organization_id",q=>scope(q,o).eq("year_id",from).eq("status","active"));
   const targetRows=(o,to)=>all("edu_enrollments","student_id,organization_id",q=>scope(q,o).eq("year_id",to).neq("status","cancelled"));
   async function getProfiles(rows){
    const out=new Map(),ids=[...new Set(rows.map(x=>x.student_id))];
    for(let i=0;i<ids.length;i+=80){
     const found=await all("edu_students","id,first_name,last_name,profile_status",q=>q.in("id",ids.slice(i,i+80)));
     for(const x of found)out.set(x.id,x);
    }
    return out;
   }
   el("[data-preview]").onclick=async()=>{
    if(busy)return;
    const n=++revision,o=chosen("org"),from=chosen("source"),to=chosen("target");
    note.textContent="";
    results.textContent="Kontrol ediliyor…";
    const a=years.find(y=>y.id===from),b=years.find(y=>y.id===to);
    if(!o||!a?.start_date||!b?.start_date||b.start_date<=a.start_date){results.textContent="Kurum, eski ve daha sonraki bir eğitim yılı seçin.";return}
    try{
     const [old,next,classes]=await Promise.all([sourceRows(o,from),targetRows(o,to),all("edu_classes","id,grade,section,organization_id,year_id",q=>scope(q,o).in("year_id",[from,to]))]);
     const profiles=await getProfiles(old);
     if(n!==revision||!panel.isConnected)return;
     const existing=new Set(next.map(key)), counts=new Map();
     for(const x of old)counts.set(key(x),(counts.get(key(x))||0)+1);
     let skippedExisting=0,skippedStatus=0,skippedDuplicate=0;
     const eligible=old.filter(x=>{
      if(existing.has(key(x))){skippedExisting++;return false}
      if(profiles.get(x.student_id)?.profile_status!=="active"){skippedStatus++;return false}
      if(counts.get(key(x))!==1){skippedDuplicate++;return false}
      return true;
     });
     const targetClasses=classes.filter(x=>x.year_id===to), byClass=new Map(classes.map(x=>[x.id,x]));
     results.innerHTML='<h4>Aktarım önizlemesi</h4><p>'+eligible.length+' uygun · '+skippedExisting+' yeni yılda mevcut · '+skippedStatus+' profili aktif değil / bulunamadı · '+skippedDuplicate+' mükerrer eski kayıt</p>'+
      (!targetClasses.length?'<p>Yeni yıl için sınıf / şube tanımlı değil. Kurum ve sınıflar bölümünden ekleyin.</p>':'')+
      '<button type="button" class="btn" data-back>Geri: Seçime dön</button>'+(!eligible.length?'<p>Aktarılabilecek öğrenci yok.</p>':'<label><span><input type="checkbox" data-all> Sınıfı belirlenenlerin tümünü seç</span></label><div data-rows></div><p data-count aria-live="polite"></p><button type="button" class="btn primary" data-save disabled>Seçilenleri ön kayıt olarak kaydet</button><p role="status"></p>');
     results.querySelector("[data-back]").onclick=()=>{if(!busy){reset();field("target").focus()}};
     if(!eligible.length)return;
     const list=results.querySelector("[data-rows]"), pickAll=results.querySelector("[data-all]"), rows=[], save=results.querySelector("[data-save]"), outcome=results.querySelector('[role="status"]');
     for(const x of eligible){
      const cl=byClass.get(x.class_id), p=profiles.get(x.student_id), options=targetClasses.filter(c=>c.organization_id===x.organization_id);
      const grade=String(cl?.grade??"").trim(), boundary=["4","8","12"].includes(grade);
      const candidates=!boundary&&/^\d{1,2}$/.test(grade)?options.filter(c=>String(c.grade).trim()===String(Number(grade)+1)):[];
      const same=candidates.filter(c=>c.section===cl?.section), suggested=(same.length===1?same[0]:candidates.length===1?candidates[0]:null);
      const row=document.createElement("article");
      row.innerHTML='<label><span><input type="checkbox" data-pick> '+e(name(p))+' · '+e(orgs.find(z=>z.id===x.organization_id)?.name||"")+' · '+e(x.student_number||"")+'</span></label><small>Eski sınıf: '+e(cl?label(cl):"—")+'</small>'+
       select("class_id","Yeni sınıf / şube",opts(options,label),false)+'<label>Yeni grup<input name="group_name" maxlength="100"></label><small>'+e(boundary?"Kademe geçişi veya mezuniyet: sınıfı elle doğrulayın.":suggested?"Üst sınıf önerildi; değiştirebilirsiniz.":"Yeni sınıfı elle seçin.")+'</small>';
      const check=row.querySelector("[data-pick]"), cls=row.querySelector('[name="class_id"]'), group=row.querySelector('[name="group_name"]');
      group.value=x.group_name||"";cls.value=suggested?.id||"";check.disabled=!cls.value;
      check.checked=!!suggested;rows.push({x,check,cls,group,options});list.append(row);
      cls.onchange=()=>{check.disabled=!cls.value;if(!cls.value)check.checked=false;sync()};
      check.onchange=()=>sync();
     }
     function sync(){
      const can=rows.filter(r=>!!r.cls.value), total=can.filter(r=>r.check.checked).length;
      pickAll.disabled=!can.length;pickAll.checked=!!can.length&&total===can.length;pickAll.indeterminate=total>0&&total<can.length;
      save.disabled=!total;results.querySelector("[data-count]").textContent=total+" kayıt seçildi.";
     }
     pickAll.onchange=()=>{for(const r of rows)if(r.cls.value)r.check.checked=pickAll.checked;sync()};
     sync();
     let submitted=null;
     save.onclick=async()=>{
      if(busy||state.role!=="owner"||n!==revision)return;
      const chosenRows=rows.filter(r=>r.check.checked), payload=chosenRows.map(r=>({source_id:r.x.id,target_class_id:r.cls.value,new_group:r.group.value.trim()||null,previous_class_id:r.x.class_id||null,previous_number:r.x.student_number??null,previous_group:r.x.group_name??null}));
      if(!payload.length||chosenRows.some(r=>!r.options.some(c=>c.id===r.cls.value))){outcome.textContent="Seçilen kayıtlar için geçerli bir sınıf belirleyin.";return}
      if(payload.length>250){outcome.textContent="Bir aktarımda en fazla 250 öğrenci seçin.";return}
      if(!confirm(payload.length+" öğrenci için yeni dönemde ön kayıt açılsın mı?"))return;
      busy=true;const enabled=[...panel.querySelectorAll("button,select,input")].filter(x=>!x.disabled);enabled.forEach(x=>x.disabled=true);
      outcome.textContent="Kayıtlar son kez kontrol ediliyor…";
      try{
       const fingerprint=JSON.stringify(payload);
       if(!submitted||submitted.fingerprint!==fingerprint)submitted={fingerprint,id:globalThis.crypto.randomUUID()};
       const {data:saved,error}=await sb.rpc("edu_transfer_commit_v1",{p_workspace:WS,p_source:from,p_target:to,p_batch:submitted.id,p_rows:payload});
       if(error||!saved?.id){
        const known=["Eski dönem","Öğrenci profili","Sınıf artık","Öğrencinin yeni kaydı","Eğitim yıllarını"];
        throw Error(known.some(t=>String(error?.message??"").startsWith(t))?error.message:"Ön kayıt sonucu doğrulanamadı. Aynı seçimi yeniden onaylayabilir veya aktarım geçmişini kontrol edebilirsiniz.");
       }
       if(!panel.isConnected)return;
       results.replaceChildren();
       const result=document.createElement("p");result.textContent=saved.created+" ön kayıt yeni eğitim yılına kaydedildi. Eski dönem kayıtları değişmedi.";results.append(result);
       const link=document.createElement("button");link.type="button";link.className="btn";link.textContent="Aktarım geçmişini aç";link.onclick=()=>{if(!busy)void showHistory()};results.append(link);
       toast("Dönem aktarımı tamamlandı.");
       void load(root,"").catch(()=>{});
      }catch(err){if(panel.isConnected)outcome.textContent=err.message}
      finally{busy=false;enabled.forEach(x=>x.disabled=false)}
     };
    }catch{if(n===revision&&panel.isConnected)results.textContent="Dönem kayıtları yüklenemedi. Yeniden deneyin."}
   };
  }catch{if(panel.isConnected)panel.querySelector('[role="status"]').textContent="Dönem merkezi açılamadı."}
 }
 async function assistantCenter(root){
 const el=root.querySelector("#eduForm");if(state.role!=="owner")return;el.textContent="Kayıt kontrolleri hazırlanıyor…";
 try{const [orgs,years,classes,records,students]=await Promise.all([get("hr_organizations","id,name"),get("edu_years","id,name"),get("edu_classes","id,organization_id,year_id,capacity,grade,section"),get("edu_enrollments","id,student_id,organization_id,year_id,class_id,status,student_number"),get("edu_students","id,phone,email")]);if(!root.isConnected||el.textContent!=="Kayıt kontrolleri hazırlanıyor…")return;
 el.innerHTML='<h3>Öğrenci kayıt asistanı</h3><p>Yerel kural tabanlı kontrol. Harici yapay zekâ servisine veri gönderilmez; hiçbir kayıt otomatik değiştirilmez.</p><div class="edu-grid">'+select("org","Kurum",opts(orgs,x=>x.name).replace("Seçiniz","Tümü"),false)+select("year","Eğitim yılı",opts(years,x=>x.name).replace("Seçiniz","Tümü"),false)+'</div><p data-limit></p><div data-findings class="edu-grid"></div><button class="btn" data-review>Kayıt ve raporları aç</button> <button class="btn" data-close>Kapat</button>';
 const draw=()=>{const o=el.querySelector('[name="org"]').value,y=el.querySelector('[name="year"]').value;const rows=records.filter(x=>(!o||x.organization_id===o)&&(!y||x.year_id===y)&&["active","draft"].includes(x.status));const ids=new Set(rows.map(x=>x.student_id));const findings=[["Sınıf ataması eksik",rows.filter(x=>!x.class_id).length,"Sınıf ve şube atamalarını kontrol edin."],["Okul numarası eksik",rows.filter(x=>!String(x.student_number??"").trim()).length,"Okul numaralarını tamamlayın."],["Taslak kayıtlar",rows.filter(x=>x.status==="draft").length,"Kayıtların kesinleşme durumunu inceleyin."],["Öğrenci iletişim bilgisi eksik",students.filter(x=>ids.has(x.id)&&!x.phone&&!x.email).length,"Öğrenci veya veli iletişim bilgilerini kontrol edin."],["Kontenjanı aşan sınıflar",classes.filter(c=>(!o||c.organization_id===o)&&(!y||c.year_id===y)&&Number(c.capacity)>0&&rows.filter(x=>x.class_id===c.id&&x.status==="active").length>Number(c.capacity)).length,"Sınıf dağılımını gözden geçirin."]];el.querySelector("[data-findings]").innerHTML=findings.map(([label,n,advice])=>'<article><strong>'+e(label)+'</strong><h2>'+n+'</h2><p>'+e(advice)+'</p></article>').join("");el.querySelector("[data-limit]").textContent=[orgs,years,classes,records,students].some(x=>x.length>=1000)?"Veri sınırı nedeniyle sonuçlar eksik olabilir.":rows.length+" aktif veya taslak kayıt incelendi."};
 el.querySelectorAll("select").forEach(x=>x.onchange=draw);el.querySelector("[data-review]").onclick=()=>registry(root);el.querySelector("[data-close]").onclick=()=>el.replaceChildren();draw();
 }catch{if(root.isConnected)el.textContent="Kayıt kontrolleri yüklenemedi."}
}
 async function registry(root){
  const host=root.querySelector("#eduForm"), panel=document.createElement("section");
  panel.id="eduRegistryPanel";
  host.replaceChildren(panel);
  panel.innerHTML='<h3>Öğrenci kayıt raporları</h3><p role="status">Yükleniyor…</p><button type="button" class="btn" data-close>Kapat</button>';
  const close=()=>{if(host.contains(panel))host.replaceChildren()};
  panel.querySelector("[data-close]").onclick=close;
  const pageSize=200;
  async function readAll(table,fields,scope=q=>q){
   let rows=[];
   for(let offset=0;;offset+=pageSize){
    const {data,error}=await scope(sb.from(table).select(fields).eq("workspace_id",WS)).order("id").range(offset,offset+pageSize-1);
    if(error||!Array.isArray(data))throw Error("Veriler yüklenemedi.");
    rows.push(...data);
    if(!panel.isConnected||data.length<pageSize)return rows;
   }
  }
  const option=(caption,rows,label)=>'<option value="">'+e(caption)+'</option>'+rows.map(x=>'<option value="'+e(x.id)+'">'+e(label(x))+'</option>').join("");
  const byText=(a,b)=>String(a??"").localeCompare(String(b??""),"tr",{numeric:true});
  let mode="summary",revision=0,printRows=null;
  try{
   const [years,orgs,setting]=await Promise.all([readAll("edu_years","id,name,start_date,end_date"),readAll("hr_organizations","id,name"),readActiveYear()]);
   if(!panel.isConnected)return;
   years.sort((a,b)=>byText(b.name,a.name));orgs.sort((a,b)=>byText(a.name,b.name));
   const selectedYear=activeYearFor(years,setting);
   panel.innerHTML='<h3>Öğrenci kayıt raporları</h3><div class="edu-view" role="group" aria-label="Rapor görünümü"><button type="button" class="btn" data-mode="summary">İcmal</button><button type="button" class="btn" data-mode="list">Öğrenci listesi</button></div>'+
    '<div class="edu-grid">'+select("year","Eğitim yılı",option("Yıl seçin",years,x=>x.name+(x.id===selectedYear?" (aktif)":"")),false)+select("org","Kurum",option("Tüm kurumlar",orgs,x=>x.name),false)+
    select("grade","Sınıf",'<option value="">Tümü</option>',false)+select("section","Şube",'<option value="">Tümü</option>',false)+
    select("group","Grup",'<option value="">Tümü</option>',false)+select("status","Durum",'<option value="">Tümü</option>'+Object.entries(statuses).map(([id,v])=>'<option value="'+id+'">'+e(v)+'</option>').join(""),false)+
    '</div><p role="status" data-reg-status></p><div class="edu-view"><button type="button" class="btn" data-export disabled>Excel (CSV)</button><button type="button" class="btn" data-print disabled>Yazdır / PDF</button><button type="button" class="btn" data-close>Kapat</button></div><div data-content></div>';
   const field=k=>panel.querySelector('[name="'+k+'"]');
   field("year").value=selectedYear;
   const content=panel.querySelector("[data-content]"), note=panel.querySelector("[data-reg-status]");
   const exportButton=panel.querySelector("[data-export]"), printButton=panel.querySelector("[data-print]");
   const orgName=id=>orgs.find(x=>x.id===id)?.name||"—";
   let classes=[],records=[],ready=false;
   const controls=["org","grade","section","group","status"];
   const toggleExports=disabled=>{exportButton.disabled=printButton.disabled=disabled};
   const setOptions=(key,values)=>{
    const node=field(key),previous=node.value;
    node.replaceChildren(new Option("Tümü",""),...[...new Set(values.filter(Boolean))].sort(byText).map(v=>new Option(v,v)));
    if([...node.options].some(x=>x.value===previous))node.value=previous;
   };
   const table=(title,headers,rows)=>'<section><h4>'+e(title)+'</h4><div class="edu-report-scroll" tabindex="0" role="region" aria-label="'+e(title)+'"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+e(h)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+e(v)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div></section>';
   function filter(){
    const o=field("org").value,g=field("grade").value,b=field("section").value,grp=field("group").value,st=field("status").value;
    const classesById=new Map(classes.map(x=>[x.id,x]));
    return {classesById,rows:records.filter(x=>{
     const cl=classesById.get(x.class_id);
     return (!o||x.organization_id===o)&&(!g||String(cl?.grade??"")===g)&&(!b||String(cl?.section??"")===b)&&(!grp||x.group_name===grp)&&(!st||x.status===st);
    })};
   }
   function refreshOptions(){
    const scoped=classes.filter(c=>!field("org").value||c.organization_id===field("org").value);
    setOptions("grade",scoped.map(c=>String(c.grade??"")));
    setOptions("section",scoped.filter(c=>!field("grade").value||String(c.grade)===field("grade").value).map(c=>String(c.section??"")));
    const ids=new Set(scoped.filter(c=>(!field("grade").value||String(c.grade)===field("grade").value)&&(!field("section").value||String(c.section)===field("section").value)).map(c=>c.id));
    setOptions("group",records.filter(x=>(!field("org").value||x.organization_id===field("org").value)&&((!field("grade").value&&!field("section").value)||ids.has(x.class_id))).map(x=>x.group_name));
   }
   async function draw(){
    const token=++revision, y=field("year").value;
    printRows=null;toggleExports(true);
    for(const b of panel.querySelectorAll("[data-mode]"))b.setAttribute("aria-pressed",String(b.dataset.mode===mode));
    if(!ready||!y)return;
    const {classesById,rows}=filter();
    const people=new Set(rows.map(x=>x.student_id)).size;
    const yearLabel=years.find(x=>x.id===y)?.name||"";
    const labels=["year",...controls].map(k=>field(k).selectedOptions[0]?.textContent).filter((v,i)=>i===0||field(controls[i-1]).value);
    note.textContent=yearLabel+" · "+people+" tekil öğrenci · "+rows.length+" kayıt";
    content.replaceChildren();
    if(!rows.length&&mode!=="summary"){content.textContent="Bu filtrelerle eşleşen kayıt yok.";return}
    const count=(items,k)=>k?items.filter(x=>x.status===k).length:items.length;
    const totals=items=>[count(items,"active"),count(items,"draft"),items.filter(x=>!["active","draft"].includes(x.status)).length,count(items)];
    let sections;
    if(mode==="summary"){
     const institutions=new Map(), groups=new Map();
     for(const x of rows){
      if(!institutions.has(x.organization_id))institutions.set(x.organization_id,[]);
      institutions.get(x.organization_id).push(x);
      const k=x.organization_id+":"+(x.class_id||"");if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(x);
     }
     const byOrg=[...institutions].map(([org,items])=>[orgName(org),...totals(items)]).sort((a,b)=>byText(a[0],b[0]));
     byOrg.push(["Toplam",...totals(rows)]);
     const byClass=[...groups.values()].map(items=>{const x=items[0],cl=classesById.get(x.class_id);return [orgName(x.organization_id),cl?.grade||"Sınıf yok",cl?.section||"—",...totals(items),Number(cl?.capacity)>0?cl.capacity:"—"];}).sort((a,b)=>byText(a[0],b[0])||byText(a[1],b[1])||byText(a[2],b[2]));
     const heads=["Aktif","Ön kayıt","Diğer","Toplam kayıt"];
     sections=[["Kurum icmali",["Kurum",...heads],byOrg],["Sınıf ve şube icmali",["Kurum","Sınıf","Şube",...heads,"Kontenjan"],byClass]];
    }else{
     content.textContent="Öğrenci adları yükleniyor…";
     const students=new Map(), ids=[...new Set(rows.map(x=>x.student_id).filter(Boolean))];
     try{
      for(let i=0;i<ids.length;i+=80){
       const lookup=await readAll("edu_students","id,first_name,last_name",q=>q.in("id",ids.slice(i,i+80)));
       if(token!==revision||!panel.isConnected)return;
       for(const st of lookup)students.set(st.id,st);
      }
     }catch{if(token===revision&&panel.isConnected)content.textContent="Öğrenci adları yüklenemedi.";return}
     const data=rows.map(x=>{const cl=classesById.get(x.class_id),st=students.get(x.student_id);return [x.student_number||"—",st?name(st):"—",orgName(x.organization_id),yearLabel,cl?.grade||"—",cl?.section||"—",x.group_name||"—",statuses[x.status]||"—"];});
     data.sort((a,b)=>byText(a[1],b[1])||byText(a[0],b[0]));
     sections=[["Öğrenci listesi",["Okul no","Ad soyad","Kurum","Eğitim yılı","Sınıf","Şube","Grup","Durum"],data]];
    }
    const scoped=classes.filter(c=>(!field("org").value||c.organization_id===field("org").value)&&(!field("grade").value||String(c.grade)===field("grade").value)&&(!field("section").value||String(c.section)===field("section").value));
    const active=rows.filter(x=>x.status==="active"), draft=rows.filter(x=>x.status==="draft");
    const cap=scoped.reduce((n,c)=>n+Math.max(0,Number(c.capacity)||0),0);
    const complete=scoped.length>0&&scoped.every(c=>Number(c.capacity)>0);
    const cards=[["Aktif öğrenci",new Set(active.map(x=>x.student_id)).size,"active"],["Ön kayıt",draft.length,"draft"],["Sınıf / şube",scoped.length,""],["Tanımlı kontenjan",complete?cap:"Eksik",""]];
    const dashboard=mode==="summary"?'<section style="margin:12px 0"><h3>Öğrenci yönetim özeti</h3><div class="edu-grid">'+cards.map(([t,v,k])=>'<button type="button" class="btn" data-stat="'+e(k)+'" '+(!k?'disabled':'')+' style="padding:16px;text-align:left"><strong style="display:block;font-size:1.5rem">'+e(v)+'</strong>'+e(t)+'</button>').join("")+'</div><h4>Kurumlara göre aktif kayıt dağılımı</h4>'+orgs.filter(o=>!field("org").value||o.id===field("org").value).map(o=>{const n=active.filter(x=>x.organization_id===o.id).length;return '<div style="margin:8px 0"><button type="button" class="btn" data-org-stat="'+e(o.id)+'">'+e(o.name)+' · '+n+'</button><div style="height:10px;background:#dbe5ef;border-radius:5px"><div style="height:100%;background:#234b78;border-radius:5px;width:'+Math.round(n/Math.max(1,active.length)*100)+'%"></div></div></div>'}).join("")+'<small>Kontenjan sınıf ve şube filtresine göre hesaplanır; grup ve durum filtrelerinden bağımsızdır.</small></section>':"";
    content.innerHTML=dashboard+sections.map(x=>table(...x)).join("");
    content.querySelectorAll("[data-stat]:not(:disabled)").forEach(b=>b.onclick=()=>{field("status").value=b.dataset.stat;mode="list";draw()});
    content.querySelectorAll("[data-org-stat]").forEach(b=>b.onclick=()=>{field("org").value=b.dataset.orgStat;field("grade").value="";field("section").value="";field("group").value="";field("status").value="active";refreshOptions();mode="list";draw()});
    printRows={sections,labels,people,rows:rows.length,mode};
    toggleExports(false);
   }
   async function loadYear(){
    const token=++revision,y=field("year").value;
    ready=false;printRows=null;toggleExports(true);content.replaceChildren();
    controls.forEach(k=>field(k).disabled=true);
    note.textContent=y?"Seçilen yıl yükleniyor…":"İcmali ve listeyi açmak için eğitim yılı seçin.";
    if(!y)return;
    try{
     const data=await Promise.all([readAll("edu_classes","id,grade,section,organization_id,capacity",q=>q.eq("year_id",y)),readAll("edu_enrollments","id,student_id,organization_id,class_id,status,student_number,group_name",q=>q.eq("year_id",y))]);
     if(token!==revision||!panel.isConnected)return;
     [classes,records]=data;ready=true;
     refreshOptions();controls.forEach(k=>field(k).disabled=false);await draw();
    }catch{if(token===revision&&panel.isConnected)note.textContent="Rapor verileri yüklenemedi. Yılı yeniden seçin."}
   }
   field("year").onchange=loadYear;
   panel.querySelector("[data-close]").onclick=close;
   for(const key of controls)field(key).onchange=()=>{if(!ready)return;refreshOptions();draw()};
   for(const btn of panel.querySelectorAll("[data-mode]"))btn.onclick=()=>{
    const next=btn.dataset.mode;if(mode===next)return;
    mode=next;
    for(const b of panel.querySelectorAll("[data-mode]"))b.setAttribute("aria-pressed",String(b.dataset.mode===mode));
    if(ready)draw();
   };
   panel.querySelector('[data-mode="summary"]').setAttribute("aria-pressed","true");
   exportButton.onclick=()=>{
    if(!printRows||state.role!=="owner")return;
    const {sections,labels,mode}=printRows;
    if(mode==="list"&&!confirm("Öğrenci listesini indirmek istiyor musunuz?"))return;
    const safe=v=>{let t=String(v??"");if(/^[\s]*[=+@-]/.test(t)||/^[\t\r\n]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
    const csvRows=mode==="list"?[sections[0][1],...sections[0][2]]:[["Filtreler",...labels],[],...sections.flatMap(([title,headers,rows])=>[[title],headers,...rows,[]])];
    const csv=csvRows.map(r=>r.map(safe).join(";")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download=mode==="summary"?"ogrenci-icmali.csv":"ogrenci-listesi.csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
   };
   printButton.onclick=()=>{
    if(!printRows||state.role!=="owner")return;
    const {sections,labels,people,rows,mode}=printRows;
    if(mode==="list"&&!confirm("Öğrenci listesini yazdırmak istiyor musunuz?"))return;
    const w=window.open("","_blank");if(!w){toast("Yazdırma penceresine izin verin.");return}
    w.opener=null;
    const title=mode==="summary"?"Öğrenci kayıt icmali":"Öğrenci listesi";
    w.document.write('<!doctype html><html lang="tr"><meta charset="utf-8"><title>'+title+'</title><style>body{font:12px Arial;color:#111}table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:6px;text-align:left}thead{display:table-header-group}tr{break-inside:avoid}@page{size:A4 landscape;margin:12mm}</style><h1>'+title+'</h1><p>'+e(labels.join(" · "))+' · '+people+' tekil öğrenci · '+rows+' kayıt</p>'+sections.map(x=>table(...x)).join("")+'</html>');
    w.document.close();w.focus();w.print();
   };
   await loadYear();
  }catch{if(panel.isConnected)panel.querySelector('[role="status"]').textContent="Rapor tanımları yüklenemedi."}
 }

 function attachIdentityReader(f){
 const panel=document.createElement("details");panel.className="edu-ocr";panel.open=false;panel.innerHTML='<summary>Kimlik okut (isteğe bağlı)</summary><small>Okuma motoru V30</small><p>Fotoğraf cihazda işlenir. Okunan bilgileri kaydetmeden önce kontrol edin.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-camera>Fotoğraf çek</button><button type="button" class="btn" data-gallery>Galeriden seç</button></div><input type="file" accept="image/*" capture="environment" data-id-photo hidden style="display:none"><input type="file" accept="image/*" data-id-gallery hidden style="display:none"><p data-selection>Fotoğraf seçilmedi.</p><button type="button" class="btn" data-id-read>Bilgileri oku</button><p role="status" data-id-status></p><div data-id-review></div>';(f.querySelector('[data-page="0"]')||f).prepend(panel);
 const file=panel.querySelector("[data-id-photo]"),button=panel.querySelector("[data-id-read]"),status=panel.querySelector("[data-id-status]");
 const gallery=panel.querySelector("[data-id-gallery]"),selection=panel.querySelector("[data-selection]");let selected=null;const review=panel.querySelector("[data-id-review]");panel.querySelector("[data-camera]").onclick=()=>file.click();panel.querySelector("[data-gallery]").onclick=()=>gallery.click();for(const picker of [file,gallery])picker.onchange=()=>{if(picker.files?.[0]){review.replaceChildren();selected=picker.files[0];selection.textContent="Fotoğraf hazır. Bilgileri oku düğmesine basın.";status.textContent=""}};button.onclick=async()=>{if(state.role!=="owner")return;const image=selected;if(!image){status.textContent="Önce fotoğraf seçin.";return}if(!image.type.startsWith("image/")||image.size>15*1024*1024){status.textContent="En fazla 15 MB boyutunda bir görüntü seçin.";return}review.replaceChildren();button.disabled=true;const pickButtons=panel.querySelectorAll("[data-camera],[data-gallery]");pickButtons.forEach(x=>x.disabled=true);let bitmap,stage="Fotoğraf hazırlama";try{let lines=[];if(typeof globalThis.TextDetector==="function"){try{bitmap=await createImageBitmap(image);lines=(await new globalThis.TextDetector().detect(bitmap)).map(x=>x.rawValue.trim())}catch{lines=[]}}if(!lines.length){stage="OCR kütüphanesi yükleme";status.textContent=stage+"…";const lib=await import("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js");let worker;try{stage="OCR motoru ve Türkçe dil paketi";status.textContent=stage+" hazırlanıyor…";const createWorker=lib.createWorker||lib.default?.createWorker;if(typeof createWorker!=="function")throw new Error("OCR modülü createWorker dışa aktarımı bulunamadı");worker=await createWorker("tur",1,{workerPath:"https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js",corePath:"https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1",langPath:"https://cdn.jsdelivr.net/npm/@tesseract.js-data/tur@1.0.0/4.0.0_best_int",workerBlobURL:true,logger:m=>{if(m.status==="recognizing text")status.textContent="Kimlik okunuyor: %"+Math.round(m.progress*100)}});stage="Fotoğraf metnini okuma";const result=await worker.recognize(image);lines=result.data.text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)}finally{if(worker)await worker.terminate().catch(()=>{})}}stage="Kimlik alanlarını eşleştirme";if(!f.isConnected)return;const text=lines.join("\n");const ids=[...new Set(text.match(/\b[1-9][0-9]{10}\b/g)||[])].filter(n=>{const a=[...n].map(Number);return ((7*(a[0]+a[2]+a[4]+a[6]+a[8])-(a[1]+a[3]+a[5]+a[7]))%10+10)%10===a[9]&&a.slice(0,10).reduce((p,v)=>p+v,0)%10===a[10]});const candidates={};if(ids.length===1)candidates.identity_no=ids[0];const find=(re)=>{for(let i=0;i<lines.length;i++){const m=lines[i].match(re);if(m){const v=(m[1]||"").replace(/^(?:SURNAME|GIVEN NAMES?)\s*[:/]?\s*/iu,"").trim()||(lines[i+1]||"").trim();if(/^[\p{L}][\p{L} '\-]{1,60}$/u.test(v)&&!/(surname|given name|soyadı|adı)/iu.test(v))return v}}return ""};candidates.last_name=find(/^(?:SOYADI|SURNAME)\s*[:/]?\s*(.*)$/iu);candidates.first_name=find(/^(?:ADI|GIVEN NAMES?)\s*[:/]?\s*(.*)$/iu);const date=text.match(/(?:DOĞUM TARİHİ|DATE OF BIRTH)\s*[:/]?\s*(\d{2})[./-](\d{2})[./-](\d{4})/iu);if(date&&f.elements.birth_date)candidates.birth_date=date[3]+"-"+date[2]+"-"+date[1];const available=Object.entries(candidates).filter(([key,value])=>value&&f.elements.namedItem(key)&&!f.elements.namedItem(key).value);if(!available.length){status.textContent="Aktarılabilecek güvenilir yeni bilgi bulunamadı. Elle kontrol edin.";return}const labels={first_name:"Ad",last_name:"Soyad",identity_no:"T.C. kimlik numarası",birth_date:"Doğum tarihi"};const title=document.createElement("h4");title.textContent="Okunan bilgileri doğrulayın";review.append(title);for(const [key,value] of available){const p=document.createElement("p");p.textContent=labels[key]+": "+value;review.append(p)}const apply=document.createElement("button"),cancel=document.createElement("button");for(const btn of [apply,cancel]){btn.type="button";btn.className="btn"}apply.textContent="Kontrol ettim, forma aktar";cancel.textContent="İptal";apply.onclick=()=>{if(state.role!=="owner"||!f.isConnected)return;let count=0;for(const [key,value] of available){const field=f.elements.namedItem(key);if(field&&!field.value){field.value=value;count++}}review.replaceChildren();status.textContent=count+" alan forma aktarıldı. Kaydetmeden önce son kontrolü yapın."};cancel.onclick=()=>{review.replaceChildren();status.textContent="Okunan bilgiler iptal edildi."};review.append(apply,cancel);status.textContent="Kimlik bilgilerini karşılaştırın. Henüz forma aktarılmadı."}catch(e){status.textContent=stage+" aşamasında hata oluştu. "+"Daha net fotoğraf deneyin veya elle girin."}finally{bitmap?.close();selected=null;file.value="";gallery.value="";selection.textContent="Fotoğraf seçimi temizlendi.";button.disabled=false;pickButtons.forEach(x=>x.disabled=false)}};
 }

 async function documents(root,student){const el=root.querySelector("#eduForm");el.textContent="Belge bilgileri yükleniyor…";try{const [years,orgs,classes,guardians,links,res,profile]=await Promise.all([get("edu_years","id,name"),get("hr_organizations","id,name"),get("edu_classes","id,grade,section"),get("edu_guardians","id,first_name,last_name,phone,email,home_address,work_address"),sb.from("edu_student_guardians").select("guardian_id,relationship,legal_guardian,payment_responsible").eq("workspace_id",WS).eq("student_id",student.id),sb.from("edu_enrollments").select("id,organization_id,year_id,class_id,student_number,group_name,status,registration_date,payer_kind,payer_guardian_id").eq("workspace_id",WS).eq("student_id",student.id),sb.from("edu_students").select("id,first_name,last_name,birth_date,phone,email,home_address,work_address").eq("workspace_id",WS).eq("id",student.id).single()]);if(profile.error||links.error||res.error||!root.isConnected)throw Error();el.innerHTML='<h3>'+e(name(student))+' – Belge merkezi</h3><p>Ön kayıt bilgi formu · Resmî MEB sözleşmesi değildir.</p>'+select("enrollment","Okul kaydı",opts(res.data,x=>(orgs.find(o=>o.id===x.organization_id)?.name||"")+" / "+(years.find(y=>y.id===x.year_id)?.name||"")+" / "+statuses[x.status]))+select("guardian","Veli",opts(guardians.filter(g=>links.data.some(l=>l.guardian_id===g.id)),name),false)+'<label>İşlem tarafı<select name="party"><option value="guardian">Veli / yasal temsilci</option><option value="self">Öğrencinin kendisi (18 yaş ve üzeri)</option></select></label><label>Belge türü<select name="document_type"><option value="info">Kayıt bilgi formu</option><option value="contract">Kayıt sözleşmesi hazırlık kontrolü</option><option value="finance">Muhasebe bağlantı kontrolü</option></select></label><button class="btn" data-payer>Ödeme sorumlusunu kaydet</button> <button class="btn primary" data-preview>Belge önizle</button> <button class="btn" data-close>Kapat</button><div data-document></div>';el.querySelector("[data-close]").onclick=()=>el.replaceChildren();const enrollment=el.querySelector('[name="enrollment"]'),party=el.querySelector('[name="party"]'),guardian=el.querySelector('[name="guardian"]');const sync=()=>{const x=res.data.find(z=>z.id===enrollment.value);party.value=x?.payer_kind==="self"?"self":"guardian";guardian.value=x?.payer_guardian_id||"";el.querySelector("[data-document]").replaceChildren()};enrollment.onchange=sync;sync();el.querySelector("[data-payer]").onclick=async()=>{if(state.role!=="owner")return;const x=res.data.find(z=>z.id===enrollment.value);if(!x||!["draft","active"].includes(x.status)){toast("Aktif veya taslak kayıt seçin.");return}const self=party.value==="self",g=links.data.find(z=>z.guardian_id===guardian.value);const birth=String(profile.data.birth_date||""),p=birth.split("-").map(Number),t=new Date(),age=t.getFullYear()-p[0]-(t.getMonth()+1<p[1]||(t.getMonth()+1===p[1]&&t.getDate()<p[2])?1:0);if(self?(!/^\d{4}-\d{2}-\d{2}$/.test(birth)||!(age>=18)):!g){toast("Geçerli ödeme sorumlusu seçin.");return}if(!confirm("Bu dönem için ödeme sorumlusu onaylansın mı? Bu işlem borç veya sözleşme oluşturmaz."))return;const button=el.querySelector("[data-payer]");button.disabled=true;try{const patch={payer_kind:self?"self":"guardian",payer_guardian_id:self?null:g.guardian_id};const {error}=await sb.from("edu_enrollments").update(patch).eq("workspace_id",WS).eq("id",x.id).eq("status",x.status).select("id").single();if(error)throw Error();Object.assign(x,patch);sync();toast("Dönem ödeme sorumlusu kaydedildi.")}catch{toast("Ödeme sorumlusu kaydedilemedi.")}finally{button.disabled=false}};el.querySelector("[data-preview]").onclick=()=>{const x=res.data.find(a=>a.id===el.querySelector('[name="enrollment"]').value);if(!x){toast("Okul kaydı seçiniz.");return}const g=guardians.find(a=>a.id===el.querySelector('[name="guardian"]').value),c=classes.find(a=>a.id===x.class_id);const rows=[["Kurum",orgs.find(a=>a.id===x.organization_id)?.name],["Eğitim yılı",years.find(a=>a.id===x.year_id)?.name],["Öğrenci",name(student)],["Doğum tarihi",profile.data.birth_date],["Öğrenci telefonu",profile.data.phone],["Öğrenci e-posta",profile.data.email],["Öğrenci ev adresi",profile.data.home_address],["Öğrenci iş adresi",profile.data.work_address],["Öğrenci numarası",x.student_number],["Sınıf / şube",c?c.grade+"-"+c.section:""],["Grup",x.group_name],["Kayıt tarihi",x.registration_date],["Kayıt durumu",statuses[x.status]],["Veli",g?name(g):"Belirtilmedi"],["Veli telefonu",g?.phone],["Veli e-posta",g?.email],["Veli yakınlığı",links.data.find(l=>l.guardian_id===g?.id)?.relationship],["Veli ev adresi",g?.home_address],["Veli iş adresi",g?.work_address]];if(el.querySelector('[name="document_type"]').value==="finance"){const target=el.querySelector("[data-document]");target.textContent="Muhasebe bağlantısı kontrol ediliyor…";const selected=x.id;Promise.all([sb.from("edu_accounting_registration_v1").select("enrollment_id").eq("workspace_id",WS).eq("enrollment_id",selected).maybeSingle(),sb.from("edu_accounting_payers_v2").select("enrollment_id,payer_kind,first_name,last_name").eq("workspace_id",WS).eq("enrollment_id",selected).maybeSingle()]).then(([reg,pay])=>{if(!target.isConnected||enrollment.value!==selected||el.querySelector('[name="document_type"]').value!=="finance")return;if(reg.error||pay.error){target.textContent="Muhasebe bağlantısı doğrulanamadı.";return}target.innerHTML='<h4>Muhasebe bağlantı kontrolü</h4><p>Okul kaydı: '+(reg.data?"Aktif kayıt muhasebe veri görünümünde mevcut":"Aktif kayıt bulunamadı")+'</p><p>Ödeme sorumlusu: '+(pay.data?e(pay.data.first_name+" "+pay.data.last_name):"Onaylı ödeme sorumlusu bulunamadı")+'</p><p>'+ (reg.data&&pay.data?"Temel kayıt verileri muhasebe entegrasyonu için hazır.":"Eksik kayıt veya ödeme sorumlusu bilgilerini tamamlayın.")+'</p><p>Bu kontrol borç, tahsilat, taksit, sözleşme veya senet oluşturmaz. Mali tutarlar muhasebe merkezinde ayrıca doğrulanmalıdır.</p>'}).catch(()=>{if(target.isConnected)target.textContent="Muhasebe bağlantısı doğrulanamadı."});return}if(el.querySelector('[name="document_type"]').value==="contract"){const target=el.querySelector("[data-document]");const link=links.data.find(l=>l.guardian_id===g?.id);const birth=String(profile.data.birth_date||"");const today=new Date();const parts=birth.split("-").map(Number);const age=today.getFullYear()-parts[0]-(today.getMonth()+1<parts[1]||(today.getMonth()+1===parts[1]&&today.getDate()<parts[2])?1:0);const adult=/^\d{4}-\d{2}-\d{2}$/.test(birth)&&Number.isFinite(age)&&age>=18;const self=el.querySelector('[name="party"]').value==="self";const checks=[["Kurum ve eğitim yılı",!!(x.organization_id&&x.year_id)],["Öğrenci bilgileri",!!(profile.data.first_name&&profile.data.last_name&&profile.data.birth_date)],["Sınıf / şube",!!c],[self?"Öğrencinin 18 yaş kontrolü":"Veli / yasal temsilci",self?adult:!!(g&&link?.legal_guardian)],[self?"Kendi adına ödeme sorumluluğu (ayrıca onaylanmalı)":"Ödeme sorumlusu",self?adult&&x.payer_kind==="self":!!(g&&x.payer_kind==="guardian"&&x.payer_guardian_id===g.id)],["Muhasebe ücret ve taksit doğrulaması",false],["Onaylı güncel MEB sözleşme şablonu",false]];target.innerHTML='<h4>Sözleşme hazırlık kontrolü</h4><p>Bu ekran sözleşme değildir. Yaş kontrolü tek başına fiil ehliyeti veya ödeme taahhüdü doğrulaması değildir.</p>'+checks.map(([label,ok])=>'<p>'+e(ok?"✓ ":"○ ")+e(label)+' — '+(ok?"Bilgi mevcut":"Kontrol gerekli")+'</p>').join("")+'<p>Otomatik sözleşme üretimi, ücret bağlantısı ve şablon uygunluk kontrolü tamamlanana kadar kapalıdır.</p><a class="btn" href="https://ookgm.meb.gov.tr/meb_iys_dosyalar/2025_10/24142547_ogrencikayitsozlesmesiokullaricin24.10.2025tarihindeguncellendi.docx" target="_blank" rel="noopener noreferrer">MEB boş Word şablonu (24.10.2025)</a><p>Boş şablon otomatik doldurulmaz. Güncelliğini ve kurum türüne uygunluğunu kontrol edin.</p>';return}const html='<h1>Öğrenci kayıt bilgi formu</h1><p>ÖN BİLGİ FORMU – Sözleşme veya ödeme taahhüdü değildir.</p><table style="width:100%;border-collapse:collapse">'+rows.map(([k,v])=>'<tr><th style="text-align:left;border:1px solid #aaa;padding:8px">'+e(k)+'</th><td style="border:1px solid #aaa;padding:8px">'+e(v||"—")+'</td></tr>').join("")+'</table><p>Ücret ve ödeme planı muhasebe modülünde tanımlanacaktır.</p><p style="margin-top:30px">Bilgileri kontrol eden: ____________________ &nbsp; Tarih: ______________</p>';const target=el.querySelector("[data-document]");target.innerHTML='<article>'+html+'</article><button class="btn" data-print>Yazdır / PDF kaydet</button>';target.querySelector("[data-print]").onclick=()=>{const w=window.open("","_blank");if(!w){toast("Yazdırma penceresine izin verin.");return}w.opener=null;w.document.write('<!doctype html><html lang="tr"><meta charset="utf-8"><title>Öğrenci kayıt bilgi formu</title><style>@page{size:A4;margin:14mm}body{font:12px Arial,sans-serif;margin:0;color:#111}h1{font-size:20px}tr{break-inside:avoid}th,td{overflow-wrap:anywhere}</style><body>'+html+'</body></html>');w.document.close();w.focus();w.print()}}}catch{el.textContent="Belge bilgileri yüklenemedi."}}

 async function archive(root,student){const el=root.querySelector("#eduForm");el.textContent="Arşiv yükleniyor…";try{const [orgs,years,res]=await Promise.all([get("hr_organizations","id,name"),get("edu_years","id,name"),sb.from("edu_enrollments").select("id,organization_id,year_id,status").eq("workspace_id",WS).eq("student_id",student.id)]);if(res.error||!root.isConnected)throw Error();el.innerHTML='<h3>'+e(name(student))+' – Evrak arşivi</h3>'+select("enrollment","Okul kaydı",opts(res.data,x=>(orgs.find(o=>o.id===x.organization_id)?.name||"")+" / "+(years.find(y=>y.id===x.year_id)?.name||"")+" / "+statuses[x.status]))+'<label>Belge türü<select data-category><option value="registration">Kayıt bilgi formu</option><option value="contract">İmzalı kayıt sözleşmesi</option><option value="promissory">İmzalı ödeme senedi</option><option value="identity">Kimlik</option><option value="consent">İzin ve KVKK</option><option value="education">Eğitim</option><option value="financial">Mali belge</option><option value="other">Diğer</option></select></label><label>Belge (PDF, JPG, PNG; en fazla 10 MB)<input type="file" accept="application/pdf,image/jpeg,image/png" data-file></label><button class="btn" data-upload>Belge yükle</button> <button class="btn" data-close>Kapat</button><p role="status" data-status></p><div data-list></div>';const bucket=sb.storage.from("edu-student-documents"),sel=el.querySelector('[name="enrollment"]'),file=el.querySelector("[data-file]"),status=el.querySelector("[data-status]"),list=el.querySelector("[data-list]"),button=el.querySelector("[data-upload]");let generation=0;const folder=()=>WS+"/"+sel.value;async function refresh(){const n=++generation;list.replaceChildren();if(!sel.value)return;const {data,error}=await bucket.list(folder(),{limit:100,sortBy:{column:"created_at",order:"desc"}});if(n!==generation)return;if(error){status.textContent="Belgeler yüklenemedi.";return}for(const item of data||[]){if(!item.id)continue;const a=document.createElement("article"),label=document.createElement("span"),b=document.createElement("button");label.textContent=item.name.replace(/^[a-z]+_[0-9a-f-]{36}_/,"");b.className="btn";b.textContent="İndir";const path=folder()+"/"+item.name;b.onclick=async()=>{const {data,error}=await bucket.download(path);if(error){toast("Belge indirilemedi.");return}const url=URL.createObjectURL(data),link=document.createElement("a");link.href=url;link.download=label.textContent;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)};a.append(label,b);list.append(a)}if(!list.children.length)list.textContent="Henüz belge yok.";const categories=[["registration","Kayıt bilgi formu"],["contract","İmzalı kayıt sözleşmesi"],["promissory","İmzalı ödeme senedi (isteğe bağlı)"],["identity","Kimlik belgesi"],["consent","İzin / KVKK"],["education","Eğitim belgesi"],["financial","Mali belge"],["other","Diğer"]];const summary=document.createElement("section");summary.innerHTML="<h4>Belge kategorileri kontrolü</h4><p>Bu liste mevzuata göre zorunlu evrak listesi değildir. Yüklenen belgelerin içeriği ayrıca doğrulanmalıdır.</p>";for(const [key,label] of categories){const p=document.createElement("p");const count=(data||[]).filter(x=>x.id&&x.name.startsWith(key+"_")).length;p.textContent=label+": "+(count?count+" belge":"Yüklenmemiş");summary.append(p)}if((data||[]).length>=100){const p=document.createElement("p");p.textContent="İlk 100 belge gösteriliyor; kontrol eksik olabilir.";summary.append(p)}list.prepend(summary);}sel.onchange=refresh;el.querySelector("[data-close]").onclick=()=>{generation++;el.replaceChildren()};button.onclick=async()=>{if(state.role!=="owner")return;const f=file.files?.[0];if(!sel.value||!f){status.textContent="Okul kaydı ve dosya seçin.";return}const ext={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png"}[f.type];if(!ext||f.size>10485760){status.textContent="Dosya türü veya boyutu uygun değil.";return}const category=el.querySelector("[data-category]").value;const filename=category+"_"+crypto.randomUUID()+"_belge."+ext;button.disabled=true;try{const {error}=await bucket.upload(folder()+"/"+filename,f,{contentType:f.type,upsert:false});if(error)throw Error();file.value="";status.textContent="Belge yüklendi.";await refresh()}catch{status.textContent="Belge yüklenemedi."}finally{button.disabled=false}}}catch{el.textContent="Arşiv açılamadı."}}

 function bulk(root){const k=kind,el=root.querySelector("#eduForm");el.innerHTML='<h3>Toplu '+(k==="students"?"öğrenci":"veli")+' aktarımı</h3><p>Excel’den UTF-8 CSV olarak kaydedin. Virgül, noktalı virgül veya sekme ayracı desteklenir. En fazla 200 profil. Kimlik numarası zorunludur. Okul kaydı ve veli bağlantısı oluşturulmaz.</p><button class="btn" data-template>Örnek şablon indir</button><label>CSV dosyası<input type="file" accept=".csv,text/csv" data-csv></label><button class="btn" data-preview>Kontrol et</button><button class="btn" data-save disabled>Onayla ve aktar</button><button class="btn" data-close>Kapat</button><p role="status" data-status></p><div data-preview-list></div>';const cols=fields.map(x=>x[0]),status=el.querySelector("[data-status]"),save=el.querySelector("[data-save]"),file=el.querySelector("[data-csv]"),list=el.querySelector("[data-preview-list]");let pending=[],revision=0;const reset=()=>{revision++;pending=[];save.disabled=true;list.replaceChildren()};file.onchange=reset;el.querySelector("[data-close]").onclick=()=>{reset();el.replaceChildren()};el.querySelector("[data-template]").onclick=()=>{const url=URL.createObjectURL(new Blob(["\uFEFF"+cols.join(";")+"\r\n"],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="profil-sablonu.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)};
 function parse(t,delimiter){const rows=[];let row=[],v="",quoted=false;for(let i=0;i<t.length;i++){const c=t[i];if(quoted){if(c==='"'&&t[i+1]==='"'){v+='"';i++}else if(c==='"')quoted=false;else v+=c}else if(c==='"'&&!v)quoted=true;else if(c===delimiter){row.push(v);v=""}else if(c==="\n"||c==="\r"){if(c==="\r"&&t[i+1]==="\n")i++;row.push(v);if(row.some(x=>x.trim()))rows.push(row);row=[];v=""}else v+=c}if(quoted)throw Error("CSV tırnak yapısı hatalı.");row.push(v);if(row.some(x=>x.trim()))rows.push(row);return rows}
 el.querySelector("[data-preview]").onclick=async()=>{reset();const rev=revision,f=file.files?.[0];if(!f||f.size>1000000){status.textContent="En fazla 1 MB CSV seçin.";return}try{const raw=(await f.text()).replace(/^\uFEFF/,"");let rows;for(const delimiter of [";",",","\t"]){const candidate=parse(raw,delimiter);if(candidate[0]?.length===cols.length){rows=candidate;break}}if(!rows)throw Error("CSV sütun ayracı veya başlıkları hatalı.");const head=rows.shift().map(x=>x.trim());if(!head||new Set(head).size!==cols.length||!cols.every(c=>head.includes(c))||!rows.length||rows.length>200)throw Error("Şablon başlıklarını ve 1–200 satır sınırını kontrol edin.");const seen=new Set(),valid=[],issues=[];for(let i=0;i<rows.length;i++){const r=rows[i];if(r.length!==cols.length){issues.push("Satır "+(i+2)+": sütun sayısı hatalı.");continue}const x=Object.fromEntries(cols.map(c=>[c,r[head.indexOf(c)].trim()||null]));if(!x.first_name||!x.last_name||!/^[0-9]{11}$/.test(x.identity_no||"")||seen.has(x.identity_no)||r.some(v=>v.length>500)){issues.push("Satır "+(i+2)+": ad, soyad, kimlik veya tekrar hatası.");continue}seen.add(x.identity_no);valid.push(x)}if(rev!==revision)return;if(issues.length){status.textContent=issues.length+" hatalı satır bulundu. Dosyayı düzeltip yeniden kontrol edin.";for(const issue of issues){const p=document.createElement("p");p.textContent=issue;list.append(p)}return}const {data,error}=await sb.from("edu_"+k).select("identity_no").eq("workspace_id",WS).in("identity_no",[...seen]);if(error)throw Error("Mükerrer kontrolü yapılamadı.");if(rev!==revision)return;const existing=new Set(data.map(x=>x.identity_no));pending=valid.filter(x=>!existing.has(x.identity_no));status.textContent=pending.length+" yeni profil; "+existing.size+" mevcut profil atlandı.";for(const x of valid.filter(x=>existing.has(x.identity_no))){const p=document.createElement("p");p.textContent="Mevcut — atlandı: "+x.first_name+" "+x.last_name+" · ******"+x.identity_no.slice(-5);list.append(p)}for(const x of pending){const p=document.createElement("p");p.textContent=x.first_name+" "+x.last_name+" · ******"+x.identity_no.slice(-5);list.append(p)}save.disabled=!pending.length}catch(err){if(rev===revision)status.textContent=err.message}}
 save.onclick=async()=>{if(state.role!=="owner"||!pending.length||!confirm(pending.length+" yeni profil eklensin mi?"))return;save.disabled=true;const rows=pending.map(x=>({...x,workspace_id:WS}));try{const {error}=await sb.from("edu_"+k).insert(rows);if(error)throw Error();reset();status.textContent=rows.length+" profil aktarıldı.";if(kind===k)await load(root,"")}catch{status.textContent="Aktarım başarısız; hiçbir satır eklenmedi. Yeniden kontrol edin.";reset()}}}
 const prepareSource=(source,id)=>{if(state.role!=="owner"||!state.user?.id||!["student","guardian"].includes(source)||!/^[-0-9a-f]{36}$/i.test(id))return false;pendingSource={user:state.user.id,kind:source==="student"?"students":"guardians",id};return true};
 return {view,mount,prepareSource,registrarHome,mountRegistrarHome};
}
