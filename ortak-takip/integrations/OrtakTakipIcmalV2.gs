/** V2 three-way merge. No I/O; used by the Apps Script adapter and isolated tests. */
const EDU_V2_FIELDS = ["grade","section","identity_no","student_number","full_name","father_name","mother_name","birth_date","phone","guardian_phone","email","occupation","hometown","reference1","reference2","gender","registration_date","source_contract_amount","registration_type","credit","transcript_status","transcript_file","diploma_status","diploma_file","transfer_status","photo_status","photo_file","identity_status","identity_file","contract_status","contract_file","archive_location","e_okul","home_address","notes","mother_phone","father_phone","mother_occupation","father_occupation","source_stationery_amount"];
const EDU_V2_HEADERS = ["Snf","Şube","TC Kimlik No","Öğrenci No","Adı Soyadı","Baba Adı","Anne Adı","Doğum Tarihi","Telefon","Veli Telefon","Mail Adresi","Öğrenci/Veli Mesleği","Memleketi","Referans1","REFERANS2","CİNSİYET","KAYIT TARİHİ","SÖZ. TUTARI","KAYIT TÜRÜ","KREDİ","TASDİKNAME_VAR_MI?","TASDİKNAME _DOSYASI","DİPLOMA_VAR_MI?","DİPLOMA_DOSYASI","NAKİL","FOTOĞRAF_VAR_MI?","FOTOĞRAF_DOSYASI","KİMLİK_VAR_MI?","KİMLİK_DOSYASI","SÖZLEŞME_VAR_MI?","SÖZLEŞME_DOSYASI","DOSYA KONUMU","E-OKUL","ADRES","NOT","Anne Telefonu","Baba Telefonu","Anne Mesleği","Baba Mesleği","Kırtasiye Tutarı","Kurum","Eğitim Yılı","Sistem Kayıt ID","Son Güncelleme"];
function eduV2Value(k, x) {
  const raw = String(x ?? "").replace(/\r\n/g,"\n").trim().normalize("NFC");
  if (!raw) return "";
  if (k === "birth_date" || k === "registration_date") {
    const m = raw.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
    if (m) return m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0");
  }
  if (/phone$/.test(k) && /^[+\d\s().-]+$/.test(raw)) {
    const digits=raw.replace(/\D/g,"").replace(/^(?:0090|90|0)(?=\d{10}$)/,"");
    if(digits.length===10) return digits;
  }
  return raw;
}
function eduV2Plan(sheet, system, base, fingerprint, blocked = new Set()) {
  const inbound={}, outbound={}, checkpoints={}, conflicts={};
  for (const k of EDU_V2_FIELDS) {
    const a=eduV2Value(k,sheet[k]), b=eduV2Value(k,system[k]);
    const ah=fingerprint(a), bh=fingerprint(b);
    const key=base[k];
    if (a===b) {if(ah!==key)checkpoints[k]=ah;continue;}
    if (blocked.has(k)) {conflicts[k]="protected_cell";continue;}
    if (!key) {conflicts[k]="no_baseline";continue;}
    if (ah===key) outbound[k]=b;
    else if (bh===key) inbound[k]=a;
    else conflicts[k]="both_changed";
  }
  // Class and section are one relation. Never split a move across sources.
  const pair=["grade","section"];
  if (pair.some(k=>conflicts[k]) ||
      (pair.some(k=>k in outbound) && pair.some(k=>k in inbound))) {
    for (const k of pair) {
      if (k in inbound || k in outbound) conflicts[k]="class_pair";
      delete inbound[k]; delete outbound[k]; delete checkpoints[k];
    }
  }
  return {inbound,outbound,checkpoints,conflicts};
}
/** Add beside the existing OrtakTakipSnc script, never replace the note integration. */
function eduIcmalKontrolV2() { return eduV2Run_(false); }
function eduIcmalZamanlayiciV2() {
  const mode=PropertiesService.getScriptProperties().getProperty("EDU_ICMAL_V2_MODE");
  return eduV2Run_(mode==="live");
}
function eduIcmalZamanlayiciKurV2() {
  const counts=eduIcmalKontrolV2();
  const triggers=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="eduIcmalZamanlayiciV2");
  if(triggers.length>1) throw Error("Mükerrer V2 zamanlayıcı; değişiklik yapılmadı.");
  if(!triggers.length) ScriptApp.newTrigger("eduIcmalZamanlayiciV2").timeBased().everyMinutes(5).create();
  console.log("Zamanlayıcı hazır. Yazma modu varsayılan olarak kapalı.");
  return counts;
}
function eduV2Request_(action,items) {
  const response=UrlFetchApp.fetch(OT_CONFIG.url,{method:"post",contentType:"application/json",
    headers:{"x-edu-sync-key":otAnahtar()},payload:JSON.stringify({action,items}),muteHttpExceptions:true});
  if(response.getResponseCode()!==200) throw Error("Eşitleme servisi HTTP "+response.getResponseCode());
  const body=JSON.parse(response.getContentText());
  if(!Array.isArray(body.records))throw Error("Eşitleme servisi yanıtı geçersiz.");
  return body.records;
}
function eduV2Header_(sheet) {
  const headers=sheet.getRange(1,1,1,44).getDisplayValues()[0].map(x=>x.trim().replace(/\s+/g," "));
  if(JSON.stringify(headers)!==JSON.stringify(EDU_V2_HEADERS))throw Error("İcmal başlıkları değişmiş, yazma durduruldu.");
}
// Scope is the set of unique record IDs, not the original student count.
function eduV2AssertRoster_(items, server, previous) {
  const roster = new Set(server.map(r => r.id));
  const pinned = Object.keys(previous)
    .filter(k => /^EDU_V2_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(k))
    .map(k => k.slice(7));
  if (items.size < 299 || items.size > 400 || server.length !== items.size ||
      roster.size !== items.size || pinned.some(id => !roster.has(id)) ||
      server.some(r => !items.has(r.id) || EDU_V2_FIELDS.some(k => typeof r.values?.[k] !== "string")))
    throw Error("İki taraftaki kayıt kümesi farklı; yazma durduruldu.");
}
function eduV2Run_(write) {
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000)) throw Error("Başka bir eşitleme çalışıyor.");
  try{
    const sheet=otSayfa();eduV2Header_(sheet);
    const props=PropertiesService.getScriptProperties(), previous=props.getProperties();
    const startRow=2,rowCount=sheet.getLastRow()-1;
    if(rowCount<299||rowCount>2000)throw Error("İcmal satır sayısı beklenen kapsamda değil.");
    const area=sheet.getRange(startRow,1,rowCount,44), values=area.getDisplayValues(), formulas=area.getFormulas();
    const rich=area.getRichTextValues();
    const items=new Map();
    for(let j=0;j<values.length;j++){
      const id=values[j][42].trim();
      if(!id)continue;
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)||items.has(id)||formulas[j][42])throw Error("Geçersiz veya mükerrer kayıt bağlantısı.");
      const blocked=new Set();
      const fields=Object.fromEntries(EDU_V2_FIELDS.map((k,i)=>{
        if(formulas[j][i]||rich[j][i]?.getRuns().some(run=>run.getLinkUrl()))blocked.add(k);
        return [k,values[j][i]];
      }));
      items.set(id,{fields,blocked,row:startRow+j});
    }
    const server=eduV2Request_("snapshot_v2");
    eduV2AssertRoster_(items,server,previous);
    const key=previous.EDU_V2_BASE_SALT||Utilities.getUuid()+Utilities.getUuid();
    const cache=new Map();
    const fingerprint=v=>{
      if(!cache.has(v))cache.set(v,Utilities.base64EncodeWebSafe(
       Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,key+"\0"+v,Utilities.Charset.UTF_8).slice(0,16)).replace(/=+$/,""));
      return cache.get(v);
    };
    const counts={linked:items.size,fields:items.size*40,inbound:0,outbound:0,conflicts:0,held:0,updated:0};
    const stored={EDU_V2_BASE_SALT:key}, pending=[];
    for(const r of server){
      const old=previous["EDU_V2_"+r.id];
      const decoded=old?JSON.parse(old):[];
      if(!Array.isArray(decoded))throw Error("İcmal V2 kontrol kaydı geçersiz.");
      const base=Object.fromEntries(EDU_V2_FIELDS.map((k,i)=>[k,decoded[i]||undefined]));
      const local=items.get(r.id);
      const plan=eduV2Plan(local.fields,r.values,base,fingerprint,local.blocked);
      counts.inbound+=Object.keys(plan.inbound).length;counts.outbound+=Object.keys(plan.outbound).length;
      counts.conflicts+=Object.keys(plan.conflicts).length;
      if(Object.keys(plan.checkpoints).length)stored["EDU_V2_"+r.id]=JSON.stringify(EDU_V2_FIELDS.map(k=>plan.checkpoints[k]||base[k]||null));
      if(write&&Object.keys(plan.inbound).length)pending.push({id:r.id,expected:r.values,patch:plan.inbound,local});
      // Sheets does not expose a compare-and-set on both student ID and a target cell.
      // Never enable unrestricted direct outbound writes on a shared editable tab.
      counts.held+=Object.keys(plan.outbound).length;
    }
    if(write&&pending.length){
      eduV2Header_(sheet);
      const latest=sheet.getRange(startRow,1,rowCount,44).getDisplayValues();
      const formulasNow=sheet.getRange(startRow,1,rowCount,44).getFormulas();
      const unchanged=(item)=>{
        const i=item.local.row-startRow,row=latest[i];
        return row?.[42]===item.id&&EDU_V2_FIELDS.every((k,col)=>!(k in item.patch)||
          (!formulasNow[i][col]&&row[col]===item.local.fields[k]));
      };
      for(const item of pending.filter(x=>!unchanged(x)))counts.held+=Object.keys(item.patch).length;
      const payloads=pending.filter(unchanged);
      for(let i=0;i<payloads.length;i+=15){
        const group=payloads.slice(i,i+15).map(({id,expected,patch})=>({id,expected,patch}));
        const response=eduV2Request_("write_v2",group);
        if(response.length!==group.length)throw Error("Canlı yazma sonucu eksik.");
        counts.updated+=response.filter(x=>x.status==="updated").length;
        counts.held+=response.filter(x=>x.status!=="updated").length;
      }
    }
    props.setProperties(stored,false);
    console.log(JSON.stringify({...counts,mode:write?"inbound":"preview"}));
    return counts;
  } finally {lock.releaseLock();}
}
