import { profile, parseCSV } from './table.mjs';
import { agent, report, actions } from './agent.mjs?v=2';
import { plot } from './chart.mjs';
import { fmt } from './tools.mjs';

const $ = id=>document.getElementById(id);
const el = (tag,text)=>{ const e=document.createElement(tag); e.textContent=text??''; return e; };
const presets = [
  ['Forecast','Forecast revenue for the next three months'],
  ['Group totals','Rank channels by total revenue'],
  ['Outliers','Find unusual revenue spikes'],
  ['Correlation','How are revenue and spend related?'],
  ['Audit','Check data quality and missing values']
];
let csv, table, result, worker, busy=false;
const sample=await (await fetch('sample.csv')).text();
function status(text) { $('state').textContent=text; }
function clearOutput() {
  result=null;
  for (const id of ['finding','chart','events','used','caveat','caption']) $(id).replaceChildren();
  $('save').disabled=$('values').disabled=true;
  $('title').textContent='Results';
  $('badge').textContent='Ready';
}
function setup(raw,name) {
  const parsed=parseCSV(raw);
  table=parsed;
  csv=raw;
  clearOutput();
  $('dataset').textContent=name+' ↗';
  $('meta').textContent=table.rows.length+' rows · '+table.headers.length+' columns';
  $('overrides').replaceChildren();
  const columns=profile(table).columns;
  for(const [key,label,kind] of [['tool','Tool'],['metric','Measure','number'],['second','Second measure','number'],
     ['group','Group','category'],['date','Date','date']]) {
    const wrap=el('label',label), select=el('select');
    select.id=key;
    select.append(new Option('Auto',''));
    if(kind) columns.filter(c=>c.kind===kind).forEach(c=>select.append(new Option(c.name,c.name)));
    else Object.entries(actions).forEach(([v,t])=>select.append(new Option(t,v)));
    wrap.append(select);
    $('overrides').append(wrap);
  }
  status('Data ready. Mention a column name in your goal or choose a tool and columns.');
}
function log(event) {
  const li=el('li',event.tool);
  li.append(el('p',event.detail));
  $('events').append(li);
}
function done(r,preview=false) {
  result=r;
  $('title').textContent=r.title;
  $('finding').textContent=r.finding;
  $('chart').replaceChildren(plot(r));
  $('caption').textContent=r.chart==='dots'?'X · '+r.xUnit+'    /    Y · '+r.unit:
    r.unit+(r.intent==='forecast'?'   /   Green observed · Gold forecast':r.intent==='anomaly'?'   /   Gold marks flagged values':'');
  $('caveat').textContent=r.caveat+(r.chart==='dots'&&r.points.length>1000?' Plot uses evenly sampled points.':'');
  $('used').textContent=r.used+' / '+r.total+' rows';
  $('badge').textContent=preview?'Sample':r.revised?'Replanned':'Complete';
  $('save').disabled=$('values').disabled=false;
  status(preview?'Sample analysis · Run the agent to choose tools from your own goal.':
    (r.revised?'Plan revised · ':'Completed · ')+r.goal);
}
function lock(flag) {
  busy=flag;
  for(const item of document.querySelectorAll('#form input,#form select,#form button:not(#cancel),#open'))
    item.disabled=flag;
  $('go').hidden=flag;
  $('cancel').hidden=!flag;
}
function stop(reason) {
  worker?.terminate(); worker=null;
  lock(false); status(reason);
  $('badge').textContent='Stopped';
}
$('cancel').onclick=()=>stop('Run stopped. Your data is still loaded.');
$('form').onsubmit=e=>{
  e.preventDefault();
  const goal=$('goal').value.trim();
  if(!goal||busy) return;
  const fields=Object.fromEntries(['metric','second','group','date'].map(k=>[k,$(k).value]));
  if(fields.metric && fields.metric===fields.second) return status('Choose two different numeric columns.');
  clearOutput();
  lock(true);
  status('Preparing analysis…');
  $('badge').textContent='Running';
  try {
    worker??=new Worker('./agent.worker.mjs?v=2',{type:'module'});
    worker.onerror=()=>stop('The worker stopped. Please refresh and try again.');
    worker.onmessage=({data})=>{
      if(data.progress) status(data.progress);
      if(data.event) log(data.event);
      if(data.error) stop(data.error);
      if(data.result) { lock(false); done(data.result); }
    };
    worker.postMessage({goal,csv,fields,intent:$('tool').value});
  } catch(err) {stop(err.message);}
};
function dialog(title,load=false){
  $('dialog-title').textContent=title;
  $('body').replaceChildren();
  $('load').hidden=!load;
  $('modal').showModal();
}
$('open').onclick=()=>{ $('load').reset(); $('error').textContent=''; dialog('Import a CSV',true); };
$('close').onclick=()=>$('modal').close();
$('configure').onclick=()=>{ $('overrides').hidden=!$('overrides').hidden; };
$('load').onsubmit=async e=>{
  e.preventDefault();
  const file=$('file').files[0];
  try {
    if(file && file.size>2000000) throw Error('Choose a CSV smaller than 2 MB.');
    const raw=file?await file.text():$('paste').value;
    setup(raw,file?.name||'Pasted CSV');
    $('goal').value='Check data quality and missing values';
    $('modal').close(); $('load').reset();
  } catch(error) { $('error').textContent=error.message; }
};
function tableView(title,headers,rows) {
  dialog(title);
  const t=el('table');
  const h=t.insertRow();
  headers.forEach(name=>h.append(el('th',name)));
  for(const row of rows.slice(0,200)){
    const tr=t.insertRow();
    row.forEach(cell=>tr.append(el('td',cell)));
  }
  if(rows.length>200) $('body').append(el('p','Showing the first 200 of '+rows.length+' records.'));
  $('body').append(t);
}
$('dataset').onclick=()=>tableView('Dataset preview',table.headers,table.rows);
$('values').onclick=()=>tableView(result.title,['Record',result.xUnit||'Type',result.unit,'Modified z'],
  result.points.map(p=>[p.label,p.x??(p.future?'Projected':'Observed'),fmt(p.value),p.z==null?'':fmt(p.z)]));
$('save').onclick=()=>{
  const url=URL.createObjectURL(new Blob([report(result)],{type:'text/markdown'}));
  const a=el('a'); a.href=url; a.download='metric-pilot-'+result.intent+'.md'; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
};
$('guide').onclick=()=>{
  dialog('About Metric Pilot');
  for(const line of [
    'Ask for one analysis at a time. The agent supports group sums, monthly trends, three-month forecasts, outlier scans, Pearson correlation and quality audits.',
    'Auto mode embeds the goal with MiniLM and selects a tool using a trained linear classifier. If the model cannot load, the log indicates keyword routing. A low scoring request triggers an audit.',
    'Name exact columns in your question. Otherwise the agent chooses the first matching data types. Check the log or override Tool & columns. Filters, arbitrary formulas and general chat are unsupported.',
    'The agent can revise its plan when data is unsuitable. Forecasting compares three methods over three held-out months and chooses the lowest mean absolute error. Estimates are exploratory.',
    'Results and CSV contents stay in this tab. The model and runtime download from Hugging Face and jsDelivr. Reports include the question and all result rows.'
  ]) $('body').append(el('p',line));
};
for(const [name,goal] of presets){
  const b=el('button',name); b.type='button';
  b.onclick=()=>{
    $('goal').value=goal;
    for(const select of $('overrides').querySelectorAll('select')) select.value='';
    $('goal').focus();
  };
  $('presets').append(b);
}
async function preview() {
  setup(sample,'Sample sales.csv');
  $('goal').value=presets[0][1];
  done(await agent({csv,goal:$('goal').value,intent:'forecast',onEvent:log}),true);
}
$('restore').onclick=()=>{ $('modal').close(); preview(); };
await preview();
