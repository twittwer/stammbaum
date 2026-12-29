// Verknüpfungen samt Familie: Partner und Kinder verknüpfter Personen in beiden Stammbäumen gleich halten. Reine Funktionen, ohne DOM.
// Ein Eintrag {t, p, f} in einer Verknüpfung nimmt teil, wenn f gesetzt ist: 2 = Partner und alle Nachkommen samt deren Partnern. 1 = nur Partner und Kinder (aus einer früheren Fassung, wird nicht mehr neu vergeben).
const FAMILY = ((LINKS, MERGE) => {
  const key = i => 'people/' + i, ukey = (a, b) => 'unions/' + [a, b].sort().join('~'), KEEP = /^(?!p\d{6}$)[a-z0-9]{10,20}$/; // eindeutige IDs dürfen im anderen Stammbaum gleich bleiben
  const twin = (G, D, t, i, to) => LINKS.others(G, {t, p: i}).find(m => m.t === to && D[key(m.p)])?.p;
  const relatives = (T, i) => [...T.mates(i), ...T.kids(i)], near = (T, i) => [...T.parents(i), ...relatives(T, i)];
  // Trägt einen Elternteil ein. false: schon zwei Eltern oder die Person wäre ihr eigener Vorfahre
  function addParent(D, k, p) {
    const d = D[key(k)], l = (d.parents || []).filter(x => D[key(x)]); if (l.includes(p)) return true; if (l.length > 1 || p === k) return false;
    const seen = new Set([p]), q = [p]; while (q.length) for (const x of D[key(q.pop())]?.parents || []) { if (x === k) return false; if (!seen.has(x)) { seen.add(x); q.push(x); } }
    D[key(k)] = {...d, parents: [...l, p]}; return true;
  }
  function copy(d, parents) { const n = {...d, parents}; if (!parents.length) delete n.adopted; return n; }

  // Verknüpft a in Stammbaum ta mit b in tb (b leer: dort neu anlegen) und gleicht je nach level die Familie ab.
  // pick: 'person|feld' oder 'union|a|m' = 'b' nimmt die Angabe aus B; 'same|a|b' = true/false entscheidet Zuordnungen
  // -> {A, B, groups, conflicts, matches: [{a, b, sure, on}], toA, toB, refused, crowded}
  function link({A, B, ta, tb, a, b, level, groups, pick = {}, uid}) {
    const out = {A: {...A}, B: {...B}, groups, conflicts: [], matches: [], toA: [], toB: [], refused: [], crowded: []};
    const pair = i => twin(out.groups, out.B, ta, i, tb), back = i => twin(out.groups, out.A, tb, i, ta);
    const blend = (x, y) => { const r = MERGE.blend(out.A[key(x)], out.B[key(y)], f => pick[x + '|' + f]); out.conflicts.push(...r.conflicts.map(c => ({...c, key: x + '|' + c.field, id: x})));
      for (const [D, i] of [[out.A, x], [out.B, y]]) D[key(i)] = LINKS.put(D[key(i)], LINKS.changes(D[key(i)], r.person)); };
    const tie = (x, y) => { if (pair(x) === y) return true; const g = LINKS.connect(out.groups, {t: ta, p: x}, {t: tb, p: y}); if (!g) { out.refused.push({a: x, b: y}); return false; } out.groups = g; blend(x, y); return true; };
    const bring = (from, i) => { // aus A nach B oder umgekehrt
      const [S, D, ts, td, list, see] = from === 'A' ? [out.A, out.B, ta, tb, out.toB, pair] : [out.B, out.A, tb, ta, out.toA, back], old = LINKS.others(out.groups, {t: ts, p: i}).find(m => m.t === td)?.p, id = old || (KEEP.test(i) && !D[key(i)] && !LINKS.others(out.groups, {t: td, p: i}).length ? i : uid());
      const g = LINKS.connect(out.groups, {t: ts, p: i}, {t: td, p: id}); if (!g) { out.refused.push(from === 'A' ? {a: i} : {b: i}); return null; }
      D[key(id)] = copy(S[key(i)], (S[key(i)].parents || []).map(see).filter(Boolean)); out.groups = g; list.push(id); return id; };
    if (b) { if (!tie(a, b)) return out; } else { b = bring('A', a); if (!b) return out; }
    const done = new Set(), q = [[a, b]];
    while (q.length) {
      const [x, y] = q.shift(); if (done.has(x)) continue; done.add(x);
      out.groups = LINKS.flag(LINKS.flag(out.groups, {t: ta, p: x}, level), {t: tb, p: y}, level); if (!level) break;
      const TA = MERGE.open(out.A), TB = MERGE.open(out.B);
      for (const rel of ['mates', 'kids']) {
        const fa = TA[rel](x).filter(i => !pair(i)), fb = TB[rel](y).filter(i => !back(i)), some = (T, D, i) => Object.fromEntries([...[i, ...relatives(T, i)].map(i => [key(i), D[key(i)]]), ...Object.entries(D).filter(([k]) => k.startsWith('unions/'))]);
        for (const o of MERGE.suggest(some(TA, out.A, x), some(TB, out.B, y), {[y]: x})) {
          if (!fa.includes(o.a) || !fb.includes(o.b)) continue; const on = pick[`same|${o.a}|${o.b}`] ?? o.sure, free = !pair(o.a) && !back(o.b); if (free || pick[`same|${o.a}|${o.b}`] !== undefined) out.matches.push({a: o.a, b: o.b, sure: o.sure, on: on && free && tie(o.a, o.b)}); }
        for (const i of fa) if (!pair(i)) bring('A', i); for (const i of fb) if (!back(i)) bring('B', i);
      }
      // Beziehungen innerhalb der Familie auf beiden Seiten vervollständigen
      const NA = MERGE.open(out.A), NB = MERGE.open(out.B), ks = [...new Set([...NA.kids(x), ...NB.kids(y).map(back).filter(Boolean)])], full = (l, k) => l.crowded.some(c => c === k) || l.crowded.push(k);
      for (const k of ks) { const k2 = pair(k); if (!k2) continue; const pa = NA.parents(k), pb = NB.parents(k2);
        for (const p of pa) { const p2 = pair(p); if (p2 && !addParent(out.B, k2, p2)) full(out, k); } for (const p of pb) { const p1 = back(p); if (p1 && !addParent(out.A, k, p1)) full(out, k); }
        if (!pb.includes(y) && out.A[key(k)].adopted && out.B[key(k2)].parents.length) out.B[key(k2)] = {...out.B[key(k2)], adopted: true}; if (!pa.includes(x) && out.B[key(k2)].adopted && out.A[key(k)].parents.length) out.A[key(k)] = {...out.A[key(k)], adopted: true}; }
      for (const m of new Set([...NA.mates(x), ...NB.mates(y).map(back).filter(Boolean)])) { const m2 = pair(m); if (!m2) continue; const ua = ukey(x, m), ub = ukey(y, m2), ra = out.A[ua]?.type, rb = out.B[ub]?.type; let type = ra || rb;
        if (ra && rb && ra !== rb) { const k = `union|${x}|${m}`; out.conflicts.push({key: k, id: x, mate: m, field: 'type', a: ra, other: rb}); if (pick[k] === 'b') type = rb; }
        if (type) { if (ra !== type) out.A[ua] = {a: x, b: m, type}; if (rb !== type) out.B[ub] = {a: y, b: m2, type}; } }
      if (level > 1) for (const k of ks) { const k2 = pair(k); if (k2) q.push([k, k2]); }
    }
    return out;
  }

  // Stammbaum t hat sich von old zu now geändert: dieselben Änderungen an Partnern und Kindern in den verknüpften nachziehen.
  // Neue IDs entstehen nach Möglichkeit aus den alten, damit zwei Browser unabhängig dasselbe Ergebnis bekommen. -> {groups, docs: {Stammbaum: neuer Stand}, gone: [{t, id}]}
  function spread({t, old, now, groups, docs, uid}) {
    let G = groups; const out = {}, gone = [], q = [[t, old, now]], get = x => out[x] || docs(x);
    for (let n = 0; q.length && n < 40; n++) {
      const [T, O, W] = q.shift(), o = MERGE.open(O), w = MERGE.open(W), NONE = {parents: () => [], kids: () => [], mates: () => [], has: new Set()};
      const roots = G.flatMap(g => g.filter(m => m.t === T && m.f && o.has.has(m.p) && w.has.has(m.p)).map(m => [m.p, o, O]));
      const shape = (S, D, i) => JSON.stringify([S.kids(i).map(k => [k, S.parents(k), !!D[key(k)].adopted]).sort(), S.mates(i).map(m => [m, D[ukey(i, m)]?.type || '']).sort()]);
      const touched = new Map();
      for (let r = 0; r < roots.length; r++) {
        const [x, o, O] = roots[r]; if (o !== NONE && shape(o, O, x) === shape(w, W, x)) continue; const me = G.flat().find(m => m.t === T && m.p === x);
        for (const target of LINKS.others(G, {t: T, p: x}).filter(m => m.f)) {
          const to = target.t, y = target.p, base = get(to); if (to === T || !base?.[key(y)]) continue; const D = {...base}, img = i => twin(G, D, T, i, to), link = i => LINKS.others(G, {t: T, p: i}).find(m => m.t === to)?.p;
          const before = relatives(o, x), after = relatives(w, x);
          for (const i of after) if (!before.includes(i) && !img(i)) { const l = link(i), id = l || (KEEP.test(i) && (!D[key(i)] || !LINKS.others(G, {t: to, p: i}).some(m => m.t === T)) ? i : uid()), g = LINKS.connect(G, {t: T, p: i}, {t: to, p: id}); if (!g) continue; G = g;
            D[key(id)] = D[key(id)] ? LINKS.put(D[key(id)], LINKS.changes(D[key(id)], W[key(i)])) : copy(W[key(i)], w.parents(i).map(img).filter(Boolean)); }
          for (const k of new Set([...o.kids(x), ...w.kids(x)])) { const k2 = w.has.has(k) && img(k); if (!k2) continue; const was = o.has.has(k) ? o.parents(k) : [], is = w.parents(k);
            const cut = was.filter(p => !is.includes(p) && w.has.has(p)).map(img).filter(Boolean); if (cut.length) { const l = (D[key(k2)].parents || []).filter(p => !cut.includes(p)); D[key(k2)] = copy(D[key(k2)], l); }
            for (const p of is) if (!was.includes(p)) { const p2 = img(p); if (p2) addParent(D, k2, p2); }
            const ad = !!W[key(k)].adopted; if (ad !== !!O[key(k)]?.adopted && ad !== !!D[key(k2)].adopted) { const n = {...D[key(k2)]}; if (ad) n.adopted = true; else delete n.adopted; D[key(k2)] = n; } }
          for (const m of new Set([...o.mates(x), ...w.mates(x)])) { const m2 = w.has.has(m) && img(m); if (!m2) continue; const a = O[ukey(x, m)]?.type, b = W[ukey(x, m)]?.type, k = ukey(y, m2); if (a === b && o !== NONE) continue; if (b && D[k]?.type !== b) D[k] = {a: y, b: m2, type: b}; else if (!b && a) delete D[k]; }
          // Gelöscht wird dort nur, wer keine weiteren Verbindungen hat, die es hier nicht gab
          for (const i of before) { const j = !w.has.has(i) && link(i); if (!j || !D[key(j)]) continue; const S = MERGE.open(D), known = new Set(near(o, i).map(link)); if (!near(S, j).every(z => known.has(z))) continue;
            delete D[key(j)]; for (const z of S.kids(j)) D[key(z)] = copy(D[key(z)], S.parents(z).filter(p => p !== j)); for (const u of S.unions) if (u.a === j || u.b === j) delete D[ukey(u.a, u.b)]; gone.push({t: to, id: j}); }
          if (me?.f > 1 && target.f > 1) for (const k of w.kids(x)) { const k2 = img(k); if (!k2) continue; const has = (tt, p) => G.flat().find(m => m.t === tt && m.p === p)?.f > 1; if (has(T, k) && has(to, k2)) continue; G = LINKS.flag(LINKS.flag(G, {t: T, p: k}, 2), {t: to, p: k2}, 2); if (!roots.some(z => z[0] === k && z[1] === NONE)) roots.push([k, NONE, {}]); }
          if (JSON.stringify(D) !== JSON.stringify(base)) { if (!touched.has(to)) touched.set(to, base); out[to] = D; }
        }
      }
      for (const [to, base] of touched) q.push([to, base, out[to]]);
    }
    return {groups: G, docs: out, gone};
  }
  // Partner und alle Nachkommen (samt Partnern) von id in t, die mit Stammbaum to verknüpft sind, ohne id selbst -> [Person in t]
  function linkedKin(docs, groups, t, id, to) {
    const T = MERGE.open(docs), seen = new Set([id]), down = new Set([id]), has = i => LINKS.others(groups, {t, p: i}).some(m => m.t === to);
    for (const x of down) { for (const m of T.mates(x)) seen.add(m); for (const k of T.kids(x)) { seen.add(k); down.add(k); } }
    seen.delete(id); return [...seen].filter(has);
  }
  const release = (groups, t, ids, to) => ids.reduce((g, p) => { const m = LINKS.others(g, {t, p}).find(x => x.t === to); return m ? LINKS.cut(g, m) : g; }, groups);
  return {link, spread, linkedKin, release};
})(typeof LINKS !== 'undefined' ? LINKS : require('./links.js'), typeof MERGE !== 'undefined' ? MERGE : require('./merge.js'));
if (typeof module !== 'undefined') module.exports = FAMILY;
