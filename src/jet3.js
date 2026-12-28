// Jet 3 (Access 97) .mdb okuyucu. Yalnizca okur; dosyayi 'r' kipinde acar.
// Buyuk arsivler (650 MB) bellege alinmaz, parca parca okunur.
import fs from 'node:fs';
import { HIGH } from './cp1256.js';

const PAGE = 2048;
const BLOCK_PAGES = 64;
const BLOCK = PAGE * BLOCK_PAGES;
const CACHE_BLOCKS = 128; // 16 MB

const MAP = new Uint16Array(256);
for (let i = 0; i < 256; i++) MAP[i] = i < 128 ? i : HIGH[i - 128];

export function decode1256(buf) {
  const out = new Uint16Array(buf.length);
  for (let i = 0; i < buf.length; i++) out[i] = MAP[buf[i]];
  return Buffer.from(out.buffer, out.byteOffset, out.byteLength).toString('utf16le');
}

const T = { BOOL: 1, BYTE: 2, INT: 3, LONG: 4, MONEY: 5, FLOAT: 6, DOUBLE: 7, DATE: 8, BINARY: 9, TEXT: 10, OLE: 11, MEMO: 12 };

export class Jet3 {
  constructor(file) {
    this.file = file;
    this.fd = fs.openSync(file, 'r');
    this.cache = new Map();
    this.pages = Math.floor(fs.fstatSync(this.fd).size / PAGE);
    const head = this.page(0);
    if (head.toString('latin1', 4, 19) !== 'Standard Jet DB' || head[0x14] !== 0) {
      this.close();
      throw new Error('Beklenen dosya biçimi değil (Jet 3): ' + file);
    }
    this.skipped = 0; // okunamayan satir sayisi; sessizce yutulmaz, raporlanir
  }
  close() { if (this.fd != null) { fs.closeSync(this.fd); this.fd = null; this.cache.clear(); } }

  page(n) {
    if (n < 0 || n >= this.pages) throw new Error(`Sayfa yok: ${n}`);
    const b = Math.floor(n / BLOCK_PAGES);
    let buf = this.cache.get(b);
    if (buf) { this.cache.delete(b); this.cache.set(b, buf); }
    else {
      buf = Buffer.alloc(BLOCK);
      let got = 0;
      while (got < BLOCK) {
        const r = fs.readSync(this.fd, buf, got, BLOCK - got, b * BLOCK + got);
        if (!r) break;
        got += r;
      }
      this.cache.set(b, buf);
      if (this.cache.size > CACHE_BLOCKS) this.cache.delete(this.cache.keys().next().value);
    }
    const o = (n % BLOCK_PAGES) * PAGE;
    return buf.subarray(o, o + PAGE);
  }

  slot(pg, row) {
    const raw = pg.readUInt16LE(10 + row * 2);
    const start = raw & 0x1fff;
    const end = row === 0 ? PAGE : pg.readUInt16LE(8 + row * 2) & 0x1fff;
    return { flags: raw & 0xe000, data: pg.subarray(start, end) };
  }
  pointer(p) { return this.slot(this.page(p >>> 8), p & 0xff); }

  tdef(n) {
    let pg = this.page(n);
    if (pg[0] !== 2) throw new Error('Tablo tanımı bozuk');
    const parts = [pg];
    const seen = new Set([n]);
    let next = pg.readUInt32LE(4);
    while (next && !seen.has(next)) { seen.add(next); pg = this.page(next); parts.push(pg.subarray(8)); next = pg.readUInt32LE(4); }
    const d = Buffer.concat(parts);
    const nVar = d.readUInt16LE(23), nCols = d.readUInt16LE(25), nReal = d.readUInt32LE(31);
    let p = 43 + nReal * 8, q = p + nCols * 18;
    const cols = [];
    for (let i = 0; i < nCols; i++, p += 18) {
      const len = d[q];
      cols.push({ name: decode1256(d.subarray(q + 1, q + 1 + len)), type: d[p], num: d.readUInt16LE(p + 1), vi: d.readUInt16LE(p + 3), fixed: !!(d[p + 13] & 1), fo: d.readUInt16LE(p + 14), size: d.readUInt16LE(p + 16) });
      q += 1 + len;
    }
    return { page: n, nVar, cols, usage: d.readUInt32LE(35) };
  }

  dataPages(t) {
    const m = this.pointer(t.usage).data;
    const out = [];
    const bits = (buf, base) => { for (let i = 0; i < buf.length; i++) for (let b = 0; b < 8; b++) if (buf[i] & (1 << b)) out.push(base + i * 8 + b); };
    if (m[0] === 0) bits(m.subarray(5), m.readUInt32LE(1));
    else for (let i = 0; 1 + i * 4 + 4 <= m.length; i++) {
      const p = m.readUInt32LE(1 + i * 4);
      if (p) bits(this.page(p).subarray(4), i * (PAGE - 4) * 8);
    }
    return out;
  }

  memo(f) {
    if (f.length < 12) return '';
    const head = f.readUInt32LE(0), len = head & 0x3fffffff;
    if (head & 0x80000000) return decode1256(f.subarray(12, 12 + len));
    let ptr = f.readUInt32LE(4);
    if (!len || !ptr) return '';
    if (head & 0x40000000) return decode1256(this.pointer(ptr).data.subarray(0, len));
    const chunks = []; let got = 0; const seen = new Set();
    while (ptr && got < len) {
      if (seen.has(ptr)) throw new Error('Memo zinciri döngüsel');
      seen.add(ptr);
      const d = this.pointer(ptr).data;
      chunks.push(d.subarray(4)); got += d.length - 4; ptr = d.readUInt32LE(0);
    }
    if (got < len) throw new Error('Memo zinciri eksik');
    return decode1256(Buffer.concat(chunks).subarray(0, len));
  }

  row(t, r, want) {
    const nc = r[0], end = r.length - 1, mask = (nc + 7) >> 3;
    if (!nc || mask >= r.length) throw new Error('Satır bozuk');
    const off = []; let nv = 0;
    if (t.nVar > 0) {
      nv = r[end - mask];
      let jumps = Math.floor(end / 256);
      const cp = end - mask - jumps - 1;
      if ((cp - nv) / 256 < jumps) jumps--;
      let used = 0;
      for (let i = 0; i <= nv; i++) {
        while (used < jumps && i === r[end - mask - used - 1]) used++;
        off.push(r[cp - i] + used * 256);
      }
    }
    const o = {};
    for (const c of t.cols) {
      if (want && !want.has(c.name.toLowerCase())) continue;
      const key = c.name.toLowerCase();
      const bit = c.num < nc && !!(r[end - mask + 1 + (c.num >> 3)] & (1 << (c.num & 7)));
      if (c.type === T.BOOL) { o[key] = bit; continue; }
      if (!bit) { o[key] = null; continue; }
      let f;
      if (c.fixed) f = r.subarray(1 + c.fo, 1 + c.fo + c.size);
      else { if (c.vi >= nv) { o[key] = null; continue; } f = r.subarray(off[c.vi], off[c.vi + 1]); }
      switch (c.type) {
        case T.BYTE: o[key] = f[0]; break;
        case T.INT: o[key] = f.readInt16LE(0); break;
        case T.LONG: o[key] = f.readInt32LE(0); break;
        case T.FLOAT: o[key] = f.readFloatLE(0); break;
        case T.DOUBLE: case T.DATE: o[key] = f.readDoubleLE(0); break;
        case T.TEXT: o[key] = decode1256(f); break;
        case T.MEMO: o[key] = this.memo(f); break;
        default: o[key] = null;
      }
    }
    return o;
  }

  *scan(t, columns) {
    const want = columns ? new Set(columns.map((c) => c.toLowerCase())) : null;
    for (const n of this.dataPages(t)) {
      if (n >= this.pages) continue;
      const pg = this.page(n);
      if (pg[0] !== 1 || pg.readUInt32LE(4) !== t.page) continue;
      const cnt = pg.readUInt16LE(8);
      for (let i = 0; i < cnt; i++) {
        let s = this.slot(pg, i);
        if (s.flags & 0x8000) continue;                       // silinmis
        try {
          if (s.flags & 0x4000) s = this.pointer(s.data.readUInt32LE(0)); // baska sayfaya tasinmis satir
          yield this.row(t, s.data, want);
        } catch (e) { this.skipped++; this.lastError = e.message; }
      }
    }
  }

  tables() {
    if (this._tables) return this._tables;
    const m = new Map();
    for (const r of this.scan(this.tdef(2), ['Id', 'Name', 'Type']))
      if (r.type === 1 && r.name && !r.name.startsWith('MSys')) m.set(r.name.toLowerCase(), r.id & 0xffffff);
    return (this._tables = m);
  }
  has(name) { return this.tables().has(name.toLowerCase()); }
  rows(name, columns) {
    const id = this.tables().get(name.toLowerCase());
    if (id == null) throw new Error('Tablo yok: ' + name);
    return [...this.scan(this.tdef(id), columns)];
  }
}
