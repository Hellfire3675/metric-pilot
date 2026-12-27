import { parseCSV, profile } from './table.mjs';
import { execute, fmt } from './tools.mjs?v=2';

export const actions = {rank:'Group totals',profile:'Quality audit',trend:'Monthly trend',
  forecast:'Forecast',anomaly:'Outlier scan',correlation:'Correlation'};

export function classify(vector, router) {
  if (vector.length !== 384) throw new Error('Expected a MiniLM vector.');
  const scores = router.labels.map((intent,i) => ({intent,
    score:router.weights[i].reduce((s,w,j)=>s+w*vector[j],router.bias[i])})).sort((a,b)=>b.score-a.score);
  return { ...scores[0], margin:scores[0].score-scores[1].score };
}

export function fallback(text) {
  for (const [pattern,intent] of [
    [/forecast|project |predict|future|next (month|quarter)|upcoming/,'forecast'],
    [/outlier|unusual|anomal|spike|abnormal/,'anomaly'],
    [/correlat|relationship|\bvs\b|linked|association|scatter/,'correlation'],
    [/trend|over time|month|growth|date|evol/,'trend'],
    [/rank|total|compare| by |highest|most|best|top/,'rank']
  ]) if (pattern.test(text.toLowerCase())) return intent;
  return 'profile';
}

function tokens(s) { return s.toLowerCase().replace(/[_-]/g,' ').match(/[\p{L}\p{N}]+/gu)?.join(' ') || ''; }
export function bind(columns, goal, fields = {}) {
  const question = ' ' + tokens(goal) + ' ';
  const position = c => {
    const i = question.indexOf(' '+tokens(c.name)+' ');
    return i < 0 ? Infinity : i;
  };
  const of = type => columns.filter(c=>c.kind===type).sort((a,b)=>position(a)-position(b));
  const nums = of('number'), cats = of('category');
  const pick = (list, key) => list.find(c=>c.name===fields[key]) ?? list[0];
  const metric = pick(nums, 'metric');
  return { metric, second:pick(nums.filter(n=>n!==metric),'second'), date:pick(of('date'),'date'),
    group:pick(cats,'group') };
}

// The planner can only call local, read-only tools. An observation can change
// the next action. The visited set prevents retries and bounds the run.
export async function agent({csv, goal, fields, intent, route, onEvent=()=>{}}) {
  const events = [];
  const log = (tool, detail) => { const event={tool,detail}; events.push(event); onEvent(event); };
  const table = parseCSV(csv);
  const info = profile(table);
  log('Inspect table',table.rows.length+' records · '+info.columns.length+' columns · '+info.missing+' missing cells');
  if (!intent) {
    const choice = await route(goal);
    intent = choice.intent;
    log('Select tool', choice.method+' → '+actions[intent]);
  } else log('Select tool','Manual selection → '+actions[intent]);
  const targets = bind(info.columns,goal,fields);
  const visited = new Set();
  while (visited.size < 4 && actions[intent] && !visited.has(intent)) {
    visited.add(intent);
    const keys = {forecast:['date','metric'],trend:['date','metric'],rank:['group','metric'],
      correlation:['metric','second'],anomaly:['metric'],profile:[]}[intent];
    const inputs = keys.map(k=>targets[k]?.name || 'missing field').join(' + ');
    log(actions[intent], inputs || 'All columns');
    const result = execute(intent,table,info,targets);
    if (result.why) {
      log('Revise plan',result.why+' Trying '+actions[result.next]+'.');
      intent = result.next;
      continue;
    }
    if (result.scores) log('Compare forecasts',result.scores.map(s=>s.name+' MAE '+fmt(s.mae)).join(' · '));
    if (!result.points.length || result.points.some(p=>!Number.isFinite(p.value)) || result.used>table.rows.length) {
      throw new Error('The tool returned an invalid result.');
    }
    log('Verify result',result.used+' of '+table.rows.length+' rows used · '+result.points.length+' finite points');
    return { ...result, goal, intent, events, inputs, total:table.rows.length, revised:visited.size>1 };
  }
  throw new Error('No valid plan for this task.');
}

export function report(result) {
  const clean = x => String(x).replace(/[\r\n]+/g,' ').replace(/[\\\`*_|<>[\]()#!]/g,'\\$&');
  const lines = ['# '+clean(result.title),'','Goal — '+clean(result.goal),'',clean(result.finding),'',clean(result.caveat),
    '','## Run log','',...result.events.map(e=>'- **'+e.tool+'** — '+clean(e.detail)), '',
    '## Results','', '| Record | '+clean(result.xUnit || 'Type')+' | '+clean(result.unit)+' | Modified z |',
    '| --- | --- | ---: | ---: |'];
  for (const p of result.points) {
    lines.push('| '+clean(p.label)+' | '+(p.x ?? (p.future?'Projected':'Observed'))+
      ' | '+p.value+' | '+(p.z ?? '')+' |');
  }
  return lines.join('\n');
}
