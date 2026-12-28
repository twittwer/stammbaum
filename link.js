// Stammbaum <-> Text für die Adresszeile (#b1.…): kompaktes JSON, deflate, base64url. Ohne DOM.
const LINK = (() => {
  const PRE = 'b1.', MAX = 5e6, TYPES = ['married', 'partner', 'divorced', 'separated', 'none'] /* Reihenfolge steckt in alten Links: nur anhängen */, KEYS = ['first', 'last', 'maiden', 'sex', 'born', 'bornAt', 'died', 'diedAt', 'job', 'note'];
  // docs: {'people/id': {...}, 'unions/a~b': {a, b, type}, 'meta/tree': {title}}; IDs werden zu Positionen
  function pack(docs, view = {}) {
    const ids = Object.keys(docs).filter(k => k.startsWith('people/')).map(k => k.slice(7)).sort(), at = new Map(ids.map((i, n) => [i, n]));
    const p = ids.map(i => { const d = docs['people/' + i], r = [...KEYS.map(k => d[k] || ''), d.adopted ? 1 : 0, ...(d.parents || []).filter(x => at.has(x)).map(x => at.get(x))]; if (r.length === 11) while (r.length && !r[r.length - 1]) r.pop(); return r; });
    const u = Object.entries(docs).filter(([k, x]) => k.startsWith('unions/') && at.has(x.a) && at.has(x.b)).map(([, x]) => [...[at.get(x.a), at.get(x.b)].sort((a, b) => a - b), Math.max(0, TYPES.indexOf(x.type))]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const o = {t: docs['meta/tree']?.title || '', p, u};
    const n = ids.flatMap((i, k) => docs['people/' + i].nick ? [[k, docs['people/' + i].nick]] : []); if (n.length) o.n = n; // Spitznamen: eigene Liste, damit alte Links lesbar bleiben
    if (view.mode && view.mode !== 'all' && at.has(view.root)) { o.m = view.mode; o.r = at.get(view.root); }
    if (view.side) o.d = 1;
    return o;
  }
  function unpack(o) {
    if (!o || !Array.isArray(o.p) || !Array.isArray(o.u)) throw new Error('Format');
    const N = o.p.length, id = n => 'p' + String(n).padStart(6, '0'), ok = n => Number.isInteger(n) && n >= 0 && n < N, docs = {};
    o.p.forEach((r, n) => { if (!Array.isArray(r)) throw new Error('Format'); const d = {}; KEYS.forEach((k, i) => { if (typeof r[i] === 'string' && r[i]) d[k] = r[i].slice(0, 5000); }); if (r[10]) d.adopted = true; d.parents = [...new Set(r.slice(11))].filter(x => ok(x) && x !== n).slice(0, 2).map(id); docs['people/' + id(n)] = d; });
    for (const x of Array.isArray(o.n) ? o.n : []) if (Array.isArray(x) && ok(x[0]) && typeof x[1] === 'string' && x[1]) docs['people/' + id(x[0])].nick = x[1].slice(0, 5000);
    for (const x of o.u) if (Array.isArray(x) && ok(x[0]) && ok(x[1]) && x[0] !== x[1]) { const [a, b] = [id(x[0]), id(x[1])].sort(); docs[`unions/${a}~${b}`] = {a, b, type: TYPES[x[2]] || 'partner'}; }
    if (typeof o.t === 'string' && o.t) docs['meta/tree'] = {title: o.t.slice(0, 80)};
    return {docs, side: o.d === 1, mode: ok(o.r) && ['up', 'down', 'both'].includes(o.m) ? o.m : 'all', root: ok(o.r) ? id(o.r) : null};
  }
  async function run(bytes, stream) { const r = new Blob([bytes]).stream().pipeThrough(stream).getReader(), l = []; let n = 0; for (;;) { const {done, value} = await r.read(); if (done) break; n += value.length; if (n > MAX) { r.cancel(); throw new Error('zu groß'); } l.push(value); } return new Uint8Array(await new Blob(l).arrayBuffer()); }
  async function encode(docs, view) {
    const b = await run(new TextEncoder().encode(JSON.stringify(pack(docs, view))), new CompressionStream('deflate-raw')); let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return PRE + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function decode(text) {
    if (!text.startsWith(PRE)) throw new Error('Format');
    const b = Uint8Array.from(atob(text.slice(PRE.length).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    return unpack(JSON.parse(new TextDecoder().decode(await run(b, new DecompressionStream('deflate-raw')))));
  }
  // Gleicher Inhalt, unabhängig von IDs und Ansicht
  const equal = (a, b) => JSON.stringify(pack(a)) === JSON.stringify(pack(b));
  return {PRE, encode, decode, equal};
})();
if (typeof module !== 'undefined') module.exports = LINK;
