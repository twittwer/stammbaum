const test = require('node:test'), assert = require('node:assert'), F = require('../family.js'), K = require('../links.js'), D = require('../drive.js');
let n = 0; const uid = () => 'neu' + String(++n).padStart(9, '0'), I = c => (c + 'aaaaaaaaaaaa').slice(0, 12), clone = x => JSON.parse(JSON.stringify(x));
// 'ada', 'cem:ada bo' (Eltern), 'ada+bo=married'
const T = (...l) => { const d = {}; for (const s of l) { const u = s.match(/^(\w+)\+(\w+)=(\w+)$/); if (u) d['unions/' + [I(u[1]), I(u[2])].sort().join('~')] = {a: I(u[1]), b: I(u[2]), type: u[3]}; else { const [i, p] = s.split(':'); d['people/' + I(i)] = {first: i.replace(/\d+$/, ''), parents: p ? p.split(' ').map(I) : []}; } } return d; };
const show = d => { const nm = i => d['people/' + i].first; return Object.entries(d).filter(([k]) => /^(people|unions)/.test(k)).map(([k, v]) => k[0] === 'p' ? v.first + (v.parents.length ? ':' + v.parents.map(nm).sort().join('+') : '') : [nm(v.a), nm(v.b)].sort().join('&') + '=' + v.type).sort().join(' '); };
const link = (A, B, a, b, family = true, pick, groups = []) => F.link({A, B, ta: 'A', tb: 'B', a: I(a), b: b && I(b), family, groups, pick, uid});

test('Partner und Kinder kommen in beide Richtungen mit, auch Enkel, Eltern nicht', () => {
  const A = T('opa', 'ada:opa', 'bo', 'cem:ada bo', 'enk:cem', 'ada+bo=married'), B = T('ada2', 'eva:ada2'), r = link(A, B, 'ada', 'ada2');
  assert.equal(show(r.B), 'ada ada&bo=married bo cem:ada+bo enk:cem eva:ada'); assert.equal(show(r.A), 'ada&bo=married ada:opa bo cem:ada+bo enk:cem eva:ada opa'); assert.deepEqual([r.toA.length, r.toB.length], [1, 3]);
});
test('alle Nachkommen samt Partnern', () => { const r = link(T('ada', 'cem:ada', 'uta', 'enk:cem uta', 'cem+uta=partners'), T('ada2'), 'ada', 'ada2'); assert.equal(show(r.B), 'ada cem&uta=partners cem:ada enk:cem+uta uta'); });
test('gleiche Kinder und Partner werden erkannt statt doppelt angelegt', () => {
  const A = T('ada', 'bo', 'cem:ada bo', 'ada+bo=married'), B = T('ada2', 'bo2', 'cem2:ada2 bo2', 'ada2+bo2=divorced'); B['people/' + I('cem2')].job = 'Koch'; const r = link(A, B, 'ada', 'ada2');
  assert.equal(r.toA.length + r.toB.length, 0); assert.equal(r.matches.filter(m => m.on).length, 2); assert.equal(r.A['people/' + I('cem')].job, 'Koch'); assert.deepEqual(r.conflicts.map(c => c.field), ['type']); assert.match(show(r.B), /ada&bo=married/);
  const s = link(A, B, 'ada', 'ada2', true, {[r.conflicts[0].key]: 'b'}); assert.match(show(s.A), /divorced/); const no = link(A, B, 'ada', 'ada2', true, {[`same|${I('cem')}|${I('cem2')}`]: false}); assert.equal(no.toB.length, 1); assert.equal(no.matches.length, 2);
});
test('nur die Person: Familie bleibt getrennt; fehlende Person wird angelegt', () => { const r = link(T('ada', 'cem:ada'), T('ada2'), 'ada', 'ada2', false); assert.equal(show(r.B), 'ada'); const m = link(T('ada', 'cem:ada'), T('zoe'), 'ada', ''); assert.equal(show(m.B), 'ada cem:ada zoe'); });

function world(A = T('opa', 'ada:opa', 'bo', 'cem:ada bo', 'ada+bo=married'), B = T('ada2', 'uma')) {
  const r = link(A, B, 'ada', 'ada2'), w = {A: r.A, B: r.B, g: r.groups, C: {}};
  w.edit = (t, f) => { const old = {...w[t]}, now = clone(w[t]); f(now); w[t] = now; const s = F.spread({t, old, now, groups: w.g, docs: x => w[x], uid}); w.g = s.groups; Object.assign(w, s.docs); return s; }; return w; }
const kid = (id, ...ps) => d => { d['people/' + I(id)] = {first: id, parents: ps.map(I)}; };
test('neues Kind, neuer Partner, geänderte Beziehung wirken im anderen Stammbaum', () => {
  const w = world(); w.edit('A', kid('dora', 'ada', 'bo')); assert.match(show(w.B), /dora:ada\+bo/);
  w.edit('A', d => { kid('kai')(d); d['unions/' + [I('ada'), I('kai')].sort().join('~')] = {a: I('ada'), b: I('kai'), type: 'partners'}; d['unions/' + [I('ada'), I('bo')].sort().join('~')].type = 'divorced'; }); assert.match(show(w.B), /ada&kai=partners/); assert.match(show(w.B), /ada&bo=divorced/);
  w.edit('B', d => { d['people/' + I('fee')] = {first: 'fee', parents: [I('ada2')]}; }); assert.match(show(w.A), /fee:ada( |$)/); assert.match(show(w.A), /ada:opa/);
  assert.deepEqual(Object.keys(w.edit('A', d => { d['people/' + I('opa')].job = 'x'; }).docs), []);
});
test('Löschen und Rückgängig, Verbindung lösen', () => {
  const w = world(), before = show(w.B), was = clone(w.A), s = w.edit('A', d => { delete d['people/' + I('cem')]; }); assert.equal(s.gone.length, 1); assert.doesNotMatch(show(w.B), /cem/); w.edit('A', d => Object.assign(d, was)); assert.equal(show(w.B), before);
  w.edit('A', d => { d['people/' + I('cem')].parents = [I('bo')]; }); assert.match(show(w.B), /cem:bo/); w.edit('A', d => { delete d['unions/' + [I('ada'), I('bo')].sort().join('~')]; }); assert.doesNotMatch(show(w.B), /&/);
});
test('wer dort eigene Verbindungen hat, wird nicht mitgelöscht', () => { const w = world(); w.edit('B', d => { d['people/' + I('stief')] = {first: 'stief', parents: [I('bo')]}; }); assert.doesNotMatch(show(w.A), /stief/); w.edit('A', d => { delete d['people/' + I('bo')]; d['people/' + I('cem')].parents = [I('ada')]; }); assert.match(show(w.B), /stief:bo/); });
test('Person selbst gelöscht: Familie im anderen bleibt', () => { const w = world(), b = show(w.B); w.edit('A', d => { delete d['people/' + I('ada')]; d['people/' + I('cem')].parents = [I('bo')]; }); assert.equal(show(w.B), b); });
test('alle Nachkommen: neue Enkel laufen mit', () => { const w = world(); w.edit('A', kid('enkel', 'cem')); w.edit('A', kid('urenkel', 'enkel')); assert.match(show(w.B), /urenkel:enkel/); });
test('drei Stammbäume in einer Kette', () => { const w = world(); const r = F.link({A: w.B, B: T('ada3'), ta: 'B', tb: 'C', a: I('ada2'), b: I('ada3'), family: true, groups: w.g, uid}); w.B = r.A; w.C = r.B; w.g = r.groups; assert.match(show(w.C), /cem:ada\+bo/); w.edit('A', kid('dora', 'ada')); assert.match(show(w.C), /dora:ada/); w.edit('C', d => { delete d['people/' + I('dora')]; }); assert.doesNotMatch(show(w.A) + show(w.B), /dora/); });
test('zwei Browser kommen unabhängig zum selben Ergebnis', () => { const w = world(), v = {g: w.g, A: w.A, B: w.B}, f = kid('dora', 'ada', 'bo'); const old = w.A, now = clone(old); f(now); const run = () => F.spread({t: 'A', old, now, groups: v.g, docs: x => v[x], uid}); assert.deepEqual(run(), run()); const again = F.spread({t: 'A', old, now, groups: run().groups, docs: x => run().docs[x] || v[x], uid}); assert.deepEqual(again.docs, {}); });
test('Umfang steht in Datei und Abgleich', () => { const {g} = world(), p = D.pairs(g); assert.ok(p.some(x => x.startsWith('+A/'))); assert.deepEqual(D.pairs(D.join(p)), p); const one = K.pack(g, ['A', 'B']); assert.ok(one.flat().some(m => m.f === 1)); assert.equal(K.flag(g, g[0][0], false)[0][0].f, undefined); });
test('Lösen samt Partnern und Nachkommen', () => {
  const w = world(T('opa', 'ada:opa', 'bo', 'cem:ada bo', 'uta', 'enk:cem uta', 'cem+uta=partners', 'ada+bo=married')); w.g = K.connect(w.g, {t: 'A', p: I('opa')}, {t: 'B', p: I('uma')});
  const kin = F.linkedKin(w.A, w.g, 'A', I('ada'), 'B'); assert.deepEqual(kin.sort(), ['bo', 'cem', 'enk', 'uta'].map(I).sort());
  const one = F.release(w.g, 'A', [I('ada')], 'B'); assert.equal(one.length, w.g.length - 1); const all = F.release(w.g, 'A', [I('ada'), ...kin], 'B'); assert.equal(all.length, 1); assert.ok(all[0].some(m => m.p === I('opa')));
  assert.deepEqual(F.linkedKin(w.A, w.g, 'A', I('ada'), 'C'), []);
  w.g = all; const b = show(w.B); w.edit('A', d => { delete d['people/' + I('enk')]; kid('neu', 'cem')(d); }); assert.equal(show(w.B), b); });
