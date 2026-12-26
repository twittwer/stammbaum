const test = require('node:test'), assert = require('node:assert'), {encode, decode, equal} = require('../link.js');
const docs = {'meta/tree': {title: 'Müller & <Söhne>'}, 'people/zz': {first: 'Jörg', born: '1.2.1950', sex: 'm', note: 'Zeile 1\nZeile 2 🌳', parents: []}, 'people/aa': {first: 'Eva', parents: ['zz', 'mm'], adopted: true}, 'people/mm': {maiden: 'Groß', parents: []}, 'unions/mm~zz': {a: 'zz', b: 'mm', type: 'divorced'}};
test('Hin und zurück ohne Verlust', async () => { const s = await encode(docs, {mode: 'up', root: 'aa'}); assert.match(s, /^b1\.[\w-]+$/); const d = await decode(s); assert.ok(equal(d.docs, docs)); assert.equal(d.mode, 'up'); assert.equal(d.docs['people/' + d.root].first, 'Eva'); assert.equal(d.docs['people/' + d.root].parents.length, 2); });
test('erneutes Kodieren ergibt denselben Link', async () => { const s = await encode(docs); assert.equal(await encode((await decode(s)).docs), s); });
test('Änderung wird erkannt', () => assert.ok(!equal(docs, {...docs, 'people/mm': {maiden: 'Klein', parents: []}})));
test('leerer Stammbaum', async () => assert.deepEqual((await decode(await encode({}))).docs, {}));
test('kaputte Links werden abgelehnt', async () => { const s = await encode(docs); for (const x of ['', 'b1.', 'b1.%%%', 'xx', s.slice(0, -12)]) await assert.rejects(decode(x)); });
