const test = require('node:test'), assert = require('node:assert'), {layoutTree, CARD} = require('../layout.js');
const run = (par, un) => layoutTree(Object.keys(par), i => par[i], un, () => 1);
test('dritter Partner wird mit einer Klammer verbunden, Kinderlose stehen innen', () => {
  const L = run({mitte: [], erster: [], mann: [], zweiter: [], kind1: ['mitte', 'erster'], kind2: ['mitte', 'zweiter']}, [['mitte', 'erster'], ['mitte', 'mann'], ['mitte', 'zweiter']]);
  const arcs = L.fams.filter(f => f.arc); assert.equal(arcs.length, 1); assert.deepEqual([...arcs[0].parents].sort(), ['mitte', 'zweiter']); assert.deepEqual(arcs[0].kids, ['kind2']);
  const x = i => L.pos[i].x; assert.ok((x('mann') - x('mitte')) * (x('mann') - x('zweiter')) < 0);
  assert.ok(arcs[0].arc.y > L.pos.mitte.y + CARD.h && arcs[0].arc.y < arcs[0].bus);
});
test('fünf Partner: alle verbunden, keine Überlappung', () => {
  const un = 'abcde'.split('').map(p => ['x', p]), par = {x: [], a: [], b: [], c: [], d: [], e: [], k1: ['x', 'a'], k2: ['x', 'c'], k3: ['x', 'e']}, L = run(par, un);
  assert.equal(L.fams.filter(f => f.adj).length, 2); assert.equal(L.fams.filter(f => f.arc).length, 3);
  const xs = ['x', ...'abcde'].map(i => L.pos[i].x).sort((a, b) => a - b); xs.forEach((x, n) => assert.ok(!n || x - xs[n - 1] >= CARD.w));
});
