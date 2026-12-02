// Checks only the file container. No server, no workbook execution, no row import.
const INTAKE_LIMIT=1024*1024;
const OLE=[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1];
const INTAKE_LABELS={
 'excel-web-incomplete':'Dosya yalnızca Excel web sayfasının kabuğu. Hücre verileri ek sayfa dosyasında. Excel’de açıp gerçek .xlsx olarak yeniden kaydedin.',
 'xlsx-container':'Excel çalışma kitabı biçimi tanındı. Bu kontrol hücreleri okumadı; veri eşleştirmesi ve aktarım yapılmadı.',
 'ole-container':'Eski Office kapsayıcısı tanındı; bunun geçerli bir çalışma kitabı olduğu doğrulanmadı. Mümkünse .xlsx olarak yükleyin.',
 'html-table':'HTML tablo biçimi tanındı. Satır ve sütun doğrulaması henüz yapılmadı; tercihen .xlsx kullanın.',
 'xml-workbook':'Excel XML biçimi tanındı. Satır ve sütun doğrulaması henüz yapılmadı; tercihen .xlsx kullanın.',
 'unknown':'Dosya biçimi doğrulanamadı. Excel çalışma kitabı (.xlsx) veya bağımsız CSV tercih edin.'
};
const intakeResult=(kind)=>({kind,message:INTAKE_LABELS[kind]});
export function classifyIntake(head,tail=head){
 if(OLE.every((b,i)=>head[i]===b)) return intakeResult('ole-container');
 const decode=(a)=>new TextDecoder('utf-8').decode(a);
 const pre=decode(head);const post=tail===head?pre:decode(tail);
 if(head[0]===0x50&&head[1]===0x4b&&head[2]===0x03&&head[3]===0x04){
  return intakeResult(pre.includes('xl/workbook.xml')||post.includes('xl/workbook.xml')?'xlsx-container':'unknown');
 }
 const text=pre.replace(/^\ufeff/,'');
 if(/urn:schemas-microsoft-com:office:spreadsheet/i.test(text)&&/<(?:\w+:)?Workbook\b/i.test(text)) return intakeResult('xml-workbook');
 if(/<html\b|<!doctype html/i.test(text)){
  const frames=/<frameset\b|name\s*=\s*["']Excel Workbook Frameset["']/i.test(text);
  const sidecar=/(?:href|src)\s*=\s*["']?[^"'<>\s]*(?:\/|%2F)sheet\d+\.htm/i.test(text);
  if(frames||sidecar) return intakeResult('excel-web-incomplete');
  if(/<table\b[^>]*>[\s\S]*?<tr\b[^>]*>[\s\S]*?<(?:td|th)\b/i.test(text))return intakeResult('html-table');
 }
 return intakeResult('unknown');
}
export async function inspectIntakeFile(file){
 if(!file?.size)return intakeResult('unknown');
 const head=new Uint8Array(await file.slice(0,INTAKE_LIMIT).arrayBuffer());
 const tail=file.size>INTAKE_LIMIT?new Uint8Array(await file.slice(-INTAKE_LIMIT).arrayBuffer()):head;
 return classifyIntake(head,tail);
}
