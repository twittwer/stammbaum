// Gemeinsame Datei in einer Nextcloud, erreichbar über einen öffentlichen Freigabelink (WebDAV, ohne Konto).
// Die Nextcloud muss Zugriffe von dieser Seite erlauben, siehe NEXTCLOUD.md. Der Abgleich selbst steckt in drive.js.
const NEXTCLOUD = (() => {
  const PRE = 'nc:', fail = kind => Object.assign(new Error(kind), {kind});
  // 'https://cloud.example/index.php/s/abc?x' -> {id, url, base, token, host} oder null. http nur auf dem eigenen Rechner
  function parse(s) {
    let u; try { u = new URL(String(s || '').trim().replace(/^nc:/, '')); } catch { return null; }
    if (u.username || u.password || (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname)))) return null;
    const m = u.pathname.match(/^(.*?)(?:\/index\.php)?\/s\/([\w-]{3,64})(?:\/(?:download)?)?$/); if (!m) return null;
    const base = u.origin + m[1], url = `${base}/s/${m[2]}`; return {id: PRE + url, url, base, token: m[2], host: u.host};
  }
  const basic = pw => 'Basic ' + btoa(String.fromCharCode(...new TextEncoder().encode('anonymous:' + pw)));
  const PROPS = '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><d:getetag/><d:displayname/><d:resourcetype/><oc:permissions/></d:prop></d:propfind>';
  function api(id, pw) {
    const s = parse(id);
    async function call(method, headers = {}, body, tries = 4) {
      const o = {method, body, cache: 'no-store', credentials: 'omit', headers: {'X-Requested-With': 'XMLHttpRequest', ...headers, ...(pw ? {Authorization: basic(pw)} : {})}}; let r;
      try { r = await fetch(`${s.base}/public.php/dav/files/${s.token}/`, o); }
      catch { // Der Browser sagt nicht, warum. status.php darf jede Seite lesen: antwortet sie, fehlt nur die Freigabe für diese Seite
        let up = false; try { up = (await fetch(s.base + '/status.php', {cache: 'no-store', credentials: 'omit'})).ok; } catch {} throw fail(up ? 'setup' : 'offline'); }
      if (r.status === 423 && tries) { await new Promise(f => setTimeout(f, 200 + Math.random() * 500)); return call(method, headers, body, tries - 1); } // jemand speichert gerade
      if (r.ok) return r; if (r.status === 401) throw fail('login'); if (r.status === 412) throw fail('stale'); if (r.status === 507 || r.status === 413) throw fail('full');
      if (r.status === 403) throw fail(method === 'PUT' ? 'readonly' : 'gone'); if (r.status === 404) throw fail('gone');
      const e = await r.text().catch(() => ''); throw fail(r.status === 429 || /MaxDelay/.test(e) ? 'slow' : r.status === 503 && /NotFound/.test(e) ? 'gone' : 'offline'); // slow: Schutz nach zu vielen Fehlversuchen
    }
    async function meta() {
      const x = new DOMParser().parseFromString(await (await call('PROPFIND', {Depth: '0', 'Content-Type': 'application/xml'}, PROPS)).text(), 'text/xml'), get = n => x.getElementsByTagNameNS('*', n)[0];
      if (get('collection')) throw fail('folder'); const tag = get('getetag')?.textContent; if (!tag) throw fail('offline');
      return {id, name: get('displayname')?.textContent || 'Stammbaum', headRevisionId: tag, webViewLink: s.url, capabilities: {canEdit: /W/.test(get('permissions')?.textContent || '')}};
    }
    // pause: Zwei Fassungen aus derselben Sekunde bekommen in Nextcloud dieselbe Kennung. Deshalb Abstand halten, vor dem Speichern und vor der Kontrolle
    return {pause: 1300, meta, load: async () => (await call('GET')).text(),
      // Nur speichern, wenn seit rev niemand sonst gespeichert hat, sonst 'stale'
      save: async (_, txt, rev) => { const r = await call('PUT', {'Content-Type': 'application/json', 'If-Match': rev}, txt), tag = r.headers.get('etag'); return {headRevisionId: tag && !tag.startsWith('W/') ? tag : null}; }};
  }
  return {parse, api, is: id => String(id).startsWith(PRE)};
})();
if (typeof module !== 'undefined') module.exports = NEXTCLOUD;
