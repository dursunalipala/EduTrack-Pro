export function createDoorShortcutAction({invoke,allowed,notice,setEnabled,uuid=()=>crypto.randomUUID(),now=()=>Date.now()}){
 let busy=false, ready=false, next=0;
 async function probe(){
  setEnabled(false);
  if(!allowed())return;
  try{
   const {data,error}=await invoke({action:"inspect"});
   if(!allowed())return;
   ready=!error&&data?.enabled===true;
   notice(ready?"Hazır. Kapıyı açmak için düğmeye dokunun.":"Bu hesap için kapı erişimi yok veya şu anda kullanılabilir değil.");
   setEnabled(ready&&now()>=next&&!busy);
  }catch{if(allowed()){ready=false;notice("Bağlantı kurulamadı. Ağı kontrol edin.");}}
 }
 async function press(){
  if(!allowed()||!ready||busy||now()<next)return;
  busy=true;next=now()+60_000;setEnabled(false);
  notice("Açma komutu gönderiliyor…");
  try{
   const {data,error}=await invoke({action:"open",key:uuid()});
   if(!allowed())return;
   notice(!error&&data?.accepted===true?"Açma komutu kabul edildi.":"Komut doğrulanamadı. Yeniden denemeden önce kapıyı kontrol edin.");
  }catch{if(allowed())notice("Komut doğrulanamadı. Yeniden denemeden önce kapıyı kontrol edin.");}
  finally{busy=false;}
 }
 function unlockAfterWait(){if(allowed()&&ready&&!busy&&now()>=next)setEnabled(true);}
 return {probe,press,unlockAfterWait};
}
export function mountDoorShortcut({root,sb,authorized}){
 if(!root||window.top!==window.self||!authorized())return;
 const marker=Symbol();
 root._doorMarker=marker;
 const shown=()=>authorized()&&root.isConnected&&root._doorMarker===marker;
 root.innerHTML='<section class="ds-screen"><div class="ds-card"><div class="ds-brand"><img src="./assets/ek-logo.svg" alt="">Ortak Takip</div><h1>Okul kapısı</h1><button class="ds-open" type="button" disabled aria-describedby="doorShortcutStatus"><svg aria-hidden="true" viewBox="0 0 64 64" fill="none"><path d="M11 55h33M16 55V11h26v44M20 13l15 6v39l-15-4z" stroke="#baffed" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="29" cy="38" r="1.8" fill="#dffff7"/><path d="M40 30h16m-5-5 5 5-5 5" stroke="#83ffd4" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="52" cy="14" r="3" fill="#a7ffcf"/></svg><span>Kapıyı Aç</span></button><p class="ds-status" id="doorShortcutStatus" role="status">Personel yetkisi kontrol ediliyor…</p><div class="ds-links"><a href="./kapi-kurulum.html" target="_blank" rel="noopener">Ana Ekrana Ekle</a><a href="./">Ortak Takip’e dön</a></div></div></section>';
 const open=root.querySelector(".ds-open"),status=root.querySelector(".ds-status");
 const action=createDoorShortcutAction({invoke:body=>sb.functions.invoke("ortak-takip-school-door",{body}),allowed:()=>shown()&&!document.hidden&&navigator.onLine!==false,notice:t=>{status.textContent=t;},setEnabled:x=>{open.disabled=!x;}});
 open.addEventListener("click",ev=>{if(!ev.isTrusted||!shown())return;void action.press().finally(()=>{if(shown())setTimeout(action.unlockAfterWait,60_000);});});
 document.addEventListener("visibilitychange",()=>{if(shown()&&!document.hidden)action.unlockAfterWait();});
 window.addEventListener("offline",()=>{if(shown()){open.disabled=true;status.textContent="İnternet bağlantısı yok."; }});
 window.addEventListener("online",()=>{if(shown())void action.probe();});
 void action.probe();
}
