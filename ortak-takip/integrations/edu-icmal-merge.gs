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
