// Verknüpfte Personen: Gruppen aus Einträgen {t: Stammbaum, p: Person, f: Familie mit abgleichen, siehe family.js}. Reine Funktionen, ohne DOM.
const LINKS = (() => {
  const FIELDS = ['first', 'nick', 'last', 'maiden', 'sex', 'born', 'bornAt', 'died', 'diedAt', 'job', 'note']; // werden abgeglichen; Eltern, Adoption und Partner nicht
  const eq = (x, y) => x.t === y.t && x.p === y.p;
  const valid = l => (Array.isArray(l) ? l : []).filter(g => Array.isArray(g) && g.length > 1 && g.every(m => typeof m?.t === 'string' && typeof m?.p === 'string'));
  const others = (groups, m) => (groups.find(g => g.some(x => eq(x, m))) || []).filter(x => !eq(x, m));
  // Verbindet zwei Personen samt ihren bisherigen Verknüpfungen. null: je Stammbaum ist nur eine Person möglich
  function connect(groups, x, y) {
    const own = m => groups.find(g => g.some(z => eq(z, m))) || [m], a = own(x), b = own(y); if (a === b) return groups;
    const all = [...a, ...b]; if (new Set(all.map(m => m.t)).size < all.length) return null;
    return [...groups.filter(g => g !== a && g !== b), all];
  }
  function flag(groups, m, f) { return groups.map(g => g.some(x => eq(x, m) && (x.f || 0) !== f) ? g.map(x => { if (!eq(x, m)) return x; const n = {t: x.t, p: x.p}; if (f) n.f = f; return n; }) : g); }
  const without = (groups, gone) => groups.map(g => g.filter(m => !gone(m))).filter(g => g.length > 1);
  const cut = (groups, m) => without(groups, x => eq(x, m));
  const dropTree = (groups, t) => without(groups, x => x.t === t);
  // Geänderte gemeinsame Felder zwischen zwei Ständen einer Person: {feld: neuer Wert oder ''}
  const changes = (old, now) => Object.fromEntries(FIELDS.filter(f => (old?.[f] || '') !== (now?.[f] || '')).map(f => [f, now?.[f] || '']));
  function put(p, ch) { const n = {...p}; for (const f in ch) if (ch[f]) n[f] = ch[f]; else delete n[f]; return n; }
  // Alle Stammbäume, die mit t direkt oder über andere verknüpft sind, samt t
  function near(groups, t) { const s = new Set([t]); for (let n = 0; n < s.size;) { n = s.size; for (const g of groups) if (g.some(m => s.has(m.t))) g.forEach(m => s.add(m.t)); } return s; }
  // Für die Datei: t wird zur Position in der Liste der gewählten Stammbäume
  const pack = (groups, trees) => groups.map(g => g.filter(m => trees.includes(m.t)).map(m => ({t: trees.indexOf(m.t), p: m.p, ...(m.f ? {f: m.f} : {})}))).filter(g => g.length > 1);
  // Aus der Datei: maps[t] = {t: neuer Stammbaum, ids: {alte Person: neue}}. Unpassendes wird ausgelassen
  function unpack(list, maps) {
    let out = []; for (const g of Array.isArray(list) ? list : []) { const l = (Array.isArray(g) ? g : []).filter(m => Number.isInteger(m?.t) && maps[m.t] && Object.hasOwn(maps[m.t].ids, String(m.p))).map(m => ({t: maps[m.t].t, p: maps[m.t].ids[m.p], ...(m.f === 1 || m.f === 2 ? {f: m.f} : {})}));
      for (const m of l.slice(1)) out = connect(out, l[0], m) || out; } return out; }
  return {flag, near, pack, unpack, valid, others, connect, cut, dropTree, changes, put};
})();
if (typeof module !== 'undefined') module.exports = LINKS;
