// Test-only worker. No network or live provider integration.
export async function simulateReminderDispatch({candidate,revalidate,claim,finish,provider}){
 if(provider?.mode!=='fake'||typeof provider.send!=='function')throw Error('Only fake provider allowed');
 if(!candidate?.dedupKey||!['email','sms','whatsapp'].includes(candidate.channel))throw Error('Invalid candidate');
 const ticket=await claim(candidate.dedupKey);
 if(!ticket)return {status:'duplicate'};
 let current;
 try{current=await revalidate(candidate);}catch{await finish(ticket,'failed');return {status:'failed'};}
 if(!current||current.dedupKey!==candidate.dedupKey||current.recipientVerified!==true||current.verified!==true||current.cancelled||current.optOut||!Number.isSafeInteger(current.remainingCents)||current.remainingCents<=0){await finish(ticket,'cancelled');return {status:'cancelled'};}
 try{await provider.send({channel:candidate.channel,remainingCents:current.remainingCents,dedupKey:candidate.dedupKey});}catch{await finish(ticket,'uncertain');return {status:'uncertain'};}
 await finish(ticket,'simulated');
 return {status:'simulated'};
}
