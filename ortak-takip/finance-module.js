export function createFinanceModule({sb,WS,state,esc}){
 const money=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(n);
 const view=()=>'<section class="panel" id="financeRoot"><h2>Muhasebe ve Finans Merkezi</h2><p role="status">Finans verileri yükleniyor…</p></section>';
 async function mount(){
 const root=document.getElementById('financeRoot');if(!root||state.role!=='owner')return;
 try{
 const results=await Promise.all([sb.from('hr_organizations').select('id,name').eq('workspace_id',WS),sb.from('edu_enrollments').select('id,organization_id').eq('workspace_id',WS),sb.from('fin_contracts').select('id,enrollment_id,total_amount'),sb.from('fin_receipts').select('contract_id,amount')]);
 if(!root.isConnected||state.role!=='owner'||state.view!=='finance')return;
 if(results.some(r=>r.error))throw Error('Finans verileri alınamadı.');
 const [orgs,enrollments,contracts,receipts]=results.map(r=>r.data||[]);
 root.innerHTML='<h2>Muhasebe ve Finans Merkezi</h2><p class="muted small">V1 • Salt okunur ön izleme</p><label>Kurum <select id="finOrg"><option value="">Tüm kurumlar</option>'+orgs.map(o=>'<option value="'+esc(o.id)+'">'+esc(o.name)+'</option>').join('')+'</select></label><div id="finSummary" style="margin-top:16px"></div><p class="small muted">Tahsilat oluşturma ve elektronik ödeme henüz etkin değil. Tutarlar mevcut kayıtların ön izlemesidir; kesin muhasebe raporu değildir.</p>';
 const draw=()=>{const org=root.querySelector('#finOrg').value;const ids=new Set(enrollments.filter(e=>!org||e.organization_id===org).map(e=>e.id));const cs=contracts.filter(c=>ids.has(c.enrollment_id));const ci=new Set(cs.map(c=>c.id));const total=cs.reduce((a,c)=>a+Number(c.total_amount),0);const paid=receipts.filter(r=>ci.has(r.contract_id)).reduce((a,r)=>a+Number(r.amount),0);root.querySelector('#finSummary').innerHTML='<div class="gridcards">'+[['Sözleşme tutarı',money(total)],['Kayıtlı tahsilat',money(paid)],['Fark (ön izleme)',money(total-paid)],['Sözleşme sayısı',cs.length]].map(([l,v])=>'<div class="card"><div class="muted">'+l+'</div><div class="num">'+v+'</div></div>').join('')+'</div>';};
 root.querySelector('#finOrg').addEventListener('change',draw);draw();
 }catch(e){if(root.isConnected)root.innerHTML='<h2>Muhasebe Merkezi</h2><p role="alert">Finans verileri yüklenemedi. Lütfen tekrar deneyin.</p>';}
 }
 return {view,mount};
}
