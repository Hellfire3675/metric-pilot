// Bounded RFC-style comma-separated records. Headers must be unique.
export function parseCSV(text) {
  if (text.length > 2000000) throw new Error('Use a CSV under 2 MB.');
  text = text.replace(/^\uFEFF/, '');
  let quote = false, closed = false, field = '', row = [];
  const rows = [];
  for (let i=0; i<=text.length; i++) {
    const c = i === text.length ? '\n' : text[i];
    if (quote) {
      if (c !== '"') field += c;
      else if (text[i+1] === '"') { field += '"'; i++; }
      else { quote = false; closed = true; }
    } else if (c === ',' || c === '\n' || c === '\r') {
      row.push(field.trim());
      field = ''; closed = false;
      if (row.length > 50) throw new Error('Use at most 50 columns.');
      if (c !== ',') {
        if (row.length > 1 || row[0]) rows.push(row);
        row = [];
        if (rows.length > 10001) throw new Error('Use at most 10,000 data rows.');
        if (c === '\r' && text[i+1] === '\n') i++;
      }
    } else if (c === '"' && !field && !closed) quote = true;
    else if (closed || c === '"') throw new Error('Unexpected quote near row ' + (rows.length + 1));
    else field += c;
  }
  if (quote) throw new Error('Unclosed double quote.');
  if (rows.length < 2) throw new Error('Include a header row followed by data.');
  const headers = rows.shift();
  if (headers.some(h => !h || h.length > 80) || new Set(headers.map(h => h.toLowerCase())).size !== headers.length)
    throw new Error('Use unique, nonempty column names up to 80 characters.');
  const wrong = rows.findIndex(r => r.length !== headers.length);
  if (wrong >= 0) throw new Error('Inconsistent field count at record ' + (wrong+2));
  return { headers, rows };
}

export function number(text) {
  const clean = text.replace(/^[$£€]/, '');
  if (!/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(clean)) return null;
  const x = Number(clean.replaceAll(',', ''));
  return Number.isFinite(x) && Math.abs(x) <= 1e15 ? x : null;
}
export function month(text) {
  if (!/^\d{4}-(0[1-9]|1[0-2])(-\d\d)?$/.test(text)) return null;
  const date = text.length === 7 ? text + '-01' : text;
  const ms = Date.parse(date);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10) === date ? date.slice(0,7) : null;
}

export function profile({headers,rows}) {
  const columns = headers.map((name,i) => {
    const values = rows.map(r => r[i]).filter(Boolean);
    const count = values.length;
    const numeric = values.filter(x => number(x) !== null).length;
    const dates = values.filter(x => month(x)).length;
    const kind = !count ? 'empty' : dates/count >= 0.8 ? 'date' :
      numeric/count >= 0.8 ? 'number' : 'category';
    return {name,i,kind,distinct:new Set(values).size,missing:rows.length-count};
  });
  return { columns, missing:columns.reduce((s,c) => s+c.missing,0),
    duplicates:rows.length-new Set(rows.map(r => JSON.stringify(r))).size };
}
