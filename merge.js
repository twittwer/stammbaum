// Stammbäume zusammenführen und abtrennen. Reine Funktionen über Dokumente {'people/id', 'unions/a~b', 'meta/tree'}, ohne DOM.
const MERGE = (() => {
  const FIELDS = ['first', 'nick', 'last', 'maiden', 'sex', 'born', 'bornAt', 'died', 'diedAt', 'job'];
  const ukey = (a, b) => 'unions/' + [a, b].sort().join('~');
  const norm = s => String(s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const year = s => +((String(s || '').match(/\b\d{4}\b/) || [])[0] || 0);
  const LINKID = /^p\d{6}$/; // aus einem Link gelesene Personen: bloße Positionen, in jedem Stammbaum dieselben

  // Lesezugriff auf einen Stammbaum
  function open(docs) {
    const ids = Object.keys(docs).filter(k => k.startsWith('people/')).map(k => k.slice(7)), has = new Set(ids), P = i => docs['people/' + i];
    const parents = Object.fromEntries(ids.map(i => [i, [...new Set(Array.isArray(P(i).parents) ? P(i).parents : [])].filter(p => p !== i && has.has(p)).slice(0, 2)]));
    const kids = Object.fromEntries(ids.map(i => [i, []])), mates = Object.fromEntries(ids.map(i => [i, new Set()]));
    for (const i of ids) { for (const p of parents[i]) kids[p].push(i); if (parents[i].length > 1) { const [a, b] = parents[i]; mates[a].add(b); mates[b].add(a); } }
    const unions = Object.entries(docs).filter(([k, u]) => k.startsWith('unions/') && has.has(u.a) && has.has(u.b) && u.a !== u.b).map(([, u]) => u);
    for (const u of unions) { mates[u.a].add(u.b); mates[u.b].add(u.a); }
    return {ids, has, P, parents: i => parents[i] || [], kids: i => kids[i] || [], mates: i => [...(mates[i] || [])], unions};
  }

  // Vorschläge für gleiche Personen, bester zuerst: [{a, b, score, sure, why}]. pairs: schon bestätigt, {b: a}
  function suggest(A, B, pairs = {}, links = new Set()) { // links: 'b|a' schon verknüpfter Personen
    const a = open(A), b = open(B), taken = new Set(Object.values(pairs)), out = [];
    const facts = T => new Map(T.ids.map(i => { const p = T.P(i); return [i, {p, first: norm(p.first), words: norm([p.first, p.nick].filter(Boolean).join(' ')).split(' ').filter(Boolean), sur: [norm(p.last), norm(p.maiden)].filter(Boolean), born: year(p.born), died: year(p.died),
      near: new Set([...T.parents(i), ...T.kids(i), ...T.mates(i)].map(n => norm(T.P(n).first)).filter(Boolean))}]; }));
    const FA = facts(a), FB = facts(b);
    for (const j of b.ids) { if (j in pairs) continue; const y = FB.get(j);
      for (const i of a.ids) { if (taken.has(i)) continue; const x = FA.get(i), why = []; let s = 0;
        if (x.p.sex && y.p.sex && x.p.sex !== y.p.sex) continue;
        const tied = links.has(j + '|' + i), twin = tied || (i === j && !LINKID.test(i)); if (twin) { s += 10; why.push(tied ? 'verknüpft' : 'aus demselben Stammbaum'); }
        const kin = [['parents', 'Elternteil'], ['kids', 'Kind'], ['mates', 'Partner']].filter(([r]) => b[r](j).some(n => pairs[n] && a[r](i).includes(pairs[n]))).map(r => r[1]);
        const whole = x.first && x.first === y.first, part = !whole && x.words.some(w => y.words.includes(w));
        if (!whole && !part && !twin && !(kin.length && x.born && x.born === y.born)) continue;
        if (whole) s += 3; else if (part) s += 2; if (whole) why.push('Vorname'); else if (part) why.push('Teil des Vornamens');
        if (x.sur.some(n => y.sur.includes(n))) { s += 2; why.push('Familienname'); } else if (x.sur.length && y.sur.length) s -= 1.5;
        if (x.born && y.born) { const d = Math.abs(x.born - y.born); if (!d) { s += 3; why.push('Geburtsjahr'); } else if (d > 1) s -= /um|ca/i.test(x.p.born + y.p.born) && d < 5 ? 0 : 4; }
        if (x.died && y.died) { if (x.died === y.died) { s += 1; why.push('Sterbejahr'); } else s -= 2; }
        if (kin.length) { s += Math.min(4, kin.length * 2); why.push('zugeordnete Familie: ' + kin.join(', ')); }
        else { const n = [...x.near].filter(f => y.near.has(f)).length; if (n) { s += Math.min(2, n); why.push('Vornamen in der Familie'); } }
        if (s >= 4) out.push({a: i, b: j, score: s, why, near: whole && kin.length > 0}); } }
    out.sort((x, y) => y.score - x.score);
    for (const o of out) o.sure = o.score >= (o.near ? 5 : 7) && !out.some(q => q !== o && (q.a === o.a || q.b === o.b) && q.score > o.score - 2);
    return out;
  }

  // Zwei Angaben zum selben Feld: [Wert, Widerspruch?]. Die genauere gewinnt ohne Rückfrage.
  function join(f, x, y) {
    x = String(x || '').trim(); y = String(y || '').trim(); if (!x || !y || norm(x) === norm(y)) return [x || y, false];
    if (f === 'died') { if (norm(x) === 'ja') return [y, false]; if (norm(y) === 'ja') return [x, false]; }
    if ((f === 'born' || f === 'died') && year(x) && year(x) === year(y)) { if (/^\d{4}$/.test(x)) return [y, false]; if (/^\d{4}$/.test(y)) return [x, false]; }
    return [x, true];
  }

  // Angaben zweier Einträge derselben Person; Eltern usw. bleiben vom ersten. pick(feld) === 'b' nimmt bei Widerspruch den zweiten
  function blend(p, q, pick) {
    const person = {...p}, conflicts = [];
    for (const f of FIELDS) { const [v, clash] = join(f, p[f], q[f]); if (clash) conflicts.push({field: f, a: p[f], other: q[f]}); const w = clash && pick(f) === 'b' ? q[f] : v; if (w) person[f] = w; }
    const s = String(p.note || '').trim(), t = String(q.note || '').trim(); if (t && !s.includes(t)) person.note = s && !t.includes(s) ? s + '\n' + t : t;
    return {person, conflicts};
  }

  // pairs {b: a}; pick {'a|feld' oder 'unions/…': 'b'} entscheidet Widersprüche für den zweiten Stammbaum; uid liefert neue IDs
  function merge(A, B, pairs, pick, uid) {
    const a = open(A), b = open(B), to = {}, docs = {}, conflicts = [], crowded = [];
    for (const j of b.ids) to[j] = pairs[j] && a.has.has(pairs[j]) ? pairs[j] : a.has.has(j) ? uid() : j;
    for (const i of a.ids) docs['people/' + i] = {...a.P(i), parents: a.parents(i)};
    for (const j of b.ids) { const i = to[j], q = b.P(j), ps = b.parents(j).map(p => to[p]);
      if (!pairs[j]) { docs['people/' + i] = {...q, parents: ps}; continue; }
      const r = blend(docs['people/' + i], q, f => pick[i + '|' + f]), n = docs['people/' + i] = r.person;
      conflicts.push(...r.conflicts.map(c => ({...c, key: i + '|' + c.field, id: i, b: j})));
      if (q.adopted) n.adopted = true;
      const all = [...new Set([...n.parents, ...ps])]; n.parents = all.slice(0, 2); if (all.length > 2) crowded.push({id: i, lost: all.slice(2)}); }
    for (const u of a.unions) docs[ukey(u.a, u.b)] = {...u};
    for (const u of b.unions) { const x = to[u.a], y = to[u.b], k = ukey(x, y), old = docs[k];
      if (old && old.type !== u.type) { conflicts.push({key: k, id: x, mate: y, field: 'type', a: old.type, other: u.type}); if (pick[k] === 'b') docs[k] = {...old, type: u.type}; }
      else if (!old) docs[k] = {a: x, b: y, type: u.type}; }
    return {docs, conflicts, crowded, loop: loop(docs)};
  }
  // Person, die durch die Zuordnung ihr eigener Vorfahre würde, sonst null
  function loop(docs) {
    const t = open(docs), state = {};
    for (const s of t.ids) { if (state[s]) continue; const st = [[s, 0]]; state[s] = 1;
      while (st.length) { const e = st[st.length - 1], p = t.parents(e[0])[e[1]++]; if (!p) { state[e[0]] = 2; st.pop(); } else if (state[p] === 1) return p; else if (!state[p]) { state[p] = 1; st.push([p, 0]); } } }
    return null;
  }

  // Teile, in die der Stammbaum ohne diese Person zerfällt: [{ids, parents, mates, kids, via}]
  // via: Personen, über die mehrere Seiten auch ohne diese Person zusammenhängen, sonst null
  function branches(docs, id) {
    const t = open(docs), seen = new Set([id]), out = [], near = i => [...t.parents(i), ...t.kids(i), ...t.mates(i)].filter(n => n !== id);
    const ps = t.parents(id), ms = t.mates(id), ks = t.kids(id);
    for (const s of [...ps, ...ms, ...ks]) { if (seen.has(s)) continue; const ids = [s]; seen.add(s); for (let n = 0; n < ids.length; n++) for (const m of near(ids[n])) if (!seen.has(m)) { seen.add(m); ids.push(m); }
      const own = new Set(ids), o = {ids, parents: ps.filter(i => own.has(i)), mates: ms.filter(i => own.has(i)), kids: ks.filter(i => own.has(i)), via: null};
      const sides = [...(o.parents.length ? [o.parents] : []), ...o.mates.map(m => [m, ...o.kids.filter(k => t.parents(k).includes(m))]), ...o.kids.filter(k => t.parents(k).length < 2).map(k => [k])];
      if (sides.length > 1) o.via = route(near, sides[0], sides[1]);
      out.push(o); }
    return out;
  }
  function route(near, from, to) { // kürzester Weg, nur die Personen dazwischen
    const prev = new Map(from.map(i => [i, null])), q = [...from], goal = new Set(to);
    for (let n = 0; n < q.length; n++) { if (goal.has(q[n])) { const l = []; for (let i = prev.get(q[n]); i && prev.get(i) !== null; i = prev.get(i)) l.unshift(i); return l; } for (const m of near(q[n])) if (!prev.has(m)) { prev.set(m, q[n]); q.push(m); } }
    return [];
  }
  // Zerlegt an der Person: rest (ohne moved) und part (moved), sie selbst ist in beiden
  function split(docs, id, moved) {
    const m = new Set(moved), part = {}, rest = {}; m.delete(id);
    for (const [k, d] of Object.entries(docs)) {
      if (k.startsWith('people/')) { const i = k.slice(7), cut = ok => { const ps = (d.parents || []).filter(ok), n = {...d, parents: ps}; if (!ps.length) delete n.adopted; return n; };
        if (i === id) { part[k] = cut(p => m.has(p)); rest[k] = cut(p => !m.has(p)); } else (m.has(i) ? part : rest)[k] = d; }
      else if (k.startsWith('unions/')) (m.has(d.a) || m.has(d.b) ? part : rest)[k] = d;
      else rest[k] = d; }
    return {part, rest};
  }
  return {open, join, loop, suggest, blend, merge, branches, split};
})();
if (typeof module !== 'undefined') module.exports = MERGE;
