// Verknüpfte Personen: Gruppen aus Einträgen {t: Stammbaum, p: Person}. Reine Funktionen, ohne DOM.
const LINKS = (() => {
  const FIELDS = ['first', 'last', 'maiden', 'sex', 'born', 'bornAt', 'died', 'diedAt', 'job', 'note']; // werden abgeglichen; Eltern, Adoption und Partner nicht
  const eq = (x, y) => x.t === y.t && x.p === y.p;
  const valid = l => (Array.isArray(l) ? l : []).filter(g => Array.isArray(g) && g.length > 1 && g.every(m => typeof m?.t === 'string' && typeof m?.p === 'string'));
  const others = (groups, m) => (groups.find(g => g.some(x => eq(x, m))) || []).filter(x => !eq(x, m));
  // Verbindet zwei Personen samt ihren bisherigen Verknüpfungen. null: je Stammbaum ist nur eine Person möglich
  function connect(groups, x, y) {
    const own = m => groups.find(g => g.some(z => eq(z, m))) || [m], a = own(x), b = own(y); if (a === b) return groups;
    const all = [...a, ...b]; if (new Set(all.map(m => m.t)).size < all.length) return null;
    return [...groups.filter(g => g !== a && g !== b), all];
  }
  const without = (groups, gone) => groups.map(g => g.filter(m => !gone(m))).filter(g => g.length > 1);
  const cut = (groups, m) => without(groups, x => eq(x, m));
  const dropTree = (groups, t) => without(groups, x => x.t === t);
  // Geänderte gemeinsame Felder zwischen zwei Ständen einer Person: {feld: neuer Wert oder ''}
  const changes = (old, now) => Object.fromEntries(FIELDS.filter(f => (old?.[f] || '') !== (now?.[f] || '')).map(f => [f, now?.[f] || '']));
  function put(p, ch) { const n = {...p}; for (const f in ch) if (ch[f]) n[f] = ch[f]; else delete n[f]; return n; }
  return {valid, others, connect, cut, dropTree, changes, put};
})();
if (typeof module !== 'undefined') module.exports = LINKS;
