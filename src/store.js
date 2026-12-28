// Dizin veritabani. Kutuphane klasorunun disinda tutulur.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { norm, splitFoot } from './text.js';

export const MUL = 1000000;
const SCHEMA = 1;
export const HANEFI = /حنفي|حنفية|مكتبة|أصول الفقه|أصول فقه|الرسائل الجامعية/;
export const FIRST_BOOK = 41827; // Mirkatu'l-Vusul

const latin = (s) => (s || '').replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660);
export function field(betaka, names) {
  for (const line of (betaka || '').split(/\r?\n/)) {
    const m = /^\s*([^:：]{2,25})\s*[:：]\s*(.+)$/.exec(line);
    if (m && names.includes(m[1].trim())) return m[2].trim();
  }
  return '';
}
function death(b, a) {
  const ok = (y) => { y = +y; return y > 0 && y < 1450 ? y : null; };
  const w = latin(field(b.betaka, ['المؤلف', 'المؤلفون', 'تأليف']));
  let m = /(?:المتوفى|المتوفي|المتوفاة|توفيت|توفي|\(\s*ت|،\s*ت)([^\d]{0,14})(\d{2,4})([^\d]{0,12})/.exec(w);
  // "ق 12هـ" yuzyildir, "94 ق.هـ" hicretten oncedir: vefat yili sayilmaz
  if (m && (/(^|[\s:(])ق/.test(m[1]) || /^\s*(ق|قبل)/.test(m[3]))) return null;
  if (m && ok(m[2])) return ok(m[2]);
  m = /\((\d{2,4})\)\s*$/.exec(latin(b.bk));
  if (m && ok(m[1])) return ok(m[1]);
  return a && /^\d+$/.test(String(a.higrid)) ? ok(a.higrid) : null;
}

export function openStore(dir, libRoot) {
  const rel = path.relative(path.resolve(libRoot), path.resolve(dir));
  if (!rel || (!rel.startsWith('..') && !path.isAbsolute(rel))) throw new Error('Dizin klasörü kütüphanenin içinde olamaz.');
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'kamile.db'));
  db.exec('PRAGMA busy_timeout=60000; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA cache_size=-65536;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v);
    CREATE TABLE IF NOT EXISTS cats(id INTEGER PRIMARY KEY, name TEXT, ord INT);
    CREATE TABLE IF NOT EXISTS books(bkid INTEGER PRIMARY KEY, name TEXT, cat INT, author TEXT, afull TEXT, death INT, betaka TEXT, inf TEXT,
      archive INT, islamshort INT, shorts TEXT, canon INT, pages INT, titles INT, skipped INT, stamp TEXT, hash TEXT, error TEXT);
    CREATE INDEX IF NOT EXISTS books_hash ON books(hash);
    CREATE INDEX IF NOT EXISTS books_canon ON books(canon);
    CREATE TABLE IF NOT EXISTS pages(rid INTEGER PRIMARY KEY, page INT, part TEXT, z BLOB);
    CREATE TABLE IF NOT EXISTS titles(tid INTEGER PRIMARY KEY, bkid INT, pid INT, lvl INT, sub INT, tit TEXT);
    CREATE INDEX IF NOT EXISTS titles_b ON titles(bkid, pid);
    CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(m, h, content='', contentless_delete=1, tokenize="unicode61 remove_diacritics 0");
    CREATE VIRTUAL TABLE IF NOT EXISTS tfts USING fts5(m, content='', contentless_delete=1, tokenize="unicode61 remove_diacritics 0");
    CREATE TABLE IF NOT EXISTS queue(ord INTEGER PRIMARY KEY AUTOINCREMENT, bkid INT UNIQUE);`);
  const s = new Store(db, dir);
  if (s.meta('schema') == null) s.meta('schema', SCHEMA);
  return s;
}

export class Store {
  constructor(db, dir) { this.db = db; this.dir = dir; this.c = new Map(); }
  q(sql) { let s = this.c.get(sql); if (!s) this.c.set(sql, (s = this.db.prepare(sql))); return s; }
  meta(k, v) {
    if (v === undefined) return this.q('SELECT v FROM meta WHERE k=?').get(k)?.v;
    this.q('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v);
  }
  tx(fn) { this.db.exec('BEGIN IMMEDIATE'); try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; } }

  syncCatalog(lib) {
    const st = lib.stamp();
    if (this.meta('catalog') === st) return false;
    const { books, cats, authors, shorts } = lib.catalog();
    const by = new Map();
    for (const s of shorts) { const k = String(s.bk); if (!by.has(k)) by.set(k, []); by.get(k).push([s.ramz, s.nass]); }
    this.tx(() => {
      if (this.meta('catalog') === st) return;
      this.db.exec('DELETE FROM cats');
      for (const c of cats) this.q('INSERT INTO cats VALUES(?,?,?)').run(c.id, c.name, c.catord ?? 999);
      const up = this.q(`INSERT INTO books(bkid,name,cat,author,afull,death,betaka,inf,archive,islamshort,shorts) VALUES(?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(bkid) DO UPDATE SET name=excluded.name,cat=excluded.cat,author=excluded.author,afull=excluded.afull,death=excluded.death,
        betaka=excluded.betaka,inf=excluded.inf,archive=excluded.archive,islamshort=excluded.islamshort,shorts=excluded.shorts`);
      const ids = new Set();
      for (const b of books) {
        ids.add(b.bkid);
        const a = b.authno ? authors.get(b.authno) : null;
        const w = field(b.betaka, ['المؤلف', 'المؤلفون', 'تأليف']) || (b.auth || '').trim();
        up.run(b.bkid, (b.bk || '').trim(), b.cat ?? 0, a?.auth?.trim() || w, [a?.auth, a?.lng, w].filter(Boolean).join(' | '), death(b, a),
          b.betaka || '', b.inf || '', b.archive || 0, b.islamshort || 0, by.has(String(b.bkid)) ? JSON.stringify(by.get(String(b.bkid))) : null);
      }
      for (const r of this.db.prepare('SELECT bkid FROM books').all()) if (!ids.has(r.bkid)) { this.drop(r.bkid); this.q('DELETE FROM books WHERE bkid=?').run(r.bkid); }
      this.meta('catalog', st);
    });
    return true;
  }

  book(id) { return this.q('SELECT b.*, c.name AS catname FROM books b LEFT JOIN cats c ON c.id=b.cat WHERE bkid=?').get(id); }

  drop(id) { // kitabi dizinden cikar
    const lo = id * MUL, hi = lo + MUL - 1;
    this.q('DELETE FROM fts WHERE rowid IN (SELECT rid FROM pages WHERE rid BETWEEN ? AND ?)').run(lo, hi);
    this.q('DELETE FROM pages WHERE rid BETWEEN ? AND ?').run(lo, hi);
    this.q('DELETE FROM tfts WHERE rowid IN (SELECT tid FROM titles WHERE bkid=?)').run(id);
    this.q('DELETE FROM titles WHERE bkid=?').run(id);
    // bu kitaba bagli ayni metinli kayitlar yeniden siraya girer
    for (const r of this.q('SELECT bkid FROM books WHERE canon=? AND bkid<>?').all(id, id)) {
      this.q('INSERT OR IGNORE INTO queue(bkid) VALUES(?)').run(r.bkid);
      this.q('UPDATE books SET canon=NULL, hash=NULL WHERE bkid=?').run(r.bkid);
    }
    this.q('UPDATE books SET canon=NULL, hash=NULL, pages=NULL, titles=NULL, stamp=NULL, error=NULL WHERE bkid=?').run(id);
  }

  indexBook(lib, id) {
    const b = this.book(id);
    if (!b) throw new Error('Katalogda böyle bir kitap yok: ' + id);
    const stamp = lib.fileStamp(b);
    let data, error = null;
    try { data = lib.read({ ...b, shorts: b.shorts ? JSON.parse(b.shorts) : [] }); } catch (e) { error = e.message; }
    let rows = [], hash = null;
    if (data) {
      const h = crypto.createHash('sha1');
      let seq = 0; const used = new Set();
      rows = data.pages.map((p) => {
        // normalde rid = kitap*MUL + sayfa kimligi; tekrar eden veya sigmayan kimlikler icin bos numara
        let k = p.id; if (k < 0 || k >= MUL || used.has(k)) { k = MUL - 1 - seq++; while (used.has(k)) k = MUL - 1 - seq++; } used.add(k);
        const [m, f] = splitFoot(p.text); const nm = norm(m), nf = norm(f);
        h.update(`${p.id}|${p.page}|${p.part}|${nm}|${nf}\n`);
        return [id * MUL + k, p.page, p.part, zlib.deflateRawSync(p.text), nm, nf];
      });
      for (const t of data.titles) h.update(`${t.id}|${t.tit}\n`);
      hash = h.digest('hex');
    }
    this.tx(() => {
      this.drop(id);
      this.q('DELETE FROM queue WHERE bkid=?').run(id);
      if (error) { this.q('UPDATE books SET error=?, stamp=? WHERE bkid=?').run(error, stamp, id); return; }
      const twin = rows.length ? this.q('SELECT bkid FROM books WHERE hash=? AND canon=bkid AND bkid<>?').get(hash, id) : null;
      if (!twin) {
        for (const r of rows) {
          this.q('INSERT INTO pages VALUES(?,?,?,?)').run(r[0], r[1], r[2], r[3]);
          this.q('INSERT INTO fts(rowid,m,h) VALUES(?,?,?)').run(r[0], r[4], r[5]);
        }
        for (const t of data.titles) {
          const { lastInsertRowid } = this.q('INSERT INTO titles(bkid,pid,lvl,sub,tit) VALUES(?,?,?,?,?)').run(id, t.id, t.lvl, t.sub, t.tit);
          this.q('INSERT INTO tfts(rowid,m) VALUES(?,?)').run(lastInsertRowid, norm(t.tit));
        }
      }
      this.q('UPDATE books SET canon=?, hash=?, pages=?, titles=?, skipped=?, stamp=? WHERE bkid=?')
        .run(twin ? twin.bkid : id, hash, rows.length, data.titles.length, data.skipped, stamp, id);
    });
    return { error, pages: rows.length };
  }

  enqueue(lib, ids) {
    let n = 0;
    const list = ids.map((i) => this.book(i)).filter((b) => b && (b.canon == null || b.stamp !== lib.fileStamp(b)) && !(b.error && b.stamp === lib.fileStamp(b)));
    list.sort((a, b) => a.archive - b.archive || a.bkid - b.bkid); // ayni arsivdekiler ard arda
    this.tx(() => { for (const b of list) n += Number(this.q('INSERT OR IGNORE INTO queue(bkid) VALUES(?)').run(b.bkid).changes); });
    return n;
  }
  text(z) { return zlib.inflateRawSync(z).toString('utf8'); }
  size() { let n = 0; for (const f of ['kamile.db', 'kamile.db-wal']) try { n += fs.statSync(path.join(this.dir, f)).size; } catch {} return n; }
}
