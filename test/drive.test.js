const test = require('node:test'), assert = require('node:assert'), D = require('../drive.js'), clone = x => JSON.parse(JSON.stringify(x));
let n = 0; const uid = () => 'neu' + String(++n).padStart(9, '0'), id = c => (c + 'aaaaaaaaaaaa').slice(0, 12), T1 = 'baum1aaaaaaa', T2 = 'baum2aaaaaaa';
const read = t => { const d = {}; if (t.title) d['meta/tree'] = {title: t.title}; for (const k in t.people) d['people/' + k] = {...t.people[k]}; for (const u of t.unions) d['unions/' + [u.a, u.b].sort().join('~')] = u; return d; };
const file = d => ({title: d['meta/tree']?.title || '', people: Object.fromEntries(Object.entries(d).filter(([k]) => k.startsWith('people/')).map(([k, p]) => [k.slice(7), p])), unions: Object.entries(d).filter(([k]) => k.startsWith('unions/')).map(([, u]) => u)});
function cloud(txt) { const revs = [{id: 'r1', txt}], f = {revs, edit: true, before: null, saves: 0}; const head = () => revs.at(-1); f.api = {
  meta: async () => ({name: 'F', headRevisionId: head().id, capabilities: {canEdit: f.edit}}), load: async () => head().txt, loadRev: async (_, r) => revs.find(x => x.id === r).txt, revs: async () => revs.map(r => r.id),
  save: async (_, t) => { const b = f.before; f.before = null; if (b) await b(); f.saves++; revs.push({id: 'r' + (revs.length + 1), txt: t}); return {headRevisionId: head().id}; }}; return f; }
function client(trees = {}, groups = []) { const s = {trees: clone(trees), g: groups, c: null, uid, read, file, has: t => !!s.trees[t], docs: t => s.trees[t], put: (t, d) => { s.trees[t] = clone(d); }, groups: () => s.g, setGroups: g => { s.g = g; }, keep: c => { s.c = clone(c); }}; return s; }
const p = (first, more) => ({first, parents: [], ...more}), P = (s, t, i) => s.trees[t]['people/' + id(i)];
const tree = () => ({'people/aaaaaaaaaaaa': p('Ada'), 'people/baaaaaaaaaaa': p('Bo'), 'people/caaaaaaaaaaa': p('Cem', {parents: [id('a')]})});
async function two(trees = {[T1]: tree()}, g = []) { const a = client(trees, g), ca = D.connection('f', Object.keys(trees)), f = cloud(D.write(ca, a)); const b = client(), run = async s => (await D.cycle(clone(s.c), f.api, s)); a.c = ca; b.c = D.connection('f'); await run(a); await run(b); return {a, b, f, run}; }

test('Zweite Person bekommt alle Stammbäume samt Verknüpfungen', async () => {
  const {a, b, f} = await two({[T1]: tree(), [T2]: tree()}, [[{t: T1, p: id('a')}, {t: T2, p: id('b')}]]); assert.deepEqual(b.trees, a.trees); assert.deepEqual(D.pairs(b.g), D.pairs(a.g)); assert.equal(D.pairs(b.g).length, 1); assert.equal(f.saves, 0); });
test('Änderungen von beiden kommen zusammen, danach wird nichts mehr geschrieben', async () => {
  const {a, b, f, run} = await two(); P(a, T1, 'a').born = '1950'; P(b, T1, 'a').job = 'Pilotin'; b.trees[T1]['people/' + id('d')] = p('Dana', {parents: [id('b')]}); await run(a); await run(b); await run(a);
  assert.deepEqual(a.trees, b.trees); assert.equal(P(a, T1, 'a').job, 'Pilotin'); assert.equal(P(b, T1, 'a').born, '1950'); assert.ok(P(a, T1, 'd')); const n = f.saves; await run(a); await run(b); assert.equal(f.saves, n); });
test('Löschen kommt an, ein Gegensatz wird gefragt und danach verteilt', async () => {
  const {a, b, run} = await two(); delete a.trees[T1]['people/' + id('b')]; P(a, T1, 'a').born = '1950'; await run(a); await run(b); assert.ok(!P(b, T1, 'b'));
  P(a, T1, 'a').born = '1951'; P(b, T1, 'a').born = '1952'; await run(a); const r = await run(b); assert.equal(r.state, 'ask'); assert.equal(r.ask[0].id, T1); assert.equal(P(b, T1, 'a').born, '1952');
  b.c.trees[T1] = require('../sync.js').sign(r.ask[0].B); assert.equal((await run(b)).state, 'ok'); await run(a); assert.equal(P(a, T1, 'a').born, '1952'); });
test('Hier gelöscht, dort geändert: Rückfrage. Auffällig viele Löschungen ebenso', async () => {
  const x = await two(); delete x.a.trees[T1]['people/' + id('b')]; P(x.b, T1, 'b').job = 'Koch'; await x.run(x.b); assert.equal((await x.run(x.a)).state, 'ask');
  const big = {}; for (const c of 'abcdefghij') big['people/' + id(c)] = p(c); const y = await two({[T1]: big}); y.a.trees[T1] = {'people/aaaaaaaaaaaa': p('a')}; await y.run(y.a); assert.equal((await y.run(y.b)).state, 'ask'); assert.equal(Object.keys(y.b.trees[T1]).length, 10); });
test('Gleichzeitiges Speichern verliert nichts', async () => {
  const {a, b, f, run} = await two(); P(a, T1, 'a').born = '1950'; P(b, T1, 'b').job = 'Koch'; b.trees[T2] = tree(); b.c.trees[T2] = null; b.g = [[{t: T1, p: id('a')}, {t: T2, p: id('a')}]];
  f.before = () => run(b); await run(a); assert.equal(P(a, T1, 'b').job, 'Koch'); await run(b); await run(a); await run(b); assert.deepEqual(a.trees, b.trees); assert.equal(P(b, T1, 'a').born, '1950'); assert.equal(P(b, T1, 'b').job, 'Koch'); assert.ok(a.trees[T2]); assert.equal(D.pairs(a.g).length, 1); assert.deepEqual(D.pairs(a.g), D.pairs(b.g)); });
test('Bearbeitung während des Speicherns geht beim nächsten Mal mit', async () => {
  const {a, b, f, run} = await two(); P(a, T1, 'a').born = '1950'; f.before = () => { P(a, T1, 'a').job = 'Pilotin'; }; await run(a); await run(b); assert.equal(P(b, T1, 'a').job, 'Pilotin'); });
test('Stammbaum nur hier löschen, für alle herausnehmen, neuer kommt dazu', async () => {
  const {a, b, run} = await two({[T1]: tree(), [T2]: tree()}, [[{t: T1, p: id('a')}, {t: T2, p: id('b')}]]);
  delete a.trees[T2]; a.g = []; P(a, T1, 'a').born = '1950'; await run(a); await run(b); assert.ok(b.trees[T2]); assert.equal(D.pairs(b.g).length, 1); assert.equal(P(b, T1, 'a').born, '1950'); assert.ok(!a.trees[T2]);
  b.c.out = [T2]; delete b.c.trees[T2]; await run(b); assert.ok(b.trees[T2]); assert.deepEqual(b.c.out, []); a.c.off = []; await run(a); assert.ok(!a.trees[T2]);
  const T3 = 'baum3aaaaaaa'; a.trees[T3] = tree(); a.c.trees[T3] = null; await run(a); await run(b); assert.ok(b.trees[T3]); });
test('Verknüpfung lösen und neu setzen, eigene außerhalb bleiben', async () => {
  const g = [[{t: T1, p: id('a')}, {t: T2, p: id('b')}]], {a, b, run} = await two({[T1]: tree(), [T2]: tree()}, g), X = 'privataaaaaa'; b.trees[X] = tree(); b.g = [[...b.g[0], {t: X, p: id('c')}], [{t: X, p: id('a')}, {t: T1, p: id('c')}]];
  await run(b); assert.equal(D.pairs(a.g).length, 1); a.g = [[{t: T1, p: id('b')}, {t: T2, p: id('c')}]]; await run(a); await run(b); assert.ok(D.pairs(b.g).includes(`${T1}/${id('b')}|${T2}/${id('c')}`)); assert.ok(D.pairs(b.g).includes(`${T1}/${id('c')}|${X}/${id('a')}`)); await run(a); assert.ok(!JSON.stringify(a.g).includes(X)); });
test('Nur Leserechte, beschädigte Datei, Papierkorb', async () => {
  const {a, b, f, run} = await two(); f.edit = false; P(b, T1, 'a').job = 'X'; const n = f.saves; assert.equal((await run(b)).state, 'readonly'); assert.equal(f.saves, n);
  f.revs.push({id: 'k', txt: '{'}); await assert.rejects(run(a), {kind: 'bad'}); f.revs.push({id: 'l', txt: '{"format":"stammbaum-sammlung","trees":[{"id":"\\"><img","people":{}}]}'}); await assert.rejects(run(a), {kind: 'bad'}); f.api.meta = async () => ({trashed: true}); await assert.rejects(run(a), {kind: 'gone'}); });
test('Hinzugefügter Stammbaum bleibt, auch wenn jemand anderes zuerst speichert', async () => {
  const {a, b, run} = await two(); a.trees[T2] = tree(); a.c.trees[T2] = null; P(b, T1, 'a').job = 'X'; await run(b); await run(a); await run(b); assert.ok(b.trees[T2]); assert.ok(T2 in a.c.trees); });

// Wie in der App: übernommene Stände wirken über Verknüpfungen mit Familie weiter
const FAM = require('../family.js'), K = require('../links.js');
function live(s) { s.edit = (t, f) => { const old = clone(s.trees[t]), now = clone(old); f(now); s.trees[t] = now; s.go(t, old, now); }; s.go = (t, old, now) => { const r = FAM.spread({t, old, now, groups: s.g, docs: s.docs, uid}); s.g = r.groups; Object.assign(s.trees, r.docs); };
  const put = s.put; s.put = (t, d) => { const was = clone(s.trees[t] || {}); put(t, d); if (Object.keys(was).length) s.go(t, was, s.trees[t]); }; return s; }
async function kin() { const r = FAM.link({A: tree(), B: {['people/' + id('z')]: p('Ada')}, ta: T1, tb: T2, a: id('a'), b: id('z'), family: true, groups: [], uid}), x = await two({[T1]: r.A, [T2]: r.B}, r.groups); live(x.a); live(x.b); return x; }
const names = (s, t) => Object.values(s.trees[t]).map(v => v.first).filter(Boolean).sort().join(' ');
test('Familie: neues Kind kommt überall einmal an, auch bei gleichzeitigen Änderungen', async () => {
  const {a, b, f, run} = await kin(); assert.deepEqual(D.pairs(b.g), D.pairs(a.g)); assert.equal(names(b, T2), 'Ada Cem');
  a.edit(T1, d => { d['people/' + id('d')] = p('Dana', {parents: [id('a')]}); }); b.edit(T2, d => { d['people/' + id('e')] = p('Emil', {parents: [id('z')]}); });
  f.before = () => run(b); for (let i = 0; i < 3; i++) { await run(a); await run(b); } for (const s of [a, b]) { assert.equal(names(s, T1), 'Ada Bo Cem Dana Emil'); assert.equal(names(s, T2), 'Ada Cem Dana Emil'); }
  assert.deepEqual(a.trees, b.trees); assert.deepEqual(D.pairs(a.g), D.pairs(b.g)); const n = f.saves; await run(a); await run(b); assert.equal(f.saves, n);
  a.edit(T1, d => { delete d['people/' + id('d')]; }); await run(a); await run(b); assert.equal(names(b, T2), 'Ada Cem Emil'); assert.equal(names(a, T2), 'Ada Cem Emil'); });
test('Familie: erst lösen, dann löschen wirkt bei anderen nicht über die alte Verknüpfung', async () => {
  const {a, b, run} = await kin(); a.g = K.cut(K.cut(a.g, {t: T2, p: id('z')}), {t: T2, p: id('c')}); a.edit(T1, d => { delete d['people/' + id('c')]; }); await run(a); await run(b); await run(a);
  for (const s of [a, b]) { assert.equal(names(s, T1), 'Ada Bo'); assert.equal(names(s, T2), 'Ada Cem'); } assert.deepEqual(D.pairs(b.g), []); });
