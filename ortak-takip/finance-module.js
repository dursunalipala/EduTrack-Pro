export function createFinanceModule({sb,WS,state,esc}){
 const money=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(n);
 const view=()=>'<section class="panel" id="financeRoot"><h2>Muhasebe ve Finans Merkezi</h2><p role="status">Finans verileri yükleniyor…</p></section>';
 async function mount(){
 const root=document.getElementById('financeRoot');if(!root||state.role!=='owner')return;
 try{
 const results=await Promise.all([sb.from('hr_organizations').select('id,name').eq('workspace_id',WS),sb.from('edu_enrollments').select('id,organization_id,edu_students(first_name,last_name)').eq('workspace_id',WS),sb.from('fin_contracts').select('id,enrollment_id,total_amount'),sb.from('fin_receipts').select('contract_id,amount')]);
 if(!root.isConnected||state.role!=='owner'||state.view!=='finance')return;
 if(results.some(r=>r.error))throw Error('Finans verileri alınamadı.');
 const [orgs,enrollments,contracts,receipts]=results.map(r=>r.data||[]);
 root.innerHTML='<h2>Muhasebe ve Finans Merkezi</h2><p class="muted small">V1 • Salt okunur ön izleme</p><label>Kurum <select id="finOrg"><option value="">Tüm kurumlar</option>'+orgs.map(o=>'<option value="'+esc(o.id)+'">'+esc(o.name)+'</option>').join('')+'</select></label><div id="finSummary" style="margin-top:16px"></div><p class="small muted">Tahsilat oluşturma ve elektronik ödeme henüz etkin değil. Tutarlar mevcut kayıtların ön izlemesidir; kesin muhasebe raporu değildir.</p>';
 const draw=()=>{const org=root.querySelector('#finOrg').value;const ids=new Set(enrollments.filter(e=>!org||e.organization_id===org).map(e=>e.id));const cs=contracts.filter(c=>ids.has(c.enrollment_id));const ci=new Set(cs.map(c=>c.id));const total=cs.reduce((a,c)=>a+Number(c.total_amount),0);const paid=receipts.filter(r=>ci.has(r.contract_id)).reduce((a,r)=>a+Number(r.amount),0);root.querySelector('#finSummary').innerHTML='<div class="gridcards">'+[['Sözleşme tutarı',money(total)],['Kayıtlı tahsilat',money(paid)],['Fark (ön izleme)',money(total-paid)],['Sözleşme sayısı',cs.length]].map(([l,v])=>'<div class="card"><div class="muted">'+l+'</div><div class="num">'+v+'</div></div>').join('')+'</div>';};
 root.querySelector('#finOrg').addEventListener('change',draw);draw();
 const existing=new Set(contracts.map(c=>c.enrollment_id));
 const form=document.createElement('form');form.className='panel';form.style.marginTop='16px';
 form.innerHTML='<h2>Yeni öğrenci sözleşmesi</h2><div class="fields"><label class="span2">Öğrenci kaydı<select name="student" required><option value="">Seçiniz</option></select></label><label>Eğitim ücreti (₺)<input name="gross" type="number" min="0" step="0.01" required></label><label>İndirim (₺)<input name="discount" type="number" min="0" step="0.01" value="0" required></label><label>Planlanan peşinat (₺)<input name="down" type="number" min="0" step="0.01" value="0" required></label><label>Taksit sayısı<input name="count" type="number" min="1" max="36" value="10" required></label><label>İlk vade<input name="first" type="date" required></label></div><p role="status"></p><button class="btn primary" type="submit">Sözleşme ve ödeme planı oluştur</button>';
 root.append(form);
 const choices=()=>{const org=root.querySelector('#finOrg').value;const select=form.elements.student;select.replaceChildren(new Option('Seçiniz',''));for(const e of enrollments.filter(e=>!existing.has(e.id)&&(!org||e.organization_id===org))){const s=e.edu_students;select.add(new Option((s?[s.first_name,s.last_name].join(' '):e.id)+' — '+(orgs.find(o=>o.id===e.organization_id)?.name||''),e.id));}};
 root.querySelector('#finOrg').addEventListener('change',choices);choices();
 form.addEventListener('submit',async ev=>{ev.preventDefault();if(state.role!=='owner'||state.view!=='finance')return;const f=form.elements;const gross=Number(f.gross.value),discount=Number(f.discount.value),down=Number(f.down.value);const status=form.querySelector('[role=status]');if(discount>gross||down>gross-discount){status.textContent='İndirim veya peşinat tutarı geçersiz.';return;}if(!confirm('Sözleşme ve taksit planı kaydedilsin mi? Peşinat tahsil edilmiş sayılmayacaktır.'))return;const btn=form.querySelector('button');btn.disabled=true;try{const result=await sb.rpc('fin_create_contract',{p_enrollment:f.student.value,p_gross:gross,p_discount:discount,p_down:down,p_count:Number(f.count.value),p_first:f.first.value});if(result.error)throw result.error;if(root.isConnected&&state.view==='finance')await mount();}catch(e){status.textContent='Kayıt oluşturulamadı. '+(e.code==='23505'?'Bu kayıt için sözleşme mevcut.':'Bilgileri ve yetkinizi kontrol edin.');}finally{btn.disabled=false;}});

 }catch(e){if(root.isConnected)root.innerHTML='<h2>Muhasebe Merkezi</h2><p role="alert">Finans verileri yüklenemedi. Lütfen tekrar deneyin.</p>';}
 }
 return {view,mount};
}
