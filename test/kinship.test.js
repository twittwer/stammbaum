// Start: node --test
const test = require('node:test'), assert = require('node:assert'), {kinship} = require('../kinship.js');
// Name: Geschlecht, Eltern
const T = {opa: 'm', oma: 'f', papa: 'm opa oma', tante: 'f opa oma', mama: 'f mopa', mopa: 'm', ich: 'm papa mama', schwester: 'f papa mama', halb: 'm papa ex', ex: 'f', frau: 'f svater', svater: 'm', schwaegerin: 'f svater', schwipp: 'm',
  onkelA: 'm', cousine: 'f tante onkelA', cousinkind: 'm cousine', sohn: 'm ich frau', enkelin: 'f sohn', urenkel: 'm enkelin', ururenkel: 'm urenkel', schwiegertochter: 'f', nichte: 'f schwester', grossneffe: 'm nichte', uropa: 'm', opa0: '', neuer: 'm', stiefbruder: 'm neuer', fremd: 'x',
  gtante: 'f uropa', gcousin: 'm gtante', gcousin2: 'm gcousin', uururopa: 'm', schwschwager: 'm', schwschwester: 'f swv', swv: 'm', schwesterMann: 'm swv', gegen: 'f', schwiegertochter2: 'f gegen'};
const par = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.split(' ').slice(1)])); par.opa = ['uropa']; par.uropa = ['uururopa'];
const unions = 'opa oma,papa mama,papa ex divorced,mama neuer,ich frau,schwaegerin schwipp,tante onkelA,sohn schwiegertochter2,schwester schwesterMann'.split(',').map(s => { const [a, b, type = 'married'] = s.split(' '); return {a, b, type}; });
const G = {parents: i => par[i], kids: i => Object.keys(par).filter(k => par[k].includes(i)), unions, sex: i => T[i].split(' ')[0]};
const cases = {papa: 'Vater', oma: 'Großmutter', uropa: 'Urgroßvater', uururopa: 'Ururgroßvater', schwester: 'Schwester', halb: 'Halbbruder', tante: 'Tante', onkelA: 'angeheirateter Onkel', cousine: 'Cousine', cousinkind: 'Neffe 2. Grades', gtante: 'Großtante', gcousin: 'Onkel 2. Grades', gcousin2: 'Cousin 2. Grades',
  frau: 'Ehefrau', svater: 'Schwiegervater', schwaegerin: 'Schwägerin', schwesterMann: 'Schwager', schwipp: 'Schwippschwager', schwschwester: 'Schwippschwägerin', sohn: 'Sohn', enkelin: 'Enkelin', urenkel: 'Urenkel', ururenkel: 'Ururenkel', schwiegertochter2: 'Schwiegertochter', nichte: 'Nichte', grossneffe: 'Großneffe', neuer: 'Stiefvater', ex: 'Stiefmutter', stiefbruder: 'Stiefbruder', mopa: 'Großvater'};
for (const [b, want] of Object.entries(cases)) test(`${b} ist ${want}`, () => assert.deepEqual(kinship('ich', b, G).terms, [want]));
test('Gegenrichtung', () => { assert.deepEqual(kinship('cousinkind', 'ich', G).terms, ['Onkel 2. Grades']); assert.deepEqual(kinship('ex', 'papa', G).terms, ['Ex-Mann']); assert.deepEqual(kinship('neuer', 'ich', G).terms, ['Stiefsohn']); });
test('nur entfernt oder gar nicht verbunden', () => { assert.equal(kinship('ich', 'gegen', G).kind, 'far'); assert.equal(kinship('ich', 'fremd', G), null); });
test('Keine Partnerschaft und getrennt', () => {
  const as = type => ({...G, unions: unions.map(u => u.a === 'ich' ? {...u, type} : u)});
  assert.equal(kinship('ich', 'frau', as('none')).kind, 'coparent'); assert.equal(kinship('ich', 'svater', as('none')).kind, 'far');
  assert.deepEqual(kinship('ich', 'frau', as('separated')).terms, ['Ex-Partnerin']);
});
test('ohne Geschlecht', () => assert.deepEqual(kinship('ich', 'tante', {...G, sex: () => ''}).terms, ['Onkel oder Tante']));
test('jeder Weg verbindet Anfang und Ende', () => { for (const b in T) { const r = kinship('ich', b, G); if (r) { assert.equal(r.path[0], 'ich'); assert.equal(r.path.at(-1), b); } } });
