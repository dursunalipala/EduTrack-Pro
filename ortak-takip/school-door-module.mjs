const OWNER="b947b258-c535-4cb1-94ea-7e8d73fade9d";
export function installSchoolDoorControl({sb,user,toast}){
 const menu=document.getElementById("accountMenu");
 if(!menu)return;
 menu.querySelector("[data-school-door]")?.remove();
 if(user()?.id!==OWNER)return;
 const invoke=body=>sb.functions.invoke("ortak-takip-school-door",{body});
 const button=document.createElement("button");
 button.type="button";button.dataset.schoolDoor="1";button.textContent="Okul Kapısı Aç/Kapat";
 button.addEventListener("click",()=>{
  if(user()?.id!==OWNER||document.getElementById("school-door-dialog"))return;
  const dlg=document.createElement("dialog");dlg.id="school-door-dialog";dlg.setAttribute("aria-label","Okul kapısı");
  dlg.innerHTML='<h2>Okul kapısı</h2><p>Kapıyı uzaktan hareket ettirecek komutu seçin.</p><p role="status"></p><div class="actions"><button type="button" class="btn primary" data-command="open">Aç</button><button type="button" class="btn" data-command="close">Kapat</button><button type="button" class="btn" data-cancel autofocus>Vazgeç</button></div>';
  const status=dlg.querySelector('[role="status"]');
  let busy=false, sent=false;
  dlg.querySelector("[data-cancel]").onclick=()=>dlg.close();
  dlg.addEventListener("cancel",e=>{if(busy)e.preventDefault();});
  dlg.addEventListener("close",()=>dlg.remove(),{once:true});
  dlg.querySelectorAll("[data-command]").forEach(b=>b.onclick=async()=>{
   if(busy||sent||user()?.id!==OWNER)return;
   busy=true;sent=true;dlg.querySelectorAll("button").forEach(x=>x.disabled=true);status.textContent="Komut gönderiliyor…";
   try{
    const {data,error}=await invoke({action:b.dataset.command,key:crypto.randomUUID()});
    if(error||data?.accepted!==true){status.textContent="Komutun sonucu doğrulanamadı. Yeniden denemeden önce kapıyı kontrol edin.";return;}
    dlg.close();toast("Tuya komutu kabul etti. Kapının fiziksel konumu doğrulanmadı.");
   }catch{status.textContent="Komutun sonucu doğrulanamadı. Yeniden denemeden önce kapıyı kontrol edin.";}
   finally{busy=false;dlg.querySelector("[data-cancel]").disabled=false;}
  });
  document.body.append(dlg);dlg.showModal();
 });
 void invoke({action:"inspect"}).then(({data,error})=>{
  if(!error&&data?.enabled===true&&user()?.id===OWNER&&menu.isConnected&&!menu.querySelector("[data-school-door]"))menu.append(button);
 }).catch(()=>{});
}
