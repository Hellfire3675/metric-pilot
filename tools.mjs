import { month, number } from './table.mjs';

function sum(a) { return a.reduce((s,v) => s+v,0); }
const mean = a => sum(a) / a.length;
const median = a => {
  const sorted = [...a].sort((x,y)=>x-y);
  const mid = Math.floor(sorted.length/2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
};
export const fmt = n => n.toLocaleString('en-US',{maximumFractionDigits:2});
const fail = (why, next='profile') => ({ why, next });

function fit(x,y) {
  const mx = mean(x), my = mean(y);
  const variance = a => sum(a.map(v => (v-meanCached.get(a))**2));
  const meanCached = new Map([[x,mx],[y,my]]);
  const cross = sum(x.map((v,i) => (v-mx)*(y[i]-my)));
  const xx = variance(x), yy = variance(y);
  const slope = xx ? cross/xx : 0;
  return { predict:t => my + slope*(t-mx), r:xx && yy ? cross/Math.sqrt(xx*yy) : null };
}
const nextMonth = key => {
  const date = new Date(key+'-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+1);
  return date.toISOString().slice(0,7);
};

export function execute(intent, table, info, targets) {
  const { rows } = table;
  const { metric:m, second:y, group:g, date:d } = targets;
  if (intent === 'profile') return {
    title:'Column completeness', chart:'bars', unit:'Filled rows', used:rows.length,
    points:info.columns.map(c=>({label:c.name, value:rows.length-c.missing})),
    finding:info.missing + ' empty cells and ' + info.duplicates + ' repeated rows across ' + rows.length + ' records.',
    caveat:'Identical rows are counted after the first occurrence and retained in every analysis.'
  };
  if (!m) return fail('No usable numeric column.');
  const values = rows.map((row,i)=>({row, i, v:number(row[m.i])})).filter(r=>r.v !== null);
  if (intent === 'rank') {
    if (!g) return fail('No grouping column available.');
    const totals = new Map();
    let used = 0;
    for (const {row,v} of values) {
      const key = row[g.i];
      if (!key) continue;
      totals.set(key, (totals.get(key) ?? 0) + v);
      used++;
    }
    if (!used) return fail('No pairs of category and number.');
    const points = [...totals].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value);
    return { title:m.name + ' by ' + g.name, chart:'bars', unit:'Total ' + m.name, used, points,
      finding:points[0].label + ' leads with ' + fmt(points[0].value) + ' across ' + totals.size + ' groups.',
      caveat:'Sums nonblank categories. The chart shows the first ten groups.' };
  }
  if (intent === 'correlation') {
    if (!y) return fail('Need two numeric columns for correlation.');
    const points = values.map(({row,i,v})=>({label:'Record '+(i+1),x:v,value:number(row[y.i])}))
      .filter(p=>p.value!==null);
    if (points.length < 3) return fail('Fewer than three complete pairs.');
    const {r} = fit(points.map(p=>p.x), points.map(p=>p.value));
    if (r === null) return fail('At least one measure is constant.');
    return { title:m.name + ' vs ' + y.name, chart:'dots', unit:y.name, xUnit:m.name,
      used:points.length, points, finding:'Pearson r = ' + r.toFixed(3) + ' across ' + points.length + ' paired observations.',
      caveat:'Linear association alone cannot establish causation.' };
  }
  if (intent === 'anomaly') {
    if (values.length < 5) return fail('Need at least five numeric observations.');
    const data = values.map(r=>r.v);
    const center = median(data), mad = median(data.map(x=>Math.abs(x-center)));
    if (!mad) return fail('Median absolute deviation is zero. Robust scores are undefined.');
    const points = values.map(({i,v})=>({label:'Record '+(i+1),value:v,z:0.67449*(v-center)/mad}));
    const outliers = points.filter(p=>Math.abs(p.z)>3.5);
    return { title:'Unusual ' + m.name, chart:'series', unit:m.name, used:values.length, points,
      finding:outliers.length + ' flagged records. The median is ' + fmt(center) + '.',
      caveat:'Absolute modified z-score above 3.5. This screen ignores seasonality and group differences.' };
  }
  if (!d) return fail('Monthly analysis needs an ISO date column.',g?'rank':'profile');
  const totals = new Map();
  let used = 0;
  for (const {row,v} of values) {
    const key = month(row[d.i]);
    if (!key) continue;
    totals.set(key, (totals.get(key) ?? 0) + v);
    used++;
  }
  const points = [...totals].sort(([a],[b])=>a.localeCompare(b)).map(([label,value])=>({label,value}));
  const n = points.length;
  if (n < 2) return fail('Fewer than two distinct months.',g?'rank':'profile');
  const gaps = points.some((p,i)=>i>0 && p.label!==nextMonth(points[i-1].label));
  const last = points.at(-1);
  if (intent === 'trend') return {
    title:'Monthly ' + m.name, unit:'Total ' + m.name, chart:'series', used, points,
    finding:fmt(points[0].value) + ' in ' + points[0].label + ' → ' + fmt(last.value) + ' in ' + last.label +
      '. Change of ' + fmt(last.value-points[0].value) + '.',
    caveat:'Monthly sums in chronological order.' + (gaps?' Some months are missing. Only observed months are plotted.':'')
  };
  if (intent !== 'forecast') return fail('Unsupported tool.');
  if (n < 8 || gaps) return fail('Forecast requires at least eight consecutive monthly totals.', 'trend');
  const series = points.map(p=>p.value);
  const xs = series.map((_,i)=>i);
  // Rolling one-step evaluation on the final three months, never fitting future rows.
  const candidates = {
    'Linear trend': a => fit(xs.slice(0,a.length),a).predict(a.length),
    'Last value': a => a.at(-1),
    'Three-month mean': a => mean(a.slice(-3))
  };
  const losses = Object.entries(candidates).map(([name,predict])=>({name, predict,
    mae:mean([n-3,n-2,n-1].map(i=>Math.abs(series[i]-predict(series.slice(0,i)))))}))
    .sort((a,b)=>a.mae-b.mae);
  const winner = losses[0];
  for (let i=0;i<3;i++) {
    const value = winner.predict(series);
    series.push(value);
    points.push({label:nextMonth(points.at(-1).label),value,future:true});
  }
  return { title:'Three-month forecast · ' + m.name, chart:'series', unit:'Total ' + m.name, used, points,
    finding:winner.name + ' had the lowest validation error. Next month’s estimate is ' + fmt(points[n].value) + '.',
    caveat:'Three rolling one-step checks, then a recursive projection. Estimates can miss seasonal changes.',
    scores:losses.map(({name,mae})=>({name,mae})) };
}
