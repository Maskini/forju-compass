import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
const sql=readFileSync(new URL('../../supabase/migrations/20261127_compass_budget.sql',import.meta.url),'utf8');
test('real local Postgres: atomic admission, database ceiling, settlement, permissions and restart',async()=>{
 const path=mkdtempSync(join(tmpdir(),'compass-budget-'));let db=new PGlite(path);
 try{
  await db.exec('create role anon; create role authenticated; create role service_role;');
  await db.exec(sql);await db.exec(sql);
  const reserve=async(id=randomUUID(),amount=50000,cap=9999999)=>(await db.query('select public.compass_ai_reserve($1,$2,$3) as r',[id,amount,cap])).rows[0].r;
  const reservations=await Promise.all(Array.from({length:12},()=>reserve()));
  assert.equal(reservations.filter(r=>!r.denied).length,5,'database $0.25 ceiling overrides larger caller cap');
  const accepted=reservations.find(r=>r.id);
  const settle=async()=>(await db.query('select public.compass_ai_settle($1,$2) as r',[accepted.id,100])).rows[0].r;
  assert.equal((await settle()).usedMicros,200100);assert.equal((await settle()).settled,false);
  assert.equal((await reserve(accepted.id,1)).denied,true,'ID cannot be reused');
  await assert.rejects(reserve(randomUUID(),-1));
  await db.exec('set role anon');
  await assert.rejects(reserve());await assert.rejects(db.query('select * from compass_private.ai_days'));
  await db.exec('reset role');
  await db.close();db=new PGlite(path);
  const after=await reserve(randomUUID(),50000);assert.equal(after.denied,true,'restart retains used budget');
  await db.query("update compass_private.ai_days set day=day-1");
  assert.equal((await reserve()).usedMicros,50000,'new UTC day gets a new allowance');
 }finally{await db.close();rmSync(path,{recursive:true,force:true});}
});
