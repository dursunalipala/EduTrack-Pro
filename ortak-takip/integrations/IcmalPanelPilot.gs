const ICP_TITLE='İCMAL YAN PANEL TESTİ';
const ICP_IDS=['panel-demo','panel-test'];
function onOpen(){icmalPilotMenu();}
function icmalPilotMenu(){
 SpreadsheetApp.getUi().createMenu('İcmal').addItem('Seçili deneme öğrencisini düzenle','icmalPilotPanelAc').addToUi();
}
function icpScope_(){
 const book=SpreadsheetApp.getActiveSpreadsheet();
 if(!book||book.getId()!==OT_CONFIG.spreadsheetId)throw Error('Yanlış dosya.');
 return book;
}
function icpTab_(){
 const book=icpScope_(), tab=book.getSheetByName(ICP_TITLE), pid=PropertiesService.getScriptProperties().getProperty('ICP_PILOT_GID');
 if(!tab||!pid||String(tab.getSheetId())!==pid||tab.getRange(1,41).getDisplayValue()!=='Pilot ID')throw Error('Deneme sekmesi güvenlik kontrolünden geçmedi.');
 return tab;
}
function icpApi_(id,version,patch){
 if(!ICP_IDS.includes(id))throw Error('Bu panel gerçek öğrenci kayıtlarına yazamaz.');
 const r=UrlFetchApp.fetch(OT_CONFIG.url,{method:'post',contentType:'application/json',headers:{'x-edu-sync-key':otAnahtar()},payload:JSON.stringify({action:'panel_pilot_v1',id,version,patch}),muteHttpExceptions:true});
 if(r.getResponseCode()!==200)throw Error('Deneme servisi HTTP '+r.getResponseCode());
 const out=JSON.parse(r.getContentText());if(!out||typeof out.status!=='string')throw Error('Deneme servisi yanıtı geçersiz.');return out;
}
function icpRead_(sheet,id){
 if(!ICP_IDS.includes(id))throw Error('Bu panel yalnızca deneme kayıtlarını düzenler.');
 const rows=sheet.getRange(2,1,2,41).getDisplayValues();
 const found=rows.flatMap((r,i)=>r[40]===id?[i]:[]);
 if(found.length!==1)throw Error('Deneme satırı bulunamadı veya birden fazla.');
 const i=found[0];return {row:i+2,id,cells:rows[i].slice(0,40)};
}
function icpMirror_(sheet,entry,source){
 const checked=icpRead_(sheet,entry.id);
 if(JSON.stringify(checked.cells)!==JSON.stringify(entry.cells))return false;
 const inputs=EDU_V2_FIELDS.map(k=>SpreadsheetApp.newRichTextValue().setText(String(source.fields[k]??'')).build());
 sheet.getRange(checked.row,1,1,40).setRichTextValues([inputs]);
 SpreadsheetApp.flush();
 return JSON.stringify(icpRead_(sheet,entry.id).cells)===JSON.stringify(EDU_V2_FIELDS.map(k=>String(source.fields[k]??'')));
}
function icpLock_(fn){
 const l=LockService.getDocumentLock();if(!l||!l.tryLock(4000))throw Error('Başka bir pilot işlemi çalışıyor.');
 try{return fn();}finally{l.releaseLock();}
}
function icmalPilotKur(){
 return icpLock_(()=>{
  const book=icpScope_(), old=book.getSheetByName(ICP_TITLE), properties=PropertiesService.getScriptProperties();
  if(old){icpTab_();icmalPilotMenu();return old.getSheetId();}
  if(properties.getProperty('ICP_PILOT_GID'))throw Error('Önceki pilot sekmesi başka konumda; yeniden oluşturulmadı.');
  const remote=ICP_IDS.map(id=>icpApi_(id));
  if(remote.some(x=>x.status!=='ok'))throw Error('Deneme sunucusu erişilemedi.');
  const tab=book.insertSheet(ICP_TITLE);
  tab.getRange(1,1,1,41).setValues([[...EDU_V2_HEADERS.slice(0,40),'Pilot ID']]).setFontWeight('bold');
  tab.getRange(2,41,2,1).setValues(ICP_IDS.map(id=>[id]));tab.setFrozenRows(1);
  properties.setProperty('ICP_PILOT_GID',String(tab.getSheetId()));
  for(let i=0;i<ICP_IDS.length;i++)if(!icpMirror_(tab,icpRead_(tab,ICP_IDS[i]),remote[i]))throw Error('Deneme satırı doğrulanmadı.');
  icmalPilotMenu();console.log('Pilot sekmesi hazır. Canlı sekmelere işlem yapılmadı.');return tab.getSheetId();
 });
}
function icmalPilotPanelAc(){
 const book=icpScope_(), tab=icpTab_(), selected=book.getActiveRange();
 if(book.getActiveSheet().getSheetId()!==tab.getSheetId()||!selected||selected.getNumRows()!==1||selected.getRow()!==2){
  SpreadsheetApp.getUi().alert('İCMAL YAN PANEL TESTİ sekmesine geçip 2. satırdaki DEMO ÖĞRENCİ’yi seçin. Bu pilot gerçek kayıtları düzenlemez.');return;
 }
 SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutput(ICP_HTML).setTitle('İcmal · Deneme paneli'));
}
function icmalPilotYukle(){
 const sheet=icpTab_();const local=icpRead_(sheet,'panel-demo'), remote=icpApi_(local.id);
 if(remote.status!=='ok')throw Error('Deneme kaydı açılamadı.');
 return {version:remote.version,fields:EDU_V2_FIELDS.map((key,i)=>({key,label:EDU_V2_HEADERS[i],sheet:local.cells[i],system:remote.fields[key]??''}))};
}
function icpSave_(id,expected,typed){
 const sheet=icpTab_(), local=icpRead_(sheet,id), remote=icpApi_(id);
 if(remote.status!=='ok')throw Error('Deneme kaydı açılmadı.');
 if(!expected||!typed||typeof typed!=='object'||Array.isArray(typed))return {status:'invalid'};
 const patch={}, conflicts=[];
 for(const [k,value] of Object.entries(typed)){
  const i=EDU_V2_FIELDS.indexOf(k);
  if(i<0||typeof value!=='string'||value.length>2000||!expected[k])return {status:'invalid'};
  const current=String(remote.fields[k]??''), old=expected[k];
  if((local.cells[i]!==old.sheet && local.cells[i]!==value)||(current!==old.system&&current!==value)
     ||(local.cells[i]!==current&&value!==local.cells[i]&&value!==current)){
   conflicts.push({label:EDU_V2_HEADERS[i],sheet:local.cells[i],system:current,entered:value});
  }else if(current!==value)patch[k]=value;
 }
 if(conflicts.length)return {status:'conflict',conflicts};
 // Do not refresh unrelated differences; hold so neither side loses input.
 if(EDU_V2_FIELDS.some((k,i)=>!(k in typed)&&local.cells[i]!==String(remote.fields[k]??'')))return {status:'refresh_needed'};
 const out=Object.keys(patch).length?icpApi_(id,remote.version,patch):remote;
 if(out.status!=='ok')return out;
 return {status:icpMirror_(sheet,local,out)?'ok':'mirror_pending'};
}
function icmalPilotKaydet(expected,typed){return icpLock_(()=>icpSave_('panel-demo',expected,typed));}
function icmalPilotCanliTest(){
 return icpLock_(()=>{
  const id='panel-test',tab=icpTab_(),version=Utilities.getUuid().slice(0,8);
  const expected_=(local,remote)=>Object.fromEntries(EDU_V2_FIELDS.map((k,i)=>[k,{sheet:local.cells[i],system:remote.fields[k]??''}]));
  const first=icpApi_(id);if(first.status!=='ok'||!icpMirror_(tab,icpRead_(tab,id),first))throw Error('Pilot başlangıcı başarısız.');
  const local=icpRead_(tab,id);let a=icpSave_(id,expected_(local,first),{notes:'Sheets '+version,home_address:'Deneme '+version});
  if(a.status!=='ok'||icpApi_(id).fields.notes!=='Sheets '+version)throw Error('Sheet → Supabase başarısız.');
  const sys=icpApi_(id), changed=icpApi_(id,sys.version,{notes:'Sistem '+version});
  if(changed.status!=='ok'||!icpMirror_(tab,icpRead_(tab,id),changed))throw Error('Supabase → Sheet başarısız.');
  const mirror=icpRead_(tab,id);
  if(mirror.cells[34]!=='Sistem '+version)throw Error('Sheet doğrulaması başarısız.');
  const stale=icpApi_(id,sys.version,{notes:'stale'});
  const conflict=icpSave_(id,expected_(local,first),{notes:'Çakışma '+version});
  if(stale.status!=='stale'||conflict.status!=='conflict'||icpApi_(id).fields.notes!=='Sistem '+version)throw Error('Çakışma testi başarısız.');
  console.log(JSON.stringify({sheetToSupabase:'OK',supabaseToSheet:'OK',staleWriteHeld:'OK',conflictHeld:'OK',liveStudentsWritten:0}));
 });
}

const ICP_HTML="<!DOCTYPE html><html lang=\"tr\"><head><base target=\"_top\"><meta charset=\"utf-8\"><style>\nbody{font:14px system-ui;color:#102744;margin:14px}h2{margin:0 0 8px}p{line-height:1.4}label{display:block;margin:8px 0}textarea{box-sizing:border-box;width:100%;border:1px solid #9cabc0;border-radius:5px;padding:6px;font:inherit}button{background:#143d69;color:#fff;padding:8px;border:0;border-radius:5px;font:inherit}button:disabled{opacity:.55}.notice{background:#fff4cf;padding:8px}.conflict{background:#fbe6e6;padding:6px;margin:5px 0;white-space:pre-wrap;overflow-wrap:anywhere}details{margin:8px 0}summary{font-weight:bold}\n</style></head><body>\n<h2>İcmal düzenleme</h2><p class=\"notice\">Deneme ortamı. Yalnızca yapay kaydı düzenler; gerçek öğrenci bilgisi girmeyin.</p>\n<p id=\"status\" role=\"status\" aria-live=\"polite\">Yükleniyor…</p><div id=\"conflicts\"></div>\n<form id=\"form\" hidden><div id=\"fields\"></div><button id=\"save\">Kaydet</button> <button id=\"reload\" type=\"button\">Yenile</button></form>\n<script>\nconst $=s=>document.getElementById(s), fields=new Map();let base={};\nconst write=(t)=>{$('status').textContent=t};\nfunction fail(){write('İşlem doğrulanamadı. Yenileyip tekrar kontrol edin.');$('save').disabled=false;}\nfunction load(message){\n $('save').disabled=true;\n google.script.run.withFailureHandler(fail).withSuccessHandler(result=>{\n  $('fields').replaceChildren();$('conflicts').replaceChildren();fields.clear();base={};\n  const sections=['Öğrenci ve kayıt','Aile ve iletişim','Belgeler ve diğer bilgiler'].map((name,i)=>{\n   const detail=document.createElement('details'),summary=document.createElement('summary');\n   summary.textContent=name;detail.open=i===0;detail.append(summary);$('fields').append(detail);return detail;\n  });\n  for(const item of result.fields){\n   const label=document.createElement('label'),input=document.createElement('textarea');\n   label.textContent=item.label;input.value=item.system;input.rows=item.key==='notes'?3:1;input.maxLength=2000;label.append(input);\n   const i=/mother|father|guardian|phone|email|address/.test(item.key)?1:/file|status|reference|lok|archive|notes|okul|amount/.test(item.key)?2:0;\n   sections[i].append(label);fields.set(item.key,input);base[item.key]={sheet:item.sheet,system:item.system};\n  }\n  if(message)write(message);else write('Hazır. Yalnızca değiştirdiğiniz alanlar kaydedilir.');\n  $('form').hidden=false;$('save').disabled=false;\n }).icmalPilotYukle();\n}\n$('reload').onclick=()=>load();\n$('form').onsubmit=e=>{\n e.preventDefault();if($('save').disabled)return;\n const patch=Object.fromEntries([...fields].filter(([key,el])=>el.value!==base[key].system).map(([key,el])=>[key,el.value]));\n if(!Object.keys(patch).length){write('Değişiklik yok.');return;}\n $('save').disabled=true;for(const node of fields.values())node.readOnly=true;$('conflicts').replaceChildren();write('Kaydediliyor…');\n const unlock=()=>{for(const node of fields.values())node.readOnly=false;$('save').disabled=false};\n google.script.run.withFailureHandler(()=>{unlock();fail()}).withSuccessHandler(r=>{\n  if(r.status==='ok'){load('Google Sheet ve deneme sunucusunda kaydedildi.');return;}\n  unlock();\n  if(r.status==='conflict'){\n   write('Çakışma var, üzerine yazılmadı. Değerleri karşılaştırın.');\n   for(const c of r.conflicts){const node=document.createElement('p');node.className='conflict';node.textContent=c.label+'\\nSheet: '+c.sheet+'\\nSistem: '+c.system+'\\nGirdiğiniz: '+c.entered;$('conflicts').append(node);}\n  }else write(({stale:'Kayıt başka bir işlemde değişti. Yenilemeden tekrar kaydetmeyin.',mirror_pending:'Sunucu kaydetti, Sheet doğrulanmadı. Tekrar yazmadan önce kontrol edin.',refresh_needed:'Başka bir alanda fark var. Üzerine yazılmadı.'})[r.status]||'Kayıt yapılamadı.');\n }).icmalPilotKaydet(base,patch);\n};\nload();\n</script></body></html>\n";
