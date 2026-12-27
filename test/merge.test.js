const test = require('node:test'), assert = require('node:assert'), M = require('../merge.js');
// 'id: Vorname Nachname Jahr Geschlecht | Eltern'; Paare 'a b art'
const T = (rows, pairs = []) => { const d = {}; for (const [i, r] of Object.entries(rows)) { const [p, ps = ''] = r.split('|'), [first, last, born, sex] = p.trim().split(' ').map(x => x === '-' ? '' : x); d['people/' + i] = {...(first && {first}), ...(last && {last}), ...(born && {born}), ...(sex && {sex}), parents: ps.split(' ').filter(Boolean)}; }
  for (const u of pairs) { const [a, b, type = 'married'] = u.split(' '); d['unions/' + [a, b].sort().join('~')] = {a, b, type}; } return d; };
let n = 0; const uid = () => 'neu' + ++n;
const A = T({f1: 'Anton Falkner 1871 m', f2: 'Anton Falkner 1902 m|f1', e: 'Berta Falkner 1902 f', f3: 'Anton Falkner 1931 m|f2 e', j: 'Clara Brandt 1929 f|f2 e', r: 'Emil Brandt - m'}, ['f2 e', 'j r']);
const B = T({x: 'Clara Brandt 3.4.1929 f|v', v: 'Anton - 1902 m', r: 'Emil Brandt 1925 m', k: 'Kim Brandt 1970|x r', g: 'Gustav Brandt 1899 m', r2: 'Rosa Brandt 1926 f|g'}, ['x r divorced']);

test('gleiche Namen werden über das Geburtsjahr unterschieden', () => { const s = M.suggest(A, B), v = s.filter(o => o.b === 'v'); assert.equal(v[0].a, 'f2'); assert.ok(!v.some(o => o.a === 'f1' || o.a === 'f3')); assert.equal(s.find(o => o.b === 'x').a, 'j'); assert.ok(s.find(o => o.b === 'x').sure); });
test('verschiedenes Geschlecht passt nie', () => assert.equal(M.suggest(T({a: 'Kim Ott 1970 f'}), T({b: 'Kim Ott 1970 m'})).length, 0));
test('mehrdeutige Treffer sind nicht sicher', () => { const s = M.suggest(T({a: 'Anton Ott', b: 'Anton Ott'}), T({c: 'Anton Ott'})); assert.equal(s.length, 2); assert.ok(s.every(o => !o.sure)); });
test('bestätigte Verwandte stützen den Vorschlag', () => { const a = T({p: 'Ida - -', c: 'Tom - 2011|p'}), b = T({q: 'Ida - -', d: 'Tom - 2011|q'}); const o = M.suggest(a, b, {d: 'c'}).find(x => x.b === 'q'); assert.equal(o.a, 'p'); assert.match(o.why.join(), /Kind/); assert.ok(o.sure); });
test('IDs aus Links gelten nicht als dieselbe Person', () => assert.equal(M.suggest(T({p000001: 'Ida Ott 1970'}), T({p000001: 'Tom Kurz 1990'})).length, 0));
test('Zusammenführen: ergänzt, fragt nach, behält Verbindungen', () => {
  const pairs = {x: 'j', v: 'f2', r: 'r'}, m = M.merge(A, B, pairs, {}, uid), P = i => m.docs['people/' + i];
  assert.equal(Object.keys(m.docs).filter(k => k.startsWith('people/')).length, 9); assert.equal(P('j').born, '3.4.1929'); assert.equal(P('r').born, '1925'); assert.deepEqual(P('j').parents, ['f2', 'e']); assert.deepEqual(P('k').parents, ['j', 'r']);
  assert.deepEqual(m.conflicts.map(c => c.field), ['type']); assert.equal(m.docs['unions/j~r'].type, 'married'); assert.equal(M.merge(A, B, pairs, {'unions/j~r': 'b'}, uid).docs['unions/j~r'].type, 'divorced'); assert.equal(m.crowded.length, 0); assert.equal(m.loop, null); });
test('Widerspruch beim Geburtsjahr, Originale unverändert', () => { const a = T({a: 'Ida Ott 1970'}), b = T({b: 'Ida Ott 1971'}), s = JSON.stringify([a, b]); assert.equal(M.merge(a, b, {b: 'a'}, {}, uid).docs['people/a'].born, '1970'); assert.equal(M.merge(a, b, {b: 'a'}, {'a|born': 'b'}, uid).docs['people/a'].born, '1971'); assert.equal(JSON.stringify([a, b]), s); });
test('gleiche ID ohne Zuordnung bleibt eine eigene Person', () => { const m = M.merge(T({p000000: 'Ida Ott'}), T({p000000: 'Tom Kurz', p000001: 'Kim Kurz|p000000'}), {}, {}, uid), l = Object.entries(m.docs); assert.equal(l.length, 3); const leo = l.find(([, p]) => p.first === 'Tom')[0].slice(7); assert.deepEqual(l.find(([, p]) => p.first === 'Kim')[1].parents, [leo]); });
test('mehr als zwei Eltern werden gemeldet', () => { const m = M.merge(T({a: 'A|b c', b: 'B', c: 'C'}), T({x: 'A|y', y: 'Y'}), {x: 'a'}, {}, uid); assert.deepEqual(m.crowded, [{id: 'a', lost: ['y']}]); });
test('Kreis wird erkannt', () => assert.ok(M.merge(T({a: 'A|b', b: 'B'}), T({x: 'A', y: 'B|x'}), {x: 'a', y: 'b'}, {}, uid).loop));
test('Abtrennen: Seiten, Schnitt und Rückweg', () => {
  const D = T({o: 'Opa', m: 'Oma', t: 'Tante|o m', i: 'Ich|o m', f: 'Frau|s', s: 'Svater', k: 'Kind|i f', e: 'Ex', h: 'Halb|i e', z: 'Fremd'}, ['o m', 'i f', 'i e divorced']), b = M.branches(D, 'i');
  assert.deepEqual(b.map(x => x.ids.sort().join()), ['m,o,t', 'f,k,s', 'e,h']); assert.ok(b.every(x => !x.via));
  const {part, rest} = M.split(D, 'i', b[1].ids); assert.deepEqual(Object.keys(part).sort(), ['people/f', 'people/i', 'people/k', 'people/s', 'unions/f~i']); assert.deepEqual(part['people/i'].parents, []); assert.deepEqual(rest['people/i'].parents, ['o', 'm']); assert.ok(rest['people/z'] && !rest['unions/f~i']);
  const s = M.suggest(rest, part); assert.equal(s[0].b, 'i'); const back = M.merge(rest, part, {i: 'i'}, {}, uid).docs; assert.deepEqual(Object.keys(back).sort(), Object.keys(D).sort()); for (const k in D) assert.deepEqual(back[k], D[k]); });
test('verbundene Seiten nennen den Weg', () => { const D = T({o: 'Opa', p: 'Papa|o', t: 'Tante|o', i: 'Ich|p', c: 'Cousine|t', k: 'Kind|i c'}), b = M.branches(D, 'i'); assert.equal(b.length, 1); assert.deepEqual(b[0].via, ['o', 't']); });
test('Spitzname stützt den Vorschlag und wird ergänzt', () => { const a = {'people/a': {first: 'Wilhelmine', nick: 'Minna', last: 'Ott', parents: []}}, b = {'people/b': {first: 'Minna', last: 'Ott', parents: []}}; assert.equal(M.suggest(a, b)[0].a, 'a'); assert.equal(M.merge(b, a, {a: 'b'}, {}, uid).docs['people/b'].nick, 'Minna'); });
