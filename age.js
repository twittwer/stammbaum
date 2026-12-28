// Alter aus frei eingetippten Daten. Reine Funktion, ohne DOM.
const AGE = (() => {
  // "14.3.1986", "1986-03-14", "3/1986", "1986", "um 1986" -> {y, m, d, fuzzy} oder null
  function parse(s) {
    s = String(s || '').trim(); let m;
    const fuzzy = /\b(um|ca|circa|etwa|vor|nach|zwischen)\b|[?~]/i.test(s), ok = o => (!o.m || o.m <= 12) && (!o.d || o.d <= 31) ? {...o, fuzzy} : {y: o.y, fuzzy: true};
    if ((m = s.match(/\b(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\b/))) return ok({y: +m[3], m: +m[2], d: +m[1]});
    if ((m = s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/))) return ok({y: +m[1], m: +m[2], d: +m[3]});
    if ((m = s.match(/\b(\d{1,2})[./](\d{4})\b/))) return ok({y: +m[2], m: +m[1]});
    return (m = s.match(/\b\d{4}\b/)) ? {y: +m[0], fuzzy} : null;
  }
  // -> {years, about} oder null. about: auf ein Jahr genau nicht bestimmbar
  function age(born, died, now = new Date()) {
    const a = parse(born), dead = !!String(died || '').trim(), b = dead ? parse(died) : {y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate()};
    if (!a || !b) return null;
    let years = b.y - a.y, about = !!(a.fuzzy || b.fuzzy);
    if (!a.m || !b.m) about = true;
    else if (b.m < a.m) years--;
    else if (b.m === a.m) { if (!a.d || !b.d) about = true; else if (b.d < a.d) years--; }
    // Über 110 ohne Sterbedatum: vermutlich verstorben, nur nicht eingetragen
    return years < 0 || (!dead && years > 110) ? null : {years, about};
  }
  // Zum Sortieren: ohne Datum ganz hinten, nur Jahr vor genauen Angaben desselben Jahres
  const NONE = 99990000, order = born => { const o = parse(born); return o ? o.y * 10000 + (o.m || 0) * 100 + (o.d || 0) : NONE; };
  return {age, order, NONE};
})();
if (typeof module !== 'undefined') module.exports = AGE;
