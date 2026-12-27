{
const $ = i => document.getElementById(i), svg = $('svg'), aside = $('aside'), dlg = $('dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const FIELDS = ['first', 'last', 'maiden', 'sex', 'born', 'bornAt', 'died', 'diedAt', 'job', 'note'];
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
const kids = id => people().filter(k => parents(k).includes(id)).sort((a, b) => yr(a) - yr(b));
const ukey = (a, b) => 'unions/' + [a, b].sort().join('~');
const mates = id => [...new Set([...unions().flatMap(([, u]) => u.a === id ? [u.b] : u.b === id ? [u.a] : []), ...kids(id).flatMap(k => parents(k)).filter(p => p !== id)])];
const reach = (id, next) => { const s = new Set(), q = [id]; while (q.length) for (const n of next(q.pop())) if (!s.has(n)) { s.add(n); q.push(n); } return s; };
const kidMap = () => { const m = {}; for (const i of people()) for (const p of parents(i)) (m[p] ||= []).push(i); return i => m[i] || []; };
const name = id => { const p = P(id); return p ? [p.first, p.last].filter(Boolean).join(' ') || 'Ohne Namen' : ''; };
const year = s => (String(s || '').match(/\b\d{4}\b/) || [])[0];
const yr = id => +(year(P(id)?.born) || 9999);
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
function apply(list) {
  const D = docs();
  for (const [k, v] of list) { if (v) D[k] = v; else delete D[k]; if (!demo) pending.set(k, v); }
  if (!demo) { if (db) pump(); else { saveTree(); pending.clear(); } }
  render();
}
function step(from, to, i) { flush(); const e = from.pop(); if (!e) return; to.push(e); e.tag = null; apply(e.ops.map(o => [o[0], o[i]])); panel(); }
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
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('Speichern ist fehlgeschlagen. Der Browserspeicher ist voll oder gesperrt.'); return false; } };
const trees = () => { const l = read('stammbaum:list'); return Array.isArray(l) ? l.filter(t => t?.id) : []; };
const treeDocs = id => { const d = read('stammbaum:t:' + id); return d && typeof d === 'object' && !Array.isArray(d) ? d : {}; };
const count = d => Object.keys(d).filter(k => k.startsWith('people/')).length;
const isEmpty = d => !count(d) && !d['meta/tree']?.title;
function treeName(d) { if (d['meta/tree']?.title) return d['meta/tree'].title; const p = Object.entries(d).find(([k]) => k.startsWith('people/'))?.[1]; const n = p && [p.first, p.last].filter(Boolean).join(' '); return n ? 'Stammbaum mit ' + n : 'Leerer Stammbaum'; }
function putTree(id, d, src) { // erst die Daten, dann das Verzeichnis
  if (!write('stammbaum:t:' + id, d)) return false; const l = trees(), e = l.find(t => t.id === id), n = {...e, id, name: treeName(d), n: count(d), ...(src ? {src} : {})};
  return write('stammbaum:list', e ? l.map(t => t.id === id ? n : t) : [...l, n]);
}
const saveTree = () => { putTree(tree, own); write('stammbaum:cur', tree); };
function dropTree(id) { write('stammbaum:list', trees().filter(t => t.id !== id)); try { localStorage.removeItem('stammbaum:t:' + id); } catch {} }
function firstTree() {
  const old = read('stammbaum-v1'); // Daten der früheren Version mit nur einem Stammbaum
  if (old && typeof old === 'object') { const id = uid(); if (isEmpty(old) || putTree(id, old)) { if (!isEmpty(old)) write('stammbaum:cur', id); try { localStorage.removeItem('stammbaum-v1'); } catch {} } }
  const l = trees(), cur = read('stammbaum:cur'); tree = (l.find(t => t.id === cur) || l[0])?.id || uid(); own = treeDocs(tree);
}
function openTree(id, d) {
  flush(); if (id !== tree && tree && isEmpty(own)) dropTree(tree);
  tree = id; own = d || treeDocs(id); write('stammbaum:cur', id); demo = null; sel = null; kin = null; root = null; mode = 'all'; past = []; future = []; fitted = false; L = null; svg.innerHTML = '';
  if (dlg.open) dlg.close(); render(); panel();
}
function addTree(d = {}, src) { flush(); const id = uid(); if (!isEmpty(d)) putTree(id, d, src); openTree(id, d); }
function treeMenu() {
  const l = trees(); $('treelist').innerHTML = l.map(t => { const on = t.id === tree && !demo; return `<div class="t"><button data-tree="${esc(t.id)}" ${on ? 'aria-current="true"' : ''}>${esc(t.name)}<small>${t.n === 1 ? '1 Person' : (+t.n || 0) + ' Personen'}${on ? ', geöffnet' : ''}</small></button><button class="icon" data-kill="${esc(t.id)}" aria-label="${esc(t.name)} löschen" title="Löschen">${BIN}</button></div>`; }).join('') + '<button data-tree="">Neuer Stammbaum</button>';
}
function killTree(id) {
  const t = trees().find(t => t.id === id); if (!t) return;
  confirmBox(`„${t.name}“ löschen?`, `Dieser Stammbaum mit ${t.n === 1 ? 'einer Person' : t.n + ' Personen'} wird aus diesem Browser entfernt. Das lässt sich nicht rückgängig machen.`, [['Löschen', () => { flush(); dropTree(id); if (id === tree) { const n = trees()[0]?.id; own = {}; tree = null; openTree(n || uid()); } toast('Stammbaum gelöscht.'); }]]);
}
addEventListener('storage', e => { // derselbe Stammbaum in einem anderen Tab geändert
  if (db || !tree || e.key !== 'stammbaum:t:' + tree || !e.newValue) return; own = treeDocs(tree); past = []; future = []; if (!demo) { render(); if (!aside.contains(document.activeElement)) panel(); } });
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
  const s = $('state'); let t = '';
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
const LIVE = {ground: 'var(--ground)', band: 'var(--band)', line: 'var(--line)', card: 'var(--card)', ink: 'var(--ink)', soft: 'var(--soft)', red: 'var(--red)', ring: 'var(--ring)', font: '"Alegreya Sans","Trebuchet MS",sans-serif'};
const PAPER = {ground: '#cfe4ad', band: '#c1da9b', line: '#275437', card: '#ffffff', ink: '#14291c', soft: '#4d6353', red: '#c4203f', ring: '#8a5a00', font: 'Arial,Helvetica,sans-serif'};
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
  if (mode === 'up') { const s = reach(root, parents); s.add(root); return all.filter(i => s.has(i)); }
  const s = reach(root, kidMap()); s.add(root); for (const i of [...s]) mates(i).forEach(m => s.add(m)); return all.filter(i => s.has(i));
}
function compute() {
  const ids = shown().sort((a, b) => yr(a) - yr(b) || (a < b ? -1 : 1));
  L = layoutTree(ids, parents, unions().map(([, u]) => [u.a, u.b]), yr, side ? {w: CARD.h, h: CARD.w} : CARD); L.ids = ids;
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
  const B = CARD.w, T = CARD.h;
  for (const i of L.ids) {
    const p = P(i), {x, y} = L.at[i], on = live && (i === sel || trail.includes(i) || !!kin?.includes(i));
    const F = (s, w) => `${w} ${s}px ${C.font}`, tx = -B / 2 + 60, tw = B - 70;
    const sur = [p.last, p.maiden && p.maiden !== p.last && 'geb. ' + p.maiden].filter(Boolean).join(' '), l = life(p);
    const rows = [[p.first || (sur ? '' : 'Ohne Namen'), 17, 700, C.ink], [sur, 15, 400, C.ink], [l, 14, 400, C.soft]].filter(r => r[0]), hh = rows.length * 20;
    const ini = ((p.first || '')[0] || '') + ((p.last || '')[0] || '') || '?';
    o.push(`<g transform="translate(${x} ${y})" ${live ? `class="p" data-id="${esc(i)}" tabindex="0" role="button" aria-pressed="${on}" aria-label="${esc([name(i), l].filter(Boolean).join(', '))}"` : ''}>
<rect class="c" x="${-B / 2}" width="${B}" height="${T}" rx="9" fill="${C.card}" stroke="${on ? C.red : C.line}" stroke-width="${on ? 4 : 1.2}"/>
<circle cx="${-B / 2 + 31}" cy="${T / 2}" r="20" fill="${hue(p)}"/><text x="${-B / 2 + 31}" y="${T / 2 + 5.5}" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">${esc(ini.toUpperCase())}</text>`
      + rows.map((r, k) => `<text x="${tx}" y="${T / 2 - hh / 2 + 15 + k * 20}" font-size="${r[1]}" font-weight="${r[2]}" fill="${r[3]}" xml:space="preserve">${esc(clip(r[0], F(r[1], r[2]), tw))}</text>`).join('') + '</g>');
  }
  if (live && sel && L.at[sel] && canEdit()) { const {x, y} = L.at[sel];
    const b = (k, dx, dy, t) => o.push(`<g class="add" data-add="${k}" role="button" aria-label="${t}" transform="translate(${x + dx} ${y + dy})"><title>${t}</title><circle r="20" fill="transparent"/><circle r="13" fill="${C.red}"/><path d="M-6 0H6M0 -6V6" stroke="var(--redink)" stroke-width="2.5" stroke-linecap="round"/></g>`);
    if (parents(sel).length < 2) b('parent', side ? -B / 2 : 0, side ? T / 2 : 0, 'Elternteil hinzufügen'); b('partner', side ? 0 : B / 2, side ? T : T / 2, 'Partner hinzufügen'); b('child', side ? B / 2 : 0, side ? T / 2 : T, 'Kind hinzufügen'); }
  return o.join('');
}
const cam = () => $('cam')?.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
function render() {
  if (kin) { kin = kin.filter(P); const w = way(); if (w && mode !== 'all') { const s = new Set(shown()); if (w.path.some(i => !s.has(i))) mode = 'all'; } }
  const old = sel && L?.at[sel], real = people().length, foc = document.activeElement?.dataset?.id;
  if (sel && !P(sel)) { sel = null; }
  if (mode !== 'all' && !P(root)) { mode = 'all'; }
  queueUrl();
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
  kinBox(); $('focus').hidden = mode === 'all'; if (mode !== 'all') $('focus-t').textContent = `Nur ${mode === 'up' ? 'Vorfahren' : 'Nachkommen'} von ${name(root)}`;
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
function setKin(l) { flush(); kin = l; if (kin) sel = null; render(); if (kin?.[0]) show(kin.at(-1)); }
function pickKin(id) { if (!id || !P(id)) return; setKin(kin.length === 1 && kin[0] !== id ? [kin[0], id] : [id]); }
function turn(on) { flush(); side = on; try { localStorage.setItem('stammbaum:side', on ? '1' : '0'); } catch {} render(); fit(); }
$('turn').onclick = () => turn(!side);
$('kin').onclick = e => { if (e.target.closest('#kin-x')) setKin(null); };
$('rel').onclick = () => setKin(kin ? null : sel ? [sel] : []);

function select(id) { if (kin) return pickKin(id); flush(); sel = id; if (id && !L?.pos[id] && P(id)) mode = 'all'; render(); panel(); if (id) show(id); }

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
  const p = P(sel); const was = aside.hidden; aside.hidden = !p; if (!p) { aside.dataset.id = ''; return; }
  const top = aside.dataset.id === sel ? aside.scrollTop : 0; aside.dataset.id = sel; const ed = canEdit(), ro = ed ? '' : 'disabled';
  const inp = (f, t, c = '', ph = '') => `<label class="${c}">${t}<input id="f-${f}" value="${esc(p[f])}" placeholder="${ph}" autocomplete="off" ${ro}></label>`;
  const row = (id, sub, extra, kind) => `<div class="rel"><button class="n" data-go="${esc(id)}">${esc(name(id))}<small>${esc(sub || life(P(id)))}</small></button>${extra || ''}${ed ? `<button class="icon" data-cut="${kind}" data-id="${esc(id)}" aria-label="Verbindung zu ${esc(name(id))} löschen" title="Verbindung löschen">${BIN}</button>` : ''}</div>`;
  const ps = parents(sel), sib = ps.length ? people().filter(i => i !== sel && parents(i).some(q => ps.includes(q))) : [];
  const add = (k, t, off) => ed ? `<button data-add="${k}" ${off ? 'disabled' : ''}>${t}</button>` : '';
  aside.innerHTML = `<div class="top"><div><h2 id="p-name">${esc(name(sel))}</h2><p id="p-age">${esc(ageText(p))}</p></div><button class="icon" id="close" aria-label="Schließen">${X}</button></div>
<div class="g">${add('parent', 'Elternteil', ps.length > 1)}${add('partner', 'Partner')}${add('child', 'Kind')}${add('sibling', 'Geschwister', !ps.length)}</div>
<p class="warn" id="p-warn" hidden></p>
<h3>Angaben</h3><div class="g">${inp('first', 'Vorname')}${inp('last', 'Nachname', '', ' ')}<div class="mf">${inp('maiden', 'Geburtsname', '', ' ')}${ro ? '' : COPY}</div>${sexField('f-sex', p.sex || '', ro)}<p class="w" id="p-hue"></p>
${inp('born', 'Geboren', '', '14.3.1986')}${inp('bornAt', 'Geburtsort')}${inp('died', 'Gestorben', '', '1998 oder ja')}${inp('diedAt', 'Sterbeort')}${inp('job', 'Beruf', 'w')}<label class="w">Notizen<textarea id="f-note" ${ro}>${esc(p.note)}</textarea></label>
${ps.length ? `<label class="tick w"><input type="checkbox" id="f-adopted" ${p.adopted ? 'checked' : ''} ${ro}>Adoptiv- oder Pflegekind</label>` : ''}</div>
${ps.length ? '<h3>Eltern</h3>' + ps.map(i => row(i, '', '', 'parent')).join('') : ''}
${mates(sel).length ? '<h3>Partner</h3>' + mates(sel).map(i => { const u = docs()[ukey(sel, i)]; return row(i, '', `<select data-union="${esc(i)}" aria-label="Beziehung zu ${esc(name(i))}" ${ro}>${typeOptions(TYPES[u?.type] ? u.type : 'none')}</select>`, 'partner').replace('class="rel"', 'class="rel pair"').replace(/<button class="icon"[^]*$/, m => u ? m : '</div>'); }).join('') : ''}
${kids(sel).length ? '<h3>Kinder</h3>' + kids(sel).map(i => { const o = parents(i).find(q => q !== sel); return row(i, [life(P(i)), o && 'mit ' + (P(o).first || name(o))].filter(Boolean).join(', '), '', 'child'); }).join('') : ''}
${sib.length ? '<h3>Geschwister</h3>' + sib.map(i => row(i, KIN.isHalf(sel, i, {parents}) ? 'Halbgeschwister' : '', '', '').replace(/<button class="icon"[^]*$/, '</div>')).join('') : ''}
<div class="foot">${[['up', 'Nur Vorfahren'], ['down', 'Nur Nachkommen']].map(([m, t]) => `<button data-mode="${m}" aria-pressed="${mode === m && root === sel}">${t}</button>`).join('')}<button data-kin>Verwandtschaft zu …</button>${ed ? '<button id="del">Person löschen</button>' : ''}</div>`;
  aside.scrollTop = top; hueNote(sel); warn(sel); if (was) requestAnimationFrame(() => sel && show(sel));
}
aside.addEventListener('input', e => { if (e.target.id?.startsWith('f-')) { clearTimeout(timer); timer = setTimeout(flush, 500); } });
aside.addEventListener('change', e => { const u = e.target.dataset.union; if (u) { if (e.target.value) { commit({[ukey(sel, u)]: {a: sel, b: u, type: e.target.value}}); panel(); } } else flush(); });
aside.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; flush();
  if (b.id === 'close') select(null); else if (b.id === 'del') { const n = name(sel); drop(sel); toast(`${n} gelöscht. Mit „Rückgängig“ zurückholen.`); }
  else if ('kin' in d) setKin([sel]); else if (d.go) select(d.go); else if (d.add) ask(d.add); else if (d.mode) setMode(mode === d.mode && root === sel ? 'all' : d.mode);
  else if (d.cut) { const o = d.id, un = (k, p) => ({['people/' + k]: {...P(k), parents: parents(k).filter(q => q !== p)}});
    commit(d.cut === 'parent' ? un(sel, o) : d.cut === 'child' ? un(o, sel) : {[ukey(sel, o)]: null}); panel(); toast(`Verbindung gelöscht. ${name(o)} bleibt im Stammbaum.`); } });
function drop(id) { const c = {['people/' + id]: null}; for (const k of kids(id)) c['people/' + k] = {...P(k), parents: parents(k).filter(p => p !== id)}; for (const [k, u] of unions()) if (u.a === id || u.b === id) c[k] = null; commit(c); panel(); }

// ---- Dialoge ----
let asked = null;
function ask(kind, pre) {
  if (!canEdit()) return; const b = sel, p = P(b) || {}, all = people().filter(i => i !== b); asked = {kind, base: b};
  const anc = kind === 'child' ? reach(b, parents) : null, desc = kind === 'parent' ? reach(b, kidMap()) : null, ps = b ? parents(b) : [];
  const ok = {parent: i => !desc.has(i) && !ps.includes(i), child: i => !anc.has(i) && parents(i).length < 2 && !parents(i).includes(b), partner: i => !mates(b).includes(i), sibling: i => !parents(i).length && !reach(b, parents).has(i), solo: () => false}[kind];
  const old = all.filter(ok).sort((x, y) => name(x).localeCompare(name(y), 'de')), ms = b ? mates(b) : [];
  const last = kind === 'parent' ? p.maiden || p.last : kind === 'child' ? (p.sex === 'f' && ms[0] && P(ms[0]).last) || p.last : kind === 'sibling' ? p.maiden || p.last : '';
  const head = {parent: 'Elternteil von ', partner: 'Partner von ', child: 'Kind von ', sibling: 'Geschwister von ', solo: 'Neue Person'}[kind] + (kind === 'solo' ? '' : name(b));
  dlg.innerHTML = `<form method="dialog" id="d-form"><h2>${esc(head)}</h2><div class="g">
${old.length ? `<label class="w">Person<select id="d-old"><option value="">Neu anlegen</option>${old.map(i => `<option value="${esc(i)}">${esc([name(i), life(P(i))].filter(Boolean).join(', '))}</option>`).join('')}</select></label>` : ''}
<div class="g w" id="d-new"><label>Vorname<input id="d-first" autocomplete="off"></label><label>Nachname<input id="d-last" placeholder=" " autocomplete="off" value="${esc(last)}"></label><div class="mf"><label>Geburtsname<input id="d-maiden" placeholder=" " autocomplete="off"></label>${COPY}</div><label>Geboren<input id="d-born" autocomplete="off" placeholder="14.3.1986"></label><div class="w">${sexField('d-sex', '')}</div></div>
${kind === 'child' && ms.length ? `<label class="w">Anderer Elternteil<select id="d-with">${ms.map(i => `<option value="${esc(i)}">${esc(name(i))}</option>`).join('')}<option value="">nicht angegeben</option></select></label>` : ''}
${kind === 'partner' || (kind === 'parent' && ps[0]) ? `<label class="w">Beziehung${kind === 'parent' ? ' zu ' + esc(name(ps[0])) : ''}<select id="d-type">${typeOptions('married')}</select></label>` : ''}
</div><div class="foot"><button class="main" value="ok">Hinzufügen</button><button type="button" id="d-no">Abbrechen</button></div></form>`;
  if (pre) for (const k in pre) if ($(k)) $(k).value = pre[k]; syncSex(dlg.querySelector('.sex'));
  const t = () => { $('d-new').hidden = !!$('d-old')?.value; }; $('d-old')?.addEventListener('change', t); t();
  $('d-no').onclick = () => dlg.close(); $('d-form').onsubmit = e => { e.preventDefault(); dlg.close(); create(kind, b); };
  if (!dlg.open) dlg.showModal(); $('d-new').hidden || $('d-first').focus();
}
const vals = () => Object.fromEntries([...dlg.querySelectorAll('input,select')].map(e => [e.id, e.value]));
dlg.addEventListener('close', () => { asked = null; });
function create(kind, b) {
  const v = vals(), id = v['d-old'] || uid(), n = P(id) ? {...P(id)} : clean({first: v['d-first'], last: v['d-last'], maiden: v['d-maiden'], born: v['d-born'], sex: v['d-sex']}), c = {}, ps = P(id) ? parents(id) : [];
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
    const note = g(r, 'NOTE'), o = clean({first: g(N[0], 'GIVN')?.v || m?.[1], last: g(N[0], 'SURN')?.v || m?.[2], maiden: pm, sex: {F: 'f', M: 'm', X: 'x'}[sx], born: fromGed(g(b, 'DATE')?.v).replace(/^\((.*)\)$/, '$1'), bornAt: g(b, 'PLAC')?.v, died: d ? fromGed(g(d, 'DATE')?.v).replace(/^\((.*)\)$/, '$1') || 'ja' : '', diedAt: g(d, 'PLAC')?.v, job: g(r, 'OCCU')?.v, note: note && /^@.*@$/.test(note.v) ? text(top.find(x => x.id === note.v)) : text(note)});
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
    o.push(`0 ${I[i]} INDI`, `1 NAME ${s(p.first)} /${s(p.last)}/`); if (p.maiden) o.push(`1 NAME ${s(p.first)} /${s(p.maiden)}/`, '2 TYPE maiden'); if (p.sex) o.push(`1 SEX ${p.sex.toUpperCase()}`); ev('BIRT', p.born, p.bornAt); ev('DEAT', p.died, p.diedAt); if (p.job) o.push(`1 OCCU ${one(p.job)}`);
    if (p.note) p.note.split('\n').forEach((t, n) => o.push(n ? `2 CONT ${t}` : `1 NOTE ${t}`));
    for (const x of F.values()) { if (x.kids.includes(i)) { o.push(`1 FAMC ${x.n}`); if (p.adopted) o.push('2 PEDI adopted'); } if (x.l.includes(i)) o.push(`1 FAMS ${x.n}`); } }
  for (const x of F.values()) { const l = [...x.l].sort((a, b) => (P(a).sex === 'f') - (P(b).sex === 'f') || (P(b).sex === 'm') - (P(a).sex === 'm')); o.push(`0 ${x.n} FAM`);
    if (l.length > 1) o.push(`1 HUSB ${I[l[0]]}`, `1 WIFE ${I[l[1]]}`); else o.push(`1 ${P(l[0]).sex === 'f' ? 'WIFE' : 'HUSB'} ${I[l[0]]}`); if (x.u === 'married' || x.u === 'divorced') o.push('1 MARR Y'); if (x.u === 'divorced') o.push('1 DIV Y'); if (x.u === 'separated') o.push('1 EVEN', '2 TYPE Separation'); if (x.u === 'none') o.push('1 _STAT NOT PARTNERS'); x.kids.forEach(k => o.push(`1 CHIL ${I[k]}`)); }
  return o.concat('0 TRLR').join('\r\n') + '\r\n';
}
function readFile(txt) {
  if (/^\uFEFF?\s*0\s+HEAD/.test(txt)) return readGed(txt);
  const j = JSON.parse(txt); if (j?.format !== 'stammbaum' || typeof j.people !== 'object') throw 0;
  const out = {title: String(j.title || '').slice(0, 80), people: {}, unions: []};
  for (const [k, p] of Object.entries(j.people)) out.people[k] = {...clean(p), parents: Array.isArray(p.parents) ? p.parents.filter(x => j.people[x] && x !== k).slice(0, 2) : []};
  for (const u of Array.isArray(j.unions) ? j.unions : []) if (out.people[u?.a] && out.people[u?.b] && u.a !== u.b) out.unions.push({a: u.a, b: u.b, type: TYPES[u.type] ? u.type : 'partner'});
  return out;
}
function bring(d, wipe) {
  const m = Object.fromEntries(Object.keys(d.people).map(k => [k, uid()])), c = {};
  if (wipe) for (const k in docs()) if (!k.startsWith('meta/')) c[k] = null;
  for (const [k, p] of Object.entries(d.people)) c['people/' + m[k]] = {...p, parents: p.parents.map(x => m[x])};
  for (const u of d.unions) c[ukey(m[u.a], m[u.b])] = {a: m[u.a], b: m[u.b], type: u.type};
  if (d.title && (wipe || !people().length)) c['meta/tree'] = {title: d.title};
  sel = null; mode = 'all'; fitted = false; commit(c); panel(); toast(`${Object.keys(m).length} Personen importiert.`);
}
$('up').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const b = await f.arrayBuffer(); let t = new TextDecoder(new Uint8Array(b)[0] === 255 ? 'utf-16le' : 'utf-8').decode(b); if (t.includes('\uFFFD')) t = new TextDecoder('windows-1252').decode(b);
    const d = readFile(t), n = Object.keys(d.people).length; if (!n) throw 0; if (!people().length) return bring(d, true);
    confirmBox(`${n} Personen importieren?`, db || demo ? 'Die Datei kann den jetzigen Stammbaum ersetzen oder zu ihm dazukommen.' : 'Als eigener Stammbaum bleibt der jetzige unverändert.', [...(db || demo ? [] : [['Neuer Stammbaum', () => { addTree(); bring(d, true); }]]), ['Dazunehmen', () => bring(d, false)], ['Ersetzen', () => bring(d, true)]]);
  } catch { toast('Diese Datei ist weder eine Sicherung noch eine GEDCOM-Datei.'); } };
function picture() { const t = docs()['meta/tree']?.title || '', h = t ? 70 : 0, w = Math.max(L.W + 80, 300), H = L.H + 100 + h; return {w, h: H, s: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${H}" viewBox="-40 ${-50 - h} ${w} ${H}" font-family="${PAPER.font}"><rect x="-40" y="${-50 - h}" width="${w}" height="${H}" fill="${PAPER.ground}"/>${t ? `<text x="0" y="${-h}" font-size="32" font-weight="700" fill="${PAPER.ink}">${esc(clip(t, '700 32px ' + PAPER.font, w - 80))}</text>` : ''}${drawing(PAPER, false)}</svg>`}; }
async function save(kind) {
  const base = (docs()['meta/tree']?.title || 'Stammbaum').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Stammbaum'; let data, fn;
  if (kind === 'json') { fn = base + '.json'; data = JSON.stringify({format: 'stammbaum', title: docs()['meta/tree']?.title || '', people: Object.fromEntries(people().map(i => [i, P(i)])), unions: unions().map(([, u]) => u)}, null, 1); }
  if (kind === 'ged') { fn = alone ? base + '.ged' : base + ' GEDCOM.txt'; data = writeGed(); }
  if (kind === 'svg') { fn = base + '.svg'; data = picture().s; }
  if (kind === 'png') { fn = base + '.png'; const p = picture(), im = new Image(), u = URL.createObjectURL(new Blob([p.s], {type: 'image/svg+xml'})); await new Promise((y, n) => { im.onload = y; im.onerror = n; im.src = u; });
    const k = Math.min(2.5, 12000 / p.w, 12000 / p.h, Math.sqrt(6e7 / (p.w * p.h))), c = document.createElement('canvas'); c.width = p.w * k; c.height = p.h * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); data = await new Promise(y => c.toBlob(y, 'image/png')); if (!data) throw 0; }
  if (!downloads) return toast('Speichern als Datei ist in dieser Ansicht nicht möglich.');
  await downloads.save({filename: fn, data}); if (kind === 'ged' && !alone) toast('Für andere Programme die Endung .txt in .ged ändern.');
}

// ---- Beispiel (frei erfunden) ----
function sample() {
  const d = {'meta/tree': {title: 'Familie Lindhorst'}};
  for (const r of ['a|Wilhelm|Lindhorst||m|1898|1971||Müller', 'b|Frieda|Lindhorst|Evers|f|1903|1988|', 'c|Karl|Lindhorst||m|1927|2004|a b|Bäcker', 'd|Hanna|Lindhorst|Petersen|f|1931|2015|o q|Schneiderin', 'e|Elsbeth|Rautenberg|Lindhorst|f|1930|2019|a b', 'f|Otto|Rautenberg||m|1925|1999|', 'g|Jürgen|Lindhorst||m|1955||c d|Tischler', 'h|Monika|Lindhorst|Sander|f|1958||r s|Lehrerin', 'i|Renate|Lindhorst||f|1960||c d|Ärztin', 'j|Paolo|Ricci||m|1957||', 'k|Bernd|Rautenberg||m|1959||e f', 'l|Anna|Lindhorst||f|1986||g h', 'm|Tobias|Lindhorst||m|1989||g h', 'n|Giulia|Ricci||f|1992||j i', 'o|Heinrich|Petersen||m|1899|1944|', 'q|Martha|Petersen|Holm|f|1905|1990|', 'r|Ernst|Sander||m|1929|2001|', 's|Ilse|Sander|Kruse|f|1934||', 't|Jonas|Weber||m|1984||', 'u|Mila|Weber||f|2015||t l', 'v|Emil|Weber||m|2018||t l', 'w|Svenja|Lindhorst|Brandt|f|1990||', 'x|Noah|Lindhorst||m|2021||m w']) {
    const [i, first, last, maiden, sex, born, died, ps, job] = r.split('|'); d['people/' + i] = {...clean({first, last, maiden, sex, born, died, job}), parents: ps ? ps.split(' ') : []}; }
  for (const u of ['a b', 'c d', 'e f', 'g h', 'i j divorced', 'o q', 'r s', 'l t', 'm w']) { const [a, b, t] = u.split(' '); d[ukey(a, b)] = {a, b, type: t || 'married'}; }
  return d;
}
function setDemo(on) { flush(); kin = null; demo = on ? sample() : null; past = []; future = []; sel = null; mode = 'all'; fitted = false; L = null; if (!on) svg.innerHTML = ''; render(); panel(); }

// ---- Stammbaum in der Adresszeile (nur außerhalb von Claude) ----
let urlOn = false, urlTimer = 0, urlRun = 0;
function queueUrl() { if (!urlOn) return; clearTimeout(urlTimer); urlTimer = setTimeout(() => writeUrl().catch(() => {}), 400); }
async function writeUrl() {
  clearTimeout(urlTimer); const n = ++urlRun, id = tree, h = demo || !people().length ? '' : '#' + await LINK.encode(docs(), {mode, root, side});
  // history.state merkt sich den Eintrag: Neu laden öffnet ihn wieder, statt einen neuen anzulegen
  if (n === urlRun && (location.hash !== h || history.state?.tree !== id)) history.replaceState({tree: id}, '', location.pathname + location.search + h);
  return location.href;
}
async function openUrl() {
  const h = location.hash.slice(1), known = trees().find(t => t.id === history.state?.tree); urlOn = false; clearTimeout(urlTimer); urlRun++;
  if (known) { if (known.id !== tree) openTree(known.id); }
  else if (h.startsWith(LINK.PRE)) try {
    const d = await LINK.decode(h);
    if (count(d.docs)) { flush(); const old = trees().find(t => t.src === h || LINK.equal(treeDocs(t.id), d.docs));
      if (old) { if (old.id !== tree || demo) openTree(old.id); } else addTree(d.docs, h);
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
$('trees').onclick = () => { flush(); $('treelist').hidden = !!db || !ready; document.querySelector('[data-f=clear]').hidden = !db; treeMenu(); treePop($('treepop').hidden); };
$('treelist').onclick = e => { const b = e.target.closest('button'); if (!b) return; treePop(false); if (b.dataset.kill) killTree(b.dataset.kill); else if (b.dataset.tree) { if (b.dataset.tree !== tree || demo) openTree(b.dataset.tree); } else addTree(); };

// ---- Bedienung ----
$('undo').onclick = undo; $('redo').onclick = redo; $('zi').onclick = () => zoom(1.25); $('zo').onclick = () => zoom(.8); $('fit').onclick = fit; $('leave').onclick = () => setDemo(false); $('new').onclick = () => { if (kin) setKin(null); flush(); ask('solo'); };
$('title').onchange = e => commit({'meta/tree': {title: e.target.value.trim()}}); $('title').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); treePop(false); $('trees').focus(); } };
$('focus-x').onclick = () => setMode('all');
$('first').onsubmit = e => { e.preventDefault(); const n = clean({first: $('s-first').value, last: $('s-last').value, maiden: $('s-maiden').value, born: $('s-born').value}); if (!n.first && !n.last && !n.maiden) { $('s-first').focus(); return toast('Bitte mindestens einen Namen eintragen.'); } const id = uid(); kin = null; n.parents = []; commit({['people/' + id]: n}); e.target.reset(); select(id); };
// Aufklappmenü Export; keep(…) hält ein Menü im sichtbaren Bereich
const drops = [...document.querySelectorAll('.drop')];
function keep(p) { p.style.right = ''; const l = p.getBoundingClientRect().left; if (l < 8) p.style.right = l - 8 + 'px'; }
const menu = which => drops.forEach(d => { const [b, p] = d.children, on = d === which; p.hidden = !on; b.setAttribute('aria-expanded', on); if (on) keep(p); });
drops.forEach(d => { d.firstElementChild.onclick = () => { menu(d.lastElementChild.hidden ? d : null); }; });
document.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (!b) return; const g = b.closest('.g'), l = g.querySelector('[id$="-last"]'), m = g.querySelector('[id$="-maiden"]'); m.value = l.value.trim(); if (m.id === 'f-maiden') saveForm(); if (!e.detail) l.focus(); });
document.addEventListener('click', e => { const b = e.target.closest('[data-sex]'); if (!b) return; const box = b.closest('.sex'), i = box.querySelector('input'); i.value = i.value === b.dataset.sex ? '' : b.dataset.sex; syncSex(box); if (i.id === 'f-sex') saveForm(); });
document.addEventListener('click', e => { const f = e.target.closest('[data-f]')?.dataset.f; if (!e.target.closest('#exp')) menu(null); if (!e.target.closest('#treebox')) treePop(false); if (!e.target.closest('.find')) $('hits').hidden = true; if (!f) return; treePop(false); flush();
  if (f === 'demo') setDemo(true); else if (f === 'import') { if (canEdit()) $('up').click(); } else if (!people().length) toast('Der Stammbaum ist noch leer.');
  else if (f === 'link') shareLink().catch(() => toast('Der Link konnte nicht erstellt werden.'));
  else if (f === 'clear') confirmBox('Alle Personen löschen?', `${people().length} Personen und ihre Verbindungen werden entfernt. Rückgängig geht nur, solange diese Seite offen ist.`, [['Alle löschen', () => { sel = null; commit(Object.fromEntries(Object.keys(docs()).filter(k => !k.startsWith('meta/')).map(k => [k, null]))); panel(); }]]);
  else save(f).catch(x => { if (x?.code !== 'declined') toast('Die Datei konnte nicht gespeichert werden.'); }); });
// Treffer sortiert: ganzer Name, dann Namensanfang, Namensteil, übrige Angaben
function search(q) {
  const words = q.split(/\s+/), out = [];
  for (const i of people()) { const p = P(i), names = [p.first, p.last, p.maiden].join(' ').toLowerCase(), parts = names.split(/[\s-]+/), rest = [p.born, p.bornAt, p.job].join(' ').toLowerCase();
    const s = words.map(w => parts.includes(w) ? 0 : parts.some(n => n.startsWith(w)) ? 1 : names.includes(w) ? 2 : rest.includes(w) ? 3 : 99); if (Math.max(...s) < 99) out.push([s.reduce((a, b) => a + b), i]); }
  return out.sort((a, b) => a[0] - b[0] || name(a[1]).localeCompare(name(b[1]), 'de') || yr(a[1]) - yr(b[1])).map(x => x[1]);
}
$('q').oninput = $('q').onfocus = () => { const q = $('q').value.trim().toLowerCase(), h = $('hits'); h.hidden = !q; if (!q) return; const r = search(q).slice(0, 30);
  h.innerHTML = r.map(i => `<button data-hit="${esc(i)}">${esc([name(i), life(P(i))].filter(Boolean).join('  '))}</button>`).join('') || '<p>Niemand gefunden</p>'; };
$('q').onkeydown = e => { if (e.key === 'Enter') $('hits').querySelector('button')?.click(); };
$('hits').onclick = e => { const i = e.target.closest('button')?.dataset.hit; if (i) { $('hits').hidden = true; $('q').value = ''; select(i); } };
document.addEventListener('keydown', e => { if (dlg.open) return; if (e.key === 'Escape') { if (drops.some(d => !d.lastElementChild.hidden) || !$('hits').hidden || !$('treepop').hidden) { menu(null); treePop(false); $('hits').hidden = true; } else if (kin) setKin(null); else if (sel) select(null); }
  if ((e.ctrlKey || e.metaKey) && !/INPUT|TEXTAREA/.test(e.target.tagName)) { const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if (k === 'y') { e.preventDefault(); redo(); } } });
svg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const i = e.target.dataset?.id; if (i) { e.preventDefault(); select(i); } } });
const pts = new Map(); let moved = 0, hit = null;
svg.addEventListener('pointerdown', e => { if (e.button) return; svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) { moved = 0; hit = e.target.closest('.p,.add'); } else moved = 99; });
svg.addEventListener('pointermove', e => { const o = pts.get(e.pointerId); if (!o) return; const n = [e.clientX, e.clientY], r = svg.getBoundingClientRect();
  if (pts.size === 1) { moved += Math.hypot(n[0] - o[0], n[1] - o[1]); if (moved > 5) { view.x += n[0] - o[0]; view.y += n[1] - o[1]; svg.classList.add('drag'); cam(); } }
  else { const q = [...pts].find(([i]) => i !== e.pointerId)[1], d = p => Math.hypot(p[0] - q[0], p[1] - q[1]); view.x += (n[0] - o[0]) / 2; view.y += (n[1] - o[1]) / 2; zoom(d(n) / (d(o) || 1), (n[0] + q[0]) / 2 - r.left, (n[1] + q[1]) / 2 - r.top); }
  pts.set(e.pointerId, n); });
const end = e => { if (!pts.delete(e.pointerId)) return; svg.classList.remove('drag'); if (e.type === 'pointerup' && moved <= 5 && !pts.size) { document.activeElement?.blur?.(); if (hit?.dataset.add) { flush(); ask(hit.dataset.add); } else select(hit?.dataset.id || null); } };
svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
svg.addEventListener('wheel', e => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * (e.deltaMode ? .05 : e.ctrlKey ? .01 : .0015)), e.clientX - r.left, e.clientY - r.top); }, {passive: false});
let size = 0; const ro = new ResizeObserver(() => { const w = svg.clientWidth; if (!size && w) { fitted = false; render(); } else if (w && !$('start').hidden) render(); size = w; }); ro.observe(svg);
document.fonts?.ready.then(() => { if (L) render(); });

const hot = window.claude?.hot;
hot?.snapshot(() => { flush(); return {sel, kin, root, mode, demo, view, past: past.slice(-30), future: future.slice(-30), ask: asked && {...asked, v: vals()}, s: ['s-first', 's-last', 's-born', 's-maiden'].map(i => $(i).value)}; });
const go = d => { if (d?.view) { ({sel = null, kin = null, root = null, mode = 'all', demo = null, view, past = [], future = []} = d); fitted = !!sel; d.s?.forEach((v, i) => { $(['s-first', 's-last', 's-born', 's-maiden'][i]).value = v; }); if (demo) { render(); panel(); } }
  const keep = d?.sel; boot().then(() => { if (alone && window.CompressionStream) openUrl(); if (!d?.ask && !keep) return; let n = 0; const t = setInterval(() => { if (canEdit() || ++n > 100) { clearInterval(t); if (keep && P(keep) && !sel) select(keep); if (d.ask && canEdit()) { sel = d.ask.base; ask(d.ask.kind, d.ask.v); } } }, 100); }); };
if (hot?.ready) hot.ready(go); else go(hot?.data);
}
