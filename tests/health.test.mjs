import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const code=ts.transpileModule(readFileSync(new URL('../app/api/health/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function health(state,mail,reports=mail){
 const modules={'@/lib/server/feedback-email':{feedbackEmailConfig:()=>{
   if(!reports)throw Error('missing');
   return {key:'never-public',to:'private@example.test'};
 }},'@/lib/server/assistant':{assistantAvailability:()=>({state,providerVerified:state==='available'})},'@/lib/server/project-submission':{projectMailConfig:()=>mail?{key:'never-public',to:'private@example.test'}:null}};
 const exports={};new Function('require','exports',code)(id=>{assert.ok(id in modules);return modules[id]},exports);return exports.GET();
}
test('health separates application liveness from unavailable AI without making a provider request',async()=>{
 for(const state of ['local','not-verified','budget-limit','missing-key','provider-unavailable','available']){
  const response=health(state,true),value=await response.json();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
  assert.deepEqual(value,{status:'alive',assistant:{state,providerVerified:state==='available'},feedbackDelivery:'configured-not-verified',projectDelivery:'configured-not-verified'});
  assert.doesNotMatch(JSON.stringify(value),/never-public|private@example/);
 }
});
test('unusable quota storage disables AI without triggering a host restart that resets counters',async()=>{
 const response=health('budget-unavailable',false);assert.equal(response.status,200);const body=await response.json();assert.equal(body.assistant.state,'budget-unavailable');assert.equal(body.projectDelivery,'unavailable');
});

test('report status is independent from project configuration',async()=>{
 const status=await health('local',false,true).json();
 assert.equal(status.feedbackDelivery,'configured-not-verified');
 assert.equal(status.projectDelivery,'unavailable');
 assert.equal((await health('local',true,false).json()).feedbackDelivery,'unavailable');
});
