/* User-initiated sharing of exactly one saved appointment. No network writes or public links. */
const schools = { aksam:'Akşam Lisesi', ilkokul:'İlkokul', anasinifi:'Anaokulu', ortak:'Ortak' };

const clean = (v,max=160) => String(v??'').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/gu,' ').trim().slice(0,max);
const date = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v??'')) ? String(v).split('-').reverse().join('.') : 'Belirlenmedi';
const time = v => /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(String(v??'')) ? String(v).slice(0,5) : 'Belirlenmedi';
const fullText=v=>clean(v,Infinity);
const detail=v=>fullText(v)||'Belirtilmedi';
const amount=v=>v===null||v===undefined||v===''?'Belirtilmedi':Number.isFinite(Number(v))?Number(v).toLocaleString('tr-TR',{style:'currency',currency:'TRY',maximumFractionDigits:2}):detail(v);
export function appointmentShareLines(row,{name=true,phone=false,internal=false,all=false,statusLabel='',assignedStaffLabel=''}={}){
 if(all)return [
  ['Kayıt ID',detail(row.source_record_id)],
  ['Veli / Öğrenci',detail(row.full_name)],
  ['Telefon',detail(row.phone)],
  ['Kurum',schools[row.school_unit]||'Belirtilmedi'],
  ['Eğitim durumu',detail(row.education_status)],
  ['Yaş',detail(row.age)],
  ['Sınıf',detail(row.grade)],
  ['AÖL kredisi',detail(row.aol_credit)],
  ['Görüşülen tutar',amount(row.quoted_amount)],
  ['İl',detail(row.province)],
  ['İlçe',detail(row.district)],
  ['Görüşen kişi',detail(row.staff_name)],
  ['İlgili personel',detail(assignedStaffLabel)],
  ['Görüşme tarihi',date(row.contact_date)],
  ['İlk görüşme / kaynak',detail(row.first_contact)],
  ['Randevu tarihi',date(row.appointment_date)],
  ['Randevu saati',time(row.appointment_time)],
  ['Randevu şubesi',detail(row.branch)],
  ['Randevu sonucu',detail(statusLabel)],
  ['Sonraki arama / takip tarihi',date(row.followup_date)],
  ['Notlar',detail(row.notes)]
 ];
 const lines=[['Kurum',schools[row.school_unit]||'Belirtilmedi'],['Randevu tarihi',date(row.appointment_date)],['Randevu saati',time(row.appointment_time)]];
 if(name&&clean(row.full_name))lines.unshift(['Veli / Öğrenci',clean(row.full_name,120)]);
 if(clean(row.branch))lines.push(['Şube',clean(row.branch,60)]);
 if(phone&&clean(row.phone))lines.push(['Telefon',clean(row.phone,40)]);
 if(internal){
  if(clean(row.staff_name))lines.push(['Görüşen',clean(row.staff_name,120)]);
  if(clean(statusLabel))lines.push(['Randevu sonucu',clean(statusLabel,80)]);
  if(row.followup_date)lines.push(['Takip tarihi',date(row.followup_date)]);
 }
 return lines;
}
export const appointmentShareText = lines => ['ELİT EĞİTİM KURUMLARI · Randevu bilgisi',...lines.map(([k,v])=>k+': '+v)].join('\n');
export const appointmentWhatsAppUrl = text => 'https://wa.me/?text='+encodeURIComponent(text);
function drawCard(lines){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 if(!ctx)return Promise.resolve(null);
 const width=840,pad=44,maxWidth=width-pad*2;
 canvas.width=width;
 const layout=[];
 const wrap=(value,font)=>{
  ctx.font=font;
  let out=[],line='';
  for(const word of value.split(' ')){
   if(ctx.measureText((line?line+' ':'')+word).width<=maxWidth){line+=(line?' ':'')+word;continue}
   if(line){out.push(line);line=''}
   for(const ch of word){if(ctx.measureText(line+ch).width>maxWidth){out.push(line);line=''}line+=ch}
  }
  if(line)out.push(line);
  return out.length?out:[''];
 };
 for(const [label,value] of lines)layout.push({label,parts:wrap(value,'bold 30px system-ui,sans-serif')});
 const height=190+layout.reduce((n,item)=>n+78+item.parts.length*36,0)+42;
 if(height>12000)return Promise.resolve(null);
 canvas.height=height;
 ctx.fillStyle='#f2f6fa';ctx.fillRect(0,0,width,canvas.height);
 ctx.fillStyle='#173955';ctx.fillRect(0,0,width,146);
 ctx.fillStyle='#f4cf72';ctx.fillRect(pad,37,5,72);
 ctx.font='bold 25px system-ui,sans-serif';ctx.fillText('ELİT EĞİTİM KURUMLARI',pad+20,65);
 ctx.fillStyle='#ffffff';ctx.font='bold 43px system-ui,sans-serif';ctx.fillText('Randevu bilgisi',pad+20,112);
 let y=176;
 for(const item of layout){
  ctx.fillStyle='#ffffff';ctx.fillRect(24,y,width-48,66+item.parts.length*36);
  ctx.fillStyle='#526779';ctx.font='22px system-ui,sans-serif';ctx.fillText(item.label,pad,y+31);
  ctx.fillStyle='#18364c';ctx.font='bold 30px system-ui,sans-serif';
  item.parts.forEach((part,i)=>ctx.fillText(part,pad,y+65+i*36));
  y+=78+item.parts.length*36;
 }
 ctx.fillStyle='#526779';ctx.font='22px system-ui,sans-serif';ctx.fillText('ORTAK TAKİP',pad,canvas.height-24);
 return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
}
export function openAppointmentShare({row,trigger,statusLabel,assignedStaffLabel,isAllowed,toast}){
 if(!isAllowed())return;
 const host=trigger.closest('.appt-form,.appt-icmal-view,.appt-daydetail')||trigger.parentElement;
 if(!host)return;
 const dialog=document.createElement('dialog');dialog.className='appt-share-dialog';
 dialog.setAttribute('aria-labelledby','apptShareTitle');
 dialog.innerHTML='<div class="appt-share-head"><h2 id="apptShareTitle">Randevuyu Paylaş</h2><button type="button" class="btn" data-share-close aria-label="Kapat">✕</button></div>'+
  '<p>Yalnızca bu kaydın aşağıda gösterilen bilgileri paylaşılır. Varsayılan özet güvenli alanları içerir. Tüm detaylar seçildiğinde notlar ve tutar da eklenir. Kimlik ve evrak bağlantıları ile kaydedilmemiş değişiklikler eklenmez.</p>'+
  '<fieldset class="appt-share-options"><legend>Paylaşılacak bilgiler</legend><label class="appt-share-all"><input type="checkbox" data-share-all> <strong>Tüm detayları ekle</strong></label><label><input type="checkbox" data-share-name checked> Veli / öğrenci adı</label><label><input type="checkbox" data-share-phone> Telefon</label><label><input type="checkbox" data-share-internal> Kurum içi sonuç / takip</label></fieldset>'+
  '<pre class="appt-share-preview" aria-live="polite"></pre><p class="appt-share-note">Tüm detaylar ücret, telefon ve kurum içi notları içerir. Bilgileri yalnızca uygun alıcıyla paylaşın. Ortak Takip otomatik mesaj göndermez.</p>'+
  '<div class="appt-share-buttons"><button type="button" class="btn primary" data-share-native>📤 Paylaş</button><button type="button" class="btn" data-share-whatsapp>WhatsApp</button><button type="button" class="btn" data-share-copy>Metni kopyala</button><button type="button" class="btn" data-share-image disabled>Görsel paylaş / indir</button></div>';
 host.append(dialog);
 if(typeof dialog.showModal!=='function'){dialog.remove();toast('Bu tarayıcı paylaşım önizlemesini desteklemiyor. Güncel Chrome veya Safari kullanın.');return;}
 const get=sel=>dialog.querySelector(sel);
 const textNode=get('.appt-share-preview'),imageBtn=get('[data-share-image]');
 let text='',image=null,version=0,previous=null;
 const allBox=get('[data-share-all]'),fieldBoxes=['name','phone','internal'].map(key=>get('[data-share-'+key+']'));
 const check=()=>{if(dialog.isConnected&&isAllowed())return true;dialog.close();toast('Randevu artık paylaşılabilir değil.');return false;};
 const update=()=>{
  const current=++version;
  if(allBox.checked){
   if(!previous)previous=fieldBoxes.map(el=>el.checked);
   fieldBoxes.forEach(el=>{el.checked=true;el.disabled=true;});
  }else if(previous){
   fieldBoxes.forEach((el,i)=>{el.checked=previous[i];el.disabled=false;});previous=null;
  }
  const lines=appointmentShareLines(row,{name:fieldBoxes[0].checked,phone:fieldBoxes[1].checked,internal:fieldBoxes[2].checked,all:allBox.checked,statusLabel,assignedStaffLabel});
  text=appointmentShareText(lines);textNode.textContent=text;image=null;imageBtn.disabled=true;imageBtn.title='Görsel hazırlanıyor';
  Promise.resolve().then(()=>drawCard(lines)).then(blob=>{if(current===version&&dialog.isConnected){if(blob){image=blob;imageBtn.disabled=false;imageBtn.title='';}else{imageBtn.title='Bu içerik görsel için fazla uzun; metin olarak paylaşabilirsiniz.';}}}).catch(()=>{});
 };
 dialog.addEventListener('close',()=>{version++;dialog.remove();if(trigger.isConnected)trigger.focus()});
 get('[data-share-close]').addEventListener('click',()=>dialog.close());
 dialog.querySelectorAll('input').forEach(el=>el.addEventListener('change',update));
 get('[data-share-native]').hidden=typeof navigator.share!=='function';
 get('[data-share-native]').addEventListener('click',async()=>{
  if(!check())return;
  try{await navigator.share({title:'Elit Eğitim Kurumları · Randevu',text});}catch(e){if(e?.name!=='AbortError')toast('Paylaşım açılamadı. WhatsApp veya kopyalama seçeneğini kullanın.')}
 });
 get('[data-share-whatsapp]').addEventListener('click',()=>{
  if(!check())return;
  let url;
  try{url=appointmentWhatsAppUrl(text);}catch{toast('Metin bağlantıya dönüştürülemedi; kopyalama seçeneğini kullanın.');return;}
  if(url.length>8000){toast('Metin WhatsApp bağlantısı için çok uzun. Metni kopyalayıp WhatsApp’a yapıştırabilirsiniz.');return;}
  const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.click();
 });
 get('[data-share-copy]').addEventListener('click',async()=>{
  if(!check())return;
  try{await navigator.clipboard.writeText(text);toast('Randevu bilgileri kopyalandı.')}catch{const range=document.createRange();range.selectNodeContents(textNode);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);toast('Metin seçildi; kopyalayabilirsiniz.')}
 });
 imageBtn.addEventListener('click',async()=>{
  if(!check()||!image)return;
  const file=new File([image],'elit-randevu.png',{type:'image/png'});
  if(typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare({files:[file]})){
   try{await navigator.share({files:[file],title:'Elit Eğitim Kurumları · Randevu'});return;}catch(e){if(e?.name==='AbortError')return;toast('Görsel paylaşımı açılamadı; görsel indirilecek.')}
  }
  if(!check())return;
  const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 update();dialog.showModal();get('[data-share-close]').focus();
}
