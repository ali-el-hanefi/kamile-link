// Test icin minik, yapay bir Jet 3 (Access 97) dosyasi yazar. Gercek kutuphaneden hicbir sey icermez.
import fs from 'node:fs';
import { HIGH } from '../src/cp1256.js';
const enc = (s) => Buffer.from([...s].map((c) => { const k = c.codePointAt(0); if (k < 128) return k; const i = HIGH.indexOf(k); if (i < 0) throw new Error('cp1256 disi: ' + c); return i + 128; }));
const LONG = 4, TEXT = 10, MEMO = 12, INT = 3, SIZE = { [LONG]: 4, [INT]: 2 };

function row(cols, vals) {
  const fixed = cols.filter((c) => SIZE[c[1]]), vars = cols.filter((c) => !SIZE[c[1]]);
  const head = Buffer.alloc(1 + fixed.reduce((n, c) => n + SIZE[c[1]], 0)); head[0] = cols.length;
  let o = 1; for (const c of fixed) { const v = vals[c[0]] ?? 0; c[1] === LONG ? head.writeInt32LE(v, o) : head.writeInt16LE(v, o); o += SIZE[c[1]]; }
  const data = vars.map((c) => { const b = enc(vals[c[0]] ?? ''); if (c[1] === TEXT) return b; const h = Buffer.alloc(12); h.writeUInt32LE((0x80000000 | b.length) >>> 0, 0); return Buffer.concat([h, b]); });
  const off = [head.length]; for (const d of data) off.push(off.at(-1) + d.length);
  const mask = Buffer.alloc((cols.length + 7) >> 3); cols.forEach((c, i) => { if (vals[c[0]] != null) mask[i >> 3] |= 1 << (i & 7); });
  const r = Buffer.concat([head, ...data, Buffer.from(off.reverse()), Buffer.from([vars.length]), mask]);
  if (r.length > 255) throw new Error('test satiri uzun: ' + r.length);
  return r;
}
function dataPage(owner, rows) {
  const p = Buffer.alloc(2048); p[0] = 1; p.writeUInt32LE(owner, 4); p.writeUInt16LE(rows.length, 8); let end = 2048;
  rows.forEach((r, i) => { end -= r.length; r.copy(p, end); p.writeUInt16LE(end, 10 + i * 2); }); return p;
}
export function writeMdb(file, tables) { // {ad: {cols: [[ad, tur]], rows: [{...}]}}
  const names = Object.keys(tables), pages = [Buffer.alloc(2048), Buffer.alloc(2048)]; pages[0].write('Standard Jet DB', 4, 'latin1');
  const all = [['MSysObjects', { cols: [['Id', LONG], ['Type', INT], ['Name', TEXT]], rows: names.map((n, i) => ({ Id: 2 + (i + 1) * 3, Type: 1, Name: n })) }], ...Object.entries(tables)];
  all.forEach(([, t], i) => { // tablo basina uc sayfa: tanim, kullanim haritasi, veri
    const at = 2 + i * 3, d = Buffer.alloc(2048), vars = t.cols.filter((c) => !SIZE[c[1]]).length; d[0] = 2;
    d.writeUInt16LE(vars, 23); d.writeUInt16LE(t.cols.length, 25); d.writeUInt32LE((at + 1) << 8, 35);
    let p = 43, q = 43 + t.cols.length * 18, fo = 0, vi = 0;
    t.cols.forEach(([n, ty], k) => { d[p] = ty; d.writeUInt16LE(k, p + 1); if (SIZE[ty]) { d[p + 13] = 1; d.writeUInt16LE(fo, p + 14); d.writeUInt16LE(SIZE[ty], p + 16); fo += SIZE[ty]; } else d.writeUInt16LE(vi++, p + 3); p += 18; d[q] = n.length; d.write(n, q + 1, 'latin1'); q += 1 + n.length; });
    const map = Buffer.alloc(69); map.writeUInt32LE(at + 2, 1); map[5] = 1;
    pages.push(d, dataPage(0, [map]), dataPage(at, t.rows.map((r) => row(t.cols, r))));
  });
  fs.writeFileSync(file, Buffer.concat(pages));
}
export { LONG, TEXT, MEMO };
