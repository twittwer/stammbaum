// Deutsche Verwandtschaftsbezeichnungen. Reine Funktionen, ohne DOM.
// G: {parents(id) -> [ids], unions: [{a, b, type}], sex(id) -> 'm' | 'f' | sonst}
// Ergebnis: {terms: [Was ist b für a?], path: [ids von a nach b], kind} oder null
const KIN = (() => {
  const word = (m, f, n) => ({m, f, n}), low = s => s[0].toLowerCase() + s.slice(1);
  const map = (t, fn) => word(fn(t.m, 'm'), fn(t.f, 'f'), t.n && fn(t.n, 'n'));
  const ur = (k, t) => k > 0 ? map(t, s => 'Ur' + 'ur'.repeat(k - 1) + low(s)) : t;
  const great = (k, t) => k > 0 ? ur(k - 1, map(t, s => 'Groß' + low(s))) : t;
  const grade = (n, t) => n > 1 ? map(t, s => `${s} ${n}. Grades`) : t;
  const front = (p, t) => map(t, s => p + low(s));
  const say = (t, sex) => t[sex === 'm' || sex === 'f' ? sex : 'n'] || `${t.m} oder ${t.f}`;
  const CHILD = word('Sohn', 'Tochter', 'Kind'), PARENT = word('Vater', 'Mutter', 'Elternteil'), SIB = word('Bruder', 'Schwester');
  const INLAW = word('Schwager', 'Schwägerin');
  const mateWord = type => type === 'separated' ? word('Ex-Partner', 'Ex-Partnerin') : type === 'divorced' ? word('Ex-Mann', 'Ex-Frau') : type === 'married' ? word('Ehemann', 'Ehefrau') : word('Partner', 'Partnerin');

  // up = Schritte von a zum gemeinsamen Vorfahren, down = von dort zu b
  function bloodWord(up, down, half) {
    if (!up) return down === 1 ? CHILD : ur(down - 2, word('Enkel', 'Enkelin', 'Enkelkind'));
    if (!down) return great(up - 1, PARENT);
    if (up === down) return up === 1 ? (half ? front('Halb', SIB) : SIB) : grade(up - 1, word('Cousin', 'Cousine'));
    return down > up ? grade(up, great(down - up - 1, word('Neffe', 'Nichte'))) : grade(down, great(up - down - 1, word('Onkel', 'Tante')));
  }
  function climb(id, G) { const m = new Map([[id, {d: 0, from: null}]]), q = [id]; while (q.length) { const i = q.shift(); for (const p of G.parents(i)) if (!m.has(p)) { m.set(p, {d: m.get(i).d + 1, from: i}); q.push(p); } } return m; }
  function isHalf(a, b, G) { const p = G.parents(a), q = G.parents(b); return p.length > 1 && q.length > 1 && p.filter(x => q.includes(x)).length === 1; }
  function blood(a, b, G) {
    const A = climb(a, G), B = climb(b, G); let best = null;
    for (const [i, {d}] of A) if (B.has(i)) { const e = B.get(i).d; if (!best || d + e < best.up + best.down) best = {top: i, up: d, down: e}; }
    if (!best) return null;
    const l = [], r = []; for (let i = best.top; i !== null; i = A.get(i).from) l.unshift(i); for (let i = B.get(best.top).from; i !== null; i = B.get(i).from) r.push(i);
    return {...best, path: l.concat(r), word: bloodWord(best.up, best.down, best.up === 1 && best.down === 1 && isHalf(a, b, G))};
  }
  function ofPartner({up, down, word: w}) { // Blutsverwandte des eigenen Partners
    if (up === 0 && down === 1) return word('Stiefsohn', 'Stieftochter', 'Stiefkind');
    if (up === 0) return front('Stief', w);
    if (down === 0) return front('Schwieger', w);
    return up === 1 && down === 1 ? INLAW : null;
  }
  function partnerOf({up, down, word: w}) { // Partner der eigenen Blutsverwandten
    if (up === 0) return down === 1 ? word('Schwiegersohn', 'Schwiegertochter', 'Schwiegerkind') : front('Schwieger', w);
    if (down === 0) return front('Stief', w);
    return up === 1 && down === 1 ? INLAW : map(w, (s, x) => (x === 'f' ? 'angeheiratete ' : 'angeheirateter ') + s);
  }
  function kinship(a, b, G) {
    if (a === b) return null;
    const mates = i => G.unions.filter(u => u.type !== 'none' && (u.a === i || u.b === i)).map(u => [u.a === i ? u.b : u.a, u.type]);
    const sex = G.sex(b), terms = [], own = mates(a).find(m => m[0] === b), bl = blood(a, b, G);
    if (own) terms.push(say(mateWord(own[1]), sex)); if (bl) terms.push(say(bl.word, sex));
    if (terms.length) return {terms, path: own ? [a, b] : bl.path, kind: own ? 'partner' : 'blood'};
    const child = G.kids(a).find(k => G.parents(k).includes(b)); if (child) return {terms: [], path: [a, child, b], kind: 'coparent'};
    const c = [], put = (w, path) => { if (w && new Set(path).size === path.length) c.push({w, path}); };
    for (const [p] of mates(a)) { const r = blood(p, b, G); if (r) put(ofPartner(r) || map(r.word, (s, x) => (x === 'f' ? 'angeheiratete ' : 'angeheirateter ') + s), [a, ...r.path]); }
    for (const [p] of mates(b)) { const r = blood(a, p, G); if (r) put(partnerOf(r), [...r.path, b]); }
    if (!c.length) { // zwei Schritte über Partnerschaften
      const SW = word('Schwippschwager', 'Schwippschwägerin'), sibs = i => { const s = new Map(); for (const p of G.parents(i)) for (const k of G.kids(p)) if (k !== i) s.set(k, p); return s; };
      for (const p of G.parents(a)) for (const [m] of mates(p)) if (G.parents(b).includes(m)) put(front('Stief', SIB), [a, p, m, b]);
      for (const [p] of mates(a)) for (const [s, t] of sibs(p)) if (mates(s).some(m => m[0] === b)) put(SW, [a, p, t, s, b]);
      for (const [s, t] of sibs(a)) for (const [m] of mates(s)) if (sibs(m).has(b)) put(SW, [a, t, s, m, sibs(m).get(b), b]);
    }
    if (c.length) { c.sort((x, y) => x.path.length - y.path.length); return {terms: [say(c[0].w, sex)], path: c[0].path, kind: 'inlaw'}; }
    const from = new Map([[a, null]]), q = [a]; // sonst: irgendeine Verbindung
    while (q.length && !from.has(b)) { const i = q.shift(); for (const j of [...G.parents(i), ...mates(i).map(m => m[0]), ...G.kids(i)]) if (!from.has(j)) { from.set(j, i); q.push(j); } }
    if (!from.has(b)) return null;
    const path = []; for (let i = b; i !== null; i = from.get(i)) path.unshift(i);
    return {terms: [], path, kind: 'far'};
  }
  // Was ist b für a, wenn beide direkt verbunden sind (für den Weg)
  const direct = (a, b, G) => { const u = G.unions.find(u => (u.a === a && u.b === b) || (u.a === b && u.b === a)); return say(G.parents(a).includes(b) ? PARENT : G.parents(b).includes(a) ? CHILD : mateWord(u?.type), G.sex(b)); };
  return {kinship, direct, isHalf};
})();
if (typeof module !== 'undefined') module.exports = KIN;
