// Server-only import path. Only anonymous cost counters leave the app here:
// never questions, history, IPs, emails, source documents or provider keys.
import {randomUUID} from 'node:crypto';
import {usageMicros} from './assistant-budget.mjs';
export function openPersistentBudget({url,key,fetcher=fetch}){
  const origin=new URL(url);
  if(origin.protocol!=='https:'||origin.username||origin.password||!key)throw Error('Persistent budget configuration unavailable');
  let cached={day:'',usedMicros:0};
  async function rpc(name,body){
    const headers={'Content-Type':'application/json',apikey:key};
    if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
    const response=await fetcher(new URL('/rest/v1/rpc/'+name,origin),{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(5000),redirect:'error'});
    if(!response.ok)throw Error('Persistent budget unavailable');
    const data=await response.json();
    if(!data||typeof data.day!=='string'||!Number.isSafeInteger(data.usedMicros)||data.usedMicros<0)throw Error('Invalid persistent budget receipt');
    cached={day:data.day,usedMicros:data.usedMicros};return data;
  }
  return {close(){},snapshot(now=Date.now()){return {usedMicros:cached.day===new Date(now).toISOString().slice(0,10)?cached.usedMicros:0};},
    async reserve(micros,cap){
      if(!Number.isSafeInteger(micros)||micros<1||!Number.isSafeInteger(cap)||cap<1)return false;
      const id=randomUUID(),data=await rpc('compass_ai_reserve',{p_id:id,p_micros:micros,p_cap:cap});
      if(data.denied===true)return false;
      if(data.id!==id||data.micros!==micros)throw Error('Invalid persistent budget reservation');
      return {id,day:data.day};
    },
    async settle(ticket,usage){
      const actual=usageMicros(usage);if(actual===null||typeof ticket?.id!=='string')return false;
      return (await rpc('compass_ai_settle',{p_id:ticket.id,p_actual:actual})).settled===true;
    }
  };
}
