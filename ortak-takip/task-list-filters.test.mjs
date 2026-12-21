import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const app=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const appt=readFileSync(new URL('./appointments-module.js',import.meta.url),'utf8');
const between=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
const tasks=[
 {id:1,title:'Açık',status:'beklemede',priority:'kritik',due_date:'2020-01-01'},
 {id:2,title:'Tamamlanan',status:'tamamlandi',priority:'kritik',due_date:'2020-01-01'},
 {id:3,title:'İptal',status:'iptal',priority:'kritik',due_date:'2020-01-01'},
 {id:4,title:'Kontrolde',status:'kontrol_bekliyor'},
 {id:5,title:'Başka personelin görevi',status:'tamamlandi'}
];
const state={tasks,quickFilter:'open',status:'all',stream:'all',search:'',simpleTaskStatus:'open',simpleTaskSearch:'',taskScope:'mine'};
const ctx=vm.createContext({state,iso:d=>d.toISOString().slice(0,10),isStaff:()=>true,isMine:t=>t.id!==5,awaitingMyApproval:t=>t.status==='kontrol_bekliyor'});
vm.runInContext(between(app,'const openTask=t=>','const simpleTaskCard=t=>')+between(app,'function matchesTaskQuickFilter','function openDashboardTaskFilter'),ctx);
const ids=fn=>Array.from(vm.runInContext(fn+'()',ctx),t=>t.id).sort();
test('Advanced task list separates open work from explicit completed/all statuses',()=>{
 Object.assign(state,{quickFilter:'open',status:'all'});assert.deepEqual(ids('filteredTaskRows'),[1,4]);
 Object.assign(state,{quickFilter:'all',status:'tamamlandi'});assert.deepEqual(ids('filteredTaskRows'),[2,5]);
 Object.assign(state,{quickFilter:'completed',status:'all'});assert.deepEqual(ids('filteredTaskRows'),[2,5]);
 Object.assign(state,{quickFilter:'all',status:'all'});assert.deepEqual(ids('filteredTaskRows'),[1,2,3,4,5]);
 state.quickFilter='overdue';assert.deepEqual(ids('filteredTaskRows'),[1]);
 state.quickFilter='critical';assert.deepEqual(ids('filteredTaskRows'),[1]);
});
test('Staff all/completed filters include completed work without growing scope',()=>{
 state.simpleTaskStatus='open';assert.deepEqual(ids('simpleTaskRows'),[1,4]);
 state.simpleTaskStatus='done';assert.deepEqual(ids('simpleTaskRows'),[2]);
 state.simpleTaskStatus='all';assert.deepEqual(ids('simpleTaskRows'),[1,2,3,4]);
 state.simpleTaskStatus='late';assert.deepEqual(ids('simpleTaskRows'),[1]);
});
test('Active appointment queue excludes stale links for any final result but keeps pre-registration',()=>{
 const outcomes=['kayit','baska_okula_kayit','olumsuz','orgun','yas_hatasi','on_kayit','beklemede','ilk_randevu','erteleme'];
 const rows=outcomes.map((outcome,id)=>({outcome,id,deleted_at:id===8?'archived':null}));
 const taskLinks=rows.map((r,i)=>({appointment_id:r.id,task:{id:r.id,status:i===6?'tamamlandi':'devam_ediyor',deleted_at:i===7?'deleted':null}}));
 const c=vm.createContext({S:()=>({rows,taskLinks})});
 vm.runInContext(between(appt,' const closedOutcomes',' const today=')+between(appt,' function taskFor',' function taskButton'),c);
 assert.deepEqual(outcomes.map((_,i)=>vm.runInContext('taskFor('+i+')?.id ?? null',c)),[null,null,null,null,null,5,null,null,null]);
});
