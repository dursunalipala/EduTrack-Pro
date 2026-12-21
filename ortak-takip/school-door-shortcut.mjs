export function createDoorShortcutAction({invoke,allowed,notice,setEnabled,uuid=()=>crypto.randomUUID(),now=()=>Date.now()}){
 const repeatWait=3_000, uncertainWait=60_000;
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
  busy=true;let wait=uncertainWait;setEnabled(false);
  notice("Açma komutu gönderiliyor…");
  try{
   const {data,error}=await invoke({action:"open",key:uuid()});
   const accepted=!error&&data?.accepted===true, blocked=error?.context?.status===409;
   if(accepted||blocked)wait=repeatWait;
   if(!allowed())return;
   notice(accepted?"Açma komutu kabul edildi. 3 saniye sonra tekrar basabilirsiniz.":blocked?"Yeni komut için bekleniyor. Biraz sonra tekrar deneyin.":"Komut doğrulanamadı. Yeniden denemeden önce kapıyı kontrol edin.");
  }catch{if(allowed())notice("Komut doğrulanamadı. Yeniden denemeden önce kapıyı kontrol edin.");}
  finally{next=now()+wait;busy=false;}
 }
 function unlockAfterWait(){if(allowed()&&ready&&!busy&&now()>=next)setEnabled(true);}
 return {probe,press,unlockAfterWait,remaining:()=>Math.max(0,next-now())};
}
export function mountDoorShortcut({root,sb,authorized,installPrompt,isInstalled,dashboardHref="./"}){
 if(!root||window.top!==window.self||!authorized())return;
 const marker=Symbol();
 root._doorMarker=marker;
 const shown=()=>authorized()&&root.isConnected&&root._doorMarker===marker;
 root.innerHTML='<section class="ds-screen"><div class="ds-card"><div class="ds-brand"><img src="./assets/ek-logo.svg" alt="">Ortak Takip</div><h1>Okul kapısı</h1><button class="ds-open" type="button" disabled aria-describedby="doorShortcutStatus"><svg aria-hidden="true" viewBox="0 0 64 64" fill="none"><path d="M11 55h33M16 55V11h26v44M20 13l15 6v39l-15-4z" stroke="#baffed" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="29" cy="38" r="1.8" fill="#dffff7"/><path d="M40 30h16m-5-5 5 5-5 5" stroke="#83ffd4" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="52" cy="14" r="3" fill="#a7ffcf"/></svg><span>Kapıyı Aç</span></button><p class="ds-status" id="doorShortcutStatus" role="status">Personel yetkisi kontrol ediliyor…</p><div class="ds-links"><button type="button" data-door-install>Ana Ekrana Ekle</button><a data-door-dashboard href="./">Ortak Takip’e geç</a></div><p class="ds-install-help" hidden></p></div></section>';
 root.querySelector("[data-door-dashboard]").href=dashboardHref;
 const open=root.querySelector(".ds-open"),status=root.querySelector(".ds-status"),add=root.querySelector("[data-door-install]"),tip=root.querySelector(".ds-install-help");
 const action=createDoorShortcutAction({invoke:body=>sb.functions.invoke("ortak-takip-school-door",{body}),allowed:()=>shown()&&!document.hidden&&navigator.onLine!==false,notice:t=>{status.textContent=t;},setEnabled:x=>{open.disabled=!x;}});
 const maybeInstall=()=>{add.hidden=isInstalled();};
 maybeInstall();
 window.addEventListener("appinstalled",()=>{if(shown())maybeInstall();},{once:true});
 add.onclick=async()=>{
  if(!shown())return;
  try{if(await installPrompt())return;}catch{}
  tip.textContent=/iPhone|iPad|iPod/i.test(navigator.userAgent)?"Safari’de Paylaş → Ana Ekrana Ekle.":"Chrome’da ⋮ → Ana ekrana ekle. WhatsApp içinden açtıysanız önce Chrome’da açın.";
  tip.hidden=!tip.hidden;
 };
 open.addEventListener("click",ev=>{if(!ev.isTrusted||!shown())return;void action.press().finally(()=>{if(shown())setTimeout(action.unlockAfterWait,action.remaining());});});
 document.addEventListener("visibilitychange",()=>{if(shown()&&!document.hidden)action.unlockAfterWait();});
 window.addEventListener("offline",()=>{if(shown()){open.disabled=true;status.textContent="İnternet bağlantısı yok."; }});
 window.addEventListener("online",()=>{if(shown())void action.probe();});
 void action.probe();
}
