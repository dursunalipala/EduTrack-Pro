/* Candidate write primitive for a dedicated, protected projection only.
 * Never call this on the legacy 40-column human-editable tab.
 * A single value carries the permanent record ID, revision and all 40 fields.
 * Caller must verify the projection ID, restrict writers, and serialize inserts.
 */
const EDU_CAS_PREFIX = "ICMAL1|";
function eduCasEnvelope_(raw, keys) {
  if (typeof raw !== "string" || !raw.startsWith(EDU_CAS_PREFIX) || raw.length > 45000)
    throw Error("Geçersiz eşitleme kaydı.");
  const v = JSON.parse(raw.slice(EDU_CAS_PREFIX.length));
  if (!v || typeof v !== "object" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v.id || "") ||
      typeof v.id !== "string" || !Number.isSafeInteger(v.rev) || v.rev < 1 ||
      !v.fields || Array.isArray(v.fields) ||
      Object.keys(v.fields).length !== keys.length ||
      keys.some(k => !Object.prototype.hasOwnProperty.call(v.fields,k) || typeof v.fields[k] !== "string"))
    throw Error("Geçersiz eşitleme kimliği, sürümü veya alanları.");
  return v;
}
function eduCasBuild_(range, snapshots, expected, patch, keys) {
  if (!range || !Number.isSafeInteger(range.sheetId) || range.sheetId < 0 ||
      !Number.isSafeInteger(range.startRowIndex) || range.startRowIndex !== 1 ||
      !Number.isSafeInteger(range.endRowIndex) || range.endRowIndex < 2 || range.endRowIndex > 2001 ||
      !Number.isSafeInteger(range.startColumnIndex) || range.startColumnIndex < 0 ||
      range.endColumnIndex !== range.startColumnIndex + 1 ||
      !Array.isArray(keys) || keys.length !== 40 || new Set(keys).size !== 40 ||
      !Array.isArray(snapshots) || !patch || Array.isArray(patch) || typeof patch !== "object")
    throw Error("Geçersiz eşitleme kapsamı.");
  const permitted = new Set(keys);
  const changes = Object.entries(patch);
  if (changes.length < 1 || changes.some(([k,v]) => !permitted.has(k) || typeof v !== "string"))
    throw Error("Geçersiz eşitleme değişikliği.");
  const old = eduCasEnvelope_(expected, keys);
  const seen = new Set();
  let exact = false;
  for (const raw of snapshots) {
    if (raw === "") continue;
    const r = eduCasEnvelope_(raw, keys);
    if (seen.has(r.id)) throw Error("Mükerrer öğrenci kimliği.");
    seen.add(r.id);
    if (raw === expected) exact = true;
  }
  if (!exact) return {status:"stale"};
  const fields = Object.fromEntries(keys.map(k=>[k,Object.prototype.hasOwnProperty.call(patch,k)?patch[k]:old.fields[k]]));
  if (keys.every(k=>fields[k]===old.fields[k])) return {status:"unchanged"};
  const replacement=EDU_CAS_PREFIX+JSON.stringify({id:old.id,rev:old.rev+1,fields});
  eduCasEnvelope_(replacement, keys);
  return {status:"ready",replacement,request:{findReplace:{range:{
    sheetId:range.sheetId,startRowIndex:range.startRowIndex,endRowIndex:range.endRowIndex,
    startColumnIndex:range.startColumnIndex,endColumnIndex:range.endColumnIndex
  },find:expected,replacement,matchCase:true,matchEntireCell:true,searchByRegex:false,includeFormulas:false}}};
}
function eduCasResult_(response) {
  if (!response || !Array.isArray(response.replies) || response.replies.length !== 1 ||
      !response.replies[0].findReplace || typeof response.replies[0].findReplace !== "object")
    throw Error("Yazma sonucu doğrulanamadı.");
  const r=response.replies[0].findReplace;
  const changes=r.occurrencesChanged??0, values=r.valuesChanged??0;
  if (changes===0 && values===0 && !r.formulasChanged) return "stale";
  if (changes===1 && values===1 && !r.formulasChanged) return "updated";
  throw Error("Yazma sayısı güvenli değil; inceleme gerekiyor.");
}
