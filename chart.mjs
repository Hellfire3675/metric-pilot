import {fmt} from './tools.mjs';

function svg(tag,attrs={},value) {
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
  if(value!==undefined) el.textContent=value;
  return el;
}
const compact = n => Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(n);

export function plot(result) {
  const bars=result.chart==='bars', dots=result.chart==='dots';
  const data=bars?result.points.slice(0,10):result.points;
  const root=svg('svg',{viewBox:'0 0 640 235',role:'img','aria-label':result.title});
  const values=data.map(d=>d.value), xs=data.map((d,i)=>d.x??i);
  const lo=Math.min(...values,0), hi=Math.max(...values,0);
  const left=Math.min(...xs), right=Math.max(...xs);
  const x=i=>62+(bars?(i+0.5)/data.length:(xs[i]-left)/(right-left||1))*554;
  const y=n=>198-175*(n-lo)/(hi-lo||1);
  for(let i=0;i<5;i++){
    const value=lo+(hi-lo||1)*i/4;
    root.append(svg('line',{x1:62,x2:616,y1:y(value),y2:y(value),stroke:'#2b3a53','stroke-dasharray':'4 5'}),
      svg('text',{x:53,y:y(value)+4,'text-anchor':'end'},compact(value)));
  }
  const label=(i,text)=>root.append(svg('text',{x:x(i),y:221,'text-anchor':
    !bars && x(i)<90?'start':!bars && x(i)>590?'end':'middle'},text));
  if (dots) {
    for(let i=0;i<5;i++) root.append(svg('text',{x:62+138.5*i,y:221,'text-anchor':'middle'},compact(left+(right-left)*i/4)));
  } else if (!bars) {
    const points=data.map((d,i)=>x(i)+','+y(d.value));
    const cut=data.findIndex(p=>p.future);
    const observed=points.slice(0,cut<0?points.length:cut);
    const defs=svg('defs'), gradient=svg('linearGradient',{id:'area',x1:0,x2:0,y1:0,y2:1});
    gradient.append(svg('stop',{offset:'0%','stop-color':'#55ddba','stop-opacity':0.3}),
      svg('stop',{offset:'100%','stop-color':'#55ddba','stop-opacity':0}));
    defs.append(gradient);
    root.append(defs, svg('polygon',{points:observed.join(' ')+' '+x(observed.length-1)+',198 62,198',fill:'url(#area)'}),
      svg('polyline',{points:observed.join(' '),fill:'none',stroke:'#5de3bd','stroke-width':2.7}));
    if(cut>0) root.append(svg('polyline',{points:points.slice(cut-1).join(' '),fill:'none',
      stroke:'#ffc16a','stroke-width':2.7,'stroke-dasharray':'6 5'}));
    for (const i of new Set([0,0.25,0.5,0.75,1].map(v=>Math.round((data.length-1)*v))))
      label(i,data[i].label.replace('Record ','#'));
  }
  const barWidth=330/data.length;
  data.forEach((d,i)=>{
    const flagged=Math.abs(d.z)>3.5;
    if(!bars && data.length>1000 && !flagged && i%Math.ceil(data.length/1000)!==0) return;
    const fill=d.future||flagged?'#ffc16a':'#5de3bd';
    const marker=bars?svg('rect',{x:x(i)-barWidth/2,y:Math.min(y(0),y(d.value)),width:barWidth,
        height:Math.abs(y(d.value)-y(0)),rx:4,fill}):
      svg('circle',{cx:x(i),cy:y(d.value),r:flagged?5:dots?3.6:data.length>100?1:3.2,fill,
        opacity:dots?0.72:1,stroke:'#121b2b'});
    marker.append(svg('title',{},d.label+' · '+(dots?fmt(d.x)+' / ':'')+fmt(d.value)));
    root.append(marker);
    if(bars) label(i,d.label.slice(0,data.length>6?5:10));
  });
  return root;
}
