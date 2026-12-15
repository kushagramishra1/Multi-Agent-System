import test from 'node:test';
import assert from 'node:assert/strict';
import {orchestrate} from '../src/lib/agents.mts';
import {dailyReport} from '../src/lib/report.mts';
import {qualificationCriteria} from '../src/lib/qualification.mts';

const snippet='Example Ltd requests a software development partner for a portal';
const selection={candidates:[{index:0,company:'Example Ltd',signal:'software development partner'}]};
function run(outputs){
 return orchestrate('portal','India','Software development',[],{
 search:async()=>[{title:'Request',url:'https://example.invalid',snippet}],
 model:async()=>outputs.shift(),log:async()=>{}
 });
}
const review={summary:snippet,hypothesis:'Check fit',nextAction:'Check source',contactIndex:0,person:'Fake Person',email:'ghost@example.invalid',project:snippet,budget:'500',ratings:qualificationCriteria.map(({id})=>({criterion:id,rating:3,evidence:snippet}))};
test('Reject unsupported buyers and evidence',async()=>{
 assert.equal(await run([{candidates:[{...selection.candidates[0],company:'False'}]}]),null);
 await assert.rejects(run([selection,{...review,ratings:[{...review.ratings[0],evidence:'invented text'}]}]));
});
test('Qualify a supported buyer and discard unsupported budget and contact',async()=>{
 const result=await run([selection,review,{subject:'Portal',body:'word '.repeat(80)}]);
 assert.equal(result.score,75);
 assert.equal(result.intel.budget,'');
 assert.equal(result.intel.email,'');
 assert.equal(result.subject,'Portal');
});
test('Low signals and model failure leave evidence available without a draft',async()=>{
 for(const ratings of [[],review.ratings]){
 const result=await run([selection,{...review,ratings}]);
 assert.equal(result.body,undefined);
 assert.equal(result.intel.signal,'software development partner');
 }
});
test('Report separates expenses from revenue and respects follow-up dates',()=>{
 const event={lead_id:'one',created_at:'2026-12-14T00:00Z',detail:'test',due:'2026-12-15',kind:'Follow-up'};
 const events=[event,{...event,kind:'Revenue',amount:500},{...event,kind:'Expense',amount:20},{...event,kind:'Completed',created_at:'2026-12-16T00:00Z'}];
 assert.match(dailyReport('2026-12-14',[],events).text,/500.00.*20.00/);
 assert.equal(dailyReport('2026-12-15',[],events).due.length,1);
 assert.equal(dailyReport('2026-12-16',[],events).due.length,0);
});
