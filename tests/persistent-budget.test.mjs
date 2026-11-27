import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openPersistentBudget} from '../lib/server/persistent-budget.mjs';
test('persistent ledger sends only anonymous counters and fails closed on network/server failures',async()=>{
 const requests=[];const budget=openPersistentBudget({url:'https://existing.example',key:'sb_secret_synthetic',fetcher:async(url,options)=>{
  const b=JSON.parse(options.body);requests.push({url:String(url),body:b});
  return Response.json({id:b.p_id,micros:b.p_micros,day:'2026-11-27',usedMicros:100});
 }});
 const ticket=await budget.reserve(100,250000);assert.ok(ticket.id);
 assert.deepEqual(Object.keys(requests[0].body).sort(),['p_cap','p_id','p_micros']);
 assert.equal(await budget.settle(ticket,{}),false);assert.equal(requests.length,1,'unknown usage keeps full reservation');
 for(const fetcher of [async()=>{throw Error('offline')},async()=>new Response('',{status:503}),async()=>Response.json({day:'x',usedMicros:-1})]){
  await assert.rejects(openPersistentBudget({url:'https://existing.example',key:'synthetic',fetcher}).reserve(100,250000));
 }
});

test('configured but unavailable durable store never falls back to a paid local allowance',async()=>{
 const {assistantHarness}=await import('./helpers/assistant-harness.mjs');
 const before={...process.env};
 try{
  process.env.COMPASS_LOCAL_ONLY='false';process.env.OPENAI_API_KEY='synthetic-not-a-key';process.env.COMPASS_BUDGET_STORE='supabase';
  const app=assistantHarness([]);const result=await app.answerWithAssistant({message:'Hello',history:[]},'en');
  assert.equal(result.status,'budget-unavailable');assert.equal(result.reply,null);assert.equal(app.calls.responses.length,0);assert.equal(app.calls.reservations.length,0);
 }finally{for(const key of ['COMPASS_LOCAL_ONLY','OPENAI_API_KEY','COMPASS_BUDGET_STORE']){if(before[key]===undefined)delete process.env[key];else process.env[key]=before[key];}}
});
