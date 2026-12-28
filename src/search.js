import { MUL } from './store.js';
import { tokenize, norm, hamzaVariants, withClitics, splitFoot } from './text.js';

const qv = (v) => (v.endsWith('*') ? `"${v.slice(0, -1)}"*` : `"${v}"`);
export class UserError extends Error {}

// Sorgudaki her kelime icin kabul edilen yazilislar
function words(q, clitics, short) {
  const out = [];
  for (const raw of (q || '').split(/[^\p{L}\p{M}\p{N}*ـ]+/u)) {
    const star = raw.endsWith('*'); const bare = raw.replace(/\*/g, '');
    if (!norm(bare)) continue;
    if (norm(bare).includes(' ')) continue;
    let v = hamzaVariants(bare);
    if (clitics) v = v.flatMap((x) => withClitics(x, short));
    v = [...new Set(v)];
    out.push(star ? v.map((x) => x + '*') : v);
  }
  return out;
}
const product = (ws) => ws.reduce((a, w) => a.flatMap((x) => w.map((y) => [...x, y])), [[]]);
const size = (ws) => ws.reduce((a, w) => a * w.length, 1);

export function plan({ query, match = 'all', distance = 5, clitics, any_of, none_of }) {
  const notes = [];
  let ws, fts;
  if (match === 'phrase') {
    ws = words(query, false);
    if (ws.some((w) => w[0].endsWith('*'))) throw new UserError('Yıldız (*) ibare aramasında kullanılamaz.');
    if (clitics && ws.length) ws[0] = [...new Set(ws[0].flatMap((x) => withClitics(x)))];
    while (size(ws) > 600) { const i = ws.reduce((m, w, j) => (w.length > ws[m].length ? j : m), 0); ws[i] = ws[i].slice(0, Math.ceil(ws[i].length / 2)); }
    fts = product(ws).map((p) => `"${p.join(' ')}"`).join(' OR ');
  } else if (match === 'near') {
    const c = clitics !== false;
    ws = words(query, c);
    if (ws.length < 2) throw new UserError('Yakınlık araması için en az iki kelime gerekir.');
    if (size(ws) > 1500) ws = words(query, c, true);
    if (size(ws) > 1500) { ws = words(query, false); if (c) notes.push('Kelime sayısı çok olduğundan ön ekli biçimler (و، ال، ب …) bu aramada denenmedi.'); }
    while (size(ws) > 1500) { const i = ws.reduce((m, w, j) => (w.length > ws[m].length ? j : m), 0); ws[i] = ws[i].slice(0, Math.ceil(ws[i].length / 2)); }
    fts = product(ws).map((p) => `NEAR(${p.map(qv).join(' ')}, ${distance})`).join(' OR ');
  } else {
    ws = words(query, clitics !== false);
    fts = ws.map((w) => `(${w.map(qv).join(' OR ')})`).join(' AND ');
  }
  if (ws.length > 12) throw new UserError('En çok 12 kelime aranabilir.');
  const group = (list) => (list || []).map((t) => { const w = words(t, clitics !== false); return { w, f: w.length ? '(' + w.map((x) => `(${x.map(qv).join(' OR ')})`).join(' AND ') + ')' : '' }; }).filter((x) => x.f);
  const any = group(any_of), none = group(none_of);
  if (any.length) fts = (fts ? `(${fts}) AND ` : '') + `(${any.map((x) => x.f).join(' OR ')})`;
  if (!fts) throw new UserError('Aranacak kelime bulunamadı.');
  if (none.length) fts = `(${fts}) NOT (${none.map((x) => x.f).join(' OR ')})`;
  return { ws, any, fts, match, distance, notes };
}

const hit = (tok, w) => w.some((v) => (v.endsWith('*') ? tok.startsWith(v.slice(0, -1)) : tok === v));

// Asil metinde eslesen yerler: [ [bas, son], ... ]
function spans(p, toks) {
  const { ws } = p, out = [];
  if (p.match === 'phrase') {
    for (let i = 0; i + ws.length <= toks.length; i++) if (ws.every((w, j) => hit(toks[i + j].t, w))) out.push([i, i + ws.length - 1]);
  } else if (p.match === 'near') {
    const pos = ws.map((w) => toks.flatMap((t, i) => (hit(t.t, w) ? [i] : [])));
    if (pos.every((x) => x.length)) for (const a of pos[0]) {
      const set = [a]; let good = true;
      for (const o of pos.slice(1)) { const b = o.filter((x) => !set.includes(x)).sort((x, y) => Math.abs(x - a) - Math.abs(y - a))[0]; if (b == null) { good = false; break; } set.push(b); }
      if (good && Math.max(...set) - Math.min(...set) - ws.length + 1 <= p.distance) out.push([Math.min(...set), Math.max(...set), set]);
    }
  }
  if (!out.length) { const all = [...ws, ...p.any.flatMap((x) => x.w)]; toks.forEach((t, i) => { if (all.some((w) => hit(t.t, w))) out.push([i, i]); }); }
  return out;
}

export function snippet(p, text, radius = 170) {
  const toks = tokenize(text), sp = spans(p, toks);
  if (!sp.length) return { s: text.slice(0, radius * 2).replace(/\s+/g, ' '), foot: false, n: 0 };
  // en cok farkli kelimeyi bir araya getiren pencere
  let best = sp[0], score = -1;
  if (p.match === 'all' && p.ws.length > 1) {
    for (const c of sp.slice(0, 400)) {
      const near = sp.filter((x) => Math.abs(toks[x[0]].s - toks[c[0]].s) < radius);
      const kinds = p.ws.filter((w) => near.some((x) => hit(toks[x[0]].t, w))).length;
      if (kinds > score) { score = kinds; best = c; }
    }
  }
  const a = toks[best[0]].s, b = toks[best[1]].e;
  let from = Math.max(0, a - radius), to = Math.min(text.length, b + radius);
  while (from > 0 && !/\s/.test(text[from - 1])) from--;
  while (to < text.length && !/\s/.test(text[to])) to++;
  const marks = sp.flatMap((x) => (x[2] ? x[2].map((i) => [toks[i].s, toks[i].e]) : [[toks[x[0]].s, toks[x[1]].e]])).filter((x) => x[0] >= from && x[1] <= to).sort((x, y) => x[0] - y[0]);
  let out = '', at = from;
  for (const [s, e] of marks) { if (s < at) continue; out += text.slice(at, s) + '**' + text.slice(s, e) + '**'; at = e; }
  out += text.slice(at, to);
  const [m, f] = splitFoot(text);
  return { s: (from > 0 ? '… ' : '') + out.replace(/\s+/g, ' ').trim() + (to < text.length ? ' …' : ''), foot: !!f && a >= m.length, n: sp.length };
}

// Kapsam -> dizinli kitap kimlikleri (null = hepsi)
export function scope(store, s = {}) {
  const w = [], a = [];
  if (s.book_ids?.length) { w.push(`bkid IN (${s.book_ids.map(() => '?')})`); a.push(...s.book_ids); }
  if (s.category_ids?.length) { w.push(`cat IN (${s.category_ids.map(() => '?')})`); a.push(...s.category_ids); }
  if (s.death_from) { w.push('death >= ?'); a.push(s.death_from); }
  if (s.death_to) { w.push('death <= ?'); a.push(s.death_to); }
  if (!w.length && !s.author) return null;
  let rows = store.db.prepare('SELECT bkid, canon, author, afull FROM books' + (w.length ? ' WHERE ' + w.join(' AND ') : '')).all(...a);
  if (s.author) rows = rows.filter((r) => nameMatch(s.author, r.author + ' ' + r.afull));
  return { matched: rows.length, ids: [...new Set(rows.map((r) => r.canon).filter((x) => x != null))], missing: rows.filter((r) => r.canon == null).map((r) => r.bkid) };
}
const bareWord = (t) => t.replace(/^و?ال(?=..)/, '');
const NAME = { 'ابن': 'بن', 'منلا': 'ملا', 'مولانا': 'ملا', 'المنلا': 'ملا' };
export const nameToks = (s) => norm(s).split(' ').filter(Boolean).map((t) => { const w = bareWord(t); return NAME[w] || w; });
// "المعروف بملا خسرو", "المعروف بابن ..." : bitisik ب / و / ل ile de eslesir
export const nameHit = (x, y) => y === x || (x.length > 3 && y.startsWith(x)) || (x.length > 1 && /^[بول]/.test(y) && (y.slice(1) === x || y === 'بال' + x || NAME[y.slice(1)] === x));
export function nameMatch(q, name) {
  const n = nameToks(name); const t = nameToks(q);
  return t.length > 0 && t.every((x) => n.some((y) => nameHit(x, y)));
}

export function search(store, a) {
  const p = plan(a), sc = scope(store, a.scope);
  const col = a.search_in === 'matn' ? '{m} : ' : a.search_in === 'below_line' ? '{h} : ' : '';
  const fts = col ? `${col}(${p.fts})` : p.fts;
  if (sc && !sc.ids.length) return { p, sc, total: 0, books: 0, rows: [], top: [] };
  let where = 'fts MATCH ?'; const args = [fts];
  if (sc) {
    if (sc.ids.length === 1) { where += ' AND fts.rowid BETWEEN ? AND ?'; args.push(sc.ids[0] * MUL, sc.ids[0] * MUL + MUL - 1); }
    else { where += ` AND fts.rowid/${MUL} IN (SELECT value FROM json_each(?))`; args.push(JSON.stringify(sc.ids)); }
  }
  const per = store.q(`SELECT rowid/${MUL} AS b, count(*) AS n FROM fts WHERE ${where} GROUP BY b ORDER BY n DESC`).all(...args);
  const total = per.reduce((x, r) => x + r.n, 0);
  const lim = a.limit ?? 20, off = a.offset ?? 0;
  let order = a.sort || 'relevance';
  if (order === 'relevance' && total > 50000) { order = 'book'; p.notes.push('Sonuç çok fazla olduğundan ilgi sırası yerine kitap sırası kullanıldı; aramayı daraltmak iyi olur.'); }
  const from = order === 'death' ? `fts JOIN books bb ON bb.bkid = fts.rowid/${MUL}` : 'fts';
  const by = order === 'death' ? 'bb.death IS NULL, bb.death, fts.rowid' : order === 'book' ? 'fts.rowid' : 'rank, fts.rowid';
  const rows = store.q(`SELECT fts.rowid AS rid FROM ${from} WHERE ${where} ORDER BY ${by} LIMIT ? OFFSET ?`).all(...args, lim, off)
    .map(({ rid }) => { const g = store.q('SELECT * FROM pages WHERE rid=?').get(rid); return { rid, bkid: Math.floor(rid / MUL), pid: rid % MUL, page: g.page, part: g.part, ...snippet(p, store.text(g.z)) }; });
  return { p, sc, total, books: per.length, rows, top: per.slice(0, 15) };
}

export function searchTitles(store, a) {
  const p = plan({ query: a.query }), sc = scope(store, a.scope);
  if (sc && !sc.ids.length) return { sc, total: 0, rows: [] };
  let where = 'tfts MATCH ?'; const args = [p.fts];
  if (sc) { where += ' AND t.bkid IN (SELECT value FROM json_each(?))'; args.push(JSON.stringify(sc.ids)); }
  const j = 'FROM tfts JOIN titles t ON t.tid=tfts.rowid WHERE ' + where;
  return { sc, total: store.q('SELECT count(*) n ' + j).get(...args).n, rows: store.q(`SELECT t.* ${j} ORDER BY rank, t.tid LIMIT ? OFFSET ?`).all(...args, a.limit ?? 20, a.offset ?? 0) };
}

export function chapterEnd(store, t) { // sonraki ayni/ust seviye basligin sayfasi
  const n = store.q('SELECT pid FROM titles WHERE bkid=? AND (pid>? OR (pid=? AND tid>?)) AND lvl<=? ORDER BY pid, tid LIMIT 1').get(t.bkid, t.pid, t.pid, t.tid, t.lvl);
  return n ? n.pid : null;
}
export function chain(store, bkid, pid) { // sayfanin icinde bulundugu basliklar
  const out = []; let lvl = Infinity;
  for (const t of store.q('SELECT * FROM titles WHERE bkid=? AND pid<=? ORDER BY pid DESC, tid DESC LIMIT 3000').all(bkid, pid)) if (t.lvl < lvl) { out.unshift(t); lvl = t.lvl; if (lvl <= 1) break; }
  return out;
}
