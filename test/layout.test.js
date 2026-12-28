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
test('Kinder stehen nach Geburtsdatum, auch mit Partnern und Schwiegereltern; ohne Datum frei', () => {
  const par = {opa: [], oma: [], c: ['opa', 'oma'], a: ['opa', 'oma'], b: ['opa', 'oma'], x: [], sv: [], sm: [], y: ['sv', 'sm'], z: ['sv', 'sm'], k2: ['a', 'y'], k1: ['a', 'y'], ohne: ['opa', 'oma']}, born = {a: 19500314, b: 19500601, c: 19550000, y: 19520000, z: 19490000, k1: 19800102, k2: 19800103};
  const un = [['opa', 'oma'], ['sv', 'sm'], ['a', 'y'], ['b', 'x']], ids = Object.keys(par), L = layoutTree(ids, i => par[i], un, i => born[i] || 99990000), x = i => L.pos[i].x;
  assert.ok(x('a') < x('b') && x('b') < x('c')); assert.ok(x('z') < x('y')); assert.ok(x('k1') < x('k2')); assert.ok(ids.every(i => Number.isFinite(x(i))));
});
