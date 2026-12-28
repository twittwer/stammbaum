// Ordnet Personen in Generationen an. Reine Funktion, ohne DOM.
const CARD = {w: 226, h: 78};
// size: Platz je Karte quer und längs zur Generationenfolge (für links nach rechts vertauscht)
// birthOf: Zahl zum Sortieren, ab 99990000 unbekannt. Kinder einer Familie stehen immer nach Geburtsdatum
function layoutTree(ids, parentsOf, unions, birthOf, size = CARD) {
  const W = size.w, H = size.h, IN = 44, has = new Set(ids);
  const par = {}, kids = {}, mate = {};
  for (const i of ids) { par[i] = []; kids[i] = []; mate[i] = new Set(); }
  for (const i of ids) for (const p of parentsOf(i)) if (has.has(p) && p !== i) { par[i].push(p); kids[p].push(i); }
  for (const i of ids) kids[i].sort((a, b) => birthOf(a) - birthOf(b));
  const above = i => { const s = new Set(), q = [i]; while (q.length) for (const p of par[q.pop()]) if (!s.has(p)) { s.add(p); q.push(p); } return s; };
  const pair = (a, b) => { if (a !== b && has.has(a) && has.has(b) && !mate[a].has(b) && !above(a).has(b) && !above(b).has(a)) { mate[a].add(b); mate[b].add(a); } };
  for (const [a, b] of unions) pair(a, b);
  for (const i of ids) if (par[i].length > 1) pair(par[i][0], par[i][1]);

  // Familien: gleiche Elternmenge = eine Familie
  const fams = new Map(), fkey = l => [...l].sort().join('|');
  const fam = l => { const k = fkey(l); if (!fams.has(k)) fams.set(k, {parents: [...l], kids: []}); return fams.get(k); };
  for (const i of ids) if (par[i].length) fam(par[i]).kids.push(i);
  for (const a of ids) for (const b of mate[a]) if (a < b) fam([a, b]);

  const pos = {}, seen = new Set(), famList = []; let left = 0, rows = 0;
  const comps = [];
  for (const s of ids) if (!seen.has(s)) {
    const c = [], g = {[s]: 0}, q = [s]; seen.add(s);
    while (q.length) { const i = q.shift(); c.push(i);
      const go = (j, d) => { if (!seen.has(j)) { seen.add(j); g[j] = g[i] + d; q.push(j); } };
      mate[i].forEach(j => go(j, 0)); par[i].forEach(j => go(j, -1)); kids[i].forEach(j => go(j, 1)); }
    comps.push([c, g]);
  }
  comps.sort((a, b) => b[0].length - a[0].length);
  for (const [c, g] of comps) {
    const relax = (g, soft) => { for (let r = 0; r <= c.length + 1; r++) { let ch = false;
      for (const i of c) { for (const p of par[i]) if (g[i] <= g[p]) { g[i] = g[p] + 1; ch = true; }
        if (soft) for (const m of mate[i]) if (g[i] < g[m]) { g[i] = g[m]; ch = true; } }
      if (!ch) return true; } return false; };
    let G = {...g}; if (!relax(G, true)) { G = {...g}; relax(G, false); }
    const lv = [...new Set(c.map(i => G[i]))].sort((a, b) => a - b); for (const i of c) G[i] = lv.indexOf(G[i]);

    // Paare als Blöcke, die zusammenbleiben
    const block = {}, layers = lv.map(() => []);
    const near = i => [...mate[i]].filter(j => G[j] === G[i]);
    for (const s of c) if (!block[s]) {
      const comp = [s], cs = new Set(comp); for (const i of comp) for (const j of near(i)) if (!cs.has(j)) { cs.add(j); comp.push(j); }
      const st = comp.find(i => near(i).length < 2) || s, line = [], done = new Set();
      const walk = i => { done.add(i); line.push(i); near(i).sort((a, b) => near(b).length - near(a).length || 0).reverse().forEach(j => done.has(j) || walk(j)); };
      const hub = comp.reduce((m, i) => near(i).length > near(m).length ? i : m, s);
      if (near(hub).length < 3) walk(st);
      else { // Drei und mehr Partner: abwechselnd rechts und links, Kinderlose nach innen, damit ihre Klammer keine Kinderlinie kreuzt
        const both = i => kids[i].filter(k => par[k].includes(hub)).length; done.add(hub); const sides = [[], []];
        near(hub).sort((a, b) => both(a) - both(b)).forEach((j, n) => { if (done.has(j)) return; line.length = 0; walk(j); sides[n % 2].push(...line); });
        line.length = 0; line.push(...sides[1].reverse(), hub, ...sides[0]); }
      const b = {ids: line, gen: G[s], x: 0, w: line.length * W + (line.length - 1) * IN}; for (const i of line) block[i] = b;
    }
    const off = i => block[i].ids.indexOf(i) * (W + IN) + W / 2, cx = i => block[i].x + off(i);
    const vis = new Set(), put = new Set();
    const visit = i => { if (vis.has(i)) return; vis.add(i); par[i].forEach(visit); const b = block[i]; if (!put.has(b)) { put.add(b); layers[b.gen].push(b); } mate[i].forEach(visit); kids[i].forEach(visit); };
    c.forEach(visit);
    const F = [...fams.values()].filter(f => G[f.parents[0]] !== undefined);
    const adj = f => f.parents.length === 2 && block[f.parents[0]] === block[f.parents[1]] && Math.abs(off(f.parents[0]) - off(f.parents[1])) < W + IN + 1;
    // Partner im selben Block, aber nicht nebeneinander: Klammer unter den Karten dazwischen, Kinder hängen neben dem äußeren Partner
    const far = f => { if (f.parents.length < 2 || block[f.parents[0]] !== block[f.parents[1]] || adj(f)) return null; const [a, b] = f.parents, l = block[a].ids, [h, o] = near(a).length >= near(b).length ? [a, b] : [b, a]; return {hub: h, out: o, dir: Math.sign(l.indexOf(o) - l.indexOf(h)), level: Math.abs(l.indexOf(o) - l.indexOf(h)) - 1}; };
    const src = f => { const e = far(f); return e ? cx(e.out) - e.dir * (W + IN) / 2 : f.parents.reduce((s, p) => s + cx(p), 0) / f.parents.length; };
    const of = {}, up = new Map(); for (const f of F) { for (const k of f.kids) of[k] = f; for (const p of f.parents) { const b = block[p]; if (!up.has(b)) up.set(b, new Set()); up.get(b).add(f); } }
    const down = b => { const v = b.ids.filter(i => of[i]).map(i => src(of[i]) - off(i)); return v; };
    const upw = b => [...(up.get(b) || [])].filter(f => f.kids.length).map(f => { const m = f.kids.reduce((s, k) => s + cx(k), 0) / f.kids.length; return b.x + m - src(f); });
    const mean = v => v.reduce((s, x) => s + x, 0) / v.length;
    const kin = (a, b) => a.ids.some(i => of[i] && b.ids.some(j => of[j] === of[i])) ? 26 : 54;
    const place = (L, want) => { // kleinste Verschiebung bei Mindestabstand (PAV)
      let cum = 0; const st = [];
      L.forEach((b, n) => { if (n) cum += L[n - 1].w + kin(L[n - 1], b); b.cum = cum; const [d, w] = want(b); let e = {s: (d - cum) * w, w, l: [b]};
        while (st.length && st[st.length - 1].s / st[st.length - 1].w > e.s / e.w) { const t = st.pop(); e = {s: t.s + e.s, w: t.w + e.w, l: t.l.concat(e.l)}; } st.push(e); });
      for (const e of st) for (const b of e.l) b.x = e.s / e.w + b.cum; };
    const by = fn => b => { const v = fn(b); return v.length ? [mean(v), v.length] : [b.x, .01]; };
    const both = b => { const v = down(b), u = upw(b), t = v.concat(u); return t.length ? [mean(t), t.length] : [b.x, .01]; };
    const flip = b => { if (b.ids.length < 2) return; const o = b.ids, cost = () => b.ids.reduce((s, i) => s + (of[i] ? Math.abs(src(of[i]) - cx(i)) : 0), 0) + [...(up.get(b) || [])].reduce((s, f) => s + f.kids.reduce((t, k) => t + Math.abs(cx(k) - src(f)), 0), 0);
      const a = cost(); b.ids = [...o].reverse(); if (cost() >= a - 1) b.ids = o; };
    const score = () => { let s = 0; const E = []; for (const f of F) for (const k of f.kids) { const e = [src(f), cx(k), f, G[k], Math.max(...f.parents.map(p => G[p]))]; E.push(e); s += Math.abs(e[0] - e[1]) / 1e4; }
      for (let a = 0; a < E.length; a++) for (let b = a + 1; b < E.length; b++) { const p = E[a], q = E[b]; if (p[2] !== q[2] && p[3] === q[3] && (p[0] - q[0]) * (p[1] - q[1]) < 0) s++; }
      for (const f of F) for (let n = 1; n < f.kids.length; n++) for (let m = 0; m < n; m++) { const a = f.kids[m], b = f.kids[n]; if (birthOf(a) < birthOf(b) && cx(a) > cx(b)) s += birthOf(b) < 99990000 ? 100 : .2; } // Ältere zuerst, ohne Datum möglichst hinten
      return s; };
    const save = () => layers.map(L => L.map(b => [b, [...b.ids], b.x])), load = S => S.forEach((L, g) => { layers[g] = L.map(([b, l, x]) => { b.ids = [...l]; b.x = x; return b; }); });
    layers.forEach(L => place(L, b => [0, 1]));
    let best = null, bs = Infinity; const keep = () => { const s = score(); if (s < bs - 1e-6) { bs = s; best = save(); return true; } return false; };
    keep(); if (!best) best = save();
    // Geschwister mit Datum tauschen ihre Plätze, bis die Reihenfolge stimmt. Heiraten zwei Familien mehrfach untereinander, geht das nicht immer
    const dated = F.map(f => f.kids.filter(k => birthOf(k) < 99990000).sort((a, b) => birthOf(a) - birthOf(b))).filter(l => l.length > 1);
    const elder = L => { for (let r = 0; r < 6; r++) { let ch = false; for (const l of dated) { const bs = [...new Set(l.map(k => block[k]))].filter(b => L.includes(b)); if (bs.length < 2) continue;
      const at = bs.map(b => L.indexOf(b)).sort((a, b) => a - b); at.forEach((n, k) => { if (L[n] !== bs[k]) { L[n] = bs[k]; ch = true; } }); } if (!ch) return; } };
    const order = (L, fn) => { const d = new Map(L.map(b => [b, by(fn)(b)[0] + b.w / 2])); L.sort((a, b) => d.get(a) - d.get(b)); elder(L); place(L, by(fn)); L.forEach(flip); };
    for (let k = 0; k < 14; k++) { for (let g = 1; g < layers.length; g++) order(layers[g], down); keep(); for (let g = layers.length - 2; g >= 0; g--) order(layers[g], upw); keep(); }
    const settle = n => { for (let k = 0; k < n; k++) { for (const L of layers) place(L, both); for (let g = layers.length - 1; g >= 0; g--) place(layers[g], both); } };
    load(best); settle(8); bs = Infinity; keep();
    const mirror = () => { layers.forEach(L => { L.reverse(); L.forEach(b => { b.x = -b.x - b.w; b.ids.reverse(); }); }); keep(); };
    mirror();
    if (c.length <= 90) for (let r = 0, go = true; r < 3 && go; r++) { go = false;
      for (let g = 0; g < layers.length; g++) for (let n = 0; n < layers[g].length; n++) {
        if (n + 1 < layers[g].length) { const L = layers[g]; [L[n], L[n + 1]] = [L[n + 1], L[n]]; settle(2); if (keep()) go = true; else load(best); }
        const b = layers[g][n]; if (b.ids.length > 1) { b.ids.reverse(); settle(1); if (keep()) go = true; else load(best); } } }
    load(best); mirror(); load(best); settle(60);
    let lo = Infinity, hi = -Infinity; for (const i of c) { lo = Math.min(lo, cx(i)); hi = Math.max(hi, cx(i)); }
    for (const i of c) pos[i] = {x: Math.round(cx(i) - lo + left + W / 2), gen: G[i]};
    for (const f of F) famList.push({...f, adj: adj(f), arc: far(f), gap: Math.max(...f.parents.map(p => G[p]))});
    left += hi - lo + W + 90; rows = Math.max(rows, lv.length);
  }
  // Waagerechte Linien verschiedener Familien bekommen eigene Spuren
  const lanes = Array.from({length: rows}, () => []), nth = {};
  const deep = Array(rows).fill(0);
  for (const f of famList) if (f.arc) deep[f.gap] = Math.max(deep[f.gap], f.arc.level);
  for (const f of famList) { const e = f.arc;
    if (e) { const n = 14 * e.level * e.dir; e.xs = {[e.hub]: pos[e.hub].x + n, [e.out]: pos[e.out].x - 14 * e.dir}; }
    f.legs = e ? [pos[e.out].x - e.dir * (W + IN) / 2] : f.adj ? [(pos[f.parents[0]].x + pos[f.parents[1]].x) / 2] : f.parents.map(p => { const n = f.parents.length > 1 ? (nth[p] = (nth[p] || 0) + 1) : 0; return pos[p].x + n * 12; });
    const xs = f.legs.concat(f.kids.map(k => pos[k].x)); f.a = Math.min(...xs); f.b = Math.max(...xs); }
  for (const f of [...famList].sort((p, q) => p.a - q.a)) if (f.kids.length || (!f.adj && !f.arc)) { const L = lanes[f.gap]; let n = L.findIndex(e => e < f.a - 8); if (n < 0) n = L.length; L[n] = f.b; f.lane = n; }
  const top = []; let y = 0; for (let g = 0; g < rows; g++) { top.push(y); y += H + 66 + Math.max(0, deep[g] - 1) * 12 + Math.max(0, lanes[g].length - 1) * 14; }
  for (const i of ids) pos[i].y = top[pos[i].gen];
  for (const f of famList) { f.bus = top[f.gap] + H + 30 + Math.max(0, deep[f.gap] - 1) * 12 + (f.lane || 0) * 14; if (f.arc) f.arc.y = top[f.gap] + H + 13 + (f.arc.level - 1) * 12; }
  return {pos, fams: famList, top, width: Math.max(0, left - 90), height: rows ? top[rows - 1] + H : 0};
}
if (typeof module !== 'undefined') module.exports = {layoutTree, CARD};
