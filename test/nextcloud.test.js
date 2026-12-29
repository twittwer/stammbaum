const test = require('node:test'), assert = require('node:assert'), N = require('../nextcloud.js'), D = require('../drive.js');
test('Freigabelinks erkennen', () => {
  const url = s => N.parse(s)?.url; for (const s of ['https://cloud.example/s/AbC123xyz', ' https://cloud.example/index.php/s/AbC123xyz/ ', 'https://cloud.example/s/AbC123xyz/download?x=1#y', 'nc:https://cloud.example/s/AbC123xyz']) assert.equal(url(s), 'https://cloud.example/s/AbC123xyz');
  const p = N.parse('https://example.org/nextcloud/index.php/s/mein-link'); assert.equal(p.base, 'https://example.org/nextcloud'); assert.equal(p.token, 'mein-link'); assert.ok(N.is(p.id));
  for (const s of ['', 'abc', 'http://cloud.example/s/AbC123', 'javascript:alert(1)//s/abc', 'https://u:p@cloud.example/s/abc123', 'https://cloud.example/f/12', 'https://cloud.example/s/a%2Fb']) assert.equal(N.parse(s), null, s);
});
test('Fehler der Nextcloud werden unterschieden', async () => {
  const old = globalThis.fetch, a = N.api('nc:https://c.example/s/abc123', 'gehéim'), kind = async (f, m = 'load') => { globalThis.fetch = f; try { await a[m]('', 'x', '"1"'); } catch (e) { return e.kind; } }, res = (s, t = '') => async () => new Response(t, {status: s}); let seen;
  try { assert.equal(await kind(res(401)), 'login'); assert.equal(await kind(res(412), 'save'), 'stale'); assert.equal(await kind(res(403), 'save'), 'readonly'); assert.equal(await kind(res(507), 'save'), 'full'); assert.equal(await kind(res(503, 'NotFound: ')), 'gone'); assert.equal(await kind(res(503, 'maintenance')), 'offline'); assert.equal(await kind(res(429)), 'slow'); assert.equal(await kind(res(500, 'MaxDelayReached')), 'slow'); assert.equal(await kind(res(500)), 'offline');
    assert.equal(await kind(async u => { if (/status\.php$/.test(u)) return new Response('{}'); throw new TypeError(); }), 'setup'); assert.equal(await kind(async () => { throw new TypeError(); }), 'offline');
    await kind(async (u, o) => { seen = [u, o]; return new Response(null, {status: 204, headers: {etag: '"2"'}}); }, 'save'); assert.equal(seen[0], 'https://c.example/public.php/dav/files/abc123/'); assert.equal(seen[1].headers['If-Match'], '"1"'); assert.equal(Buffer.from(seen[1].headers.Authorization.slice(6), 'base64').toString(), 'anonymous:gehéim'); assert.equal(seen[1].credentials, 'omit');
  } finally { globalThis.fetch = old; }
});
test('Speicher lehnt überholte Fassung ab: neu lesen, zusammenführen, erneut speichern', async () => {
  let num = 0; const T = 'baum1aaaaaaa', A = 'aaaaaaaaaaaa', f = {rev: 1, txt: ''}, clone = x => JSON.parse(JSON.stringify(x));
  const mk = d => { const s = {t: clone(d), uid: () => 'neu' + String(++num).padStart(9, '0'), read: j => Object.fromEntries(Object.entries(j.people).map(([k, p]) => ['people/' + k, p])), file: d => ({title: '', people: Object.fromEntries(Object.entries(d).map(([k, p]) => [k.slice(7), p])), unions: []}), has: t => t === T && !!s.t, docs: () => s.t, put: (_, d) => { s.t = clone(d); }, groups: () => [], setGroups() {}, keep() {}}; return s; };
  const a = mk({['people/' + A]: {first: 'Ada', parents: []}}), c = D.connection('f', [T]); f.txt = D.write(c, a); let race = true, saves = 0;
  const api = {meta: async () => ({name: 'F', headRevisionId: '"' + f.rev + '"', capabilities: {canEdit: true}}), load: async () => f.txt, save: async (_, txt, rev) => { if (race) { race = false; const j = JSON.parse(f.txt); j.trees[0].people[A].job = 'Pilotin'; f.txt = JSON.stringify(j); f.rev++; } if (rev !== '"' + f.rev + '"') throw Object.assign(new Error(), {kind: 'stale'}); f.txt = txt; f.rev++; saves++; return {headRevisionId: '"' + f.rev + '"'}; }};
  race = false; await D.cycle(c, api, a); race = true; a.t['people/' + A].born = '1950'; const r = await D.cycle(c, api, a);
  assert.equal(r.state, 'ok'); assert.equal(saves, 1); const p = JSON.parse(f.txt).trees[0].people[A]; assert.equal(p.born, '1950'); assert.equal(p.job, 'Pilotin'); assert.equal(a.t['people/' + A].job, 'Pilotin');
  // Im selben Augenblick gespeichert: die eigene Fassung wird ungesehen überschrieben und danach nachgeholt
  const before = JSON.parse(f.txt); before.trees[0].people[A].nick = 'Adi'; before.log = [...before.log, 'fremd']; const plain = api.save; let blind = true; api.save = async (...x) => { const r = await plain(...x); if (blind) { blind = false; f.txt = JSON.stringify(before); f.rev++; } return r; };
  a.t['people/' + A].bornAt = 'Ulm'; await D.cycle(c, api, a); const q = JSON.parse(f.txt).trees[0].people[A]; assert.equal(q.bornAt, 'Ulm'); assert.equal(q.nick, 'Adi'); assert.equal(a.t['people/' + A].bornAt, 'Ulm');
  const n = saves; await D.cycle(c, api, a); assert.equal(saves, n);
});
