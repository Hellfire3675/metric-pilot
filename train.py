"""Fit a linear intent classifier on frozen sentence embeddings."""
import json
import numpy as np
from weights import ROOT, model

session, tokenizer = model()


def embed(text):
    ids = np.array([tokenizer.encode(text).ids[:256]], dtype=np.int64)
    hidden = session.run(None, dict(input_ids=ids, attention_mask=np.ones_like(ids),
                                    token_type_ids=np.zeros_like(ids)))[0][0]
    x = hidden.mean(axis=0).astype(float)
    return x / np.linalg.norm(x)


def examples(filename):
    groups = json.loads((ROOT / filename).read_text(encoding="utf-8"))
    return [(text, label) for label in groups for text in groups[label]]


train = examples('goals.json')
holdout = examples('holdout.json')
assert not set(t for t, _ in train) & set(t for t, _ in holdout)
labels = sorted(set(y for _, y in train))
x = np.stack([embed(text) for text, _ in train])
y = np.eye(len(labels))[[labels.index(y) for _, y in train]]
# Ridge regression in the dual form only needs a 60 × 60 solve.
center = x.mean(0)
x -= center
w = x.T @ np.linalg.solve(x @ x.T + 0.2 * np.eye(len(x)), y - y.mean(0))
bias = y.mean(0) - center @ w
weights = dict(labels=labels, weights=w.T.round(8).tolist(), bias=bias.round(8).tolist())
(ROOT / "router.json").write_text(json.dumps(weights, separators=(',', ':')))
results = []
for text, target in holdout:
    vector = embed(text).round(7)
    predicted = labels[np.argmax(w.T @ vector + bias)]
    results.append(dict(text=text, target=target, predicted=predicted, vector=vector.tolist()))
    print(target, "->", predicted, text)
(ROOT / "evaluation.json").write_text(json.dumps(results, separators=(',', ':')))
print(sum(r['predicted'] == r['target'] for r in results), '/', len(results), 'correct')
