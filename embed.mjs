import { initialize } from './encoder.mjs';

export async function embed(text, progress) {
  const { tok, session, ints } = await initialize(progress);
  const ids = tok.encode(text).ids.slice(0, 256);
  const outputs = await session.run({ input_ids: ints(ids), attention_mask: ints(ids.map(() => 1)),
    token_type_ids: ints(ids.map(() => 0)) });
  const hidden = outputs.last_hidden_state.data;
  const pooled = new Float64Array(384);
  for (let i = 0; i < hidden.length; i++) pooled[i % 384] += hidden[i];
  const norm = Math.hypot(...pooled) || 1;
  return pooled.map(v => v / norm);
}
