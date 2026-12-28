// Kamile kutuphanesine erisim: katalog, kitap metni, kisaltma harfleri
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Jet3 } from './jet3.js';
import { clean } from './text.js';

const STD = [['A', 'صلى الله عليه وسلم'], ['B', 'رضي الله عن'], ['C', 'رحمه الله'], ['D', 'عز وجل']]; // baglamindan dogrulananlar

const isLibrary = (d) => { try { return fs.existsSync(path.join(d, 'Files', 'main.mdb')) && fs.existsSync(path.join(d, 'Books')); } catch { return false; } };
// Verilen klasor dogruysa o; degilse surucu koklerinde ve sik kullanilan klasorlerde aranir
export function findLibrary(given, roots) {
  if (given && isLibrary(given)) return given;
  const h = os.homedir();
  const sub = (d) => { try { return fs.readdirSync(d).map((n) => path.join(d, n)); } catch { return []; } };
  // Mac'te once izin istemeyen yerler: ev klasoru, takili diskler, Wine / CrossOver "C:" suruculeri
  roots ??= process.platform === 'win32'
    ? [...[...'CDEFGHI'].map((x) => x + ':\\'), ...['', 'Desktop', 'Documents', 'Downloads'].map((x) => path.join(h, x))]
    : [h, ...sub('/Volumes'), path.join(h, '.wine', 'drive_c'), ...sub(path.join(h, 'Library', 'Application Support', 'CrossOver', 'Bottles')).map((b) => path.join(b, 'drive_c')),
      ...['Desktop', 'Documents', 'Downloads'].map((x) => path.join(h, x))];
  for (const r of roots) {
    let names = []; try { names = fs.readdirSync(r); } catch { continue; }
    for (const n of names.filter((x) => x.normalize('NFC').includes('المكتبة الكاملة')).sort().reverse()) if (isLibrary(path.join(r, n))) return path.join(r, n);
  }
  return given || (process.platform === 'win32' ? 'C:\\المكتبة الكاملة الإصدار 3' : path.join(h, 'المكتبة الكاملة الإصدار 3'));
}

export class Library {
  constructor(root) { this.root = root; this.arch = null; }
  p(...x) { return path.join(this.root, ...x); }
  check() {
    if (!fs.existsSync(this.p('Files', 'main.mdb'))) throw new Error(`Kütüphane bulunamadı: "${this.root}". İçinde Files ve Books klasörleri bulunan klasörü eklentinin ayarlarından seçin.`);
  }
  stamp() { const s = fs.statSync(this.p('Files', 'main.mdb')); return `${s.size}:${Math.round(s.mtimeMs)}`; }

  catalog() {
    const main = new Jet3(this.p('Files', 'main.mdb'));
    let authors = new Map(), shorts = [];
    try {
      const books = main.rows('0bok', ['bkid', 'bk', 'cat', 'betaka', 'inf', 'authno', 'auth', 'archive', 'islamshort']);
      const cats = main.rows('0cat');
      if (fs.existsSync(this.p('Files', 'special.mdb'))) {
        const sp = new Jet3(this.p('Files', 'special.mdb'));
        try {
          if (sp.has('Auth')) authors = new Map(sp.rows('Auth', ['authid', 'auth', 'lng', 'higrid']).map((a) => [a.authid, a]));
          if (sp.has('shorts')) shorts = sp.rows('shorts');
        } finally { sp.close(); }
      }
      return { books, cats, authors, shorts, skipped: main.skipped };
    } finally { main.close(); }
  }

  file(b) { return b.archive ? this.p('Books', 'Archive', b.archive + '.mdb') : this.p('Books', String(b.bkid % 10), b.bkid + '.mdb'); }
  fileStamp(b) { try { const s = fs.statSync(this.file(b)); return `${s.size}:${Math.round(s.mtimeMs)}`; } catch { return null; } }

  open(b) {
    const f = this.file(b);
    if (!fs.existsSync(f)) throw new Error('Kitap dosyası kütüphanede yok');
    if (!b.archive) return { db: new Jet3(f), done() { this.db.close(); } };
    if (this.arch?.file !== f) { this.arch?.close(); this.arch = null; this.arch = new Jet3(f); }
    return { db: this.arch, done() {} };
  }
  close() { this.arch?.close(); this.arch = null; }

  read(b) { // b: {bkid, archive, islamshort, shorts:[[harf, karsilik]]}
    const h = this.open(b);
    try {
      const { db } = h, before = db.skipped;
      const bt = b.archive ? 'b' + b.bkid : 'book', tt = b.archive ? 't' + b.bkid : 'title';
      if (!db.has(bt)) throw new Error('Kitabın metni dosyada yok');
      const ex = expander(b);
      const pages = db.rows(bt, ['id', 'nass', 'page', 'part'])
        .filter((r) => r.id != null)
        .map((r) => ({ id: r.id, page: r.page ?? null, part: r.part == null ? '' : String(r.part).trim(), text: ex(clean(r.nass)) }))
        .sort((x, y) => x.id - y.id);
      const titles = (db.has(tt) ? db.rows(tt, ['id', 'tit', 'lvl', 'sub']) : [])
        .filter((r) => r.id != null && r.tit)
        .map((r) => ({ id: r.id, tit: ex(clean(r.tit)).replace(/\s+/g, ' ').trim(), lvl: r.lvl ?? 1, sub: r.sub ?? 0 }))
        .sort((x, y) => x.id - y.id || x.sub - y.sub);
      return { pages, titles, skipped: db.skipped - before };
    } finally { h.done(); }
  }
}

function expander(b) {
  const list = [...(b.shorts || [])];
  if (b.islamshort & 1) for (const s of STD) if (!list.some((x) => x[0] === s[0])) list.push(s);
  if (!list.length) return (s) => s;
  const map = new Map(list);
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('(?<![A-Za-z])(' + [...map.keys()].sort((a, c) => c.length - a.length).map(esc).join('|') + ')(?![A-Za-z])', 'g');
  return (s) => s.replace(re, (m, k, i, all) => {
    const v = map.get(k), prev = all[i - 1], next = all[i + k.length];
    const tail = k === 'B' && v === STD[1][1]; // "رضي الله عن" + ه / ها / هم
    return (prev && !/\s/.test(prev) ? ' ' : '') + v + (next && !/\s/.test(next) && !tail ? ' ' : '');
  });
}
