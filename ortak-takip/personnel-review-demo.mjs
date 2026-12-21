// Sample-only workflow. No RPC, network, real input fields, or persistent storage.
const DATA=Object.freeze([
 Object.freeze({title:"Haftalık rapor teslimi",due:"2020-12-18",status:"devam_ediyor",executor:true}),
 Object.freeze({title:"Gelecek hafta toplantısı",due:"2099-01-12",status:"beklemede",executor:true}),
 Object.freeze({title:"Malzeme listesi",due:"2020-12-17",status:"kontrol_bekliyor",executor:true})
]);
const LABELS={none:"İşlem yapılmaması",plan:"Düzeltme planı",legal:"Hukuki uygunluk incelemesine sevk"};
const STAGES={candidate:"Gecikme adayı",review:"İnceleme açık",ready:"Kurula hazır",board:"Kurul onayı bekliyor",closed:"Örnek karar kesinleşti"};
export function sampleCandidates(today){
 return DATA.filter(x=>x.executor&&x.due<today&&["beklemede","devam_ediyor"].includes(x.status));
}
export function advanceDemo(s,event,p={}){
 if(event==="reset")return {stage:"candidate",votes:[],choice:null};
 if(event==="start"&&s.stage==="candidate")return {...s,stage:"review"};
 if(event==="review"&&s.stage==="review"&&p.checked===true)return {...s,stage:"ready"};
 if(event==="submit"&&s.stage==="ready"&&Object.hasOwn(LABELS,p.choice))return {...s,stage:"board",choice:p.choice,votes:[]};
 if(event==="vote"&&s.stage==="board"&&[1,2].includes(p.member)&&!s.votes.includes(p.member))return {...s,votes:[...s.votes,p.member]};
 if(event==="close"&&s.stage==="board"&&[1,2].every(x=>s.votes.includes(x)))return {...s,stage:"closed"};
 return s;
}
export function createPersonnelReviewDemo({state,render}){
 let account=null,demo=advanceDemo(null,"reset");
 const eligible=()=>state.role==="owner"&&Boolean(state.user?.id);
 function mount(root,view){
  if(!root)return;
  root.hidden=true;
  if(!eligible()||!["hr","meetings"].includes(view)||state.view!==view){root.replaceChildren();return;}
  const uid=state.user.id;
  if(account!==uid){account=uid;demo=advanceDemo(null,"reset");}
  if(view==="meetings"&&!["board","closed"].includes(demo.stage)){root.replaceChildren();return;}
  root.hidden=false;
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date());
  const candidates=sampleCandidates(today);
  const back=view==="meetings"?'<button class="btn" type="button" data-go="hr">İncelemeye dön</button>':'<button class="btn" type="button" data-act="reset">Denemeyi sıfırla</button>';
  const sections={
   candidate:'<h3>'+candidates.length+' örnek gecikme adayı</h3><p>Son tarihi geçmiş işler arasından belirlenir. Kontrol bekleyen görevler aday değildir.</p>'+
    (candidates.length?'<p><strong>'+candidates[0].title+'</strong> · Örnek personel</p><button class="btn primary" type="button" data-act="start">Örnek incelemeyi aç</button>':''),
   review:'<p>Örnek dosyada atama, son tarih, hatırlatma ve görevi etkileyen koşullar değerlendirilir.</p><label><input type="checkbox" id="demoDefence"> Örnek savunma ve belgeler incelendi.</label><div><button class="btn primary" type="button" data-act="review">Kurula hazırla</button></div>',
   ready:'<label for="demoChoice">Örnek karar önerisi</label> <select id="demoChoice"><option value="">Seçin</option>'+Object.entries(LABELS).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")+'</select><div><button class="btn primary" type="button" data-act="submit">Karara Çıkar</button></div>',
   board:view==="hr"?'<p>Örnek karar gündeme alındı. Oylar Toplantı Merkezi’ndeki ayrı deneme kartında verilir.</p><button class="btn primary" type="button" data-go="meetings">Deneme toplantısını aç</button>':
     '<p><strong>'+LABELS[demo.choice]+'</strong></p><p>'+demo.votes.length+'/2 örnek onay</p><div class="row">'+[1,2].map(n=>'<button class="btn" type="button" data-vote="'+n+'"'+(demo.votes.includes(n)?' disabled':'')+'>Örnek üye '+n+' · '+(demo.votes.includes(n)?'Onayladı':'Onayla')+'</button>').join("")+
     '<button class="btn primary" type="button" data-act="close"'+(demo.votes.length<2?' disabled':'')+'>Kurul kararını kesinleştir</button></div>',
   closed:'<p><strong>'+LABELS[demo.choice]+'</strong> · İki örnek üye aynı kararı onayladı. Gerçek toplantı veya bordro kaydı oluşturulmadı.</p>'
  };
  root.innerHTML='<section class="panel" aria-label="Personel Disiplin İncelemesi denemesi"><div class="titlebar"><h2>'+(view==="hr"?"Personel Disiplin İncelemesi":"Yönetim Kurulu · Örnek karar")+'</h2><strong>Deneme</strong></div>'+
   '<p>Yalnızca örnek veriler. Gerçek personele, toplantılara, bildirimlere veya bordroya işlem yapılmaz.</p>'+
   '<p role="status"><strong>'+STAGES[demo.stage]+'</strong></p>'+sections[demo.stage]+
   '<p role="alert" data-live-error></p><div class="row">'+back+
   (view==="hr"?'<button class="btn" type="button" disabled aria-describedby="demoRateLock">Oran Belirle</button>':'')+'</div>'+
   (view==="hr"?'<p id="demoRateLock" class="muted small">Ücret oranı ve bordro kapalı. Deneme, sayfa yenilenince sıfırlanır.</p>':'')+'</section>';
  function active(){return root.isConnected&&eligible()&&state.user.id===uid&&state.view===view}
  root.querySelectorAll("[data-act],[data-vote]").forEach(btn=>btn.onclick=()=>{
   if(!active())return;
   const name=btn.dataset.act||"vote";
   const previous=demo;
   demo=advanceDemo(demo,name,{choice:root.querySelector("#demoChoice")?.value,checked:root.querySelector("#demoDefence")?.checked,member:Number(btn.dataset.vote)});
   if(previous===demo){root.querySelector("[data-live-error]").textContent=name==="review"?"Örnek savunma incelemesini işaretleyin.":name==="submit"?"Örnek karar önerisi seçin.":"Önce deneme onaylarını tamamlayın.";return;}
   if(name==="submit"){state.view="meetings";render();return;}
   mount(root,view);
  });
  root.querySelectorAll("[data-go]").forEach(btn=>btn.onclick=()=>{
   if(!active()||!["hr","meetings"].includes(btn.dataset.go))return;
   state.view=btn.dataset.go;render();
  });
 }
 return {mount,reset(){account=null;demo=advanceDemo(null,"reset")}};
}
