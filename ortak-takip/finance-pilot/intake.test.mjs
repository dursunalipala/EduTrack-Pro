import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyIntake,inspectIntakeFile} from './intake.mjs';
const bytes=(x)=>new TextEncoder().encode(x);
test('Excel web kabuğu boş sözleşme tablosu olarak kabul edilmez',()=>{
 const h='<html><head><meta name="Excel Workbook Frameset"><link href="Rapor_dosyalar/sheet001.htm"></head><frameset><table><tr><td>Tab strip</td></tr></table></frameset>';
 assert.equal(classifyIntake(bytes(h)).kind,'excel-web-incomplete');
});
test('bağımsız HTML ve Excel XML ayırt edilir',()=>{
 assert.equal(classifyIntake(bytes('<html><table><tr><th>Sözleşme</th></tr></table></html>')).kind,'html-table');
 assert.equal(classifyIntake(bytes('<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"></Workbook>')).kind,'xml-workbook');
});
test('sadece XLS uzantısı ve ZIP işareti yeterli değildir',()=>{
 assert.equal(classifyIntake(bytes('boş')).kind,'unknown');
 assert.equal(classifyIntake(new Uint8Array([80,75,3,4])).kind,'unknown');
 assert.equal(classifyIntake(new Uint8Array([80,75,3,4]),bytes('xl/workbook.xml')).kind,'xlsx-container');
});
test('File/Blob ön kontrolü okur ama veritabanına işlemez',async()=>{
 const file=new Blob(['<html><frameset><frame src="Rapor_dosyalar/sheet001.htm"></frameset></html>']);
 assert.equal((await inspectIntakeFile(file)).kind,'excel-web-incomplete');
});
