// Pure reminder scheduling helpers. No provider calls or personal data storage.
export const reminderDefaults=Object.freeze({enabled:false,before:true,after:true,hour:"10:00",channels:[]});
export function istanbulClock(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 return {date:p.year+"-"+p.month+"-"+p.day,time:p.hour+":"+p.minute};
}
function dayNumber(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;
 const ms=Date.parse(value+"T00:00:00Z");
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value?ms/86400000:NaN;
}
export function reminderCandidates({settings,installments,now=new Date()}){
 const clock=istanbulClock(now);
 if(!settings?.enabled||!/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.hour)||clock.time<settings.hour)return [];
 const channels=[...new Set(settings.channels||[])].filter(x=>["email","sms","whatsapp"].includes(x));
 const results=[];
 for(const t of installments||[]){
  if(!t.verified||t.cancelled||t.optOut||!t.organizationId||!t.contractId||!t.installmentId||!t.recipientVerified||!Number.isSafeInteger(t.remainingCents)||t.remainingCents<=0)continue;
  const delta=dayNumber(t.dueDate)-dayNumber(clock.date);
  const kind=delta===1&&settings.before?"before":delta===-1&&settings.after?"after":null;
  if(!kind)continue;
  for(const channel of channels){
   if(!t.availableChannels?.includes(channel))continue;
   results.push({organizationId:t.organizationId,contractId:t.contractId,installmentId:t.installmentId,dueDate:t.dueDate,kind,channel,remainingCents:t.remainingCents,dedupKey:JSON.stringify([t.organizationId,t.contractId,t.installmentId,t.dueDate,kind,channel])});
  }
 }
 return [...new Map(results.map(x=>[x.dedupKey,x])).values()];
}
