export function createFinanceModule({sb,WS,state,esc}){
 const money=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(n);
 const view=()=>'<section class="panel" id="financeRoot"><h2>Muhasebe ve Finans Merkezi</h2><p role="status">Finans verileri yükleniyor…</p></section>';
 async function mount(){
 const root=document.getElementById('financeRoot');if(!root||state.role!=='owner')return;
 try{
 const results=await Promise.all([sb.from('hr_organizations').select('id,name').eq('workspace_id',WS),sb.from('edu_enrollments').select('id,organization_id,edu_students(first_name,last_name)').eq('workspace_id',WS),sb.from('fin_contracts').select('id,enrollment_id,total_amount'),sb.from('fin_receipts').select('contract_id,amount,method,received_at'),sb.from('fin_installments').select('contract_id,due_date,amount').order('due_date')]);
 if(!root.isConnected||state.role!=='owner'||state.view!=='finance')return;
 if(results.some(r=>r.error))throw Error('Finans verileri alınamadı.');
 const [orgs,enrollments,contracts,receipts,installments]=results.map(r=>r.data||[]);
 root.innerHTML='<h2>Muhasebe ve Finans Merkezi</h2><p class="muted small">V1 • Salt okunur ön izleme</p><label>Kurum <select id="finOrg"><option value="">Tüm kurumlar</option>'+orgs.map(o=>'<option value="'+esc(o.id)+'">'+esc(o.name)+'</option>').join('')+'</select></label><div id="finSummary" style="margin-top:16px"></div><p class="small muted">Tahsilat oluşturma ve elektronik ödeme henüz etkin değil. Tutarlar mevcut kayıtların ön izlemesidir; kesin muhasebe raporu değildir.</p>';
 const draw=()=>{const org=root.querySelector('#finOrg').value;const ids=new Set(enrollments.filter(e=>!org||e.organization_id===org).map(e=>e.id));const cs=contracts.filter(c=>ids.has(c.enrollment_id));const ci=new Set(cs.map(c=>c.id));const total=cs.reduce((a,c)=>a+Number(c.total_amount),0);const paid=receipts.filter(r=>ci.has(r.contract_id)).reduce((a,r)=>a+Number(r.amount),0);root.querySelector('#finSummary').innerHTML='<div class="gridcards">'+[['Sözleşme tutarı',money(total)],['Kayıtlı tahsilat',money(paid)],['Fark (ön izleme)',money(total-paid)],['Sözleşme sayısı',cs.length]].map(([l,v])=>'<div class="card"><div class="muted">'+l+'</div><div class="num">'+v+'</div></div>').join('')+'</div>';};
 root.querySelector('#finOrg').addEventListener('change',draw);draw();
 const existing=new Set(contracts.map(c=>c.enrollment_id));
 const form=document.createElement('form');form.className='panel';form.style.marginTop='16px';
 form.innerHTML='<h2>Yeni öğrenci sözleşmesi</h2><div class="fields"><label class="span2">Öğrenci kaydı<select name="student" required><option value="">Seçiniz</option></select></label><label>Eğitim ücreti (₺)<input name="gross" type="number" min="0" step="0.01" required></label><label>İndirim (₺)<input name="discount" type="number" min="0" step="0.01" value="0" required></label><label>Planlanan peşinat (₺)<input name="down" type="number" min="0" step="0.01" value="0" required></label><label>Taksit sayısı<input name="count" type="number" min="1" max="36" value="10" required></label><label>İlk vade<input name="first" type="date" required></label></div><p role="status"></p><button class="btn primary" type="submit">Sözleşme ve ödeme planı oluştur</button>';
 root.append(form);
 const choices=()=>{const org=root.querySelector('#finOrg').value;const select=form.elements.student;select.replaceChildren(new Option('Seçiniz',''));for(const e of enrollments.filter(e=>!existing.has(e.id)&&(!org||e.organization_id===org))){const s=e.edu_students;select.add(new Option((s?[s.first_name,s.last_name].join(' '):e.id)+' — '+(orgs.find(o=>o.id===e.organization_id)?.name||''),e.id));}};
 root.querySelector('#finOrg').addEventListener('change',choices);choices();
 const accounts=document.createElement('section');accounts.className='panel';root.append(accounts);
 const labels={cash:'Nakit',transfer:'Havale / EFT / FAST',pos:'Manuel POS',vinov:'VİNOV'};
 function drawAccounts(){
 accounts.replaceChildren();const h=document.createElement('h2');h.textContent='Öğrenci hesapları ve tahsilat';accounts.append(h);
 const org=root.querySelector('#finOrg').value;
 for(const contract of contracts.filter(c=>enrollments.some(e=>e.id===c.enrollment_id&&(!org||e.organization_id===org)))){
 const e=enrollments.find(e=>e.id===contract.enrollment_id),s=e?.edu_students;
 const rs=receipts.filter(r=>r.contract_id===contract.id),paid=rs.reduce((a,r)=>a+Math.round(Number(r.amount)*100),0),balance=Math.round(Number(contract.total_amount)*100)-paid;
 const d=document.createElement('details');d.className='goal';const title=document.createElement('summary');title.textContent=(s?[s.first_name,s.last_name].join(' '):contract.enrollment_id)+' • Kalan '+money(balance/100);d.append(title);
 const p=document.createElement('p');p.textContent='Sözleşme: '+money(Number(contract.total_amount))+' | Tahsilat: '+money(paid/100);d.append(p);
 for(const t of installments.filter(t=>t.contract_id===contract.id)){const line=document.createElement('div');line.textContent='Vade '+t.due_date+' — '+money(Number(t.amount));d.append(line);}
 for(const r of rs){const line=document.createElement('div');line.textContent='Tahsilat '+new Date(r.received_at).toLocaleDateString('tr-TR')+' — '+(labels[r.method]||r.method)+' — '+money(Number(r.amount));d.append(line);}
 if(balance>0){const f=document.createElement('form');f.className='fields';f.innerHTML='<label>Tahsilat tutarı (₺)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Yöntem<select name="method"><option value="cash">Nakit</option><option value="transfer">Havale / EFT / FAST</option><option value="pos">Manuel POS</option><option value="vinov">VİNOV</option></select></label><button class="btn primary" type="submit">Tahsilatı kaydet</button><p role="status"></p>';f.elements.amount.max=String(balance/100);let key=null,last='';
 f.addEventListener('submit',async ev=>{ev.preventDefault();if(state.role!=='owner'||state.view!=='finance')return;const amount=Number(f.elements.amount.value),method=f.elements.method.value,signature=amount+'|'+method;if(!confirm('Gerçekleşmiş '+money(amount)+' tahsilat kaydedilsin mi?'))return;if(last!==signature||!key){key=crypto.randomUUID();last=signature;}const btn=f.querySelector('button');btn.disabled=true;try{const r=await sb.rpc('fin_record_receipt',{p_contract:contract.id,p_amount:amount,p_method:method,p_key:key});if(r.error)throw r.error;if(root.isConnected&&state.view==='finance')await mount();}catch(err){f.querySelector('[role=status]').textContent='Tahsilat doğrulanamadı. Aynı bilgilerle tekrar deneyebilirsiniz.';}finally{btn.disabled=false;}});d.append(f);}
 accounts.append(d);}
 if(accounts.children.length===1){const p=document.createElement('p');p.textContent='Bu kurumda görüntülenecek sözleşme yok.';accounts.append(p);}
 }
 root.querySelector('#finOrg').addEventListener('change',drawAccounts);drawAccounts();

 form.addEventListener('submit',async ev=>{ev.preventDefault();if(state.role!=='owner'||state.view!=='finance')return;const f=form.elements;const gross=Number(f.gross.value),discount=Number(f.discount.value),down=Number(f.down.value);const status=form.querySelector('[role=status]');if(discount>gross||down>gross-discount){status.textContent='İndirim veya peşinat tutarı geçersiz.';return;}if(!confirm('Sözleşme ve taksit planı kaydedilsin mi? Peşinat tahsil edilmiş sayılmayacaktır.'))return;const btn=form.querySelector('button');btn.disabled=true;try{const result=await sb.rpc('fin_create_contract',{p_enrollment:f.student.value,p_gross:gross,p_discount:discount,p_down:down,p_count:Number(f.count.value),p_first:f.first.value});if(result.error)throw result.error;if(root.isConnected&&state.view==='finance')await mount();}catch(e){status.textContent='Kayıt oluşturulamadı. '+(e.code==='23505'?'Bu kayıt için sözleşme mevcut.':'Bilgileri ve yetkinizi kontrol edin.');}finally{btn.disabled=false;}});

 }catch(e){if(root.isConnected)root.innerHTML='<h2>Muhasebe Merkezi</h2><p role="alert">Finans verileri yüklenemedi. Lütfen tekrar deneyin.</p>';}
 }
 return {view,mount};
}
