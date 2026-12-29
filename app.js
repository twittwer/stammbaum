{
const $ = i => document.getElementById(i), svg = $('svg'), aside = $('aside'), dlg = $('dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const FIELDS = ['first', 'nick', 'last', 'maiden', 'sex', 'born', 'bornAt', 'died', 'diedAt', 'job', 'note'];
const TYPES = {none: 'Keine Partnerschaft', partner: 'Partnerschaft', separated: 'Getrennte Partnerschaft', married: 'Verheiratet', divorced: 'Geschieden'};
const typeOptions = on => Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === on ? 'selected' : ''}>${t}</option>`).join('');
// Geschlecht: drei Knöpfe, ein Klick auf den aktiven hebt die Wahl auf. Der Wert steht im versteckten Feld.
const SEXES = [['f', 'weiblich', '<circle cx="12" cy="8.5" r="5.5"/><path d="M12 14v8M8.5 18.5h7"/>'], ['m', 'männlich', '<circle cx="9.5" cy="14.5" r="5.5"/><path d="M13.5 10.5 21 3M15.5 3H21v5.5"/>'],
  ['x', 'divers', '<circle cx="12" cy="12" r="4"/><path d="M12 16v6.5M9.5 19.8h5M15 9l5.5-5.5M16.5 3.5h4v4M9 9 3.5 3.5M7.5 3.5h-4v4M5 8l3-3"/>']];
// Knopf im Feld Geburtsname; per CSS nur sichtbar, solange es leer und ein Nachname da ist
const COPY = '<button type="button" class="copy" data-copy aria-label="Nachnamen als Geburtsnamen übernehmen" title="Nachnamen als Geburtsnamen übernehmen"><svg viewBox="0 0 24 24"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/><path d="M16 4h2a2 2 0 0 1 2 2v4"/><path d="M21 14H11"/><path d="m15 10-4 4 4 4"/></svg></button>';
const sexField = (id, v, off = '') => `<div class="sex" role="group" aria-label="Geschlecht">Geschlecht<input type="hidden" id="${id}" value="${esc(v)}"><div>${SEXES.map(([k, t, d]) => `<button type="button" data-sex="${k}" aria-pressed="${k === v}" aria-label="${t}" title="${t}" ${off}><svg viewBox="0 0 24 24">${d}</svg></button>`).join('')}</div></div>`;
const syncSex = box => { const v = box.querySelector('input').value; box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.sex === v)); };

// ---- Daten: ein Dokument je Person und je Paar, Pfad -> Objekt ----
let own = {}, demo = null, server = {}, ready = false, readonly = false, db = null, downloads = null;
const pending = new Map(), flying = new Set();
let past = [], future = [], sel = null, root = null, mode = 'all', L = null, view = {x: 0, y: 0, k: 1}, fitted = false;
let side = false; try { side = localStorage.getItem('stammbaum:side') === '1'; } catch {} // true: von links nach rechts
let kin = null; // null: aus, sonst Liste mit 0 bis 2 gewählten Personen
const docs = () => demo || own;
const canEdit = () => !!demo || (ready && !readonly);
const same = (a, b) => { const s = o => o ? JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]])) : ''; return s(a) === s(b); };
const P = id => docs()['people/' + id];
const people = () => Object.keys(docs()).filter(k => k.startsWith('people/')).map(k => k.slice(7));
const unions = () => Object.entries(docs()).filter(([k, u]) => k.startsWith('unions/') && P(u.a) && P(u.b));
const parents = id => { const l = P(id)?.parents; return Array.isArray(l) ? [...new Set(l)].filter(p => p !== id && P(p)).slice(0, 2) : []; };
const kids = id => people().filter(k => parents(k).includes(id)).sort((a, b) => birth(a) - birth(b));
const ukey = (a, b) => 'unions/' + [a, b].sort().join('~');
const mates = id => [...new Set([...unions().flatMap(([, u]) => u.a === id ? [u.b] : u.b === id ? [u.a] : []), ...kids(id).flatMap(k => parents(k)).filter(p => p !== id)])];
const reach = (id, next) => { const s = new Set(), q = [id]; while (q.length) for (const n of next(q.pop())) if (!s.has(n)) { s.add(n); q.push(n); } return s; };
const kidMap = () => { const m = {}; for (const i of people()) for (const p of parents(i)) (m[p] ||= []).push(i); return i => m[i] || []; };
const name = id => { const p = P(id); return p ? [p.first || p.nick, p.last].filter(Boolean).join(' ') || 'Ohne Namen' : ''; };
const year = s => (String(s || '').match(/\b\d{4}\b/) || [])[0];
const yr = id => +(year(P(id)?.born) || 9999);
const birth = id => AGE.order(P(id)?.born);
const life = p => { const a = AGE.age(p.born, p.died); return [p.born && '* ' + (year(p.born) || p.born), p.died && ('† ' + (year(p.died) || '')).trim()].filter(Boolean).join('   ') + (a ? ` (${a.about ? 'ca. ' : ''}${a.years})` : ''); };
const ageText = p => { const a = AGE.age(p.born, p.died); if (!a) return ''; const n = `${a.about ? 'etwa ' : ''}${a.years} ${a.years === 1 ? 'Jahr' : 'Jahre'} alt`; return p.died ? 'Wurde ' + n : n[0].toUpperCase() + n.slice(1); };

function commit(ch, tag) {
  if (!canEdit()) return toast(readonly ? 'Du hast hier nur Leserechte.' : 'Der Stammbaum lädt noch.');
  const D = docs(), ops = Object.entries(ch).map(([k, v]) => [k, D[k] ?? null, v]).filter(o => !same(o[1], o[2]));
  if (!ops.length) return;
  const last = past[past.length - 1];
  if (tag && last?.tag === tag && Date.now() - last.t < 4000 && ops.every(o => last.ops.some(l => l[0] === o[0]))) { for (const o of ops) last.ops.find(l => l[0] === o[0])[2] = o[2]; last.t = Date.now(); }
  else past.push({ops, tag, t: Date.now()});
  if (past.length > 200) past.shift();
  future = []; apply(ops.map(o => [o[0], o[2]]));
}
let still = false, goneIn = []; // still: beim Abtrennen nichts weitergeben; goneIn: Stammbäume, in denen zuletzt jemand mitgelöscht wurde
function apply(list) {
  const D = docs();
  const was = {...D}, met = []; // geänderte Personen, für die Verknüpfungen
  for (let [k, v] of list) { const id = k.startsWith('people/') && k.slice(7), old = D[k];
    if (id && v && !old && linked2(id)) v = LINKS.put(v, LINKS.changes(v, linked2(id))); // wiederhergestellt: Stand der verknüpften Person gilt
    if (id && v && old) met.push([id, old, v]);
    if (v) D[k] = v; else delete D[k]; if (!demo) pending.set(k, v); }
  if (!demo) { if (db) pump(); else { saveTree(); pending.clear(); met.forEach(m => mirror(...m)); try { goneIn = still ? [] : spreadFamily(tree, was, own); } catch (e) { if (!e.kind) throw e; } } }
  render();
}
function step(from, to, i) { flush(); cut = null; const e = from.pop(); if (!e) return panel(); to.push(e); e.tag = null; apply(e.ops.map(o => [o[0], o[i]])); panel(); }
const undo = () => step(past, future, 1), redo = () => step(future, past, 2);

// ---- Speichern ----
// Außerhalb von Claude (z. B. GitHub Pages) lädt der Browser Dateien direkt herunter
const alone = !window.claude?.use;
if (alone) {
  downloads = {save: async ({filename, data}) => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data])); a.href = u; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000); }};
  document.querySelector('[data-f=ged]').textContent = 'GEDCOM (.ged)';
}
// ---- Mehrere Stammbäume im Browser (ohne Datenbank) ----
// stammbaum:list = [{id, name, n, src}], stammbaum:cur = id, stammbaum:t:<id> = Dokumente
let tree = null;
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
let onWrite = () => {};
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); onWrite(k); return true; } catch { toast('Speichern ist fehlgeschlagen. Der Browserspeicher ist voll oder gesperrt.'); return false; } };
const trees = () => { const l = read('stammbaum:list'); return Array.isArray(l) ? l.filter(t => t?.id) : []; };
const treeDocs = id => { const d = read('stammbaum:t:' + id); return d && typeof d === 'object' && !Array.isArray(d) ? d : {}; };
const count = d => Object.keys(d).filter(k => k.startsWith('people/')).length;
const isEmpty = d => !count(d) && !d['meta/tree']?.title;
function treeName(d) { if (d['meta/tree']?.title) return d['meta/tree'].title; const p = Object.entries(d).find(([k]) => k.startsWith('people/'))?.[1]; const n = p && [p.first || p.nick, p.last].filter(Boolean).join(' '); return n ? 'Stammbaum mit ' + n : 'Leerer Stammbaum'; }
function putTree(id, d, src) { // erst die Daten, dann das Verzeichnis
  if (!write('stammbaum:t:' + id, d)) return false; const l = trees(), e = l.find(t => t.id === id), n = {...e, id, name: treeName(d), n: count(d), ...(src ? {src} : {})};
  return write('stammbaum:list', e ? l.map(t => t.id === id ? n : t) : [...l, n]);
}
const saveTree = () => { putTree(tree, own); write('stammbaum:cur', tree); };
function dropTree(id) { write('stammbaum:list', trees().filter(t => t.id !== id)); const g = groups(), n = LINKS.dropTree(g, id); if (n.flat().length < g.flat().length) write('stammbaum:links', n); try { localStorage.removeItem('stammbaum:t:' + id); } catch {} }
function firstTree() {
  const old = read('stammbaum-v1'); // Daten der früheren Version mit nur einem Stammbaum
  if (old && typeof old === 'object') { const id = uid(); if (isEmpty(old) || putTree(id, old)) { if (!isEmpty(old)) write('stammbaum:cur', id); try { localStorage.removeItem('stammbaum-v1'); } catch {} } }
  const l = trees(), cur = read('stammbaum:cur'); tree = (l.find(t => t.id === cur) || l[0])?.id || uid(); own = treeDocs(tree);
}
function openTree(id, d) {
  flush(); if (id !== tree && tree && isEmpty(own)) dropTree(tree);
  tree = id; own = d || treeDocs(id); write('stammbaum:cur', id); demo = null; sel = null; kin = null; cut = null; root = null; mode = 'all'; past = []; future = []; fitted = false; L = null; svg.innerHTML = '';
  if (dlg.open) dlg.close(); render(); panel();
}
function addTree(d = {}, src) { flush(); const id = uid(); if (!isEmpty(d)) putTree(id, d, src); openTree(id, d); }
function treeMenu() {
  const l = trees(); $('treelist').innerHTML = l.map(t => { const on = t.id === tree && !demo; return `<div class="t"><button data-tree="${esc(t.id)}" ${on ? 'aria-current="true"' : ''}>${esc(t.name)}<small>${t.n === 1 ? '1 Person' : (+t.n || 0) + ' Personen'}${on ? ', geöffnet' : ''}</small></button><button class="icon" data-kill="${esc(t.id)}" aria-label="${esc(t.name)} löschen" title="Löschen">${BIN}</button></div>`; }).join('') + '<button data-tree="">Neuer Stammbaum</button>';
}
function killTree(id) {
  const t = trees().find(t => t.id === id); if (!t) return;
  confirmBox(`„${t.name}“ löschen?`, `Dieser Stammbaum mit ${t.n === 1 ? 'einer Person' : t.n + ' Personen'} wird aus diesem Browser entfernt. ${conOf(id) ? 'In der gemeinsamen Datei in Google Drive bleibt er für die anderen erhalten.' : 'Das lässt sich nicht rückgängig machen.'}`, [['Löschen', () => { flush(); dropTree(id); if (id === tree) { const n = trees()[0]?.id; own = {}; tree = null; openTree(n || uid()); } else { render(); panel(); } toast('Stammbaum gelöscht.'); }]]);
}
addEventListener('storage', e => { if (!db && e.key === 'stammbaum:links' && !demo) { render(); if (!aside.contains(document.activeElement)) panel(); } // derselbe Stammbaum in einem anderen Tab geändert
  if (db || !tree || e.key !== 'stammbaum:t:' + tree || !e.newValue) return; own = treeDocs(tree); past = []; future = []; cut = null; if (!demo) { render(); if (!aside.contains(document.activeElement)) panel(); } });
let fails = 0, wait = 0;
function pump() {
  status(); if (wait || readonly) return;
  for (const [k, v] of pending) { if (flying.size >= 4) break; if (flying.has(k)) continue;
    flying.add(k); const ref = db.doc(k);
    (v ? ref.set(v) : ref.delete()).then(() => { fails = 0; if (v) server[k] = v; else delete server[k]; if (pending.get(k) === v) pending.delete(k); }, e => {
      if (e?.code === 'invalid_argument') { readonly = true; pending.clear(); own = {...server}; past = []; future = []; toast('Das konnte nicht gespeichert werden. Du hast hier nur Leserechte.'); render(); panel(); return; }
      fails++; if (e?.code === 'quota_exceeded') toast('Der Speicher ist voll. Bitte Personen löschen.');
      if (!wait && fails < 8) wait = setTimeout(() => { wait = 0; pump(); }, 1500 * fails + Math.random() * 800); else if (!wait) wait = -1;
    }).finally(() => { flying.delete(k); pump(); }); }
}
function status() {
  const s = $('state'); let t = ''; s.classList.remove('ask'); if (ready && cloudStatus(s)) return;
  if (demo) t = ''; else if (!ready) t = slow ? 'Die Daten sind gerade nicht erreichbar.' : 'Stammbaum wird geladen …';
  else if (!db) t = 'In diesem Browser gespeichert'; else if (readonly) t = 'Nur Ansicht';
  else if (wait === -1) t = 'Nicht gespeichert'; else if (pending.size) t = 'Speichert …'; else if (past.length) t = 'Gespeichert';
  s.textContent = t; s.hidden = !t;
  if (wait === -1) { const b = document.createElement('button'); b.textContent = 'Erneut versuchen'; b.onclick = () => { wait = 0; fails = 0; pump(); }; s.append(b); }
}
let slow = false;
async function boot() {
  status();
  const timer = setTimeout(() => { slow = true; status(); }, 10000);
  if (window.claude?.use) { claude.use('downloads').then(d => { downloads = d; }).catch(() => {}); db = await claude.use('db').catch(() => null); }
  if (!db) { clearTimeout(timer); firstTree(); ready = true; render(); panel(); return; }
  const got = new Set();
  const feed = pre => [s => {
    for (const k in server) if (k.startsWith(pre)) delete server[k];
    for (const d of s.docs) server[pre + d.id] = d.data();
    if (!s.metadata.fromCache) got.add(pre);
    if (got.size === 3 && !ready) { ready = true; clearTimeout(timer); }
    const next = {...server}; for (const [k, v] of pending) if (v) next[k] = v; else delete next[k];
    const diff = Object.keys({...own, ...next}).some(k => !same(own[k], next[k])); own = next;
    if (!demo && (diff || got.has(pre))) { if (diff || !L || $('start').hidden === !people().length) render(); if (diff && !aside.contains(document.activeElement)) panel(); } status();
  }, () => { clearTimeout(timer); slow = true; ready = false; status(); toast('Die Verbindung zum Speicher ist abgebrochen. Bitte die Seite neu öffnen.'); }];
  for (const c of ['people', 'unions', 'meta']) db.collection(c).onSnapshot(...feed(c + '/'));
}

// ---- Zeichnen ----
const LIVE = {ground: 'var(--ground)', band: 'var(--band)', line: 'var(--line)', card: 'var(--card)', move: 'var(--move)', ink: 'var(--ink)', soft: 'var(--soft)', red: 'var(--red)', ring: 'var(--ring)', font: '"Alegreya Sans","Trebuchet MS",sans-serif'};
const PAPER = {ground: '#cfe4ad', band: '#c1da9b', line: '#275437', card: '#ffffff', move: '#ffffff', ink: '#14291c', soft: '#4d6353', red: '#c4203f', ring: '#8a5a00', font: 'Arial,Helvetica,sans-serif'};
const HUES = ['#1f6b46', '#a3324a', '#2b5c99', '#94570d', '#6b4594', '#0f6d77', '#7c5a2e', '#b0416f', '#4d661a', '#3d3a8c'];
const GREY = '#5b6b60';
const pen = document.createElement('canvas').getContext('2d');
// Avatarfarbe: je Familienname eine Farbe, Geburtsname vor Nachname, grau ohne beide
const family = p => (p.maiden || p.last || '').trim();
function hues() { const l = [...new Set(people().map(i => family(P(i)).toLowerCase()))].filter(Boolean).sort(); return p => { const n = l.indexOf(family(p).toLowerCase()); return n < 0 ? GREY : HUES[n % HUES.length]; }; }
function hueNote(id) { const p = P(id), e = $('p-hue'); if (!p || !e) return; e.innerHTML = `<i style="background:${hues()(p)}"></i><span>${family(p) ? `Farbe der Familie ${esc(family(p))}, nach dem ${p.maiden ? 'Geburtsnamen' : 'Nachnamen'}` : 'Grau, weil Nachname und Geburtsname fehlen'}</span>`; }
function clip(t, font, w) { pen.font = font; t = String(t); if (pen.measureText(t).width <= w) return t; while (t && pen.measureText(t + '…').width > w) t = t.slice(0, -1); return t.trimEnd() + '…'; }
function shown() {
  const all = people(); if (mode === 'all' || !P(root)) return all;
  const s = new Set([root]); // up: Vorfahren, down: Nachkommen samt Partnern, both: beides
  if (mode !== 'up') { for (const i of reach(root, kidMap())) s.add(i); for (const i of [...s]) mates(i).forEach(m => s.add(m)); }
  if (mode !== 'down') for (const i of reach(root, parents)) s.add(i);
  return all.filter(i => s.has(i));
}
function compute() {
  const ids = shown().sort((a, b) => birth(a) - birth(b) || (a < b ? -1 : 1));
  L = layoutTree(ids, parents, unions().map(([, u]) => [u.a, u.b]), birth, side ? {w: CARD.h, h: CARD.w} : CARD); L.ids = ids;
  // at: obere Mitte jeder Karte auf dem Bild. Von links nach rechts sind x und y der Anordnung vertauscht.
  L.at = Object.fromEntries(ids.map(i => { const p = L.pos[i]; return [i, side ? {x: p.y + CARD.w / 2, y: p.x - CARD.h / 2} : {x: p.x, y: p.y}]; })); [L.W, L.H] = side ? [L.height, L.width] : [L.width, L.height];
}
function elbow(x0, y0, x1, y1, yb) {
  const d = x1 - x0; if (Math.abs(d) < 1) return `M${x0} ${y0}V${y1}`;
  const r = Math.min(9, Math.abs(d) / 2, Math.abs(yb - y0), Math.abs(y1 - yb)), s = Math.sign(d);
  return `M${x0} ${y0}V${yb - r}Q${x0} ${yb} ${x0 + s * r} ${yb}H${x1 - s * r}Q${x1} ${yb} ${x1} ${yb + r}V${y1}`;
}
const G = () => ({parents, kids: kidMap(), unions: unions().map(([, u]) => u), sex: i => P(i)?.sex});
const way = () => kin?.length === 2 ? KIN.kinship(kin[0], kin[1], G()) : null;
function drawing(C, live) {
  const trail = live && way()?.path || [], onWay = (a, b) => trail.some((i, n) => (i === a && trail[n + 1] === b) || (i === b && trail[n + 1] === a));
  const rings = [], [W, H] = side ? [CARD.h, CARD.w] : [CARD.w, CARD.h], U = Object.fromEntries(unions().map(([, u]) => [ukey(u.a, u.b), u.type])), o = [];
  const hue = hues();
  o.push(side ? '<g transform="matrix(0 1 1 0 0 0)">' : '<g>'); // Linien und Streifen in Koordinaten der Anordnung
  L.top.forEach((y, g) => { if (g % 2 === 0) o.push(`<rect x="${live ? -50000 : -50}" y="${y - 28}" width="${live ? 100000 : Math.max(L.width, 300) + 100}" height="${(L.top[g + 1] ?? y + H + 56) - y}" fill="${C.band}"/>`); });
  const path = (d, x = '') => o.push(`<path d="${d}" fill="none" stroke="${C.line}" stroke-width="2.5" stroke-linecap="round" ${x}/>`);
  for (const f of L.fams) {
    const [a, b] = f.parents, type = b && (U[ukey(a, b)] || 'none'), loose = type === 'none' ? 'stroke-dasharray="6 6"' : ''; // gestrichelt: keine Partnerschaft
    const slash = (x, y) => { if (['married', 'divorced', 'separated'].includes(type)) rings.push([x, y, L.pos[a].gen, type]); }; let y0;
    if (f.adj) { const y = L.pos[a].y + H / 2, l = Math.min(L.pos[a].x, L.pos[b].x) + W / 2, r = Math.max(L.pos[a].x, L.pos[b].x) - W / 2; path(`M${l} ${y}H${r}`, loose); y0 = y; slash(f.legs[0], y); }
    else if (f.arc) { const e = f.arc, l = e.xs[e.hub], r = e.xs[e.out], q = 8 * e.dir, z = L.pos[a].y + H; path(`M${l} ${z}V${e.y - 8}Q${l} ${e.y} ${l + q} ${e.y}H${r - q}Q${r} ${e.y} ${r} ${e.y - 8}V${z}`, loose); y0 = e.y; slash((l + f.legs[0]) / 2, y0); }
    else if (f.parents.length > 1) { const m = f.legs[1]; path(`M${f.legs[0]} ${L.pos[a].y + H}V${f.bus}H${m}V${L.pos[b].y + H}`, loose); y0 = f.bus; slash((f.legs[0] + m) / 2, y0); }
    else y0 = L.pos[a].y + H;
    const x0 = f.legs.length < 2 ? f.legs[0] : (f.legs[0] + f.legs[1]) / 2;
    for (const k of f.kids) path(elbow(x0, y0, L.pos[k].x, L.pos[k].y, f.bus), P(k).adopted ? 'stroke-dasharray="2 7"' : '');
  }
  // Weg zwischen zwei Personen über die übrigen Linien legen
  if (trail.length) { const line = d => o.push(`<path d="${d}" fill="none" stroke="${C.red}" stroke-width="5" stroke-linecap="round"/>`), H2 = H / 2;
    for (const f of L.fams) { const [a, b] = f.parents, x0 = f.legs.length < 2 ? f.legs[0] : (f.legs[0] + f.legs[1]) / 2, y0 = f.arc ? f.arc.y : f.adj ? L.pos[a].y + H2 : b ? f.bus : L.pos[a].y + H;
      const leg = p => { const n = f.parents.indexOf(p); if (f.arc) line(`M${f.arc.xs[p]} ${L.pos[p].y + H}V${y0}H${x0}`); else if (f.adj) line(`M${L.pos[p].x} ${y0}H${x0}`); else if (b) line(`M${f.legs[n]} ${L.pos[p].y + H}V${f.bus}H${x0}`); };
      if (b && onWay(a, b)) { leg(a); leg(b); }
      for (const k of f.kids) for (const p of f.parents) if (onWay(k, p)) { line(elbow(x0, y0, L.pos[k].x, L.pos[k].y, f.bus)); leg(p); } } }
  // Zeichen über den Linien: Eheringe, bei Geschiedenen rot durchgestrichen, bei Getrennten nur der rote Strich; auf einem Feld in der Farbe der Generation
  for (const [x, y, g, t] of rings) o.push(`<g fill="none" stroke="${t === 'divorced' ? C.soft : C.ring}" stroke-width="2.4">${t === 'separated' ? '' : `<rect x="${x - 13}" y="${y - 9}" width="26" height="18" rx="9" fill="${g % 2 ? C.ground : C.band}" stroke="none"/><circle cx="${x - 4.5}" cy="${y}" r="6.5"/><circle cx="${x + 4.5}" cy="${y}" r="6.5"/>`}${t === 'married' ? '' : `<path d="M${x - 11} ${y + 10}L${x + 11} ${y - 10}" stroke="${C.red}" stroke-width="3" stroke-linecap="round"/>`}</g>`);
  o.push('</g>');
  const B = CARD.w, T = CARD.h, go = live && cut ? moving() : new Set();
  for (const i of L.ids) {
    const p = P(i), {x, y} = L.at[i], on = live && (i === sel || trail.includes(i) || !!kin?.includes(i));
    const F = (s, w) => `${w} ${s}px ${C.font}`, tx = -B / 2 + 60, tw = B - 70;
    const sur = [p.last, p.maiden && p.maiden !== p.last && 'geb. ' + p.maiden].filter(Boolean).join(' '), l = life(p);
    const call = [p.nick && `„${p.nick}“`, p.first].filter(Boolean).join(' ') || (sur ? '' : 'Ohne Namen'); // Spitzname vorn, damit er beim Kürzen stehen bleibt
    const rows = [[call, 17, 700, C.ink], [sur, 15, 400, C.ink], [l, 14, 400, C.soft]].filter(r => r[0]), hh = rows.length * 20;
    const ini = ((p.first || p.nick || '')[0] || '') + ((p.last || '')[0] || '') || '?';
    o.push(`<g transform="translate(${x} ${y})" ${live ? `class="p" data-id="${esc(i)}" tabindex="0" role="button" aria-pressed="${on}" aria-label="${esc([name(i), p.first && p.nick && `genannt ${p.nick}`, l].filter(Boolean).join(', '))}"` : ''}>${live ? `<title>${esc([p.first, p.nick && `„${p.nick}“`, sur].filter(Boolean).join(' ') || call)}</title>` : ''}
<rect class="c" x="${-B / 2}" width="${B}" height="${T}" rx="9" fill="${go.has(i) ? C.move : C.card}" stroke="${on ? C.red : go.has(i) ? C.ring : C.line}" stroke-width="${on ? 4 : go.has(i) ? 3 : 1.2}"/>
<circle cx="${-B / 2 + 31}" cy="${T / 2}" r="20" fill="${hue(p)}"/><text x="${-B / 2 + 31}" y="${T / 2 + 5.5}" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">${esc(ini.toUpperCase())}</text>`
      + rows.map((r, k) => `<text x="${tx}" y="${T / 2 - hh / 2 + 15 + k * 20}" font-size="${r[1]}" font-weight="${r[2]}" fill="${r[3]}" xml:space="preserve">${esc(clip(r[0], F(r[1], r[2]), tw))}</text>`).join('') + '</g>');
  }
  if (live && !cut && !kin) for (const i of L.ids) if (linked[i]) { const {x, y} = L.at[i], t = linked[i].length > 1 ? `In ${linked[i].length} anderen Stammbäumen` : `Öffnen in „${linked[i][0].name}“`;
    o.push(`<g class="add" data-jump="${esc(i)}" role="button" tabindex="0" aria-label="${esc(name(i))}: ${esc(t)}" transform="translate(${x + B / 2 - 20} ${y})"><title>${esc(t)}</title><circle r="20" fill="transparent"/><circle class="c" r="14" fill="${C.card}" stroke="${C.line}" stroke-width="1.6"/><g transform="translate(-8.4 -8.4) scale(.7)" fill="none" stroke="${C.ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${CHAIN}</g></g>`); }
  if (live && sel && !cut && L.at[sel] && canEdit()) { const {x, y} = L.at[sel];
    const b = (k, dx, dy, t) => o.push(`<g class="add" data-add="${k}" role="button" aria-label="${t}" transform="translate(${x + dx} ${y + dy})"><title>${t}</title><circle r="20" fill="transparent"/><circle r="13" fill="${C.red}"/><path d="M-6 0H6M0 -6V6" stroke="var(--redink)" stroke-width="2.5" stroke-linecap="round"/></g>`);
    if (parents(sel).length < 2) b('parent', side ? -B / 2 : 0, side ? T / 2 : 0, 'Elternteil hinzufügen'); b('partner', side ? 0 : B / 2, side ? T : T / 2, 'Partner hinzufügen'); b('child', side ? B / 2 : 0, side ? T / 2 : T, 'Kind hinzufügen'); }
  return o.join('');
}
const cam = () => $('cam')?.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
function render() {
  if (cut && !P(cut.id)) cut = null;
  if (kin) { kin = kin.filter(P); const w = way(); if (w && mode !== 'all') { const s = new Set(shown()); if (w.path.some(i => !s.has(i))) mode = 'all'; } }
  const old = sel && L?.at[sel], real = people().length, foc = document.activeElement?.dataset?.id;
  if (sel && !P(sel)) { sel = null; }
  if (mode !== 'all' && !P(root)) { mode = 'all'; }
  linked = linkMap(); queueUrl();
  if (!sel && !aside.hidden) panel();
  const blank = !real && ready && !demo; $('start').hidden = !blank; svg.classList.toggle('ghost', blank);
  document.querySelector('.zoom').hidden = blank;
  if (blank) { demo = sample(); const s = sel; sel = null; compute(); svg.innerHTML = `<g id="cam">${drawing(LIVE, false)}</g>`; demo = null; sel = s; svg.setAttribute('aria-hidden', 'true'); fit(); L = null; fitted = false; }
  else { svg.removeAttribute('aria-hidden'); compute();
    if (old && L.at[sel]) { view.x += (old.x - L.at[sel].x) * view.k; view.y += (old.y - L.at[sel].y) * view.k; }
    svg.innerHTML = `<g id="cam" font-family='${LIVE.font}'>${drawing(LIVE, true)}</g>`; cam();
    if (real && !fitted) { fit(); fitted = true; }
    if (foc) [...svg.querySelectorAll('.p')].find(e => e.dataset.id === foc)?.focus({preventScroll: true}); }
  $('undo').disabled = !past.length; $('redo').disabled = !future.length; $('note').hidden = !demo; $('new').disabled = !canEdit();
  const t = docs()['meta/tree']?.title || ''; if (document.activeElement !== $('title')) $('title').value = t; $('title').readOnly = !canEdit(); $('tname').textContent = t || (people().length ? treeName(docs()) : ready ? 'Neuer Stammbaum' : 'Stammbaum');
  $('turn').setAttribute('aria-pressed', side); $('turn').title = side ? 'Von oben nach unten zeichnen' : 'Von links nach rechts zeichnen'; $('turn').setAttribute('aria-label', $('turn').title);
  kinBox(); $('focus').hidden = mode === 'all'; if (mode !== 'all') $('focus-t').textContent = `Nur ${{up: 'Vorfahren', down: 'Nachkommen', both: 'Vorfahren und Nachkommen'}[mode]} von ${name(root)}`;
  status();
}
function fit() { const r = svg.getBoundingClientRect(); if (!L || !r.width) return; const k = Math.min(1.25, (r.width - 48) / (L.W || 1), (r.height - 110) / (L.H || 1)); view = {k: Math.max(.05, k), x: 0, y: 0}; view.x = (r.width - L.W * view.k) / 2; view.y = (r.height - L.H * view.k) / 2; cam(); }
function zoom(f, x, y) { const r = svg.getBoundingClientRect(); x ??= r.width / 2; y ??= r.height / 2; const k = Math.min(3, Math.max(.05, view.k * f)); f = k / view.k; view = {k, x: x - (x - view.x) * f, y: y - (y - view.y) * f}; cam(); }
function show(id) { // Karte ins Bild holen
  const p = L?.at[id]; if (!p) return; const r = svg.getBoundingClientRect(); if (view.k < .55) zoom(.8 / view.k);
  const x = view.x + p.x * view.k, y = view.y + (p.y + CARD.h / 2) * view.k, mx = CARD.w / 2 * view.k + 20, my = CARD.h / 2 * view.k + 20;
  if (x < mx || x > r.width - mx) view.x += r.width / 2 - x; if (y < my || y > r.height - my) view.y += r.height / 2 - y; cam(); }
// ---- Verwandtschaft zweier Personen ----
function kinBox() {
  const e = $('kin'); e.hidden = !kin; $('rel').setAttribute('aria-pressed', !!kin); $('rel').disabled = !kin && people().length < 2; $('state').style.visibility = kin ? 'hidden' : ''; if (!kin) return;
  const [a, b] = kin; let h;
  if (!a) h = '<b>Erste Person anklicken</b><p>Danach die zweite, dann erscheint hier ihre Verwandtschaft.</p>';
  else if (!b) h = `<b>${esc(name(a))} und …</b><p>Jetzt die zweite Person anklicken.</p>`;
  else { const g = G(), w = KIN.kinship(a, b, g), v = KIN.kinship(b, a, g);
    if (!w) h = `<b>${esc(name(a))} und ${esc(name(b))} sind nicht verbunden</b><p>Im Stammbaum gibt es keinen Weg zwischen ihnen.</p>`;
    else if (w.kind === 'coparent') h = `<b>${esc(name(a))} und ${esc(name(b))} haben ein gemeinsames Kind</b><p>Eine Partnerschaft ist nicht eingetragen. Kind: ${esc(name(w.path[1]))}</p>`;
    else { const say = (r, x, y) => `<b>${esc(name(x))} ist ${esc(r.terms.join(' und zugleich '))} von ${esc(name(y))}</b>`, steps = w.path.slice(1).map((i, n) => `${KIN.direct(w.path[n], i, g)} ${P(i).first || name(i)}`), notes = [];
      if (w.path.some((i, n) => n && ((P(i).adopted && parents(i).includes(w.path[n - 1])) || (P(w.path[n - 1]).adopted && parents(w.path[n - 1]).includes(i))))) notes.push('Der Weg führt über eine Adoption oder Pflege.');
      if (w.kind !== 'partner' && w.path.some((i, n) => n && !parents(i).includes(w.path[n - 1]) && !parents(w.path[n - 1]).includes(i) && ['divorced', 'separated'].includes(docs()[ukey(i, w.path[n - 1])]?.type))) notes.push('Der Weg führt über eine geschiedene Ehe oder getrennte Partnerschaft.');
      h = (w.terms.length ? say(w, b, a) + say(v, a, b) : `<b>${esc(name(a))} und ${esc(name(b))} sind nur entfernt über Partnerschaften verbunden</b>`) + (steps.length > 1 ? `<p>Von ${esc(P(a).first || name(a))} aus: ${esc(steps.join(', '))}</p>` : '') + notes.map(n => `<p>${n}</p>`).join(''); } }
  e.innerHTML = `<div>${h}</div><button class="icon" id="kin-x" aria-label="Verwandtschaft beenden">${X}</button>`;
}
function setKin(l) { flush(); cut = null; kin = l; if (kin) sel = null; render(); if (kin?.[0]) show(kin.at(-1)); }
function pickKin(id) { if (!id || !P(id)) return; setKin(kin.length === 1 && kin[0] !== id ? [kin[0], id] : [id]); }
function turn(on) { flush(); side = on; try { localStorage.setItem('stammbaum:side', on ? '1' : '0'); } catch {} render(); fit(); }
$('turn').onclick = () => turn(!side);
$('kin').onclick = e => { if (e.target.closest('#kin-x')) setKin(null); };
$('rel').onclick = () => setKin(kin ? null : sel ? [sel] : []);

function select(id) { if (cut) { if (id) toggleCut(cut.parts.findIndex(b => b.ids.includes(id))); return; } if (kin) return pickKin(id); flush(); sel = id; if (id && !L?.pos[id] && P(id)) mode = 'all'; render(); panel(); if (id) show(id); }

// Ausschnitt: alle Personen oder nur Vorfahren/Nachkommen der ausgewählten
function setMode(m) { flush(); if (m !== 'all') root = sel; mode = m; render(); panel(); fit(); }

// ---- Seitenleiste ----
let timer = 0;
function flush() { if (timer) { clearTimeout(timer); timer = 0; saveForm(); } }
function saveForm() { const id = aside.dataset.id, p = P(id); if (!p) return; const n = {...p}; for (const f of FIELDS) { const e = $('f-' + f); if (e) n[f] = e.value.trim(); } const a = $('f-adopted'); if (a) n.adopted = a.checked;
  for (const k in n) if (n[k] === '' || n[k] === false) delete n[k]; commit({['people/' + id]: n}, 'form' + id); $('p-name').textContent = name(id); $('p-age').textContent = ageText(P(id)); hueNote(id); warn(id); }
function warn(id) { const y = yr(id), w = []; if (y < 9999) { for (const p of parents(id)) if (yr(p) < 9999 && yr(p) + 12 > y) w.push(`Bitte prüfen: ${name(p)} ist ${yr(p)} geboren, das passt nicht zur Elternschaft.`); const d = +year(P(id).died); if (d && d < y) w.push('Bitte prüfen: Das Sterbejahr liegt vor dem Geburtsjahr.'); } const e = $('p-warn'); if (e) { e.textContent = w.join(' '); e.hidden = !w.length; } }
const X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>'; // nur zum Schließen
const BIN = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>'; // zum Löschen
function panel() {
  if (cut) return cutPanel();
  const p = P(sel); const was = aside.hidden; aside.hidden = !p; if (!p) { aside.dataset.id = ''; return; }
  const top = aside.dataset.id === sel ? aside.scrollTop : 0; aside.dataset.id = sel; const ed = canEdit(), ro = ed ? '' : 'disabled';
  const inp = (f, t, c = '', ph = '') => `<label class="${c}">${t}<input id="f-${f}" value="${esc(p[f])}" placeholder="${ph}" autocomplete="off" ${ro}></label>`;
  const row = (id, sub, extra, kind) => `<div class="rel"><button class="n" data-go="${esc(id)}">${esc(name(id))}<small>${esc(sub || life(P(id)))}</small></button>${extra || ''}${ed ? `<button class="icon" data-cut="${kind}" data-id="${esc(id)}" aria-label="Verbindung zu ${esc(name(id))} löschen" title="Verbindung löschen">${BIN}</button>` : ''}</div>`;
  const ps = parents(sel), sib = ps.length ? people().filter(i => i !== sel && parents(i).some(q => ps.includes(q))) : [];
  const add = (k, t, off) => ed ? `<button data-add="${k}" ${off ? 'disabled' : ''}>${t}</button>` : '';
  aside.innerHTML = `<div class="top"><div><h2 id="p-name">${esc(name(sel))}</h2><p id="p-age">${esc(ageText(p))}</p></div><button class="icon" id="close" aria-label="Schließen">${X}</button></div>
<div class="g">${add('parent', 'Elternteil', ps.length > 1)}${add('partner', 'Partner')}${add('child', 'Kind')}${add('sibling', 'Geschwister', !ps.length)}</div>
<p class="warn" id="p-warn" hidden></p>
<h3>Angaben</h3><div class="g">${inp('first', 'Vorname')}${inp('last', 'Nachname', '', ' ')}${inp('nick', 'Spitzname')}<div class="mf">${inp('maiden', 'Geburtsname', '', ' ')}${ro ? '' : COPY}</div><div class="w">${sexField('f-sex', p.sex || '', ro)}</div><p class="w" id="p-hue"></p>
${inp('born', 'Geboren', '', '14.3.1986')}${inp('bornAt', 'Geburtsort')}${inp('died', 'Gestorben', '', '1998 oder ja')}${inp('diedAt', 'Sterbeort')}${inp('job', 'Beruf', 'w')}<label class="w">Notizen<textarea id="f-note" ${ro}>${esc(p.note)}</textarea></label>
${ps.length ? `<label class="tick w"><input type="checkbox" id="f-adopted" ${p.adopted ? 'checked' : ''} ${ro}>Adoptiv- oder Pflegekind</label>` : ''}</div>
${ps.length ? '<h3>Eltern</h3>' + ps.map(i => row(i, '', '', 'parent')).join('') : ''}
${mates(sel).length ? '<h3>Partner</h3>' + mates(sel).map(i => { const u = docs()[ukey(sel, i)]; return row(i, '', `<select data-union="${esc(i)}" aria-label="Beziehung zu ${esc(name(i))}" ${ro}>${typeOptions(TYPES[u?.type] ? u.type : 'none')}</select>`, 'partner').replace('class="rel"', 'class="rel pair"').replace(/<button class="icon"[^]*$/, m => u ? m : '</div>'); }).join('') : ''}
${kids(sel).length ? '<h3>Kinder</h3>' + kids(sel).map(i => { const o = parents(i).find(q => q !== sel); return row(i, [life(P(i)), o && 'mit ' + (P(o).first || name(o))].filter(Boolean).join(', '), '', 'child'); }).join('') : ''}
${sib.length ? '<h3>Geschwister</h3>' + sib.map(i => row(i, KIN.isHalf(sel, i, {parents}) ? 'Halbgeschwister' : '', '', '').replace(/<button class="icon"[^]*$/, '</div>')).join('') : ''}
${linked[sel] ? `<h3>In anderen Stammbäumen</h3>${linkRows(sel)}<p class="hint">Name, Geschlecht, Daten, Beruf und Notizen gelten auch dort.</p>` : ''}
<div class="foot">${[['both', 'Fokussieren', 'Nur Vorfahren und Nachkommen zeigen'], ['up', 'Nur Vorfahren'], ['down', 'Nur Nachkommen']].map(([m, t, h]) => `<button data-mode="${m}" ${h ? `title="${h}"` : ''} aria-pressed="${mode === m && root === sel}">${t}</button>`).join('')}<button data-kin>Verwandtschaft zu …</button>${ed ? (db || demo ? '' : '<button data-link>Verknüpfen …</button><button data-split>Hier abtrennen …</button>') + '<button id="del">Person löschen</button>' : ''}</div>`;
  aside.scrollTop = top; hueNote(sel); warn(sel); if (was) requestAnimationFrame(() => sel && show(sel));
}
aside.addEventListener('input', e => { if (e.target.id?.startsWith('f-')) { clearTimeout(timer); timer = setTimeout(flush, 500); } });
aside.addEventListener('change', e => { const u = e.target.dataset.union; if (u) { if (e.target.value) { commit({[ukey(sel, u)]: {a: sel, b: u, type: e.target.value}}); panel(); } } else flush(); });
aside.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; flush();
  if ('cutx' in d) return endCut(); if ('cutok' in d) return doCut(); if ('split' in d) return startCut(); if ('link' in d) return startLink(); if (d.scope) return startLink(d.scope); if (d.goto) return goTo(d.goto, d.p);
  if (d.unlink) return unlink(sel, d.unlink);
  if (b.id === 'close') select(null); else if (b.id === 'del') { const n = name(sel); drop(sel); toast(`${n} gelöscht${goneIn.length ? `, auch in ${listed(goneIn.map(t => `„${t}“`))}` : ''}. Mit „Rückgängig“ zurückholen.`); }
  else if ('kin' in d) setKin([sel]); else if (d.go) select(d.go); else if (d.add) ask(d.add); else if (d.mode) setMode(mode === d.mode && root === sel ? 'all' : d.mode);
  else if (d.cut) { const o = d.id, un = (k, p) => ({['people/' + k]: {...P(k), parents: parents(k).filter(q => q !== p)}});
    commit(d.cut === 'parent' ? un(sel, o) : d.cut === 'child' ? un(o, sel) : {[ukey(sel, o)]: null}); panel(); toast(`Verbindung gelöscht. ${name(o)} bleibt im Stammbaum.`); } });
function drop(id) { const c = {['people/' + id]: null}; for (const k of kids(id)) c['people/' + k] = {...P(k), parents: parents(k).filter(p => p !== id)}; for (const [k, u] of unions()) if (u.a === id || u.b === id) c[k] = null; commit(c); panel(); }

// ---- Abtrennen: eine oder mehrere Seiten einer Person in einen eigenen Stammbaum ----
let cut = null; // {id, parts, on: Set der gewählten Seiten, title}
const many = n => n === 1 ? '1 Person' : n + ' Personen';
const listed = l => l.length < 2 ? l[0] || '' : l.slice(0, -1).join(', ') + ' und ' + l.at(-1);
const short = id => P(id).first || P(id).nick || name(id);
const moving = () => new Set(cut ? cut.parts.filter((_, n) => cut.on.has(n)).flatMap(b => b.ids) : []);
function startCut() { const id = sel; if (kin) kin = null; mode = 'all'; cut = {id, parts: MERGE.branches(docs(), id), on: new Set(), title: null}; render(); panel(); fit(); aside.querySelector('input,button')?.focus({preventScroll: true}); }
function endCut() { if (!cut) return; cut = null; render(); panel(); }
function toggleCut(n) { if (n < 0 || cut.parts.length < 2) return; if (cut.on.has(n)) cut.on.delete(n); else if (cut.on.size < cut.parts.length - 1) cut.on.add(n); else return toast('Mindestens eine Seite muss hier bleiben.'); render(); panel(); }
function side1(b) { // Beschriftung einer Seite
  const l = []; if (b.parents.length) l.push('Herkunftsfamilie über ' + listed(b.parents.map(short)));
  for (const m of b.mates) { const k = b.kids.filter(i => parents(i).includes(m)); l.push(name(m) + (k.length ? ` mit ${k.length === 1 ? 'Kind' : 'Kindern'} ${listed(k.map(short))}` : '')); }
  const k = b.kids.filter(i => parents(i).length < 2); if (k.length) l.push(`${k.length === 1 ? 'Kind' : 'Kinder'} ${listed(k.map(short))}`); return l;
}
function cutPanel() {
  const at = aside.scrollTop, foc = document.activeElement?.dataset?.part, id = cut.id, one = cut.parts.length < 2, m = moving(), rest = people().length - m.size, first = cut.parts.find((_, n) => cut.on.has(n));
  const guess = first ? 'Familie ' + ((first.parents.length ? P(id).maiden || P(id).last : P(first.mates[0])?.last || P(first.ids[0])?.last) || short(first.ids[0])) : '';
  const joint = b => b.via ? `<small>Diese Seiten hängen auch ohne ${esc(short(id))} zusammen${b.via.length ? `, über ${esc(listed(b.via.slice(0, 3).map(name)))}` : ''}. Sie lassen sich hier nicht voneinander trennen.</small>` : '';
  aside.dataset.id = ''; aside.hidden = false;
  aside.innerHTML = `<div class="top"><h2>Bei ${esc(name(id))} abtrennen</h2><button class="icon" data-cutx aria-label="Schließen">${X}</button></div>`
    + (one ? `<p>${cut.parts.length ? `Hier gibt es nur eine Seite (${esc(listed(side1(cut.parts[0])))}), deshalb lässt sich nichts abtrennen.` : 'Diese Person hat noch keine Verbindungen.'}</p>${cut.parts.length ? `<p class="cutn">${joint(cut.parts[0])}</p>` : ''}<div class="foot"><button data-cutx>Zurück</button></div>`
      : `<p>${esc(short(id))} bleibt in beiden Stammbäumen. Welche Seite soll in einen eigenen? Du kannst auch im Bild darauf klicken.</p>
${cut.parts.map((b, n) => `<label class="tick part"><input type="checkbox" data-part="${n}" ${cut.on.has(n) ? 'checked' : ''}><span>${esc(listed(side1(b)))}<small>${many(b.ids.length)}</small>${joint(b)}</span></label>`).join('')}
${m.size ? `<p class="cutn"><i></i>${many(m.size)} und ${esc(short(id))} kommen in den neuen Stammbaum. Hier bleiben ${many(rest)}.</p><label>Name des neuen Stammbaums<input id="c-title" maxlength="80" autocomplete="off" value="${esc(cut.title ?? guess)}"></label>` : ''}
<div class="foot"><button class="main" data-cutok ${m.size ? '' : 'disabled'}>Abtrennen</button><button data-cutx>Abbrechen</button></div>`);
  aside.scrollTop = at; if (foc) aside.querySelector(`[data-part="${foc}"]`)?.focus();
}
function doCut() {
  const {id} = cut, title = $('c-title').value.trim(), m = moving(), {part, rest} = MERGE.split(docs(), id, m); if (title) part['meta/tree'] = {title};
  const t = uid(); if (!putTree(t, part)) return; // erst sichern, dann hier entfernen
  let g = groups(); for (const p of [id, ...m]) if (p === id || LINKS.others(g, {t: tree, p}).length) g = LINKS.connect(g, {t: tree, p}, {t, p}) || g; // die Person selbst und schon Verknüpfte
  const mine = LINKS.others(g, {t, p: id}).find(x => x.t === tree), had = groups().flat().find(x => x.t === tree && x.p === id)?.f || 0; // Familie abgleichen: gilt dort weiter, wohin Partner oder Kinder gehen
  if (mine && had && [...mates(id), ...kids(id)].some(i => m.has(i))) g = LINKS.flag(LINKS.flag(g, mine, 0), {t, p: id}, had);
  write('stammbaum:links', g);
  const c = {}; for (const k in docs()) if (!same(docs()[k], rest[k])) c[k] = rest[k] ?? null;
  cut = null; sel = id; still = true; try { commit(c); } finally { still = false; } panel(); fit(); toast(`„${treeName(part)}“ mit ${many(count(part))} angelegt. Das Kettensymbol bei ${short(id)} führt dorthin.`);
}
aside.addEventListener('input', e => { if (cut && e.target.id === 'c-title') cut.title = e.target.value; });
aside.addEventListener('change', e => { if (e.target.dataset.part) { e.target.checked = !e.target.checked; toggleCut(+e.target.dataset.part); } });

// ---- Zusammenführen: aus zwei Stammbäumen entsteht ein dritter ----
let mg = null; // {id, A, B, pairs: {b: a}, seen: Vorschläge in fester Reihenfolge, pick, step, title}
const nameIn = (D, i) => { const p = D['people/' + i]; return [p.first || p.nick, p.last].filter(Boolean).join(' ') || 'Ohne Namen'; };
const factsIn = (D, i) => { const p = D['people/' + i], ps = (p.parents || []).filter(q => D['people/' + q]).map(q => D['people/' + q].first || nameIn(D, q)); return [p.first && p.nick && `„${p.nick}“`, p.maiden && p.maiden !== p.last && 'geb. ' + p.maiden, life(p), ps.length && 'Kind von ' + listed(ps)].filter(Boolean).join(', '); };
const FNAME = {first: 'Vorname', nick: 'Spitzname', last: 'Nachname', maiden: 'Geburtsname', sex: 'Geschlecht', born: 'Geboren', bornAt: 'Geburtsort', died: 'Gestorben', diedAt: 'Sterbeort', job: 'Beruf', note: 'Notizen', type: 'Beziehung'};
const word = (f, v) => f === 'sex' ? SEXES.find(s => s[0] === v)?.[1] || v : f === 'type' ? TYPES[v] || v : v;
const choice = (n, key, title, c, a, b, on) => `<fieldset><legend>${esc(title)}</legend>${[['a', c.a, a], ['b', c.other, b]].map(([k, v, t]) => `<label class="tick"><input type="radio" name="m${n}" data-pick="${esc(key)}" value="${k}" ${(on || 'a') === k ? 'checked' : ''}><span>${esc(word(c.field, v))}<small>${esc(t)}</small></span></label>`).join('')}</fieldset>`;
function startMerge() {
  const l = trees().filter(t => t.id !== tree && t.n > 0); asked = null;
  if (!l.length) { dlg.innerHTML = '<h2>Stammbäume zusammenführen</h2><p>Dafür brauchst du einen zweiten Stammbaum mit mindestens einer Person. Oder du öffnest eine Datei, zum Beispiel eine bearbeitete Kopie dieses Stammbaums.</p><div class="foot"><button class="main" data-mfile>Datei öffnen</button><button data-mx>Abbrechen</button></div>'; mg = null; return dlg.showModal(); }
  mg = {A: JSON.parse(JSON.stringify(docs())), l}; mergeWith(l[0].id); dlg.classList.add('big'); dlg.showModal();
}
function mergeWith(id) { Object.assign(mg, {id, B: treeDocs(id), pairs: {}, seen: [], pick: {}, step: 1, title: null}); mergeView(); }
function mergeView() {
  const {A, B, pairs} = mg, a = treeName(A), b = treeName(B), top = dlg.querySelector('.scroll')?.scrollTop || 0, foc = document.activeElement?.dataset?.pair;
  if (mg.step === 1) { const known = mg.file ? Object.keys(mg.twins).length : 0;
    const now = MERGE.suggest(A, B, pairs, new Set(groups().flatMap(g => { const x = g.find(m => m.t === tree), y = g.find(m => m.t === mg.id); return x && y ? [y.p + '|' + x.p] : []; }))), key = o => o.b + '|' + o.a, by = new Map(now.map(o => [key(o), o])), had = new Set(mg.seen.map(key));
    mg.seen = mg.seen.map(o => by.get(key(o)) || o).concat(now.filter(o => !had.has(key(o)))); mg.sure = now.filter(o => o.sure);
    const used = new Set(Object.values(pairs)), n = Object.keys(pairs).length, on = o => pairs[o.b] === o.a;
    const rows = mg.seen.filter(o => (on(o) && !(mg.file && mg.twins[o.b])) || (!pairs[o.b] && !used.has(o.a)));
    const opts = (D, gone) => Object.keys(D).filter(k => k.startsWith('people/')).map(k => k.slice(7)).filter(i => !gone(i)).map(i => [nameIn(D, i) + (life(D['people/' + i]) ? ', ' + life(D['people/' + i]) : ''), i]).sort((x, y) => x[0].localeCompare(y[0], 'de')).map(([t, i]) => `<option value="${esc(i)}">${esc(t)}</option>`).join('');
    dlg.innerHTML = `<h2>Stammbäume zusammenführen</h2><div class="scroll">${mg.file ? `<p>Die Datei wird in „${esc(a)}“ übernommen.${known ? ` ${known === 1 ? 'Eine Person wurde' : known + ' Personen wurden'} sicher wiedererkannt. Bei den folgenden ist es nur wahrscheinlich.` : ''} Was du nicht bestätigst, kommt als neue Person dazu.</p>` : `<p>Aus „${esc(a)}“ und einem zweiten entsteht ein neuer Stammbaum. Beide bleiben erhalten.</p>
<label class="gap">Zweiter Stammbaum<select id="m-tree">${mg.l.map(t => `<option value="${esc(t.id)}" ${t.id === mg.id ? 'selected' : ''}>${esc(t.name)} (${many(+t.n || 0)})</option>`).join('')}</select></label><button class="gap" data-mfile>Stattdessen eine Datei öffnen</button>`}
<h3>Wer ist dieselbe Person?</h3>${mg.sure.length > 1 ? `<button data-msure>Alle ${mg.sure.length} eindeutigen bestätigen</button>` : ''}
${rows.map(o => `<label class="tick part"><input type="checkbox" data-pair="${esc(key(o))}" ${on(o) ? 'checked' : ''}><span>${esc(nameIn(A, o.a))}<small>Hier: ${esc(factsIn(A, o.a) || 'keine weiteren Angaben')}</small><small>Dort: ${esc([nameIn(B, o.b), factsIn(B, o.b)].filter(Boolean).join(', '))}</small><small>${o.why.length ? 'Gleich: ' + esc(o.why.join(', ')) : 'Von dir zugeordnet'}</small></span></label>`).join('') || `<p>Es wurden keine ${known ? 'weiteren ' : ''}gleichen Personen gefunden. Du kannst sie unten selbst zuordnen.</p>`}
<h3>Selbst zuordnen</h3><div class="g"><label>In „${esc(a)}“<select id="m-a"><option value="">Auswählen</option>${opts(A, i => used.has(i))}</select></label><label>In ${mg.file ? 'der Datei' : `„${esc(b)}“`}<select id="m-b"><option value="">Auswählen</option>${opts(B, i => pairs[i])}</select></label></div><button class="gap" data-madd>Als dieselbe Person zuordnen</button></div>
<div class="foot"><button class="main" data-mnext ${n ? '' : 'disabled'}>Weiter${n ? ` mit ${many(n).replace('Personen', 'Zuordnungen').replace('Person', 'Zuordnung')}` : ''}</button><button data-mx>Abbrechen</button></div>`;
  } else if (mg.file) syncView();
  else {
    const m = MERGE.merge(A, B, pairs, mg.pick, uid), D = m.docs, nm = i => nameIn(D, i);
    dlg.innerHTML = `<h2>${m.conflicts.length ? 'Welche Angabe stimmt?' : 'Fast fertig'}</h2><div class="scroll">
${m.loop ? `<p class="warn">So geht es nicht: ${esc(nm(m.loop))} wäre mit diesen Zuordnungen Vorfahre von sich selbst. Bitte geh zurück und prüfe sie.</p>` : ''}
${m.crowded.map(c => `<p class="warn">${esc(nm(c.id))} hätte mehr als zwei Eltern. ${esc(listed(D['people/' + c.id].parents.map(nm)))} bleiben eingetragen, die Verbindung zu ${esc(listed(c.lost.map(nm)))} entfällt. Falls das dieselben Personen sind, geh zurück und ordne sie zu.</p>`).join('')}
${m.conflicts.length ? `<p>Hier unterscheiden sich die beiden. Vorausgewählt ist die Angabe aus „${esc(a)}“.</p>` : '<p>Die Angaben widersprechen sich nicht. Leere Felder werden ergänzt.</p>'}
${m.conflicts.map((c, n) => choice(n, c.key, nm(c.id) + (c.mate ? ' und ' + nm(c.mate) : '') + ': ' + FNAME[c.field], c, a, b, mg.pick[c.key])).join('')}
<label class="gap">Name des neuen Stammbaums<input id="m-title" maxlength="80" autocomplete="off" value="${esc(mg.title ?? `${a} und ${b}`.slice(0, 80))}"></label><p class="gap">Er hat dann ${many(count(D))}.</p></div>
<div class="foot"><button class="main" data-mok ${m.loop ? 'disabled' : ''}>Zusammenführen</button><button data-mback>Zurück</button><button data-mx>Abbrechen</button></div>`;
  }
  dlg.querySelector('.scroll').scrollTop = top; if (foc) [...dlg.querySelectorAll('[data-pair]')].find(e => e.dataset.pair === foc)?.focus({preventScroll: true});
}
dlg.addEventListener('close', () => { if (dlg.open) return; mg = null; dlg.classList.remove('big'); }); // schon wieder offen: der nächste Dialog hat übernommen
dlg.addEventListener('input', e => { if (mg && e.target.id === 'm-title') mg.title = e.target.value; });
dlg.addEventListener('change', e => { if (!mg) return; const t = e.target;
  if (t.id === 'm-tree') mergeWith(t.value); else if (t.dataset.pair) { const [b, a] = t.dataset.pair.split('|'); if (t.checked) mg.pairs[b] = a; else delete mg.pairs[b]; mergeView(); } else if (t.dataset.pick && !mg.file) mg.pick[t.dataset.pick] = t.value; });
dlg.addEventListener('click', e => { const d = e.target.closest('button')?.dataset; if (!d) return; if ('mx' in d) return dlg.close(); if (!mg) return;
  if ('msure' in d) { for (const o of mg.sure) mg.pairs[o.b] = o.a; mergeView(); }
  else if ('madd' in d) { const a = $('m-a').value, b = $('m-b').value; if (!a || !b) return $(a ? 'm-b' : 'm-a').focus(); mg.pairs[b] = a; if (!mg.seen.some(o => o.a === a && o.b === b)) mg.seen.unshift({a, b, why: []}); mergeView(); dlg.querySelector('.scroll').scrollTop = 0; }
  else if ('mnext' in d || 'mback' in d) { mg.step = 'mnext' in d ? 2 : 1; mergeView(); dlg.querySelector('.scroll').scrollTop = 0; }
  else if ('mok' in d) { const {docs: D} = MERGE.merge(mg.A, mg.B, mg.pairs, mg.pick, uid), t = $('m-title').value.trim(), n = Object.keys(mg.pairs).length; if (t) D['meta/tree'] = {title: t}; else delete D['meta/tree']; const id = uid(); if (!putTree(id, D)) return; dlg.close(); openTree(id); toast(`„${treeName(D)}“ mit ${many(count(D))} angelegt, ${n === 1 ? 'eine war' : n + ' waren'} in beiden.`); } });

// ---- Bearbeitete Datei in den geöffneten Stammbaum übernehmen ----
let wantMerge = false; // die nächste Datei gleich abgleichen
const overlap = (d, D) => Object.keys(d.people).filter(k => SYNC.KEEP.test(k) && D['people/' + k]).length;
function bestTree(d) { // Stammbaum hier, aus dem die Datei stammt: {id, name, n}
  if (db || demo) { const n = demo ? 0 : overlap(d, own); return n ? {id: tree, name: treeName(own), n} : null; }
  return trees().map(t => ({id: t.id, name: t.name, n: overlap(d, t.id === tree ? own : treeDocs(t.id))})).filter(t => t.n).sort((x, y) => y.n - x.n || (y.id === tree) - (x.id === tree))[0] || null;
}
function startSync(d, id = tree) {
  if (id !== tree) openTree(id); const A = JSON.parse(JSON.stringify(docs())), {docs: B} = fresh(d); if (d.title) B['meta/tree'] = {title: d.title}; if (d.sync) B['meta/sync'] = d.sync;
  const twins = SYNC.twins(A, B); mg = {file: true, A, B, twins, pairs: {...twins}, seen: [], pick: {}, base: SYNC.base(A, B), step: 1};
  if (Object.keys(twins).length && !MERGE.suggest(A, B, twins).length) mg.step = 2; mergeView(); dlg.classList.add('big'); dlg.showModal();
}
function syncView() {
  const {A, B, base} = mg, r = SYNC.merge(A, B, mg.pairs, base, mg.pick, uid), D = r.docs, nm = i => D['people/' + i] ? nameIn(D, i) : A['people/' + i] ? nameIn(A, i) : nameIn(B, i), list = SYNC.diff(A, D), known = Object.keys(mg.twins).length; mg.result = D; mg.list = list;
  const show = (f, v) => v ? `„${word(f, v)}“` : 'leer', ask = r.conflicts.length + r.gone.length + r.back.length;
  const say = (id, w) => w.field === 'parent' ? (w.to ? `Elternteil ${nm(w.to)} dazu` : `Verbindung zu ${nm(w.from)} gelöst`) : w.field === 'type' ? `Beziehung zu ${nm(w.mate)}: ${w.to ? TYPES[w.to] || w.to : 'gelöst'}` : w.field === 'adopted' ? (w.to ? 'Adoptiv- oder Pflegekind' : 'nicht mehr als Adoptiv- oder Pflegekind') : !w.to ? `${FNAME[w.field]} entfernt (war ${show(w.field, w.from)})` : w.from ? `${FNAME[w.field]}: ${show(w.field, w.to)} statt ${show(w.field, w.from)}` : `${FNAME[w.field]}: ${show(w.field, w.to)}`;
  const yes = (k, t, s) => `<label class="tick part"><input type="checkbox" data-yes="${esc(k)}" ${mg.pick[k] === 'b' ? 'checked' : ''}><span>${esc(t)}<small>${esc(s)}</small></span></label>`, some = k => list.filter(x => x.kind === k), pack = (h, l, f) => l.length ? `<h3>${h} (${l.length})</h3>${l.map(f).join('')}` : '';
  const line = x => `<p class="chg"><b>${esc(nm(x.id))}</b><small>${esc(x.kind === 'edit' ? x.what.map(w => say(x.id, w)).join('; ') : factsIn(x.kind === 'new' ? D : A, x.id) || 'keine weiteren Angaben')}</small></p>`;
  dlg.innerHTML = `<h2>${ask ? mg.cloud ? 'Unterschiede zu Google Drive' : 'Bitte entscheide' : list.length ? 'Änderungen aus der Datei' : 'Nichts Neues in der Datei'}</h2><div class="scroll">
${r.loop ? `<p class="warn">So geht es nicht: ${esc(nm(r.loop))} wäre damit Vorfahre von sich selbst. Bitte prüfe die Zuordnungen und die Eltern.</p>` : ''}
${r.crowded.map(c => `<p class="warn">${esc(nm(c.id))} hätte mehr als zwei Eltern. ${esc(listed(D['people/' + c.id].parents.map(nm)))} bleiben eingetragen, die Verbindung zu ${esc(listed(c.lost.map(nm)))} entfällt.</p>`).join('')}
${base ? '' : `<p>Aus dieser Datei geht nicht hervor, welcher Stand geteilt wurde. Lücken werden ergänzt, bei Unterschieden entscheidest du. Gelöschtes wird nicht erkannt.</p>`}
${r.conflicts.length ? `<h3>Unterschiedliche Angaben</h3><p>${base ? 'Hier haben beide Seiten etwas geändert. ' : ''}Vorausgewählt ist deine Angabe.</p>${r.conflicts.map((c, n) => choice(n, c.key, nm(c.id) + (c.mate ? ' und ' + nm(c.mate) : '') + ': ' + FNAME[c.field], {...c, a: c.a || 'leer', other: c.other || 'leer'}, 'Dein Stammbaum', mg.cloud ? 'Google Drive' : 'Datei', mg.pick[c.key])).join('')}` : ''}
${r.gone.length ? `<h3>In der ${mg.cloud ? 'gemeinsamen ' : ''}Datei gelöscht</h3>${r.gone.map(g => yes(g.key, `${nm(g.id)} auch hier löschen`, [factsIn(A, g.id), g.changed && 'von dir inzwischen geändert'].filter(Boolean).join(', '))).join('')}` : ''}
${r.back.length ? `<h3>Von dir gelöscht, in der Datei geändert</h3>${r.back.map(g => yes(g.key, `${nameIn(B, g.id)} wieder aufnehmen`, factsIn(B, g.id))).join('')}` : ''}
${list.length ? '' : `<p class="gap">${ask ? 'Sonst ändert sich nichts.' : `Alles aus der Datei steht schon in „${esc(treeName(A))}“.`}</p>`}
${pack('Neue Personen', some('new'), line)}${pack('Geänderte Personen', some('edit'), line)}${pack('Wird gelöscht', some('gone'), line)}</div>
<div class="foot">${list.length || ask ? `<button class="main" data-syok ${r.loop ? 'disabled' : ''}>${list.length ? 'Übernehmen' : 'Fertig'}</button>${mg.cloud ? '' : '<button data-mback>Zuordnung</button>'}<button data-mx>Abbrechen</button>` : `<button class="main" data-syok>Schließen</button>${known ? '' : '<button data-mback>Zuordnung</button>'}`}</div>`;
}
function doSync() {
  if (mg.cloud) return decided(mg);
  const {result: D, A, B, list} = mg, c = {}, n = k => list.filter(x => x.kind === k).length; D['meta/sync'] = SYNC.joined(A['meta/sync'], B, Date.now());
  for (const k of new Set([...Object.keys(docs()), ...Object.keys(D)])) if (!same(docs()[k], D[k])) c[k] = D[k] ?? null;
  dlg.close(); if (!list.length) { own['meta/sync'] = D['meta/sync']; if (linkable()) saveTree(); return; } // nur die Geschichte merken
  mode = 'all'; commit(c); panel(); fit(); toast(`Übernommen: ${listed([n('new') && `${n('new')} neu`, n('edit') && `${n('edit')} geändert`, n('gone') && `${n('gone')} gelöscht`].filter(Boolean)) || 'neuer Name'}. „Rückgängig“ macht alles zusammen rückgängig.`);
}
dlg.addEventListener('change', e => { const k = e.target.dataset.yes || (mg?.file && e.target.dataset.pick); if (!mg?.file || !k) return; const v = e.target.value; mg.pick[k] = e.target.dataset.yes ? (e.target.checked ? 'b' : 'a') : v; mergeView(); [...dlg.querySelectorAll('[data-yes],[data-pick]')].find(x => (x.dataset.yes || x.dataset.pick) === k && (x.dataset.yes || x.value === v))?.focus({preventScroll: true}); });
dlg.addEventListener('click', e => { const d = e.target.closest('button')?.dataset; if (!d) return; if ('mfile' in d) { dlg.close(); wantMerge = true; $('up').click(); } else if (mg?.file && 'syok' in d) doSync(); });

// ---- Verknüpfte Personen in anderen Stammbäumen ----
const groups = () => LINKS.valid(read('stammbaum:links'));
const linkable = () => !db && !demo && !!tree;
function linkMap() { // Person -> [{t, p, name}], nur was es noch gibt
  const out = {}; if (!linkable()) return out; const l = trees(), cache = {};
  for (const g of groups()) for (const m of g) if (m.t === tree && P(m.p)) { const o = g.filter(x => x !== m && x.t !== tree).map(x => ({...x, fam: Math.min(m.f || 0, x.f || 0), name: l.find(t => t.id === x.t)?.name})).filter(x => x.name && (cache[x.t] ||= treeDocs(x.t))['people/' + x.p]); if (o.length) out[m.p] = o; }
  return out;
}
let linked = {}; // Stand des letzten Zeichnens
function linked2(id) { if (!linkable()) return null; for (const m of LINKS.others(groups(), {t: tree, p: id})) { const p = m.t !== tree && treeDocs(m.t)['people/' + m.p]; if (p) return p; } return null; }
function mirror(id, old, now) { // geänderte Angaben in die anderen Stammbäume übernehmen
  const ch = LINKS.changes(old, now); if (!Object.keys(ch).length) return;
  for (const m of LINKS.others(groups(), {t: tree, p: id})) { if (m.t === tree || !trees().some(t => t.id === m.t)) continue; const d = treeDocs(m.t), k = 'people/' + m.p; if (d[k]) { d[k] = LINKS.put(d[k], ch); putTree(m.t, d); } }
}
function jump(id) { const l = linked[id] || []; if (l.length > 1) return select(id); if (l[0]) goTo(l[0].t, l[0].p); }
function goTo(t, p) { openTree(t); select(p); }
// Änderungen an Partnern und Kindern in den verknüpften Stammbäumen nachziehen (family.js). -> Namen der Stammbäume, in denen jemand mitgelöscht wurde
function spreadFamily(t, old, now) {
  const g = groups(); if (!g.some(x => x.some(m => m.f && m.t === t))) return []; const l = trees(), r = FAMILY.spread({t, old, now, groups: g, uid, docs: x => l.some(y => y.id === x) ? store.docs(x) : null});
  if (r.groups !== g) write('stammbaum:links', r.groups); for (const x in r.docs) setDocs(x, r.docs[x]); return [...new Set(r.gone.map(m => l.find(y => y.id === m.t)?.name))].filter(Boolean);
}
let lk = null; // Dialog zum Verknüpfen: {id, l, t, B, p: Person dort oder '+' für neu, level, was: schon verknüpft, pick}
const SCOPE = ['Nur diese Person', 'Mit Partnern und Kindern, ohne Enkel', 'Mit Partnern und Kindern']; // die mittlere gibt es nur noch bei älteren Verknüpfungen
function startLink(at) {
  const id = sel, l = trees().filter(t => t.id !== tree && t.n > 0); asked = null;
  if (!l.length) { dlg.innerHTML = `<h2>${esc(name(id))} verknüpfen</h2><p>Dafür brauchst du einen zweiten Stammbaum mit mindestens einer Person. Lege ihn im Menü am Titel an oder öffne dort eine Datei.</p><div class="foot"><button class="main" data-mx>Verstanden</button></div>`; return dlg.showModal(); }
  const old = new Set((linked[id] || []).map(x => x.t)), open = l.filter(t => !old.has(t.id)); lk = {id, l};
  const best = at || open.map(t => [t.id, linkHits(treeDocs(t.id))[0]]).filter(x => x[1]).sort((x, y) => y[1].score - x[1].score)[0]?.[0] || (open[0] || l[0]).id; linkWith(best); dlg.classList.add('big'); dlg.showModal();
}
const linkHits = B => MERGE.suggest({...docs()}, B).filter(o => o.a === lk.id);
function linkWith(t) { const B = treeDocs(t), was = (linked[lk.id] || []).find(m => m.t === t), hits = linkHits(B); Object.assign(lk, {t, B, hits, was, p: was ? was.p : hits[0]?.sure ? hits[0].b : '', level: was && !was.fam ? 0 : 2, pick: {}}); linkView(); }
const linkPlan = () => FAMILY.link({A: docs(), B: lk.B, ta: tree, tb: lk.t, a: lk.id, b: lk.p === '+' ? '' : lk.p, level: lk.level, groups: groups(), pick: lk.pick, uid});
function linkView() {
  const {id, B, p, hits, was, level} = lk, all = Object.keys(B).filter(k => k.startsWith('people/')).map(k => k.slice(7)), good = new Set(hits.map(o => o.b)), a = treeName(docs()), b = treeName(B), top = dlg.querySelector('.scroll')?.scrollTop || 0;
  const opt = i => `<option value="${esc(i)}" ${i === p ? 'selected' : ''}>${esc([nameIn(B, i), factsIn(B, i)].filter(Boolean).join(', '))}</option>`, rest = all.filter(i => !good.has(i)).sort((x, y) => nameIn(B, x).localeCompare(nameIn(B, y), 'de'));
  const r = p ? linkPlan() : null, off = was?.fam && !level ? FAMILY.linkedKin(docs(), groups(), tree, id, lk.t) : [], names = (D, l) => l.length > 12 ? listed(l.slice(0, 10).map(i => nameIn(D, i)).concat(`${l.length - 10} weitere`)) : listed(l.map(i => nameIn(D, i))), D = r?.A || docs();
  const fresh = r && r.toB.filter(i => p !== '+' || i !== LINKS.others(r.groups, {t: tree, p: id}).find(m => m.t === lk.t)?.p);
  dlg.innerHTML = `<h2>${esc(name(id))} verknüpfen</h2><div class="scroll"><p>Wähle dieselbe Person in einem anderen Stammbaum. Danach gelten Name, Geschlecht, Daten, Beruf und Notizen in beiden.</p>
<label class="gap">Stammbaum<select id="k-tree">${lk.l.map(t => `<option value="${esc(t.id)}" ${t.id === lk.t ? 'selected' : ''}>${esc(t.name)} (${many(+t.n || 0)})</option>`).join('')}</select></label>
<label class="gap">Person<select id="k-p" ${was ? 'disabled' : ''}><option value="">Auswählen</option><option value="+" ${p === '+' ? 'selected' : ''}>Dort neu anlegen</option>${hits.length ? `<optgroup label="Vorschläge">${hits.map(o => opt(o.b)).join('')}</optgroup><optgroup label="Alle anderen">${rest.map(opt).join('')}</optgroup>` : rest.map(opt).join('')}</select></label>
<fieldset><legend>Was soll gleich bleiben?</legend>${[0, 2].map(n => `<label class="tick"><input type="radio" name="k-level" value="${n}" ${n === level ? 'checked' : ''}><span>${SCOPE[n]}${n ? '<small>Auch Enkel und alle weiteren Nachkommen mit ihren Partnern. Wer im anderen Stammbaum fehlt, wird dort angelegt. Auch spätere Änderungen kommen dort an.</small>' : ''}</span></label>`).join('')}</fieldset>
${off.length ? `<p class="gap"><b>Verknüpfung wird gelöst bei:</b> ${esc(names(docs(), off))}. Alle bleiben in beiden Stammbäumen.</p>` : ''}
${r?.matches.length ? `<h3>Wer ist dieselbe Person?</h3>${r.matches.map(m => `<label class="tick part"><input type="checkbox" data-same="${esc(`same|${m.a}|${m.b}`)}" ${m.on ? 'checked' : ''}><span>${esc(nameIn(docs(), m.a))}<small>Hier: ${esc(factsIn(docs(), m.a) || 'keine weiteren Angaben')}</small><small>Dort: ${esc([nameIn(B, m.b), factsIn(B, m.b)].filter(Boolean).join(', '))}</small></span></label>`).join('')}` : ''}
${fresh?.length ? `<p class="gap"><b>Neu in „${esc(b)}“:</b> ${esc(names(r.B, fresh))}</p>` : ''}${r?.toA.length ? `<p class="gap"><b>Neu in „${esc(a)}“:</b> ${esc(names(r.A, r.toA))}</p>` : ''}
${r ? r.crowded.map(i => `<p class="warn">${esc(nameIn(D, i))} hat in einem der Stammbäume schon andere Eltern eingetragen, die bleiben dort. Prüfe, ob jemand doppelt vorkommt.</p>`).join('') + r.refused.map(x => `<p class="warn">${esc(x.a ? nameIn(D, x.a) : nameIn(r.B, x.b))} kann nicht verknüpft werden, weil in einem Stammbaum schon jemand anderes damit verknüpft ist.</p>`).join('') : ''}
${r?.conflicts.length ? `<h3>Welche Angabe stimmt?</h3>${r.conflicts.map((x, n) => choice(n, x.key, nameIn(D, x.id) + (x.mate ? ' und ' + nameIn(D, x.mate) : '') + ': ' + FNAME[x.field], x, a, b, lk.pick[x.key])).join('')}` : ''}</div>
<div class="foot"><button class="main" data-kok ${p ? '' : 'disabled'}>${was ? 'Übernehmen' : 'Verknüpfen'}</button><button data-mx>Abbrechen</button></div>`;
  dlg.querySelector('.scroll').scrollTop = top;
}
function doLink() {
  const {id, t, was} = lk, r = linkPlan(), A0 = {...docs()}, B0 = lk.B; if (!LINKS.others(r.groups, {t: tree, p: id}).some(m => m.t === t)) { dlg.close(); return toast('Das geht nicht: In einem der Stammbäume ist schon eine andere Person damit verknüpft.'); }
  if (was?.fam && !lk.level) r.groups = FAMILY.release(r.groups, tree, FAMILY.linkedKin(docs(), r.groups, tree, id, t), t);
  if (!write('stammbaum:links', r.groups)) return; dlg.close();
  try {
    for (const [x, old, now] of [[t, B0, r.B], [tree, A0, r.A]]) { if (same(old, now)) continue; setDocs(x, now); }
    // weitere Stammbäume, die schon mit einem der beiden verknüpft waren
    for (const [x, old, now] of [[tree, A0, r.A], [t, B0, r.B]]) { for (const k in now) if (k.startsWith('people/') && old[k] && !same(old[k], now[k])) mirrorAll(x, k.slice(7), old[k], now[k]); spreadFamily(x, old, now); }
  } catch (e) { if (!e.kind) throw e; }
  render(); panel(); const n = r.toA.length + r.toB.length; toast(`${name(id)} ist ${was ? 'weiter' : 'jetzt'} mit „${trees().find(x => x.id === t)?.name}“ verknüpft${n ? `, ${n === 1 ? 'eine Person wurde' : n + ' Personen wurden'} ergänzt` : ''}.`);
}
dlg.addEventListener('close', () => { lk = null; });
dlg.addEventListener('change', e => { if (!lk) return; const t = e.target; const back = q => [...dlg.querySelectorAll('input')].find(q)?.focus({preventScroll: true});
  if (t.id === 'k-tree') { linkWith(t.value); $('k-tree').focus(); } else if (t.id === 'k-p') { lk.p = t.value; lk.pick = {}; linkView(); $('k-p').focus(); } else if (t.name === 'k-level') { lk.level = +t.value; linkView(); back(e => e.name === 'k-level' && e.checked); }
  else if (t.dataset.same) { lk.pick[t.dataset.same] = t.checked; linkView(); back(e => e.dataset.same === t.dataset.same); } else if (t.dataset.pick) lk.pick[t.dataset.pick] = t.value; });
dlg.addEventListener('click', e => { if (lk?.p && e.target.closest('[data-kok]')) doLink(); });
const CHAIN = '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>';
function unlink(id, t) { // eine Person oder mit ihr Partner und Nachkommen
  const kin = FAMILY.linkedKin(docs(), groups(), tree, id, t), to = trees().find(x => x.id === t)?.name, cut = ids => { write('stammbaum:links', FAMILY.release(groups(), tree, ids, t)); render(); panel(); toast(`${ids.length === 1 ? 'Verknüpfung' : ids.length + ' Verknüpfungen'} gelöst. Alle Personen bleiben erhalten, Änderungen gelten nur noch einzeln.`); };
  if (!kin.length) return cut([id]); const l = kin.map(name), who = l.length > 8 ? listed(l.slice(0, 6).concat(`${l.length - 6} weitere`)) : listed(l);
  confirmBox('Verknüpfung lösen?', `Mit „${to}“ sind auch Partner und Nachkommen von ${name(id)} verknüpft: ${who}. Beim Lösen bleiben alle in beiden Stammbäumen.`, [['Auch Partner und Kinder', () => cut([id, ...kin])], ['Nur diese Person', () => cut([id])]]);
}
const linkRows = id => (linked[id] || []).map(m => `<div class="rel"><button class="n" data-goto="${esc(m.t)}" data-p="${esc(m.p)}">${esc(m.name)}<small>${SCOPE[m.fam]}. Dort öffnen</small></button><button data-scope="${esc(m.t)}" aria-label="Umfang der Verknüpfung mit ${esc(m.name)} ändern">Umfang</button><button class="icon" data-unlink="${esc(m.t)}" data-p="${esc(m.p)}" aria-label="Verknüpfung mit ${esc(m.name)} lösen" title="Verknüpfung lösen">${BIN}</button></div>`).join('');

// ---- Dialoge ----
let asked = null;
function ask(kind, pre) {
  if (!canEdit()) return; const b = sel, p = P(b) || {}, all = people().filter(i => i !== b); asked = {kind, base: b};
  const anc = kind === 'child' ? reach(b, parents) : null, desc = kind === 'parent' ? reach(b, kidMap()) : null, ps = b ? parents(b) : [];
  const ok = {parent: i => !desc.has(i) && !ps.includes(i), child: i => !anc.has(i) && parents(i).length < 2 && !parents(i).includes(b), partner: i => !mates(b).includes(i), sibling: i => !parents(i).length && !reach(b, parents).has(i), solo: () => false}[kind];
  const old = all.filter(ok).sort((x, y) => name(x).localeCompare(name(y), 'de')), ms = b ? mates(b) : [];
  const last = kind === 'parent' ? p.maiden || p.last : kind === 'child' ? (p.sex === 'f' && ms[0] && P(ms[0]).last) || p.last : kind === 'sibling' ? p.maiden || p.last : '';
  const head = {parent: 'Elternteil von ', partner: 'Partner von ', child: 'Kind von ', sibling: 'Geschwister von ', solo: 'Neue Person'}[kind] + (kind === 'solo' ? '' : name(b));
  const inp = (f, t, c = '', ph = '', v = '') => `<label class="${c}">${t}<input id="d-${f}" value="${esc(v)}" placeholder="${ph}" autocomplete="off"></label>`;
  dlg.innerHTML = `<form method="dialog" id="d-form"><h2>${esc(head)}</h2><div class="g">
${old.length ? `<label class="w">Person<select id="d-old"><option value="">Neu anlegen</option>${old.map(i => `<option value="${esc(i)}">${esc([name(i), life(P(i))].filter(Boolean).join(', '))}</option>`).join('')}</select></label>` : ''}
${kind === 'child' && ms.length ? `<label class="w">Anderer Elternteil<select id="d-with">${ms.map(i => `<option value="${esc(i)}">${esc(name(i))}</option>`).join('')}<option value="">nicht angegeben</option></select></label>` : ''}
${kind === 'partner' || (kind === 'parent' && ps[0]) ? `<label class="w">Beziehung${kind === 'parent' ? ' zu ' + esc(name(ps[0])) : ''}<select id="d-type">${typeOptions('married')}</select></label>` : ''}
<div class="g w" id="d-new">${inp('first', 'Vorname')}${inp('last', 'Nachname', '', ' ', last)}${inp('nick', 'Spitzname')}<div class="mf">${inp('maiden', 'Geburtsname', '', ' ')}${COPY}</div><div class="w">${sexField('d-sex', '')}</div>
${inp('born', 'Geboren', '', '14.3.1986')}${inp('bornAt', 'Geburtsort')}${inp('died', 'Gestorben', '', '1998 oder ja')}${inp('diedAt', 'Sterbeort')}${inp('job', 'Beruf', 'w')}<label class="w">Notizen<textarea id="d-note"></textarea></label>
${kind === 'child' || kind === 'sibling' ? '<label class="tick w"><input type="checkbox" id="d-adopted">Adoptiv- oder Pflegekind</label>' : ''}</div>
</div><div class="foot"><button class="main" value="ok">Hinzufügen</button><button type="button" id="d-no">Abbrechen</button></div></form>`;
  if (pre) for (const k in pre) if ($(k)) $(k)[$(k).type === 'checkbox' ? 'checked' : 'value'] = pre[k]; syncSex(dlg.querySelector('.sex'));
  const t = () => { $('d-new').hidden = !!$('d-old')?.value; }; $('d-old')?.addEventListener('change', t); t();
  $('d-no').onclick = () => dlg.close(); $('d-form').onsubmit = e => { e.preventDefault(); dlg.close(); create(kind, b); };
  if (!dlg.open) dlg.showModal(); $('d-new').hidden || $('d-first').focus();
}
const vals = () => Object.fromEntries([...dlg.querySelectorAll('input,select,textarea')].map(e => [e.id, e.type === 'checkbox' ? e.checked : e.value]));
dlg.addEventListener('close', () => { asked = null; });
function create(kind, b) {
  const v = vals(), id = v['d-old'] || uid(), n = P(id) ? {...P(id)} : clean({...Object.fromEntries(FIELDS.map(f => [f, v['d-' + f]])), adopted: v['d-adopted']}), c = {}, ps = P(id) ? parents(id) : [];
  if (kind !== 'solo' && !P(b)) return;
  if (kind === 'parent') { const q = parents(b); c['people/' + b] = {...P(b), parents: [...q, id]}; if (q[0] && !docs()[ukey(q[0], id)]) c[ukey(q[0], id)] = {a: q[0], b: id, type: v['d-type'] || 'married'}; }
  if (kind === 'child') { const w = v['d-with']; n.parents = [...new Set([...ps, b, ...(w && !reach(w, parents).has(id) ? [w] : [])])].slice(0, 2); }
  if (kind === 'sibling') n.parents = parents(b);
  if (kind === 'partner') c[ukey(b, id)] = {a: b, b: id, type: v['d-type']};
  c['people/' + id] = n; commit(c); if (kind === 'solo') select(id); else { panel(); if (!L.pos[id]) { mode = 'all'; render(); } show(id); }
}
function confirmBox(title, text, acts) { asked = null; dlg.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="foot">${acts.map((a, i) => `<button data-n="${i}" class="${i ? '' : 'main'}">${esc(a[0])}</button>`).join('')}<button data-n="-1">Abbrechen</button></div>`;
  dlg.querySelectorAll('button').forEach(b => { b.onclick = () => { dlg.close(); acts[b.dataset.n]?.[1](); }; }); dlg.showModal(); }
let tt = 0; function toast(t) { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, 5000); }
function clean(o) { const n = {}; for (const f of FIELDS) { const v = String(o?.[f] ?? '').trim().slice(0, 5000); if (v) n[f] = v; } if (o?.adopted === true) n.adopted = true; return n; }

// ---- Import und Export ----
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const PRE = {ABT: 'um', EST: 'um', CAL: 'um', BEF: 'vor', AFT: 'nach'};
const fromGed = d => String(d || '').replace(/@#[^@]*@\s*/g, '').replace(/(\d{1,2}) ([A-Z]{3}) (\d{3,4})/gi, (m, a, b, c) => MON.includes(b.toUpperCase()) ? `${+a}.${MON.indexOf(b.toUpperCase()) + 1}.${c}` : m).replace(/\b([A-Z]{3}) (\d{3,4})/gi, (m, b, c) => MON.includes(b.toUpperCase()) ? `${MON.indexOf(b.toUpperCase()) + 1}/${c}` : m).replace(/\b(ABT|EST|CAL|BEF|AFT)\b\.?/gi, m => PRE[m.slice(0, 3).toUpperCase()]);
const toGed = d => { const m = String(d).trim().match(/^(um|vor|nach)?\s*(?:(\d{1,2})\.\s*(\d{1,2})\.\s*|(\d{1,2})\/)?(\d{3,4})$/i); if (!m) return `(${d})`; const mo = +(m[3] || m[4]); if (mo > 12) return `(${d})`; return [m[1] && {um: 'ABT', vor: 'BEF', nach: 'AFT'}[m[1].toLowerCase()], m[2] && +m[2], mo && MON[mo - 1], m[5]].filter(Boolean).join(' '); };
function readGed(txt) {
  const top = [], st = [];
  for (const l of txt.split(/\r\n|\n|\r/)) { const m = l.replace(/^\uFEFF/, '').match(/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?(\w+)(?: (.*))?$/); if (!m) continue; const n = {tag: m[3].toUpperCase(), id: m[2], v: m[4] || '', c: []}, d = +m[1]; st.length = Math.min(d, st.length); (d && st[d - 1] ? st[d - 1].c : top).push(n); st[d] = n; }
  const g = (n, t) => n?.c.find(x => x.tag === t), out = {people: {}, unions: []};
  const text = n => n ? n.v + n.c.map(x => x.tag === 'CONT' ? '\n' + x.v : x.tag === 'CONC' ? x.v : '').join('') : '';
  for (const r of top) if (r.tag === 'INDI' && r.id) {
    const N = r.c.filter(x => x.tag === 'NAME'), m = (N[0]?.v || '').match(/^([^/]*)(?:\/([^/]*)\/)?/), b = g(r, 'BIRT'), d = g(r, 'DEAT'), sx = (g(r, 'SEX')?.v || '').trim();
    const mn = N.find(x => /maiden|birth/i.test(g(x, 'TYPE')?.v || '')), pm = mn && mn !== N[0] && (mn.v.match(/\/([^/]*)\//) || [])[1];
    const note = g(r, 'NOTE'), o = clean({first: g(N[0], 'GIVN')?.v || m?.[1], last: g(N[0], 'SURN')?.v || m?.[2], maiden: pm, nick: N.map(x => g(x, 'NICK')?.v).find(Boolean), sex: {F: 'f', M: 'm', X: 'x'}[sx], born: fromGed(g(b, 'DATE')?.v).replace(/^\((.*)\)$/, '$1'), bornAt: g(b, 'PLAC')?.v, died: d ? fromGed(g(d, 'DATE')?.v).replace(/^\((.*)\)$/, '$1') || 'ja' : '', diedAt: g(d, 'PLAC')?.v, job: g(r, 'OCCU')?.v, note: note && /^@.*@$/.test(note.v) ? text(top.find(x => x.id === note.v)) : text(note)});
    if (r.c.some(x => x.tag === 'FAMC' && /adopted|foster/i.test(g(x, 'PEDI')?.v || ''))) o.adopted = true; o.parents = []; out.people[r.id] = o; }
  for (const r of top) if (r.tag === 'FAM') { const ps = ['HUSB', 'WIFE'].flatMap(t => r.c.filter(x => x.tag === t)).map(x => x.v.trim()).filter(i => out.people[i]).slice(0, 2);
    if (ps.length > 1 && ps[0] !== ps[1]) out.unions.push({a: ps[0], b: ps[1], type: g(r, '_STAT')?.v === 'NOT PARTNERS' ? 'none' : r.c.some(x => x.tag === 'EVEN' && /separat|getrennt/i.test(g(x, 'TYPE')?.v || '')) ? 'separated' : g(r, 'DIV') ? 'divorced' : g(r, 'MARR') ? 'married' : 'partner'});
    for (const c of r.c) if (c.tag === 'CHIL') { const k = out.people[c.v.trim()]; if (k && !k.parents.length) k.parents = ps.filter(p => p !== c.v.trim()); } }
  return out;
}
function writeGed() {
  const ids = people(), I = Object.fromEntries(ids.map((i, n) => [i, `@I${n + 1}@`])), F = new Map(), o = ['0 HEAD', '1 SOUR Stammbaum', '1 GEDC', '2 VERS 5.5.1', '2 FORM LINEAGE-LINKED', '1 CHAR UTF-8'];
  const f = l => { const k = [...l].sort().join('~'); if (!F.has(k)) F.set(k, {l, kids: [], n: `@F${F.size + 1}@`, u: null}); return F.get(k); }, one = s => String(s).replace(/\s*\n\s*/g, ' ');
  for (const [, u] of unions()) f([u.a, u.b]).u = u.type; for (const i of ids) if (parents(i).length) f(parents(i)).kids.push(i);
  for (const i of ids) { const p = P(i), ev = (t, d, a) => { if (d || a) { o.push(`1 ${t}` + (t === 'DEAT' ? ' Y' : '')); if (d && d !== 'ja') o.push(`2 DATE ${toGed(d)}`); if (a) o.push(`2 PLAC ${one(a)}`); } }, s = x => one(x || '').replace(/\//g, '');
    o.push(`0 ${I[i]} INDI`, `1 NAME ${s(p.first)} /${s(p.last)}/`); if (p.nick) o.push(`2 NICK ${one(p.nick)}`); if (p.maiden) o.push(`1 NAME ${s(p.first)} /${s(p.maiden)}/`, '2 TYPE maiden'); if (p.sex) o.push(`1 SEX ${p.sex.toUpperCase()}`); ev('BIRT', p.born, p.bornAt); ev('DEAT', p.died, p.diedAt); if (p.job) o.push(`1 OCCU ${one(p.job)}`);
    if (p.note) p.note.split('\n').forEach((t, n) => o.push(n ? `2 CONT ${t}` : `1 NOTE ${t}`));
    for (const x of F.values()) { if (x.kids.includes(i)) { o.push(`1 FAMC ${x.n}`); if (p.adopted) o.push('2 PEDI adopted'); } if (x.l.includes(i)) o.push(`1 FAMS ${x.n}`); } }
  for (const x of F.values()) { const l = [...x.l].sort((a, b) => (P(a).sex === 'f') - (P(b).sex === 'f') || (P(b).sex === 'm') - (P(a).sex === 'm')); o.push(`0 ${x.n} FAM`);
    if (l.length > 1) o.push(`1 HUSB ${I[l[0]]}`, `1 WIFE ${I[l[1]]}`); else o.push(`1 ${P(l[0]).sex === 'f' ? 'WIFE' : 'HUSB'} ${I[l[0]]}`); if (x.u === 'married' || x.u === 'divorced') o.push('1 MARR Y'); if (x.u === 'divorced') o.push('1 DIV Y'); if (x.u === 'separated') o.push('1 EVEN', '2 TYPE Separation'); if (x.u === 'none') o.push('1 _STAT NOT PARTNERS'); x.kids.forEach(k => o.push(`1 CHIL ${I[k]}`)); }
  return o.concat('0 TRLR').join('\r\n') + '\r\n';
}
function readFile(txt) {
  if (/^\uFEFF?\s*0\s+HEAD/.test(txt)) return readGed(txt);
  const j = JSON.parse(txt); if (j?.format !== 'stammbaum' || !j.people || typeof j.people !== 'object') throw 0; return readPlain(j);
}
function readPlain(j) {
  const out = {title: String(j.title || '').slice(0, 80), people: {}, unions: [], sync: j.sync ? SYNC.valid(j.sync) : null};
  for (const [k, p] of Object.entries(j.people)) out.people[k] = {...clean(p), parents: Array.isArray(p.parents) ? p.parents.filter(x => j.people[x] && x !== k).slice(0, 2) : []};
  for (const u of Array.isArray(j.unions) ? j.unions : []) if (out.people[u?.a] && out.people[u?.b] && u.a !== u.b) out.unions.push({a: u.a, b: u.b, type: TYPES[u.type] ? u.type : 'partner'});
  return out;
}
// Eingelesener Stammbaum. Eindeutige IDs bleiben, damit die Personen beim Zurückgeben wiedererkannt werden; anew vergibt neue in derselben Reihenfolge
function fresh(d, anew) {
  const pre = uid().slice(0, 10), m = Object.fromEntries(Object.keys(d.people).sort().map((k, n) => [k, !anew && SYNC.KEEP.test(k) ? k : pre + n.toString(36).padStart(4, '0')])), c = {};
  for (const [k, p] of Object.entries(d.people)) c['people/' + m[k]] = {...p, parents: p.parents.map(x => m[x])};
  for (const u of d.unions) c[ukey(m[u.a], m[u.b])] = {a: m[u.a], b: m[u.b], type: u.type}; return {docs: c, ids: m};
}
function bring(d, wipe) {
  const {docs: c, ids: m} = fresh(d, !wipe);
  if (wipe) { c['meta/sync'] = SYNC.joined(null, {...c, ...(d.title ? {'meta/tree': {title: d.title}} : {}), ...(d.sync ? {'meta/sync': d.sync} : {})}, Date.now()); for (const k in docs()) if (!k.startsWith('meta/') && !(k in c)) c[k] = null; }
  if (d.title && (wipe || !people().length)) c['meta/tree'] = {title: d.title};
  sel = null; mode = 'all'; fitted = false; commit(c); panel(); toast(`${Object.keys(m).length} Personen importiert.`);
}
$('up').onchange = e => { const f = e.target.files[0], into = wantMerge; wantMerge = false; e.target.value = ''; if (f) takeFile(f, into); };
async function takeFile(f, into) {
  try { const b = await f.arrayBuffer(); let t = new TextDecoder(new Uint8Array(b)[0] === 255 ? 'utf-16le' : 'utf-8').decode(b); if (t.includes('\uFFFD')) t = new TextDecoder('windows-1252').decode(b);
    const set = readBundle(t.replace(/^\uFEFF/, '')); if (set) { if (db) return toast('Mehrere Stammbäume gehen nur in der Version im Browser.'); const like = set.trees.filter(Boolean).map(x => [overlap(x, docs()), x]).filter(x => x[0]).sort((x, y) => y[0] - x[0])[0]?.[1];
      if (into && !demo) return like ? startSync(like) : toast('In dieser Datei ist kein Stammbaum, der zum geöffneten gehört.'); if (!trees().length) return bringBundle(set); const l = set.trees.filter(x => x && Object.keys(x.people).length);
      return confirmBox(l.length === 1 ? 'Einen Stammbaum importieren?' : `${l.length} Stammbäume importieren?`, `${listed(l.map(x => `„${x.title || 'Ohne Namen'}“`))} ${l.length === 1 ? 'kommt' : 'kommen'} neu dazu. Vorhandene Stammbäume bleiben unverändert.${like && !demo ? ` Oder du übernimmst nur die Änderungen an „${treeName(own)}“.` : ''}`, [...(like && !demo ? [[`In „${treeName(own)}“ übernehmen`, () => startSync(like)]] : []), ['Importieren', () => bringBundle(set)]]); }
    const d = readFile(t), n = Object.keys(d.people).length; if (!n) throw 0; if (into && !demo && people().length) return startSync(d);
    const t0 = bestTree(d); if (!people().length && !t0) return bring(d, true); const here = people().length > 0, own1 = ['Neuer Stammbaum', () => { if (!db) addTree(); bring(d, true); }];
    if (t0) return confirmBox('Änderungen übernehmen?', `Diese Datei gehört zu „${t0.name}“: ${t0.n === 1 ? 'Eine Person ist dieselbe' : t0.n + ' Personen sind dieselben'}. Vor dem Übernehmen siehst du alle Änderungen.`, [[`In „${t0.name}“ übernehmen`, () => startSync(d, t0.id)], ...(db ? [] : [own1]), ...(here ? [['Ersetzen', () => bring(d, true)]] : [])]);
    confirmBox(`${n} Personen importieren?`, db || demo ? 'Die Datei kann den jetzigen Stammbaum ersetzen oder zu ihm dazukommen.' : `Als eigener Stammbaum bleibt „${treeName(own)}“ unverändert. Beim Abgleichen bestätigst du, welche Personen dieselben sind.`, [...(db || demo ? [] : [own1]), ...(demo ? [] : [[`Mit „${treeName(own)}“ abgleichen`, () => startSync(d)]]), ['Dazunehmen', () => bring(d, false)], ['Ersetzen', () => bring(d, true)]]);
  } catch { toast('Diese Datei ist weder eine Sicherung noch eine GEDCOM-Datei.'); } }
// Datei auf die Seite ziehen. Die Fläche liegt über allem, deshalb meldet nur sie das Verlassen des Fensters
const zone = $('zone'); let zoneT = 0;
const hasFile = e => [...(e.dataTransfer?.types || [])].includes('Files');
// Browser melden dragover laufend; bleibt es aus, wurde das Ziehen abgebrochen
const dragging = e => { if (!hasFile(e)) return; e.preventDefault(); zone.hidden = dlg.open || !canEdit(); e.dataTransfer.dropEffect = zone.hidden ? 'none' : 'copy'; clearTimeout(zoneT); zoneT = setTimeout(() => { zone.hidden = true; }, 1500); };
addEventListener('dragenter', dragging); addEventListener('dragover', dragging);
zone.addEventListener('dragleave', () => { zone.hidden = true; });
addEventListener('drop', e => { if (!hasFile(e)) return; e.preventDefault(); const on = !zone.hidden, l = [...e.dataTransfer.files]; zone.hidden = true; if (!on || !l.length) return; // sonst würde der Browser die Datei anzeigen
  if (l.length > 1) return toast('Bitte immer nur eine Datei ablegen.'); if (!/\.(json|ged|gedcom|txt)$/i.test(l[0].name)) return toast('Das ist keine Stammbaumdatei. Möglich sind JSON und GEDCOM.');
  menu(null); treePop(false); flush(); if (demo) setDemo(false); takeFile(l[0], false); });
function picture() { const t = docs()['meta/tree']?.title || '', h = t ? 70 : 0, w = Math.max(L.W + 80, 300), H = L.H + 100 + h; return {w, h: H, s: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${H}" viewBox="-40 ${-50 - h} ${w} ${H}" font-family="${PAPER.font}"><rect x="-40" y="${-50 - h}" width="${w}" height="${H}" fill="${PAPER.ground}"/>${t ? `<text x="0" y="${-h}" font-size="32" font-weight="700" fill="${PAPER.ink}">${esc(clip(t, '700 32px ' + PAPER.font, w - 80))}</text>` : ''}${drawing(PAPER, false)}</svg>`}; }
async function save(kind) {
  const base = (docs()['meta/tree']?.title || 'Stammbaum').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Stammbaum'; let data, fn;
  if (kind === 'json') { fn = base + '.json'; if (!demo) { own['meta/sync'] = SYNC.shared(own); if (!db) saveTree(); } data = JSON.stringify({format: 'stammbaum', ...asFile(docs())}, null, 1); }
  if (kind === 'ged') { fn = alone ? base + '.ged' : base + ' GEDCOM.txt'; data = writeGed(); }
  if (kind === 'svg') { fn = base + '.svg'; data = picture().s; }
  if (kind === 'png') { fn = base + '.png'; const p = picture(), im = new Image(), u = URL.createObjectURL(new Blob([p.s], {type: 'image/svg+xml'})); await new Promise((y, n) => { im.onload = y; im.onerror = n; im.src = u; });
    const k = Math.min(2.5, 12000 / p.w, 12000 / p.h, Math.sqrt(6e7 / (p.w * p.h))), c = document.createElement('canvas'); c.width = p.w * k; c.height = p.h * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); data = await new Promise(y => c.toBlob(y, 'image/png')); if (!data) throw 0; }
  if (!downloads) return toast('Speichern als Datei ist in dieser Ansicht nicht möglich.');
  await downloads.save({filename: fn, data}); if (kind === 'ged' && !alone) toast('Für andere Programme die Endung .txt in .ged ändern.');
}

// ---- Mehrere Stammbäume in einer Datei, samt Verknüpfungen ----
const asFile = d => { const has = k => d['people/' + k]; return {title: d['meta/tree']?.title || '', people: Object.fromEntries(Object.entries(d).filter(([k]) => k.startsWith('people/')).map(([k, p]) => [k.slice(7), p])), unions: Object.entries(d).filter(([k, u]) => k.startsWith('unions/') && has(u.a) && has(u.b)).map(([, u]) => u), ...(d['meta/sync'] ? {sync: d['meta/sync']} : {})}; };
let bu = null; // {l: Verzeichnis, on: Set gewählter Stammbäume, g: Verknüpfungen, die es noch gibt}
function startBundle() {
  const l = trees().filter(t => t.n > 0), D = Object.fromEntries(l.map(t => [t.id, treeDocs(t.id)])); asked = null;
  const g = groups().map(x => x.filter(m => D[m.t]?.['people/' + m.p])).filter(x => x.length > 1);
  bu = {l, D, g, on: LINKS.near(g, tree)}; if (!D[tree]) bu.on = new Set(); bundleView(); dlg.showModal();
}
function bundleView() {
  const {l, g, on} = bu, foc = document.activeElement?.dataset?.bu, nm = id => `„${l.find(t => t.id === id).name}“`, n = LINKS.pack(g, [...on]).length;
  const tied = t => [...new Set(g.filter(x => x.some(m => m.t === t)).flat().map(m => m.t))].filter(x => x !== t), lost = [...new Set([...on].flatMap(tied))].filter(x => !on.has(x));
  dlg.innerHTML = `<h2>Mehrere Stammbäume exportieren</h2><p>Alle gewählten kommen in eine Datei. Beim Öffnen werden sie wieder einzeln angelegt, mit ihren Verknüpfungen.</p><div class="scroll gap">
${l.map(t => `<label class="tick part"><input type="checkbox" data-bu="${esc(t.id)}" ${on.has(t.id) ? 'checked' : ''}><span>${esc(t.name)}<small>${many(+t.n || 0)}${tied(t.id).length ? ', verknüpft mit ' + esc(listed(tied(t.id).map(nm))) : ''}</small></span></label>`).join('')}</div>
<p class="gap" role="status">${on.size ? `${on.size === 1 ? '1 Stammbaum' : on.size + ' Stammbäume'}, ${n === 1 ? '1 verknüpfte Person' : n ? n + ' verknüpfte Personen' : 'keine Verknüpfungen'}.` : 'Noch nichts ausgewählt.'}${lost.length ? ` Verknüpfungen zu ${esc(listed(lost.map(nm)))} fehlen dann in der Datei.` : ''}</p>
<div class="foot"><button class="main" data-buok ${on.size ? '' : 'disabled'}>Datei speichern</button>${on.size < l.length ? '<button data-buall>Alle auswählen</button>' : ''}<button data-mx>Abbrechen</button></div>`;
  dlg.classList.add('big'); if (foc) [...dlg.querySelectorAll('[data-bu]')].find(e => e.dataset.bu === foc)?.focus();
}
async function saveBundle() {
  const {l, D, g, on} = bu, ids = l.map(t => t.id).filter(t => on.has(t)), day = new Date().toLocaleDateString('sv');
  for (const t of ids) { const d = t === tree ? own : D[t]; d['meta/sync'] = SYNC.shared(d); D[t] = d; putTree(t, d); }
  await downloads.save({filename: `Stammbäume ${day}.json`, data: JSON.stringify({format: 'stammbaum-sammlung', trees: ids.map(t => asFile(D[t])), links: LINKS.pack(g, ids)}, null, 1)}); dlg.close();
}
dlg.addEventListener('close', () => { bu = null; });
dlg.addEventListener('change', e => { const t = e.target.dataset.bu; if (!bu || !t) return; e.target.checked ? bu.on.add(t) : bu.on.delete(t); bundleView(); });
dlg.addEventListener('click', e => { const d = e.target.closest('button')?.dataset; if (!bu || !d) return; if ('buall' in d) { bu.on = new Set(bu.l.map(t => t.id)); bundleView(); } else if ('buok' in d) saveBundle().catch(x => { if (x?.code !== 'declined') toast('Die Datei konnte nicht gespeichert werden.'); }); });
function readBundle(txt) { // null: keine Sammlung
  let j; try { j = JSON.parse(txt); } catch { return null; } if (j?.format !== 'stammbaum-sammlung') return null; if (!Array.isArray(j.trees)) throw 0;
  const all = j.trees.map(t => t && typeof t.people === 'object' && t.people ? readPlain(t) : null); if (!all.some(t => t && Object.keys(t.people).length)) throw 0; return {trees: all, links: j.links};
}
function bringBundle({trees: l, links}) {
  const made = [], maps = l.map(t => { if (!t || !Object.keys(t.people).length) return null; const {docs: d, ids} = fresh(t), id = uid(); if (t.title) d['meta/tree'] = {title: t.title}; d['meta/sync'] = SYNC.joined(null, {...d, ...(t.sync ? {'meta/sync': t.sync} : {})}, Date.now()); made.push([id, d]); return {t: id, ids}; });
  flush(); let n = 0; for (const [id, d] of made) { if (!putTree(id, d)) { for (const [x] of made.slice(0, n + 1)) dropTree(x); return; } n++; }
  const add = LINKS.unpack(links, maps); if (add.length) write('stammbaum:links', [...groups(), ...add]);
  openTree(made[0][0]); toast(`${n === 1 ? 'Ein Stammbaum' : n + ' Stammbäume'} importiert${add.length ? `, ${add.length === 1 ? 'eine Person ist' : add.length + ' Personen sind'} verknüpft` : ''}.`);
}

// ---- Beispiel (frei erfunden) ----
function sample() {
  const d = {'meta/tree': {title: 'Familie Lindhorst'}};
  for (const r of ['a|Wilhelm|Lindhorst||m|1898|1971||Müller', 'b|Frieda|Lindhorst|Evers|f|1903|1988|', 'c|Karl|Lindhorst||m|1927|2004|a b|Bäcker', 'd|Hanna|Lindhorst|Petersen|f|1931|2015|o q|Schneiderin', 'e|Elsbeth|Rautenberg|Lindhorst|f|1930|2019|a b', 'f|Otto|Rautenberg||m|1925|1999|', 'g|Jürgen|Lindhorst||m|1955||c d|Tischler', 'h|Monika|Lindhorst|Sander|f|1958||r s|Lehrerin', 'i|Renate|Lindhorst||f|1960||c d|Ärztin', 'j|Paolo|Ricci||m|1957||', 'k|Bernd|Rautenberg||m|1959||e f', 'l|Anna|Lindhorst||f|1986||g h', 'm|Tobias|Lindhorst||m|1989||g h', 'n|Giulia|Ricci||f|1992||j i', 'o|Heinrich|Petersen||m|1899|1944|', 'q|Martha|Petersen|Holm|f|1905|1990|', 'r|Ernst|Sander||m|1929|2001|', 's|Ilse|Sander|Kruse|f|1934||', 't|Jonas|Weber||m|1984||', 'u|Mila|Weber||f|2015||t l', 'v|Emil|Weber||m|2018||t l', 'w|Svenja|Lindhorst|Brandt|f|1990||', 'x|Noah|Lindhorst||m|2021||m w']) {
    const [i, first, last, maiden, sex, born, died, ps, job] = r.split('|'); d['people/' + i] = {...clean({first, last, maiden, sex, born, died, job}), parents: ps ? ps.split(' ') : []}; }
  for (const u of ['a b', 'c d', 'e f', 'g h', 'i j divorced', 'o q', 'r s', 'l t', 'm w']) { const [a, b, t] = u.split(' '); d[ukey(a, b)] = {a, b, type: t || 'married'}; }
  return d;
}
function setDemo(on) { flush(); kin = null; cut = null; demo = on ? sample() : null; past = []; future = []; sel = null; mode = 'all'; fitted = false; L = null; if (!on) svg.innerHTML = ''; render(); panel(); }

// ---- Stammbaum in der Adresszeile (nur außerhalb von Claude) ----
let urlOn = false, urlTimer = 0, urlRun = 0;
function queueUrl() { if (!urlOn) return; clearTimeout(urlTimer); urlTimer = setTimeout(() => writeUrl().catch(() => {}), 400); }
async function writeUrl() {
  clearTimeout(urlTimer); const n = ++urlRun, id = tree, h = demo || !people().length ? '' : '#' + await LINK.encode(docs(), {mode, root, side});
  // history.state merkt sich den Eintrag: Neu laden öffnet ihn wieder, statt einen neuen anzulegen
  try { sessionStorage.setItem('stammbaum:tab', id); } catch {}
  if (n === urlRun && (location.hash !== h || history.state?.tree !== id)) history.replaceState({tree: id}, '', location.pathname + location.search + h);
  return location.href;
}
// Ändert sich die Adresse, während die Seite schon neu lädt, geht history.state verloren: Dann gilt der zuletzt in diesem Tab geöffnete Stammbaum
let reloaded = performance.getEntriesByType?.('navigation')[0]?.type === 'reload';
async function openUrl() {
  let last = history.state?.tree; if (!last && reloaded) try { last = sessionStorage.getItem('stammbaum:tab'); } catch {} reloaded = false;
  const h = location.hash.slice(1), known = trees().find(t => t.id === last); urlOn = false; clearTimeout(urlTimer); urlRun++;
  if (known) { if (known.id !== tree) openTree(known.id); }
  else if (h.startsWith(FILE_PRE) && /^[\w-]{10,200}$/.test(h.slice(FILE_PRE.length))) { const id = h.slice(FILE_PRE.length), c = cons().find(c => c.id === id), t = c && Object.keys(c.trees).find(t => trees().some(x => x.id === t)); if (!googleOn()) toast('Google Drive ist auf dieser Seite nicht eingerichtet.'); else if (t) openTree(t); else cloudMenu(id); }
  else if (h.startsWith(NC_PRE)) { let s = null; try { s = NEXTCLOUD.parse(decodeURIComponent(h.slice(NC_PRE.length))); } catch {} const c = s && cons().find(c => c.id === s.id), t = c && Object.keys(c.trees).find(t => trees().some(x => x.id === t)); if (!s || !cloudOn()) toast('Der Link ist unvollständig oder beschädigt.'); else if (t) openTree(t); else ncMenu(s.id); }
  else if (h.startsWith(LINK.PRE)) try {
    const d = await LINK.decode(h);
    if (count(d.docs)) { flush(); const old = trees().find(t => t.src === h || LINK.equal(treeDocs(t.id), d.docs));
      if (old) { if (old.id !== tree || demo) openTree(old.id); } else { const {docs: D, ids} = fresh({people: Object.fromEntries(Object.entries(d.docs).filter(([k]) => k.startsWith('people/')).map(([k, p]) => [k.slice(7), p])), unions: Object.entries(d.docs).filter(([k]) => k.startsWith('unions/')).map(([, u]) => u)}); if (d.docs['meta/tree']) D['meta/tree'] = d.docs['meta/tree']; d.docs = D; d.root = ids[d.root]; addTree(D, h); }
      if (d.side !== side) turn(d.side); if (P(d.root)) { ({mode, root} = d); fitted = false; render(); }
      if (!old) toast(`„${treeName(d.docs)}“ als neuer Stammbaum gespeichert.`); }
  } catch { toast('Der Link ist unvollständig oder beschädigt.'); }
  urlOn = true; queueUrl();
}
async function shareLink() {
  const u = await writeUrl(); asked = null;
  dlg.innerHTML = `<h2>Link zum Teilen</h2><p>Der Link enthält alle Personen mit Daten und Notizen, auch lebende. Wer ihn bekommt, kann alles lesen. Er zeigt den jetzigen Stand, spätere Änderungen brauchen einen neuen Link.</p>${u.length > 8000 ? `<p class="warn">Mit ${u.length.toLocaleString('de')} Zeichen ist er sehr lang. Manche Messenger und Mailprogramme schneiden ihn ab, dann besser eine Sicherung (JSON) schicken.</p>` : ''}<label style="margin-top:12px">Link<input id="d-url" readonly></label><div class="foot"><button class="main" id="d-copy">Link kopieren</button><button id="d-no">Schließen</button></div>`;
  $('d-url').value = u; $('d-url').onfocus = e => e.target.select(); $('d-no').onclick = () => dlg.close();
  $('d-copy').onclick = async () => { try { await navigator.clipboard.writeText(u); dlg.close(); toast('Link kopiert.'); } catch { $('d-url').focus(); $('d-url').select(); $('d-copy').textContent = 'Bitte von Hand kopieren'; } };
  if (!dlg.open) dlg.showModal();
}
if (alone && window.CompressionStream) { document.querySelector('[data-f=link]').hidden = false; addEventListener('hashchange', openUrl); }

const treePop = on => { if (!on && $('treepop').contains(document.activeElement)) document.activeElement.blur(); $('treepop').hidden = !on; $('trees').setAttribute('aria-expanded', on); };
$('trees').onclick = () => { flush(); $('treelist').hidden = !!db || !ready; document.querySelector('[data-f=clear]').hidden = !db; document.querySelector('[data-f=merge]').hidden = !!db || !!demo || !people().length; treeMenu(); treePop($('treepop').hidden); };
$('treelist').onclick = e => { const b = e.target.closest('button'); if (!b) return; treePop(false); if (b.dataset.kill) killTree(b.dataset.kill); else if (b.dataset.tree) { if (b.dataset.tree !== tree || demo) openTree(b.dataset.tree); } else addTree(); };

// ---- Bedienung ----
$('undo').onclick = undo; $('redo').onclick = redo; $('zi').onclick = () => zoom(1.25); $('zo').onclick = () => zoom(.8); $('fit').onclick = fit; $('leave').onclick = () => setDemo(false); $('new').onclick = () => { if (kin) setKin(null); endCut(); flush(); ask('solo'); };
$('title').onchange = e => commit({'meta/tree': {title: e.target.value.trim()}}); $('title').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); treePop(false); $('trees').focus(); } };
$('focus-x').onclick = () => setMode('all');
$('first').onsubmit = e => { e.preventDefault(); const n = clean({first: $('s-first').value, last: $('s-last').value, maiden: $('s-maiden').value, born: $('s-born').value}); if (!n.first && !n.last && !n.maiden) { $('s-first').focus(); return toast('Bitte mindestens einen Namen eintragen.'); } const id = uid(); kin = null; n.parents = []; commit({['people/' + id]: n}); e.target.reset(); select(id); };
// Aufklappmenü Export; keep(…) hält ein Menü im sichtbaren Bereich
const drops = [...document.querySelectorAll('.drop')];
function keep(p) { p.style.right = ''; const l = p.getBoundingClientRect().left; if (l < 8) p.style.right = l - 8 + 'px'; }
const menu = which => drops.forEach(d => { const [b, p] = d.children, on = d === which; p.hidden = !on; b.setAttribute('aria-expanded', on); if (on) keep(p); });
drops.forEach(d => { d.firstElementChild.onclick = () => { document.querySelector('[data-f=bundle]').hidden = !linkable() || trees().filter(t => t.n > 0).length < 2; menu(d.lastElementChild.hidden ? d : null); }; });
document.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (!b) return; const g = b.closest('.g'), l = g.querySelector('[id$="-last"]'), m = g.querySelector('[id$="-maiden"]'); m.value = l.value.trim(); if (m.id === 'f-maiden') saveForm(); if (!e.detail) l.focus(); });
document.addEventListener('click', e => { const b = e.target.closest('[data-sex]'); if (!b) return; const box = b.closest('.sex'), i = box.querySelector('input'); i.value = i.value === b.dataset.sex ? '' : b.dataset.sex; syncSex(box); if (i.id === 'f-sex') saveForm(); });
document.addEventListener('click', e => { const f = e.target.closest('[data-f]')?.dataset.f; if (!e.target.closest('#exp')) menu(null); if (!e.target.closest('#treebox')) treePop(false); if (!e.target.closest('.find')) $('hits').hidden = true; if (!f) return; treePop(false); flush();
  if (f === 'demo') setDemo(true); else if (f === 'import') { wantMerge = false; if (canEdit()) $('up').click(); } else if (f === 'bundle') startBundle(); else if (f === 'drive') { if (demo) setDemo(false); cloudMenu(); } else if (f === 'nextcloud') { if (demo) setDemo(false); ncMenu(); } else if (!people().length) toast('Der Stammbaum ist noch leer.');
  else if (f === 'merge') startMerge(); else if (f === 'link') shareLink().catch(() => toast('Der Link konnte nicht erstellt werden.'));
  else if (f === 'clear') confirmBox('Alle Personen löschen?', `${people().length} Personen und ihre Verbindungen werden entfernt. Rückgängig geht nur, solange diese Seite offen ist.`, [['Alle löschen', () => { sel = null; commit(Object.fromEntries(Object.keys(docs()).filter(k => !k.startsWith('meta/')).map(k => [k, null]))); panel(); }]]);
  else save(f).catch(x => { if (x?.code !== 'declined') toast('Die Datei konnte nicht gespeichert werden.'); }); });
// Treffer sortiert: ganzer Name, dann Namensanfang, Namensteil, übrige Angaben
function search(q) {
  const words = q.split(/\s+/), out = [];
  for (const i of people()) { const p = P(i), names = [p.first, p.nick, p.last, p.maiden].join(' ').toLowerCase(), parts = names.split(/[\s-]+/), rest = [p.born, p.bornAt, p.job].join(' ').toLowerCase();
    const s = words.map(w => parts.includes(w) ? 0 : parts.some(n => n.startsWith(w)) ? 1 : names.includes(w) ? 2 : rest.includes(w) ? 3 : 99); if (Math.max(...s) < 99) out.push([s.reduce((a, b) => a + b), i]); }
  return out.sort((a, b) => a[0] - b[0] || name(a[1]).localeCompare(name(b[1]), 'de') || yr(a[1]) - yr(b[1])).map(x => x[1]);
}
$('q').oninput = $('q').onfocus = () => { const q = $('q').value.trim().toLowerCase(), h = $('hits'); h.hidden = !q; if (!q) return; const r = search(q).slice(0, 30);
  h.innerHTML = r.map(i => `<button data-hit="${esc(i)}">${esc([name(i), life(P(i))].filter(Boolean).join('  '))}</button>`).join('') || '<p>Niemand gefunden</p>'; };
$('q').onkeydown = e => { if (e.key === 'Enter') $('hits').querySelector('button')?.click(); };
$('hits').onclick = e => { const i = e.target.closest('button')?.dataset.hit; if (i) { $('hits').hidden = true; $('q').value = ''; if (cut) show(i); else select(i); } };
document.addEventListener('keydown', e => { if (dlg.open) return; if (e.key === 'Escape') { if (drops.some(d => !d.lastElementChild.hidden) || !$('hits').hidden || !$('treepop').hidden) { menu(null); treePop(false); $('hits').hidden = true; } else if (cut) endCut(); else if (kin) setKin(null); else if (sel) select(null); }
  if ((e.ctrlKey || e.metaKey) && !/INPUT|TEXTAREA/.test(e.target.tagName)) { const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if (k === 'y') { e.preventDefault(); redo(); } } });
svg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const i = e.target.dataset?.id, j = e.target.dataset?.jump; if (i || j) { e.preventDefault(); i ? select(i) : jump(j); } } });
const pts = new Map(); let moved = 0, hit = null;
svg.addEventListener('pointerdown', e => { if (e.button) return; svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) { moved = 0; hit = e.target.closest('.p,.add'); } else moved = 99; });
svg.addEventListener('pointermove', e => { const o = pts.get(e.pointerId); if (!o) return; const n = [e.clientX, e.clientY], r = svg.getBoundingClientRect();
  if (pts.size === 1) { moved += Math.hypot(n[0] - o[0], n[1] - o[1]); if (moved > 5) { view.x += n[0] - o[0]; view.y += n[1] - o[1]; svg.classList.add('drag'); cam(); } }
  else { const q = [...pts].find(([i]) => i !== e.pointerId)[1], d = p => Math.hypot(p[0] - q[0], p[1] - q[1]); view.x += (n[0] - o[0]) / 2; view.y += (n[1] - o[1]) / 2; zoom(d(n) / (d(o) || 1), (n[0] + q[0]) / 2 - r.left, (n[1] + q[1]) / 2 - r.top); }
  pts.set(e.pointerId, n); });
const end = e => { if (!pts.delete(e.pointerId)) return; svg.classList.remove('drag'); if (e.type === 'pointerup' && moved <= 5 && !pts.size) { document.activeElement?.blur?.(); if (hit?.dataset.jump) jump(hit.dataset.jump); else if (hit?.dataset.add) { flush(); ask(hit.dataset.add); } else select(hit?.dataset.id || null); } };
svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
svg.addEventListener('wheel', e => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * (e.deltaMode ? .05 : e.ctrlKey ? .01 : .0015)), e.clientX - r.left, e.clientY - r.top); }, {passive: false});
let size = 0; const ro = new ResizeObserver(() => { const w = svg.clientWidth; if (!size && w) { fitted = false; render(); } else if (w && !$('start').hidden) render(); size = w; }); ro.observe(svg);
document.fonts?.ready.then(() => { if (L) render(); });

// ---- Google Drive und Nextcloud: gemeinsame Dateien (Abgleich in drive.js) ----
// stammbaum:drive = [Verbindung], bei Nextcloud beginnt die id mit 'nc:' und pw ist das Passwort der Freigabe, stammbaum:drive-user = zuletzt angemeldete Adresse
const cloudOn = () => alone && !db, googleOn = () => cloudOn() && !!GOOGLE.client && !!GOOGLE.key, FILE_PRE = 'drive.', NC_PRE = 'nextcloud.', isNc = c => NEXTCLOUD.is(c.id);
const apiOf = c => isNc(c) ? NEXTCLOUD.api(c.id, c.pw) : DRIVE.api, joined = c => isNc(c) ? !c.locked : googleOn() && !!DRIVE.token();
const cons = () => { const l = read('stammbaum:drive'); return Array.isArray(l) ? l.filter(c => c?.id && c.trees && Array.isArray(c.off) && Array.isArray(c.out) && Array.isArray(c.links)) : []; };
const keepCon = c => { const l = cons(); return write('stammbaum:drive', l.some(x => x.id === c.id) ? l.map(x => x.id === c.id ? c : x) : [...l, c]); };
const conOf = t => cons().find(c => t in c.trees);
const cloudState = {}; // Datei -> {state, ask}
let cloudTimer = 0, cloudBusy = false, cloudDlg = null, turnOf = Promise.resolve();
const alone1 = fn => { const run = () => navigator.locks ? navigator.locks.request('stammbaum-drive', fn) : fn(), p = turnOf.then(run, run); turnOf = p.catch(() => {}); return p; }; // immer nur ein Abgleich, auch über mehrere Tabs
const CLOUD = {login: ['Nicht bei Google angemeldet, Änderungen bleiben vorerst hier', 'Anmelden'], ask: ['Unterschiede zu Google Drive', 'Entscheiden'], offline: ['Google Drive nicht erreichbar, Änderungen bleiben vorerst hier', 'Erneut versuchen'],
  gone: ['Datei in Google Drive nicht gefunden', 'Ansehen'], bad: ['Datei in Google Drive ist nicht lesbar', 'Ansehen'], full: ['Google-Speicher ist voll', 'Erneut versuchen'], setup: ['Google Drive ist noch nicht fertig eingerichtet', 'Ansehen'], readonly: ['Google Drive: nur Leserechte, Änderungen bleiben hier'], ok: ['In Google Drive gespeichert'], local: ['Browserspeicher ist voll', 'Ansehen']};
const WHY = {denied: 'Die Anmeldung wurde abgelehnt.', closed: 'Die Anmeldung wurde abgebrochen.', blocked: 'Der Browser hat das Google-Fenster blockiert. Bitte erlaube Pop-ups für diese Seite.', scope: 'Ohne die Erlaubnis für Drive-Dateien geht es nicht. Bitte setze bei der Anmeldung das Häkchen.', offline: 'Google ist gerade nicht erreichbar.', login: 'Bitte melde dich bei Google an.',
  gone: 'Die Datei wurde nicht gefunden. Vielleicht wurde sie gelöscht, nicht für dich freigegeben, oder du bist mit einem anderen Google-Konto angemeldet.', bad: 'Diese Datei wurde nicht über Google Drive hier angelegt oder ist beschädigt. Eine normale Sicherung lädst du herunter, öffnest sie über „Datei öffnen“ und legst sie dann neu in Google Drive an.', full: 'Der Google-Speicher ist voll.', setup: 'Im Google-Projekt dieser Seite ist die Google Drive API noch nicht eingeschaltet.'};
const NC = {login: ['Passwort für die Nextcloud-Freigabe fehlt, Änderungen bleiben vorerst hier', 'Eingeben'], ask: ['Unterschiede zu Nextcloud', 'Entscheiden'], offline: ['Nextcloud nicht erreichbar, Änderungen bleiben vorerst hier', 'Erneut versuchen'], slow: ['Nextcloud macht nach Fehlversuchen eine Pause', 'Erneut versuchen'], gone: ['Freigabe in Nextcloud nicht gefunden', 'Ansehen'], bad: ['Datei in Nextcloud ist nicht lesbar', 'Ansehen'],
  full: ['Speicher in Nextcloud ist voll', 'Erneut versuchen'], setup: ['Nextcloud lässt diese Seite nicht zu', 'Ansehen'], folder: ['Freigabelink führt zu einem Ordner', 'Ansehen'], readonly: ['Nextcloud: nur Leserechte, Änderungen bleiben hier'], ok: ['In Nextcloud gespeichert'], local: CLOUD.local};
const NCWHY = {login: 'Das Passwort fehlt oder ist falsch.', offline: 'Die Nextcloud ist gerade nicht erreichbar.', slow: 'Nach mehreren falschen Versuchen macht die Nextcloud eine Pause. Bitte versuche es in etwa einer halben Stunde noch einmal.', gone: 'Diese Freigabe gibt es nicht oder nicht mehr.', bad: 'Diese Datei wurde nicht hier für Nextcloud erstellt oder ist beschädigt.', full: 'Der Speicher in der Nextcloud ist voll.',
  setup: 'Die Nextcloud ist erreichbar, lässt aber Zugriffe von dieser Seite noch nicht zu. Das muss ihr Administrator einmal erlauben.', folder: 'Der Link führt zu einem Ordner. Bitte teile die Stammbaum-Datei selbst.', readonly: 'Die Freigabe erlaubt nur das Ansehen.'};
const says = c => isNc(c) ? NC : CLOUD, why = c => isNc(c) ? NCWHY : WHY, ncRest = {}; // ncRest: Nextcloud bremst nach vielen Fehlversuchen, deshalb danach Pause
const setDocs = (t, d) => { if (t === tree) { own = d; past = []; future = []; cut = null; } if (!putTree(t, d)) throw Object.assign(new Error('local'), {kind: 'local'}); };
function redraw() { if (demo) return; render(); const e = document.activeElement, id = aside.contains(e) && e.id, pos = id && e.selectionStart; panel(); if (id && $(id)) { $(id).focus({preventScroll: true}); try { $(id).setSelectionRange(pos, pos); } catch {} } }
const toDocs = j => { const d = readPlain(j), o = d.title ? {'meta/tree': {title: d.title}} : {}; for (const k in d.people) o['people/' + k] = d.people[k]; for (const u of d.unions) o[ukey(u.a, u.b)] = u; return o; };
const store = {uid, read: toDocs, keep: keepCon, groups: () => groups(), has: t => t === tree ? !isEmpty(own) || trees().some(x => x.id === t) : trees().some(x => x.id === t),
  file: d => { const f = asFile(d); delete f.sync; return f; }, docs: t => JSON.parse(JSON.stringify(t === tree ? own : treeDocs(t))), setGroups: g => write('stammbaum:links', g), // Kopie: der Abgleich vergleicht später damit
  calm: () => { if (dlg.open && !cloudDlg) throw Object.assign(new Error('busy'), {kind: 'busy'}); if (!demo) flush(); }, // offenes Fenster arbeitet noch mit dem alten Stand
  put(t, d) { const was = store.has(t) ? store.docs(t) : {}; const old = was['meta/sync']; if (old) d = {...d, 'meta/sync': old}; setDocs(t, d); store.moved = true;
    for (const k in d) if (k.startsWith('people/') && was[k]) mirrorAll(t, k.slice(7), was[k], d[k]);
    if (count(was)) spreadFamily(t, was, d); }};
function mirrorAll(from, id, old, now) { const ch = LINKS.changes(old, now); if (!Object.keys(ch).length) return;
  for (const m of LINKS.others(groups(), {t: from, p: id})) { if (m.t === from || !store.has(m.t)) continue; const d = store.docs(m.t), k = 'people/' + m.p; if (d[k]) { d[k] = LINKS.put(d[k], ch); setDocs(m.t, d); } } }
const cycle = id => alone1(async () => { // ein Abgleich dieser Datei
  const c = cons().find(c => c.id === id); if (!c) return null; let r; store.moved = false; const names = Object.keys(c.trees);
  try { if (!joined(c)) throw {kind: 'login'}; r = await DRIVE.cycle(c, apiOf(c), store); }
  catch (e) { if (e.kind === 'busy') { cloudSoon(3000); r = cloudState[id] || {state: 'ok'}; } else { if (!e.kind) console.error(e); r = {state: e.kind || 'offline'}; } }
  if (isNc(c)) { const s = r.state; ncRest[id] = ['ok', 'ask', 'readonly', 'local'].includes(s) ? 0 : Date.now() + (s === 'offline' ? 6e4 : 6e5); if (s === 'login' && !c.locked) { c.locked = true; keepCon(c); } }
  const left = names.filter(t => !(t in c.trees) && store.has(t)); if (r.state === 'ok' && left.length) toast(`${listed(left.map(t => `„${treeName(store.docs(t))}“`))} wurde aus der gemeinsamen Datei genommen. Hier bleibt der Stammbaum erhalten.`);
  cloudState[id] = r; if (store.moved) redraw(); status(); return r;
});
async function cloudSync(all) { clearTimeout(cloudTimer); if (!cloudOn()) return; if (cloudBusy) return cloudSoon(); if (dlg.open && !cloudDlg) return cloudSoon(3000); cloudBusy = true; try { for (const c of cons()) if (all === true || !(ncRest[c.id] > Date.now())) await cycle(c.id); } finally { cloudBusy = false; status(); } }
function cloudSoon(ms = 2500) { if (!cloudOn()) return; clearTimeout(cloudTimer); cloudTimer = setTimeout(cloudSync, ms); }
onWrite = k => { if (/^stammbaum:(t:|links$)/.test(k) && cloudOn() && cons().length) cloudSoon(); };
function cloudStatus(s) { // true: der geöffnete Stammbaum liegt in Drive
  if (!cloudOn() || demo) return false; const c = conOf(tree); if (!c) return false; const st = joined(c) ? cloudState[c.id]?.state : 'login', say = says(c), dirty = (!st || st === 'ok') && DRIVE.dirty(c, store);
  const [t, b] = !st || dirty ? [`Wird mit ${isNc(c) ? 'Nextcloud' : 'Google Drive'} abgeglichen …`] : say[st] || say.offline; s.textContent = t; s.hidden = false; s.classList.toggle('ask', !!b);
  if (b) { const e = document.createElement('button'); e.textContent = b; e.onclick = () => st === 'login' ? isNc(c) ? ncMenu(c.id) : cloudLogin(true) : st === 'ask' ? decide(c.id) : b === 'Ansehen' ? isNc(c) ? ncMenu() : cloudMenu() : cloudSync(true); s.append(e); } return true;
}
async function cloudLogin(quick) { // direkt nach einem Klick aufrufen
  try { await DRIVE.login(GOOGLE.client, read('stammbaum:drive-user') || ''); DRIVE.api.user().then(u => { if (u) write('stammbaum:drive-user', u); if (cloudDlg) cloudView(); }).catch(() => {}); if (quick) await cloudSync(); return true; }
  catch (e) { toast(WHY[e.kind] || WHY.offline); return false; }
}
// Bei Gegensätzen: dieselbe Übersicht wie beim Übernehmen einer Datei
async function decide(id) {
  const r = await cycle(id), q = r?.ask?.[0]; if (!q) return r && r.state !== 'ok' && toast(why({id})[r.state] || 'Das hat gerade nicht geklappt.');
  if (q.id !== tree || demo) openTree(q.id); flush(); const A = store.docs(q.id), twins = SYNC.twins(A, q.B);
  mg = {file: true, cloud: id, A, B: q.B, twins, pairs: {...twins}, seen: [], pick: q.pick, base: q.sig, step: 2}; mergeView(); dlg.classList.add('big'); dlg.showModal();
}
function decided({cloud, B, result: D}) { const c = {}, t = tree; for (const k of new Set([...Object.keys(own), ...Object.keys(D)])) if (!same(own[k], D[k])) c[k] = D[k] ?? null;
  dlg.close(); if (Object.keys(c).length) { mode = 'all'; commit(c); panel(); }
  alone1(async () => { const x = cons().find(x => x.id === cloud); if (x) { x.trees[t] = SYNC.sign(B); keepCon(x); } }).then(cloudSync); }

function cloudMenu(file) { flush(); if (dlg.open) dlg.close(); const free = trees().filter(t => t.n > 0 && !conOf(t.id)), near = LINKS.near(groups(), tree); cloudDlg = {file, on: new Set(free.filter(t => near.has(t.id)).map(t => t.id))}; DRIVE.prepare().catch(() => {}); cloudView(); dlg.classList.add('big'); dlg.showModal(); }
// Ein Abschnitt je verbundener Datei, für beide Speicher gleich
function cloudFile(c, l, off) { const nm = t => l.find(x => x.id === t)?.name, st = joined(c) ? cloudState[c.id]?.state : 'login', ids = Object.keys(c.trees).filter(nm), nc = isNc(c), open = nc ? /^https:/.test(c.link) : /^https:\/\/(drive|docs)\.google\.com\//.test(c.link);
  return `<section class="cloud"><h3>${esc(c.name || 'Datei')}</h3>${nc ? `<p>${esc(NEXTCLOUD.parse(c.id).host)}</p>` : ''}${says(c)[st] && st !== 'ok' ? `<p class="warn">${esc(why(c)[st] || says(c)[st][0])}</p>` : ''}
${ids.map(t => `<div class="rel"><button class="n" data-tree1="${esc(t)}">${esc(nm(t))}<small>${many(+l.find(x => x.id === t).n || 0)}</small></button>${ids.length + c.off.length > 1 && c.edit ? `<button class="icon" data-cl="out" data-c="${esc(c.id)}" data-t="${esc(t)}" aria-label="${esc(nm(t))} aus der Datei nehmen" title="Aus der Datei nehmen" ${off}>${BIN}</button>` : ''}</div>`).join('')}
<div class="foot">${nc && st === 'login' ? `<button class="main" data-cl="ncpw" data-c="${esc(c.id)}">Passwort eingeben</button>` : ''}<button data-cl="link" data-c="${esc(c.id)}">Link für andere kopieren</button>${open ? `<a class="btn" href="${esc(c.link)}" target="_blank" rel="noopener">In ${nc ? 'Nextcloud' : 'Drive'} öffnen</a>` : ''}${c.off.length ? `<button data-cl="back" data-c="${esc(c.id)}" ${off}>Hier gelöschte zurückholen (${c.off.length})</button>` : ''}<button data-cl="cut" data-c="${esc(c.id)}" ${off}>Trennen</button></div></section>`; }
const cloudTicks = (free, on) => free.map(t => `<label class="tick part"><input type="checkbox" data-cu="${esc(t.id)}" ${on.has(t.id) ? 'checked' : ''}><span>${esc(t.name)}<small>${many(+t.n || 0)}</small></span></label>`).join('');
function ncMenu(share) { flush(); if (dlg.open) dlg.close(); const free = trees().filter(t => t.n > 0 && !conOf(t.id)), near = LINKS.near(groups(), tree); cloudDlg = {nc: true, share, url: '', pw: '', on: new Set(free.filter(t => near.has(t.id)).map(t => t.id))}; ncView(); dlg.classList.add('big'); dlg.showModal(); }
function ncView() {
  const {share, on, busy, url, pw} = cloudDlg, off = busy ? 'disabled' : '', l = trees(), free = l.filter(t => t.n > 0 && !conOf(t.id)), have = cons().filter(isNc), pass = `<label>Passwort der Freigabe<input id="nc-pw" type="password" autocomplete="off" placeholder="leer lassen, falls keins gesetzt ist" value="${esc(pw)}"></label>`;
  if (share) { dlg.innerHTML = `<form data-nc><h2>Gemeinsamer Stammbaum</h2><p>Er liegt in der Nextcloud <b>${esc(NEXTCLOUD.parse(share).host)}</b>. Du brauchst dort kein Konto. Das Passwort bekommst du von der Person, die den Stammbaum geteilt hat.</p>${pass}<div class="foot"><button class="main" data-cl="nc" ${off}>Öffnen</button><button type="button" data-mx>Abbrechen</button></div></form>`; return; }
  const tick = [...on].filter(t => free.some(x => x.id === t)).length;
  dlg.innerHTML = `<h2>Nextcloud</h2><div class="scroll">${have.map(c => cloudFile(c, l, off)).join('') || '<p>Stammbäume in einer Nextcloud speichern und gemeinsam bearbeiten. Wer mitmacht, braucht dort kein Konto. <a href="datenschutz.html" target="_blank">Datenschutz</a></p>'}
${free.length ? `<h3>${have.length ? 'Weitere Stammbäume' : '1. Datei erstellen'}</h3>${cloudTicks(free, on)}<p>Lade die Datei herunter und lege sie in deine Nextcloud. Teile dort die Datei per Link, mit Bearbeitungsrecht und am besten mit Passwort.</p>
<div class="foot"><button data-cl="ncfile" ${tick ? off : 'disabled'}>Datei herunterladen</button>${have.filter(c => c.edit && joined(c)).map(c => `<button data-cl="add" data-c="${esc(c.id)}" ${tick ? off : 'disabled'}>Zu „${esc(c.name)}“ hinzufügen</button>`).join('')}</div>` : ''}
<form data-nc><h3 class="gap">${have.length || !free.length ? 'Freigabelink verbinden' : '2. Freigabelink verbinden'}</h3><label>Freigabelink aus Nextcloud<input id="nc-url" type="url" inputmode="url" autocomplete="off" placeholder="https://cloud.example.org/s/…" value="${esc(url)}"></label>${pass}<div class="foot"><button class="main" data-cl="nc" ${off}>Verbinden</button></div></form>
<p class="gap">Klappt das Verbinden nicht, muss die Nextcloud diese Seite erst zulassen: <a href="https://github.com/twittwer/stammbaum/blob/main/NEXTCLOUD.md" target="_blank" rel="noopener">Anleitung für Administratoren</a></p></div><div class="foot"><button data-mx>Schließen</button></div>`;
}
function cloudView() {
  if (cloudDlg.nc) return ncView();
  const have = cons().filter(c => !isNc(c)), on = !!DRIVE.token(), l = trees(), free = l.filter(t => t.n > 0 && !conOf(t.id)), user = read('stammbaum:drive-user'), {on: sel1, file, busy} = cloudDlg, off = busy ? 'disabled' : '', tick = [...sel1].filter(t => free.some(x => x.id === t)).length;
  if (!on) { dlg.innerHTML = file ? `<h2>Gemeinsamer Stammbaum</h2><p>Dieser Link führt zu einem Stammbaum in Google Drive. Melde dich mit dem Google-Konto an, für das er freigegeben ist, und wähle dann die Datei aus.</p>` : `<h2>Google Drive</h2><p>Stammbäume in Google Drive speichern und gemeinsam bearbeiten. Nach der Anmeldung sieht diese Seite nur die Dateien, die du hier anlegst oder auswählst, nicht dein übriges Drive. <a href="datenschutz.html" target="_blank">Datenschutz</a></p>`;
    dlg.innerHTML += `<div class="foot"><button class="main" data-cl="login" ${off}>Bei Google anmelden</button><button data-mx>Abbrechen</button></div>`; return; }
  dlg.innerHTML = `<h2>${file ? 'Gemeinsamer Stammbaum' : 'Google Drive'}</h2>${user ? `<p>Angemeldet als ${esc(user)}</p>` : ''}${file ? `<p>Google zeigt dir gleich die geteilte Datei. Mit der Auswahl erlaubst du dieser Seite, sie zu bearbeiten.</p><div class="foot"><button class="main" data-cl="pick" ${off}>Datei auswählen</button><button data-mx>Abbrechen</button></div>` : `<div class="scroll">
${have.map(c => cloudFile(c, l, off)).join('')}
${have.length ? '<p class="gap">Zum Freigeben die Datei in Drive öffnen und dort die Personen als „Mitbearbeiter“ einladen, oder sie in einen gemeinsamen Ordner verschieben. Danach schickst du ihnen den Link.</p>' : ''}
${free.length ? `<h3>Noch nicht in Google Drive</h3>${cloudTicks(free, sel1)}<p>Stammbäume in derselben Datei behalten ihre Verknüpfungen. Wer Zugriff auf die Datei hat, sieht alle darin.</p>
<div class="foot"><button class="${have.length ? '' : 'main'}" data-cl="new" ${tick ? off : 'disabled'}>Neue Datei in Drive anlegen</button>${have.filter(c => c.edit).map(c => `<button data-cl="add" data-c="${esc(c.id)}" ${tick ? off : 'disabled'}>Zu „${esc(c.name)}“ hinzufügen</button>`).join('')}</div>` : ''}</div>
<div class="foot"><button data-cl="pick" ${off}>Datei aus Drive öffnen</button><button data-mx>Schließen</button></div>`}`;
}
async function connect(id, extra) { // ausgewählte Datei öffnen
  const had = cons().some(c => c.id === id); if (!had) keepCon(DRIVE.connection(id, [], extra)); else if (extra) keepCon({...cons().find(c => c.id === id), ...extra}); const before = new Set(trees().map(t => t.id)), r = await cycle(id), c = cons().find(c => c.id === id), t = Object.keys(c.trees).find(t => !before.has(t)) || Object.keys(c.trees)[0];
  if (!['ok', 'ask', 'readonly'].includes(r.state)) { if (!had) { write('stammbaum:drive', cons().filter(c => c.id !== id)); delete cloudState[id]; } toast(why({id})[r.state] || 'Die Datei konnte nicht geöffnet werden.'); return false; }
  if (t) openTree(t); if (dlg.open) dlg.close(); if (r.state === 'ask') await decide(id); else toast(`„${c.name}“ ist verbunden. Änderungen werden automatisch abgeglichen.`); return true;
}
function safeIds(t) { // ältere Stammbäume aus Links haben keine eindeutigen Personen-IDs
  const d = store.docs(t); if (Object.keys(d).filter(k => k.startsWith('people/')).every(k => SYNC.KEEP.test(k.slice(7)))) return; const f = asFile(d), {docs: n, ids} = fresh(f, true); for (const k in d) if (k.startsWith('meta/') && k !== 'meta/sync') n[k] = d[k];
  write('stammbaum:links', groups().map(g => g.map(m => m.t === t ? {...m, p: ids[m.p]} : m).filter(m => m.p))); if (t === tree) { sel = ids[sel] || null; root = ids[root] || null; if (!root) mode = 'all'; } setDocs(t, n); redraw();
}
const instead = f => { dlg.close(); cloudDlg = null; f(); }; // Rückfrage an Stelle der Übersicht
const cloudActs = {
  login: async () => { if (!await cloudLogin()) return; const f = cloudDlg?.file; if (f) try { await DRIVE.api.meta(f); return connect(f); } catch {} cloudSync().then(() => { if (cloudDlg) cloudView(); }); }, // schon freigeschaltet: gleich öffnen
  nc: async () => { const s = NEXTCLOUD.parse(cloudDlg.share || cloudDlg.url); if (!s) return toast('Das ist kein Freigabelink aus Nextcloud. Er sieht so aus: https://cloud.example.org/s/abc123'); await connect(s.id, {pw: cloudDlg.pw, locked: false}); },
  ncpw: id => instead(() => ncMenu(id)),
  ncfile: async () => { const ids = trees().map(t => t.id).filter(t => cloudDlg.on.has(t) && !conOf(t)); ids.forEach(safeIds); const nm = treeName(store.docs(ids[0])); await downloads.save({filename: (/^Stammb/.test(nm) ? nm : 'Stammbaum ' + nm) + '.json', data: DRIVE.write(DRIVE.connection('', ids), store)}); },
  pick: async () => { const f = cloudDlg.file; dlg.close(); const id = await DRIVE.pick(GOOGLE, f); if (id) await connect(id); },
  new: async () => { const ids = trees().map(t => t.id).filter(t => cloudDlg.on.has(t) && !conOf(t)); ids.forEach(safeIds); const c = DRIVE.connection('', ids), nm = treeName(store.docs(ids[0])); 
    const m = await DRIVE.api.create((/^Stammb/.test(nm) ? nm : 'Stammbaum ' + nm) + '.json', DRIVE.write(c, store)); Object.assign(c, {id: m.id, name: m.name, link: m.webViewLink || ''}); keepCon(c); await cycle(c.id); toast(`„${m.name}“ liegt jetzt in deinem Google Drive.`); },
  add: async id => { const ids = [...cloudDlg.on].filter(t => !conOf(t)); ids.forEach(safeIds); await alone1(async () => { const c = cons().find(c => c.id === id); for (const t of ids) { c.trees[t] = null; c.off = c.off.filter(x => x !== t); c.out = c.out.filter(x => x !== t); } keepCon(c); }); await cycle(id); },
  back: async id => { await alone1(async () => { const c = cons().find(c => c.id === id); c.off = []; c.rev = null; keepCon(c); }); await cycle(id); },
  link: async id => { const nc = NEXTCLOUD.is(id), u = location.origin + location.pathname + '#' + (nc ? NC_PRE + encodeURIComponent(NEXTCLOUD.parse(id).url) : FILE_PRE + id); try { await navigator.clipboard.writeText(u); toast(nc ? 'Link kopiert. Schicke das Passwort der Freigabe getrennt davon.' : 'Link kopiert. Er funktioniert nur für Personen, denen du die Datei in Drive freigegeben hast.'); } catch { prompt('Link für andere', u); } },
  cut: id => instead(() => confirmBox('Verbindung trennen?', `Die Datei in ${NEXTCLOUD.is(id) ? 'Nextcloud' : 'Google Drive'} und die Stammbäume hier bleiben erhalten. Änderungen werden dann nicht mehr abgeglichen.`, [['Trennen', () => alone1(async () => { write('stammbaum:drive', cons().filter(c => c.id !== id)); delete cloudState[id]; status(); })]])),
  out: (id, t) => instead(() => confirmBox(`„${treeName(store.docs(t))}“ aus der Datei nehmen?`, 'Der Stammbaum wird dann nicht mehr geteilt. Wer ihn schon geöffnet hat, behält seine Kopie, auch du.', [['Herausnehmen', () => alone1(async () => { const c = cons().find(c => c.id === id); if (c && t in c.trees) { delete c.trees[t]; c.out.push(t); keepCon(c); } }).then(cloudSync)]]))
};
dlg.addEventListener('close', () => { if (!dlg.open) cloudDlg = null; });
dlg.addEventListener('submit', e => { if ('nc' in e.target.dataset) e.preventDefault(); });
dlg.addEventListener('input', e => { if (cloudDlg?.nc) { if (e.target.id === 'nc-url') cloudDlg.url = e.target.value; else if (e.target.id === 'nc-pw') cloudDlg.pw = e.target.value; } });
dlg.addEventListener('change', e => { const t = e.target.dataset.cu; if (!cloudDlg || !t) return; e.target.checked ? cloudDlg.on.add(t) : cloudDlg.on.delete(t); const s = dlg.querySelector('.scroll').scrollTop; cloudView(); dlg.querySelector('.scroll').scrollTop = s; [...dlg.querySelectorAll('[data-cu]')].find(x => x.dataset.cu === t)?.focus({preventScroll: true}); });
dlg.addEventListener('click', async e => { const b = e.target.closest('button'), d = b?.dataset; if (!cloudDlg || !d) return; if (d.tree1) return openTree(d.tree1); if (!d.cl || cloudDlg.busy) return; const mine = cloudDlg; mine.busy = d.cl !== 'link'; if (mine.busy) dlg.querySelectorAll('[data-cl]').forEach(x => { x.disabled = true; });
  try { await cloudActs[d.cl](d.c, d.t); } catch (x) { if (!x.kind) console.error(x); toast((mine.nc ? NCWHY : WHY)[x.kind] || 'Das hat gerade nicht geklappt. Bitte versuche es noch einmal.'); } mine.busy = false; if (cloudDlg === mine) cloudView(); });
if (alone) { document.querySelector('[data-f=drive]').hidden = !googleOn(); document.querySelector('[data-f=nextcloud]').hidden = !cloudOn(); if (cloudOn()) { const wake = () => { if (document.visibilityState === 'visible' && cons().length) { for (const c in ncRest) if (cloudState[c]?.state === 'offline') ncRest[c] = 0; if (cons().some(joined)) cloudSoon(300); if (googleOn() && cons().some(c => !isNc(c) && !joined(c))) DRIVE.prepare().catch(() => {}); status(); } }; document.addEventListener('visibilitychange', wake); addEventListener('online', wake); setInterval(() => { if (document.visibilityState === 'visible' && cons().length) cons().some(joined) ? cloudSync() : status(); }, 20000); setTimeout(wake, 500);
  addEventListener('beforeunload', e => { const c = conOf(tree); if (c && c.edit && joined(c) && !demo && DRIVE.dirty(c, store) && cloudState[c.id]?.state !== 'ask') { cloudSync(); e.preventDefault(); } }); } }

const hot = window.claude?.hot;
hot?.snapshot(() => { flush(); return {sel, kin, root, mode, demo, view, past: past.slice(-30), future: future.slice(-30), ask: asked && {...asked, v: vals()}, s: ['s-first', 's-last', 's-born', 's-maiden'].map(i => $(i).value)}; });
const go = d => { if (d?.view) { ({sel = null, kin = null, root = null, mode = 'all', demo = null, view, past = [], future = []} = d); fitted = !!sel; d.s?.forEach((v, i) => { $(['s-first', 's-last', 's-born', 's-maiden'][i]).value = v; }); if (demo) { render(); panel(); } }
  const keep = d?.sel; boot().then(() => { if (alone && window.CompressionStream) openUrl(); if (!d?.ask && !keep) return; let n = 0; const t = setInterval(() => { if (canEdit() || ++n > 100) { clearInterval(t); if (keep && P(keep) && !sel) select(keep); if (d.ask && canEdit()) { sel = d.ask.base; ask(d.ask.kind, d.ask.v); } } }, 100); }); };
if (hot?.ready) hot.ready(go); else go(hot?.data);
}
