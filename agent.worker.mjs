import { agent, classify, fallback } from './agent.mjs?v=2';
import { embed } from './embed.mjs';

let router;
async function route(goal) {
  try {
    router ??= await (await fetch('./router.json')).json();
    const vector = await embed(goal, progress => postMessage({progress}));
    const choice = classify(vector, router);
    if (choice.score < 0.27 || choice.margin < 0.035)
      return {intent:'profile', method:'Uncertain intent. Starting with an audit'};
    return {intent:choice.intent,method:'MiniLM + ridge · margin '+choice.margin.toFixed(2)};
  } catch (error) {
    return {intent:fallback(goal), method:'Encoder unavailable · keyword fallback'};
  }
}
self.onmessage = async ({data}) => {
  try {
    const result = await agent({...data, route, onEvent:event=>postMessage({event})});
    postMessage({result});
  } catch (error) {
    postMessage({error:error.message});
  }
};
