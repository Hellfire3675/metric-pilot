// Recreate the synthetic monthly sales dataset. No external records.
import { writeFileSync } from 'node:fs';
const data = ['Month,Channel,Revenue,Orders,Spend'];
for (let t=0; t<24; t++) {
  const month = new Date(Date.UTC(2024,t,1)).toISOString().slice(0,7);
  for (const [i,channel] of ['Direct','Retail','Partners','Events'].entries()) {
    const wave = Math.sin(t*1.32+i)*1700+Math.cos(t*0.75)*830;
    const revenue = Math.round(13600-i*2200+t*(470-i*68)+wave+(i===0 && t===17?19500:0));
    const orders = Math.round(revenue/(50+4*i));
    const spend = Math.round(revenue*(0.13+i*0.036)+440*Math.sin(t+i));
    data.push([month,channel,revenue,orders,spend].join(','));
  }
}
writeFileSync(new URL('./sample.csv',import.meta.url), data.join('\n')+'\n');
