import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {agent, report, classify, fallback} from './agent.mjs';
import {profile, parseCSV, month, number} from './table.mjs';
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
const sample=read('sample.csv');
const run=(intent,csv=sample,goal='revenue and spend',fields)=>agent({intent,csv,goal,fields});

test('quoted commas, newlines, escaped quotes and CRLF are preserved',()=>{
  const csv='\uFEFFName,Value\r\n"A, ""B""\nC","$1,234.50"\r\n';
  const {rows}=parseCSV(csv);
  assert.deepEqual(rows,[['A, "B"\nC','$1,234.50']]);
  assert.equal(number(rows[0][1]),1234.5);
  assert.equal(number(''),null);
  assert.equal(month('2025-02-29'),null);
});
test('reject ambiguous headers and truncated records',()=>{
  for(const s of ['x,X\n1,2','x,y\n1','x,y\n"x,y','x,\na,1','one header']) assert.throws(()=>parseCSV(s));
});
test('count duplicates without silently deleting rows',()=>{
  const info=profile(parseCSV('x,y\n1,2\n1,2\n,3'));
  assert.deepEqual([info.missing,info.duplicates],[1,1]);
});
test('the trained router reproduces the 18 held-out labels',()=>{
  const router=JSON.parse(read('router.json')), rows=JSON.parse(read('evaluation.json'));
  assert.equal(rows.length,18);
  for(const row of rows) assert.equal(classify(row.vector,router).intent,row.target,row.text);
});
test('a model-selected tool is actually executed and logged',async()=>{
  const out=await agent({csv:sample,goal:'rank by orders',route:async goal=>({intent:fallback(goal),method:'test'})});
  assert.equal(out.intent,'rank');
  assert.equal(out.unit,'Total Orders');
  assert.equal(out.events.at(-1).tool,'Verify result');
});
test('rank totals skip blanks and support negative values',async()=>{
  const x=await run('rank','Group,Revenue\nB,-1\nA,-2\nA,4\nB,\n,12');
  assert.deepEqual(x.points,[{label:'A',value:2},{label:'B',value:-1}]);
  assert.equal(x.used,3);
});
test('monotonic data extrapolates correctly across a year boundary',async()=>{
  const csv='Date,Value\n'+Array.from({length:12},(_,i)=>'2025-'+String(i+1).padStart(2,'0')+','+(2*i+1)).join('\n');
  const r=await run('forecast',csv);
  assert.deepEqual(r.points.slice(-3).map(p=>p.value),[25,27,29]);
  assert.equal(r.points.at(-1).label,'2026-03');
  assert.equal(r.scores[0].mae,0);
});
test('a sparse monthly series replans to a descriptive trend',async()=>{
  const r=await run('forecast','Month,N\n2024-01,3\n2024-05,4');
  assert.equal(r.intent,'trend');
  assert.ok(r.revised);
  assert.match(report(r),/Revise plan/);
});
test('without dates or numeric measures the agent can still audit the file',async()=>{
  const r=await run('forecast','Name,Team\nAlex,Design\nJules,Dev');
  assert.equal(r.intent,'profile');
  assert.ok(r.revised);
});
test('correlation respects column selection and rejects a constant series',async()=>{
  const r=await run('correlation','A,B,C\n1,2,9\n2,4,6\n3,6,3','A and B',{second:'C'});
  assert.match(r.finding,/-1.000/);
  assert.equal((await run('correlation','A,B\n1,2\n1,3\n1,4')).intent,'profile');
});
test('the planted anomaly is flagged and robust scores reach the export',async()=>{
  const out=await run('anomaly');
  assert.equal(out.points.filter(p=>Math.abs(p.z)>3.5).length,1);
  assert.match(report(out),/Modified z/);
});
test('Markdown export escapes raw markup and tables',async()=>{
  const r=await run('rank','group,n\n<script>,9\nx|y,1');
  assert.ok(!report(r).includes('<script>'));
  assert.ok(report(r).includes('x\\|y'));
});
