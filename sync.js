// Bearbeitete Kopie eines Stammbaums zurückholen. Reine Funktionen, ohne DOM.
// Jeder Stand hat eine Prüfsumme. meta/sync merkt sich, welche Stände in einem Stammbaum stecken (line), und von
// eingelesenen Dateien den Abdruck (bases: Prüfsummen je Angabe, keine Klartexte). Ist ein Abdruck in beiden
// Fassungen enthalten, lässt sich für jede Angabe sagen, wer sie seitdem geändert hat.
const SYNC = ((M) => {
  const FIELDS = ['first', 'nick', 'last', 'maiden', 'sex', 'born', 'bornAt', 'died', 'diedAt', 'job', 'note'];
  const KEEP = /^[a-z0-9]{10,20}$/; // IDs, die dieses Tool vergibt; andere (aus Links, GEDCOM) sind nicht eindeutig
  const val = v => String(v ?? '').trim();
  function hash(s) { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); }
  const ukey = (a, b) => 'unions/' + [a, b].sort().join('~');
  const title = d => val(d['meta/tree']?.title);
  // Abdruck: {t: Titel, p: {id: {f: {feld: Prüfsumme}, e: Eltern, a: adoptiert}}, u: {'a~b': Art}}
  function sign(docs) {
    const t = M.open(docs), p = {}, u = {};
    for (const i of [...t.ids].sort()) { const d = t.P(i), f = {}; for (const k of FIELDS) if (val(d[k])) f[k] = hash(val(d[k])); p[i] = {f, e: [...t.parents(i)].sort()}; if (d.adopted) p[i].a = 1; }
    for (const x of [...t.unions].sort((x, y) => ukey(x.a, x.b) < ukey(y.a, y.b) ? -1 : 1)) u[ukey(x.a, x.b).slice(7)] = x.type;
    return {t: title(docs) && hash(title(docs)), p, u};
  }
  const stamp = sig => hash(JSON.stringify(sig));
  function valid(s) { const line = (Array.isArray(s?.line) ? s.line : []).filter(x => typeof x === 'string').slice(-60);
    return {line, bases: (Array.isArray(s?.bases) ? s.bases : []).filter(b => typeof b?.id === 'string' && b.sig?.p && typeof b.sig.p === 'object' && b.sig.u && stamp(b.sig) === b.id).slice(-3)}; }
  const uniq = l => [...new Set(l)];
  // Vor dem Speichern als Datei: dieser Stand gehört ab jetzt zur Geschichte des Stammbaums
  function shared(docs) { const s = valid(docs['meta/sync']), id = stamp(sign(docs)); return {...s, line: uniq([...s.line, id]).slice(-60)}; }
  // Nach dem Einlesen (own leer) oder Zusammenführen: Stände der Datei übernehmen, ihren Abdruck merken
  function joined(own, file, at) { const a = valid(own), b = valid(file['meta/sync']), sig = sign(file), id = stamp(sig), bases = new Map([...a.bases, ...b.bases].map(x => [x.id, x])); bases.delete(id);
    return {line: uniq([...a.line, ...b.line, id]).slice(-60), bases: [...[...bases.values()].sort((x, y) => (x.at || 0) - (y.at || 0)).slice(-2), {id, at, sig}]}; }
  // Jüngster gemeinsamer Stand als Abdruck, sonst null
  function base(A, B) {
    const a = valid(A['meta/sync']), b = valid(B['meta/sync']), sa = sign(A), sb = sign(B), ia = stamp(sa), ib = stamp(sb);
    if (ia === ib || b.line.includes(ia)) return sa; if (a.line.includes(ib)) return sb;
    return [...a.bases, ...b.bases].filter(x => a.line.includes(x.id) && b.line.includes(x.id)).sort((x, y) => (y.at || 0) - (x.at || 0))[0]?.sig || null;
  }
  const twins = (A, B) => Object.fromEntries(Object.keys(B).filter(k => k.startsWith('people/') && A[k] && KEEP.test(k.slice(7))).map(k => [k.slice(7), k.slice(7)]));

  // A eigener Stand, B Datei, pairs {b: a} samt gleicher IDs, sig gemeinsamer Stand oder null, pick {schlüssel: 'b'}
  // -> {docs, conflicts, gone, back, crowded, loop}; gone: in der Datei gelöscht, back: hier gelöscht, dort geändert
  function merge(A, B, pairs, sig, pick, uid) {
    const a = M.open(A), b = M.open(B), docs = {}, conflicts = [], gone = [], back = [], crowded = [], to = {}, was = i => sig && Object.hasOwn(sig.p, i) ? sig.p[i] : null;
    const touched = (t, i) => { const w = was(i), d = t.P(i); return !w || FIELDS.some(f => (val(d[f]) && hash(val(d[f]))) !== (w.f[f] || '')); };
    const taken = new Set(Object.values(pairs));
    for (const j of b.ids) { if (pairs[j]) { to[j] = pairs[j]; continue; }
      if (!a.has.has(j) && was(j)) { if (touched(b, j)) back.push({key: 'back|' + j, id: j}); if (pick['back|' + j] !== 'b') continue; }
      to[j] = a.has.has(j) ? uid() : j; }
    for (const i of a.ids) { if (was(i) && !b.has.has(i) && !taken.has(i)) { gone.push({key: 'gone|' + i, id: i, changed: touched(a, i)}); if (pick['gone|' + i] === 'b') continue; } docs['people/' + i] = {...a.P(i), parents: a.parents(i)}; }
    for (const j of b.ids) { const i = to[j]; if (!i) continue; const q = b.P(j), ps = b.parents(j).map(p => to[p]).filter(Boolean);
      if (!pairs[j]) { docs['people/' + i] = {...q, parents: ps}; continue; }
      const p = a.P(i), n = docs['people/' + i], w = i === j ? was(i) : null;
      for (const f of FIELDS) { const x = val(p[f]), y = val(q[f]), key = i + '|' + f; let v = x; if (x === y) continue;
        if (w) { const h = w.f[f] || '', ca = (x && hash(x)) !== h, cb = (y && hash(y)) !== h; if (ca && cb) { const [z, clash] = x && y ? M.join(f, x, y) : ['', true]; v = clash ? (pick[key] === 'b' ? y : x) : z; if (clash) conflicts.push({key, id: i, field: f, a: x, other: y}); } else if (cb) v = y; }
        else if (f === 'note') v = x.includes(y) ? x : y.includes(x) ? y : x + '\n' + y;
        else { const [z, clash] = M.join(f, x, y); v = clash && pick[key] === 'b' ? y : z; if (clash) conflicts.push({key, id: i, field: f, a: x, other: y}); }
        if (v) n[f] = v; else delete n[f]; }
      const ad = w ? (!!q.adopted !== !!w.a ? !!q.adopted : !!p.adopted) : !!(p.adopted || q.adopted); if (ad) n.adopted = true; else delete n.adopted;
      // Eltern: fehlt eine frühere Verbindung auf einer Seite, obwohl die Person dort noch da ist, wurde sie gelöst
      const cut = w ? w.e.filter(x => (a.has.has(x) && !n.parents.includes(x)) || (b.has.has(x) && !b.parents(j).includes(x))) : [];
      const all = uniq([...n.parents, ...ps]).filter(x => !cut.includes(x)); n.parents = all.slice(0, 2); if (all.length > 2) crowded.push({id: i, lost: all.slice(2)}); }
    const ua = new Map(a.unions.map(u => [ukey(u.a, u.b), u])), ub = new Map(b.unions.filter(u => to[u.a] && to[u.b] && to[u.a] !== to[u.b]).map(u => [ukey(to[u.a], to[u.b]), {a: to[u.a], b: to[u.b], type: u.type}]));
    for (const k of new Set([...ua.keys(), ...ub.keys()])) { const x = ua.get(k), y = ub.get(k), u = x || y, h = sig && Object.hasOwn(sig.u, k.slice(7)) ? sig.u[k.slice(7)] : null; let v = u;
      if (x && y && x.type !== y.type) { if (h === x.type) v = {...x, type: y.type}; else if (h !== y.type) { conflicts.push({key: k, id: x.a, mate: x.b, field: 'type', a: x.type, other: y.type}); if (pick[k] === 'b') v = {...x, type: y.type}; } }
      else if (h && h === u.type && (x ? b : a).has.has(u.a) && (x ? b : a).has.has(u.b) && !(x && y)) v = null;
      if (v && docs['people/' + v.a] && docs['people/' + v.b]) docs[k] = {...v}; }
    for (const k in docs) if (k.startsWith('people/')) { const d = docs[k]; d.parents = d.parents.filter(x => docs['people/' + x]); }
    for (const k in A) if (k.startsWith('meta/')) docs[k] = A[k];
    const ta = title(A), tb = title(B); if (tb && (!ta || (sig && ta !== tb && hash(ta) === sig.t))) docs['meta/tree'] = {...A['meta/tree'], title: tb};
    return {docs, conflicts, gone, back, crowded, loop: M.loop(docs)};
  }
  // Was ändert sich von A nach D? [{id, kind: 'new'|'gone'|'edit', what: [{field, from, to}]}]
  function diff(A, D) {
    const a = M.open(A), d = M.open(D), out = [], at = {}, note = (id, w) => { if (!at[id]) out.push(at[id] = {id, kind: 'edit', what: []}); at[id].what.push(w); };
    for (const i of d.ids) if (!a.has.has(i)) out.push({id: i, kind: 'new', what: []});
    for (const i of a.ids) { if (!d.has.has(i)) { out.push({id: i, kind: 'gone', what: []}); continue; } const x = a.P(i), y = d.P(i);
      for (const f of FIELDS) if (val(x[f]) !== val(y[f])) note(i, {field: f, from: val(x[f]), to: val(y[f])});
      if (!!x.adopted !== !!y.adopted) note(i, {field: 'adopted', from: !!x.adopted, to: !!y.adopted});
      const p = a.parents(i), q = d.parents(i); for (const r of q) if (!p.includes(r)) note(i, {field: 'parent', to: r}); for (const r of p) if (!q.includes(r) && d.has.has(r)) note(i, {field: 'parent', from: r}); }
    const U = t => new Map(t.unions.map(u => [ukey(u.a, u.b), u])), x = U(a), y = U(d);
    for (const k of new Set([...x.keys(), ...y.keys()])) { const o = x.get(k), n = y.get(k), u = n || o; if (o?.type === n?.type || !a.has.has(u.a) || !a.has.has(u.b) || !d.has.has(u.a) || !d.has.has(u.b)) continue; note(u.a, {field: 'type', mate: u.b, from: o?.type, to: n?.type}); }
    return out;
  }
  return {KEEP, sign, stamp, valid, shared, joined, base, twins, merge, diff};
})(typeof MERGE !== 'undefined' ? MERGE : require('./merge.js'));
if (typeof module !== 'undefined') module.exports = SYNC;
