// Stammbäume in einer gemeinsamen Datei in Google Drive oder Nextcloud (nextcloud.js). Oben der Abgleich (reine Logik, Zugriffe werden übergeben),
// unten Anmeldung, Dateiauswahl und die Schnittstelle von Drive.
//
// Verbindung c: {id: Datei, name, link, edit, rev: zuletzt gesehene Fassung, trees: {Stammbaum: Abdruck beim letzten Abgleich, null = noch nicht in der Datei},
//   links: Paare beim letzten Abgleich, off: nur hier gelöschte Stammbäume, out: aus der Datei zu nehmende}
// store: {has(t), docs(t), put(t, docs), groups(), setGroups(g), keep(c), read(json) -> docs, file(docs) -> json, uid}
const DRIVE = ((SYNC, LINKS) => {
  const ID = SYNC.KEEP, eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), fail = kind => Object.assign(new Error(kind), {kind});

  // ---- Verknüpfungen als Paare 'baum/person|baum/person', dazu '+baum/person' (Partner und Kinder mit abgleichen) und '++…' (alle Nachkommen) ----
  const at = m => m.t + '/' + m.p, un = s => { const [t, p] = s.replace(/^\++/, '').split('/'); return {t, p}; };
  function pairs(groups, ok = () => true) { const out = new Set(); for (const g of groups) { const l = g.filter(ok).map(at).sort(); l.forEach((x, n) => l.slice(n + 1).forEach(y => out.add(x + '|' + y))); if (l.length > 1) for (const m of g.filter(ok)) if (m.f) out.add('+'.repeat(m.f) + at(m)); } return [...out].sort(); }
  const join = list => list.filter(k => k[0] === '+').sort().reverse().reduce((g, k) => LINKS.flag(g, un(k), k[1] === '+' ? 2 : 1), list.filter(k => k[0] !== '+').reduce((g, k) => LINKS.connect(g, ...k.split('|').map(un)) || g, []));
  // Was eine Seite seit dem letzten Abgleich gelöst hat, bleibt gelöst; Neues von beiden kommt dazu
  const mergePairs = (base, a, b) => [...new Set([...a, ...b])].filter(k => !base.includes(k) || (a.includes(k) && b.includes(k))).sort();

  // ---- Datei ----
  function parse(txt, store) {
    let j; try { j = JSON.parse(txt); } catch { throw fail('bad'); }
    if (j?.format !== 'stammbaum-sammlung' || !Array.isArray(j.trees) || !j.trees.length) throw fail('bad');
    const raw = {}, trees = {}; for (const t of j.trees) { if (!ID.test(t?.id) || !t.people || typeof t.people !== 'object' || !Object.keys(t.people).every(k => ID.test(k))) throw fail('bad'); raw[t.id] = t; trees[t.id] = store.read(t); }
    const ids = j.trees.map(t => t.id), groups = (Array.isArray(j.links) ? j.links : []).map(g => (Array.isArray(g) ? g : []).map(m => ({t: ids[m?.t], p: String(m?.p), ...(m?.f === 1 || m?.f === 2 ? {f: m.f} : {})})).filter(m => m.t && trees[m.t]['people/' + m.p]));
    return {raw, trees, pairs: pairs(groups), log: (Array.isArray(j.log) ? j.log : []).filter(x => typeof x === 'string').slice(-40)};
  }
  const here = (c, store) => Object.keys(c.trees).filter(t => store.has(t));
  const mine = (c, store) => { const l = here(c, store), D = {}; return pairs(store.groups(), m => l.includes(m.t) && (D[m.t] ||= store.docs(m.t))['people/' + m.p]); };
  const dirty = (c, store) => c.out.length > 0 || here(c, store).some(t => !eq(SYNC.sign(store.docs(t)), c.trees[t])) || !eq(mine(c, store), c.links);
  function write(c, store, file, log) { // file: letzter Stand, nur für hier gelöschte Stammbäume nötig
    const ids = here(c, store), off = file ? c.off.filter(t => file.raw[t]) : [], all = [...ids, ...off], trees = [...ids.map(t => ({id: t, ...store.file(store.docs(t))})), ...off.map(t => file.raw[t])];
    const g = join([...mine(c, store), ...(file ? file.pairs.filter(k => k.split('|').some(x => off.includes(un(x).t))) : [])]);
    return JSON.stringify({format: 'stammbaum-sammlung', trees, links: LINKS.pack(g, all), ...(log ? {log} : {})}, null, 1);
  }

  // Stand der Datei übernehmen. -> Stammbäume, bei denen jemand entscheiden muss: [{id, B, sig, pick}]
  function take(c, file, store, base, quiet) {
    const ask = [];
    for (const [t, B] of Object.entries(file.trees)) {
      if (c.off.includes(t) || c.out.includes(t)) continue;
      if (!store.has(t)) { if (!quiet) { store.put(t, B); c.trees[t] = SYNC.sign(B); } continue; }
      const A = store.docs(t), sb = SYNC.sign(B), done = () => { if (!quiet) c.trees[t] = sb; }; if (eq(SYNC.sign(A), sb)) { done(); continue; }
      const sig = base[t] || SYNC.base(A, B), tw = SYNC.twins(A, B), pick = {}; let r = SYNC.merge(A, B, tw, sig, pick, store.uid);
      const plain = r.gone.filter(g => !g.changed), total = Object.keys(A).filter(k => k.startsWith('people/')).length;
      if (plain.length <= 5 || plain.length * 3 <= total) { for (const g of plain) pick[g.key] = 'b'; r = SYNC.merge(A, B, tw, sig, pick, store.uid); } // auffällig viele Löschungen: lieber fragen
      if (!quiet && (r.conflicts.length || r.back.length || r.loop || r.gone.some(g => pick[g.key] !== 'b'))) { ask.push({id: t, B, sig, pick}); continue; }
      if (r.loop) continue; if (!eq(SYNC.sign(r.docs), SYNC.sign(A))) store.put(t, r.docs); done();
    }
    if (!quiet) for (const t of Object.keys(c.trees)) if (!file.trees[t] && c.trees[t]) delete c.trees[t]; // jemand hat ihn aus der Datei genommen: hier bleibt er
    return ask;
  }
  // Dort gelöste Verknüpfungen zuerst lösen, sonst wirken danach übernommene Änderungen noch über sie weiter
  function freeLinks(c, file, store, base) {
    const has = new Set(file.pairs.map(k => k.replace(/^\++/, '+'))), a = mine(c, store), gone = base.filter(k => a.includes(k) && !has.has(k.replace(/^\++/, '+')) && k.split('|').every(x => file.trees[un(x).t]));
    if (gone.length) store.setGroups(join(pairs(store.groups()).filter(k => !gone.includes(k))));
  }
  function takeLinks(c, file, store, base) {
    const on = here(c, store), D = {}, ok = k => k.split('|').every(x => { const m = un(x); return on.includes(m.t) && (D[m.t] ||= store.docs(m.t))['people/' + m.p]; });
    const a = mine(c, store), b = file.pairs.filter(ok), now = mergePairs(base.filter(ok), a, b); if (!eq(now, a)) store.setGroups(join([...pairs(store.groups()).filter(k => !a.includes(k)), ...now]));
  }

  // Speicher ohne Verlauf (Nextcloud): Er lehnt überholte Fassungen ab, lässt beim Speichern im selben Augenblick aber selten doch beide durch.
  // Deshalb steht jede Speicherung in 'log' der Datei. Fehlt eine eigene (c.own), hat sie jemand ungesehen überschrieben: Dann gilt wieder der Stand davor, und die eigenen Änderungen gehen erneut mit
  function recover(c, file) {
    const l = (c.own || []).filter(o => o.at > Date.now() - 6e5), o = l.find(o => !file.log.includes(o.id)); c.own = o ? [] : l; c.log = file.log; if (!o) return;
    c.trees = Object.fromEntries(Object.keys(c.trees).map(t => [t, o.trees[t] ?? null])); c.links = o.links; c.out = [...new Set([...c.out, ...o.out])];
  }

  // Ein Abgleich: lesen, zusammenführen, schreiben. -> {state: 'ok'|'ask'|'readonly', ask}
  async function cycle(c, api, store) {
    for (const t of Object.keys(c.trees)) if (!store.has(t)) { delete c.trees[t]; c.off.push(t); store.keep(c); }
    let seen = 0; const rest = ms => ms > 0 && new Promise(f => setTimeout(f, ms));
    for (let n = 0; n < 5; n++) {
      const m = await api.meta(c.id); if (m.trashed) throw fail('gone'); let file = null; Object.assign(c, {name: m.name, link: m.webViewLink || '', edit: m.capabilities?.canEdit !== false});
      if (m.headRevisionId !== c.rev) { file = parse(await api.load(c.id), store); store.calm?.(); if (!api.revs) { seen = Date.now(); recover(c, file); }
        freeLinks(c, file, store, c.links); const ask = take(c, file, store, c.trees); if (ask.length) { store.keep(c); return {state: 'ask', ask}; }
        takeLinks(c, file, store, c.links); c.links = file.pairs.filter(k => k.split('|').every(x => un(x).t in c.trees)); c.rev = m.headRevisionId; store.keep(c); }
      if (!dirty(c, store)) { store.keep(c); return {state: 'ok'}; } if (!c.edit) { store.keep(c); return {state: 'readonly'}; }
      if (!file && c.off.length) file = parse(await api.load(c.id), store);
      if (api.pause && seen) await rest(seen + api.pause - Date.now());
      const was = {rev: c.rev, trees: c.trees, links: c.links}, sid = api.revs ? null : store.uid(), log = sid && [...(c.log || []), sid].slice(-40), txt = write(c, store, file, log), trees = Object.fromEntries(here(c, store).map(t => [t, SYNC.sign(store.docs(t))])), links = mine(c, store), out = c.out;
      let r; try { r = await api.save(c.id, txt, c.rev); } catch (e) { if (e.kind === 'stale') continue; throw e; } // jemand war schneller: neu lesen
      Object.assign(c, {rev: r.headRevisionId, trees, links, out: c.out.filter(t => !out.includes(t))}); store.keep(c);
      // Hat jemand genau dazwischen gespeichert? Drive kennt kein „nur wenn unverändert“, behält aber jede Fassung. Übersehene Fassungen
      // nachholen und im nächsten Durchlauf erneut speichern. Bei derselben Angabe gilt dann die zuletzt gespeicherte.
      if (!api.revs) { c.own = [...(c.own || []), {id: sid, at: Date.now(), trees: was.trees, links: was.links, out}].slice(-3); c.log = log; c.rev = null; store.keep(c); await rest(api.pause); continue; } // rev null: noch einmal lesen und prüfen
      const revs = await api.revs(c.id), i = revs.indexOf(was.rev), j = revs.indexOf(r.headRevisionId);
      for (const x of i >= 0 && j > i ? revs.slice(i + 1, j) : []) { const f = parse(await api.loadRev(c.id, x), store); store.calm?.();
        for (const t in f.trees) if (!(t in c.trees) && !c.off.includes(t) && !(t in was.trees) && !out.includes(t) && !store.has(t)) { store.put(t, f.trees[t]); c.trees[t] = null; } // dort neu dazugekommen
        freeLinks(c, f, store, was.links); take(c, f, store, was.trees, true); takeLinks(c, f, store, was.links); store.keep(c); }
    }
    return {state: dirty(c, store) ? 'offline' : 'ok'};
  }
  const connection = (id, trees = [], extra) => ({id, name: '', link: '', edit: true, rev: null, trees: Object.fromEntries(trees.map(t => [t, null])), links: [], off: [], out: [], ...extra});

  // ---- Google ----
  const SCOPE = 'https://www.googleapis.com/auth/drive.file', API = 'https://www.googleapis.com/', TOKEN = 'stammbaum:drive-token'; // Zugriff nur auf Dateien, die hier angelegt oder ausgewählt wurden
  const scripts = {}, script = src => scripts[src] ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete scripts[src]; s.remove(); no(fail('offline')); }; document.head.append(s); });
  const prepare = () => script('https://accounts.google.com/gsi/client');
  function token() { try { const t = JSON.parse(sessionStorage.getItem(TOKEN)); return t && t.until > Date.now() ? t.t : null; } catch { return null; } }
  const forget = () => { try { sessionStorage.removeItem(TOKEN); } catch {} };
  // Öffnet Googles Fenster; nur direkt nach einem Klick aufrufen, sonst blockiert es der Browser
  async function login(client, hint) {
    await prepare();
    return new Promise((ok, no) => google.accounts.oauth2.initTokenClient({client_id: client, scope: SCOPE, prompt: '', ...(hint ? {login_hint: hint} : {}),
      callback: r => { if (r.error || !r.access_token) return no(fail('denied')); if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return no(fail('scope')); try { sessionStorage.setItem(TOKEN, JSON.stringify({t: r.access_token, until: Date.now() + (r.expires_in - 60) * 1000})); } catch {} ok(); },
      error_callback: e => no(fail(e.type === 'popup_failed_to_open' ? 'blocked' : 'closed'))}).requestAccessToken());
  }
  async function pick(g, file) { // -> Datei-ID oder null
    await script('https://apis.google.com/js/api.js'); await new Promise((ok, no) => gapi.load('picker', {callback: ok, onerror: () => no(fail('offline'))}));
    const G = google.picker, view = () => new G.DocsView(G.ViewId.DOCS).setMimeTypes('application/json').setMode(G.DocsViewMode.LIST);
    return new Promise(ok => { const b = new G.PickerBuilder().setOAuthToken(token()).setDeveloperKey(g.key).setAppId(g.client.split('-')[0]).setLocale('de').setTitle(file ? 'Bitte die geteilte Datei auswählen' : 'Stammbaum-Datei auswählen');
      const v = view(); if (file && v.setFileIds) b.addView(v.setFileIds(file)); else b.addView(v.setIncludeFolders(true)).addView(view().setOwnedByMe(false));
      b.setCallback(r => { if (r.action === G.Action.PICKED) ok(r.docs[0].id); else if (r.action === G.Action.CANCEL) ok(null); }).build().setVisible(true); });
  }
  async function call(url, o = {}) {
    const t = token(); if (!t) throw fail('login'); let r; try { r = await fetch(API + url, {cache: 'no-store', ...o, headers: {...o.headers, Authorization: 'Bearer ' + t}}); } catch { throw fail('offline'); }
    if (r.ok) return r; if (r.status === 401) { forget(); throw fail('login'); } if (r.status === 404) throw fail('gone');
    if (r.status === 403) { const e = await r.text().catch(() => ''); throw fail(/rateLimit|quota/i.test(e) && !/storageQuota/i.test(e) ? 'offline' : /storageQuota/i.test(e) ? 'full' : /accessNotConfigured|SERVICE_DISABLED/.test(e) ? 'setup' : 'gone'); } throw fail('offline');
  }
  const META = 'id,name,headRevisionId,trashed,webViewLink,capabilities(canEdit)', enc = encodeURIComponent, all = 'supportsAllDrives=true';
  const api = {
    meta: async id => (await call(`drive/v3/files/${enc(id)}?${all}&fields=${META}`)).json(),
    load: async id => (await call(`drive/v3/files/${enc(id)}?${all}&alt=media`)).text(),
    loadRev: async (id, r) => (await call(`drive/v3/files/${enc(id)}/revisions/${enc(r)}?alt=media`)).text(),
    revs: async id => { const out = []; let p = ''; do { const j = await (await call(`drive/v3/files/${enc(id)}/revisions?pageSize=1000&fields=nextPageToken,revisions(id)${p && '&pageToken=' + enc(p)}`)).json(); out.push(...(j.revisions || []).map(x => x.id)); p = j.nextPageToken || ''; } while (p); return out; },
    save: async (id, txt) => (await call(`upload/drive/v3/files/${enc(id)}?${all}&uploadType=media&fields=${META}`, {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: txt})).json(),
    create: async (name, txt) => { const b = 'stammbaum' + Math.random().toString(36).slice(2); return (await call(`upload/drive/v3/files?uploadType=multipart&fields=${META}`, {method: 'POST', headers: {'Content-Type': 'multipart/related; boundary=' + b},
      body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({name, mimeType: 'application/json'})}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${txt}\r\n--${b}--`})).json(); },
    user: async () => (await (await call('drive/v3/about?fields=user(emailAddress)')).json()).user?.emailAddress || ''
  };
  return {pairs, join, mergePairs, parse, write, dirty, cycle, connection, prepare, token, forget, login, pick, api};
})(typeof SYNC !== 'undefined' ? SYNC : require('./sync.js'), typeof LINKS !== 'undefined' ? LINKS : require('./links.js'));
if (typeof module !== 'undefined') module.exports = DRIVE;
