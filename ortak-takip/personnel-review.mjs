const RESULTS={no_action:"İşlem yapılmaması",remediation:"Düzeltme planı",legal_referral:"Hukuki incelemeye sevk"};
const STAGES={incident:"Savunma ve delil incelemesi",board:"Kurula hazır",submitted:"Toplantı onayı bekliyor",closed:"Toplantı onayı kaydedildi",withdrawn:"Geri çekildi"};
export function createPersonnelReview({sb,WS,state,esc,date,memberName,openMeeting,requireActiveSession,isUnlocked}) {
 const rpc=async(action,p_payload={})=>{
  const {data,error}=await sb.rpc("personnel_review_v1",{p_workspace:WS,p_action:action,p_payload});
  if(error)throw error;
  return data;
 };
 async function mount(root){
  const uid=state.user?.id;
  if(!root||!uid||state.role!=="owner")return;
  const active=()=>root.isConnected&&state.user?.id===uid&&state.role==="owner"&&state.view==="hr"&&isUnlocked();
  try {
   if(!active())return;
   await requireActiveSession();
   if(!active()||!(await rpc("capabilities"))?.enabled||!active())return;
  }catch{return} // Disabled by server or unavailable.
  root.hidden=false;
  root.innerHTML='<details class="panel hr-followup"><summary class="hr-followup-heading"><span>Personel Disiplin İncelemesi</span><span class="hr-followup-count" data-review-count aria-label="İnceleme adayı sayısı">…</span></summary><div class="hr-followup-content"><p class="muted">Geciken görev adaydır, ihmal kararı değildir. Bordroya aktarım yapılmaz.</p><p role="status" data-review-status></p><div data-review-body></div></div></details>';
  const body=root.querySelector("[data-review-body]"), status=root.querySelector("[data-review-status]"), countLabel=root.querySelector("[data-review-count]");
  const escText=v=>esc(String(v??""));
  let epoch=0;
  function formContent(inner,label){
   body.innerHTML='<form class="formgrid">'+inner+'<div class="span2 hr-followup-actions"><button class="btn primary" type="submit">'+label+'</button><button class="btn" type="button" data-review-back>Listeye dön</button></div></form>';
   body.querySelector("[data-review-back]").onclick=()=>void load();
   return body.querySelector("form");
  }
  const withdrawal=c=>'<button class="btn" type="button" data-withdraw>Dosyayı geri çek</button>';
 function bindWithdraw(id,key){
  const b=body.querySelector("[data-withdraw]");if(!b)return;
  b.onclick=()=>{
   const f=formContent('<label class="span2">Geri çekme gerekçesi<textarea name="note" maxlength="300" required></textarea></label>',"Geri çekmeyi kaydet");
   void run(f,"withdraw",d=>({...key,note:d.get("note")}),()=>show(id));
  };
 }
 const note='<label class="span2">Kısa inceleme notu<textarea name="note" maxlength="1500" required></textarea></label>';
  const error=e=>{if(active())status.textContent=e?.message||"İşlem tamamlanamadı."};
  async function run(form,action,build,onSuccess){
   form.onsubmit=async e=>{
    e.preventDefault();if(!active())return;
    const btn=form.querySelector("[type=submit]"),mark=epoch;if(btn.disabled)return;btn.disabled=true;status.textContent="";
    try{
     const payload=build(new FormData(form));
     await requireActiveSession();
     if(!active()||mark!==epoch)return;
     const data=await rpc(action,payload);
     if(active()&&mark===epoch)await onSuccess(data);
    }catch(e){if(mark===epoch)error(e)}finally{btn.disabled=false}
   };
  }
  async function load(){
   const mark=++epoch;status.textContent="Yükleniyor…";body.replaceChildren();
   try{
    const [cases,candidates]=await Promise.all([rpc("list"),rpc("candidates")]);
    if(!active()||mark!==epoch)return;status.textContent="";
    countLabel.textContent=(candidates||[]).length+" aday";
    const card=(heading,meta,button)=>'<li><div><strong>'+heading+'</strong><small>'+meta+'</small></div>'+button+'</li>';
    body.innerHTML='<h3>Geciken görev adayları</h3>'+((candidates||[]).length?'<ul class="hr-followup-cards">'+candidates.map((x,i)=>card(escText(x.title),escText(memberName(x.executor_id))+' · Son tarih: '+escText(date(x.due_date)),'<button type="button" class="btn sm primary" data-review-open="'+i+'">İncele</button>')).join("")+'</ul>':'<p class="muted">İnceleme adayı yok.</p>')+
     '<details class="hr-followup-group"'+((cases||[]).length&&(candidates||[]).length===0?' open':'')+'><summary>İnceleme dosyaları <span class="hr-followup-count">'+(cases||[]).length+'</span></summary>'+((cases||[]).length?'<ul class="hr-followup-cards">'+cases.map(x=>card(escText(memberName(x.executor_id)),escText(STAGES[x.stage]),'<button type="button" class="btn sm" data-review-case="'+escText(x.id)+'">Dosyayı aç</button>')).join("")+'</ul>':'<p class="muted">Henüz dosya yok.</p>')+'</details>';
    body.querySelectorAll("[data-review-case]").forEach(b=>b.onclick=()=>void show(b.dataset.reviewCase));
    body.querySelectorAll("[data-review-open]").forEach(b=>b.onclick=()=>{
     const x=candidates[Number(b.dataset.reviewOpen)];if(!x)return;epoch++;
     const f=formContent('<p class="span2"><strong>'+escText(x.title)+'</strong> · '+escText(memberName(x.executor_id))+'</p>'+note+
      '<label class="span2"><input type="checkbox" name="assignment_checked" required> Atama, hatırlatma ve devir geçmişi kontrol edildi.</label>'+
      '<label class="span2"><input type="checkbox" name="context_checked" required> Mazeret ve dış etkenler kontrol edildi.</label>',"İnceleme dosyasını aç");
     void run(f,"open",d=>({task_id:x.id,expected_executor:x.executor_id,expected_due:x.due_date,note:d.get("note"),assignment_checked:d.has("assignment_checked"),context_checked:d.has("context_checked")}),c=>show(c.id));
    });
   }catch(e){if(active()&&mark===epoch){countLabel.textContent="!";error(e);const retry=document.createElement("button");retry.className="btn";retry.textContent="Tekrar dene";retry.onclick=()=>void load();body.append(retry)}}
  }
  async function show(id){
   const mark=++epoch;body.replaceChildren();status.textContent="Dosya yükleniyor…";
   try{
    const c=await rpc("get",{id});
    if(!active()||mark!==epoch)return;status.textContent="";
    const header='<div class="span2"><h3>'+escText(STAGES[c.stage])+'</h3><p>Olay: '+escText(c.incident_note)+'</p>'+
     (c.defense_note?'<p>Savunma değerlendirmesi: '+escText(c.defense_note)+'</p>':'')+'</div>';
    const key={id:c.id,version:c.version};
    if(c.stage==="incident"){
     const f=formContent(header+'<label class="span2">Savunma kaydı<select name="defense_status" required><option value="">Seçin</option><option value="received">Savunma alındı</option><option value="no_reply_documented">Yanıt yok; bildirim ve süre belgelendi</option></select></label>'+note+withdrawal(c),"Savunmayı kaydet");
     bindWithdraw(id,key);
     await run(f,"defense",d=>({...key,defense_status:d.get("defense_status"),note:d.get("note")}),()=>show(id));
    }else if(c.stage==="board"){
     const meetings=await rpc("meetings");if(!active()||mark!==epoch)return;
     const f=formContent(header+'<p class="span2 muted">Toplantıya yalnızca dosya kodu ve karar önerisi eklenir. Savunma, ad, görev ve tutar eklenmez. Bu bölüm en az iki kurul üyesinin aynı karar sürümünü onaylamasını bekler.</p>'+
      '<label class="span2">Yönetim Kurulu toplantısı<select name="meeting_id" required><option value="">Seçin</option>'+meetings.map(m=>'<option value="'+escText(m.id)+'">'+escText(m.title)+'</option>').join("")+'</select></label>'+
      '<label class="span2">Karar önerisi<select name="result" required><option value="">Seçin</option>'+Object.entries(RESULTS).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")+'</select></label><label class="span2"><input type="checkbox" name="board_scope_checked" required> Kurul yetkisini ve dosyanın yalnız yetkili kurul üyelerince gizli olarak incelendiğini doğruladım.</label>'+withdrawal(c),"Karara Çıkar");
     bindWithdraw(id,key);
     if(!meetings.length)status.textContent="Önce Toplantı Merkezi’nde açık bir Yönetim Kurulu toplantısı planlayın.";
     await run(f,"submit_board",d=>({...key,meeting_id:d.get("meeting_id"),result:d.get("result"),board_scope_checked:d.has("board_scope_checked")}),()=>show(id));
    }else if(c.stage==="submitted"){
     const f=formContent(header+'<p class="span2">'+escText(RESULTS[c.result])+' · Karar taslağı toplantıda onaya sunulmalı. Kesinleşen onay buraya otomatik işlenir.</p><div class="span2"><button type="button" class="btn" data-open-board>Toplantıda aç</button></div>',"Onay durumunu yenile");
     f.querySelector("[data-open-board]").onclick=()=>openMeeting(c.meeting_id);
     await run(f,"sync_board",()=>key,()=>show(id));
    }else if(c.stage==="withdrawn"){
     body.innerHTML=header+'<p>Geri çekme gerekçesi: '+escText(c.withdrawal_reason)+'</p><button type="button" data-review-back class="btn">Listeye dön</button>';
     body.querySelector("[data-review-back]").onclick=()=>void load();
    }else{
     body.innerHTML=header+'<p>'+escText(RESULTS[c.result])+' · '+escText(date(c.finalized_at))+'</p><p class="muted">Bordroya aktarılmadı.</p><button type="button" data-review-back class="btn">Listeye dön</button>';
     body.querySelector("[data-review-back]").onclick=()=>void load();
    }
   }catch(e){if(mark===epoch)error(e)}
  }
  await load();
 }
 return {mount};
}
