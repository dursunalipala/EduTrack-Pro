const WORKING=["beklemede","devam_ediyor"];
const REVIEW="kontrol_bekliyor";
const SCHOOL={aksam:"Akşam Lisesi",ilkokul:"İlkokul",anasinifi:"Anaokulu",ortak:"Ortak"};
const STATUS={beklemede:"Beklemede",devam_ediyor:"Devam ediyor",kontrol_bekliyor:"Kontrol bekliyor"};
const istanbul=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"});
const trDate=new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",dateStyle:"medium"});
const isoDate=/^\d{4}-\d{2}-\d{2}$/;
const safeId=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
export const istanbulDay=(d=new Date())=>istanbul.format(d);
export function overdueBuckets(rows,today){
 const result={assigned:[],unassigned:[],review:[]};
 const seen=new Set();
 for(const t of rows){
  if(!t?.id||seen.has(t.id)||t.deleted_at||!isoDate.test(t.due_date??"")||t.due_date>=today)continue;
  if(!WORKING.includes(t.status)&&t.status!==REVIEW)continue;
  seen.add(t.id);
  const transfer=new Date(t.last_delegated_at??NaN);
  const delegated=Number.isFinite(transfer.getTime());
  const row={...t,days:Math.round((Date.parse(today)-Date.parse(t.due_date))/86400000),
   transferLabel:delegated?trDate.format(transfer):null,
   transferredAfterDue:delegated&&istanbulDay(transfer)>t.due_date};
  result[t.status===REVIEW?"review":t.executor_id?"assigned":"unassigned"].push(row);
 }
 for(const rows of Object.values(result))rows.sort((a,b)=>a.due_date.localeCompare(b.due_date)||a.id.localeCompare(b.id));
 return result;
}
export function createPersonnelOverdue({sb,WS,state,esc,requireActiveSession,isUnlocked}){
 async function mount(root){
  if(!root)return;
  const uid=state.user?.id;
  const active=()=>Boolean(root.isConnected&&uid&&state.user?.id===uid&&state.role==="owner"&&state.view==="hr"&&isUnlocked());
  root.hidden=true;
  if(!active()){root.replaceChildren();return;}
  root.hidden=false;
  root.innerHTML='<section class="panel" aria-labelledby="personnelOverdueTitle"><div class="titlebar"><h2 id="personnelOverdueTitle">Geciken Görevler ve Atamalar</h2><button class="btn sm" type="button" data-overdue-refresh>Yenile</button></div><p class="muted">Canlı görev verisi · Salt okunur. Atamalar o anki kaydı gösterir; gecikme tek başına ihmal değildir.</p><p role="status" aria-live="polite" data-overdue-state></p><div data-overdue-list></div></section>';
  const btn=root.querySelector("[data-overdue-refresh]"), status=root.querySelector("[data-overdue-state]"), out=root.querySelector("[data-overdue-list]");
  let busy=false;
  async function load(){
   if(!active()||busy)return;
   busy=true;btn.disabled=true;status.textContent="Geciken görevler kontrol ediliyor…";out.replaceChildren();
   try{
    await requireActiveSession();
    if(!active())return;
    const today=istanbulDay(), rows=[],size=200,max=2000;
    let truncated=false;
    for(let from=0;from<max;from+=size){
     const {data,error}=await sb.from("tasks").select("id,title,status,school_unit,due_date,assigned_to,executor_id,reviewer_id,last_delegated_at,deleted_at")
      .eq("workspace_id",WS).is("deleted_at",null).lt("due_date",today).in("status",[...WORKING,REVIEW])
      .order("due_date",{ascending:true}).order("id",{ascending:true}).range(from,from+size-1);
     if(!active())return;
     if(error)throw error;
     rows.push(...(data??[]));
     if(!data||data.length<size)break;
     if(from+size===max)truncated=true;
    }
    const buckets=overdueBuckets(rows,today);
    const requested=[...new Set(rows.flatMap(t=>[t.executor_id,t.assigned_to,t.reviewer_id]).filter(Boolean))];
    const names=new Map((state.profiles||[]).filter(p=>p.full_name).map(p=>[p.id,p.full_name]));
    const missing=requested.filter(x=>!names.has(x));
    for(let i=0;i<missing.length;i+=60){
     const {data}=await sb.from("profiles").select("id,full_name").in("id",missing.slice(i,i+60));
     if(!active())return;
     for(const p of data??[])if(p.full_name)names.set(p.id,p.full_name);
    }
    const name=id=>id?names.get(id)||"Hesap adı alınamadı":"Atanmamış";
    const safe=v=>esc(String(v??""));
    const groups=[
     ["Uygulayıcısı atanmış açık görevler",buckets.assigned],
     ["Uygulayıcısı atanmamış görevler",buckets.unassigned],
     ["Kontrole gönderilmiş görevler",buckets.review]
    ];
    status.textContent=buckets.assigned.length+" atanmış açık, "+buckets.unassigned.length+" atanmamış, "+buckets.review.length+" kontrol bekleyen görev."+(truncated?" İlk "+max+" kayıt gösteriliyor.":"");
    out.innerHTML=groups.map(([label,items],index)=>'<details'+(index===0?' open':'')+'><summary>'+label+' ('+items.length+')</summary><ul data-overdue-group="'+index+'"></ul><button type="button" class="btn sm" data-overdue-more="'+index+'"'+(items.length<=8?' hidden':'')+'>Daha fazla göster</button></details>').join("");
    groups.forEach(([,items],index)=>{
     const group=out.querySelector('[data-overdue-group="'+index+'"]'),more=out.querySelector('[data-overdue-more="'+index+'"]');
     let count=8;
     function display(){
      group.innerHTML=items.slice(0,count).map(t=>{
       const title=safe(t.title||"Başlıksız görev"), link=safeId.test(t.id)?'<a href="?task='+encodeURIComponent(t.id)+'">'+title+'</a>':title;
       return '<li><strong>'+link+'</strong><br><span>'+safe(SCHOOL[t.school_unit]||"Kurum belirtilmemiş")+' · '+safe(STATUS[t.status])+' · '+t.days+' gün geçti</span><br>'+
        '<span>Mevcut uygulayıcı: '+safe(name(t.executor_id))+' · Üst sorumlu: '+safe(name(t.assigned_to))+'</span>'+
        (t.status===REVIEW?'<br><span>Kontrol eden: '+safe(name(t.reviewer_id))+'</span>':'')+
        (t.transferLabel?'<br><span>Son devir: '+safe(t.transferLabel)+(t.transferredAfterDue?' (son tarihten sonra)':'')+'</span>':'')+'</li>';
      }).join("")||'<li>Bu grupta görev yok.</li>';
      more.hidden=count>=items.length;
     }
     more.onclick=()=>{if(active()){count+=20;display()}};
     display();
    });
   }catch{
    if(active())status.textContent="Görevler okunamadı. Yenile ile tekrar deneyin.";
   }finally{busy=false;btn.disabled=false;}
  }
  btn.onclick=()=>void load();
  await load();
 }
 return {mount};
}
