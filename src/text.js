// Arama icin sadelestirme. Asil metin hic degismez; bu yalnizca dizin ve sorgu icindir.
const SEP = 0, SKIP = 1;
const TBL = new Uint16Array(65536); // 0 = ayirici, 1 = yok say, digeri = karsilik harf
(function build() {
  const L = /[\p{L}\p{N}]/u;
  for (let c = 0; c < 65536; c++) {
    if (c >= 0xd800 && c <= 0xdfff) continue;
    const ch = String.fromCharCode(c);
    if (/\p{M}/u.test(ch)) TBL[c] = SKIP;
    else if (L.test(ch)) { const lo = ch.toLowerCase(); TBL[c] = lo.length === 1 ? lo.charCodeAt(0) : c; }
  }
  const m = (from, to) => { for (const ch of from) TBL[ch.charCodeAt(0)] = to === null ? SKIP : to.charCodeAt(0); };
  m('أإآٱ', 'ا'); m('ة', 'ه'); m('ىی', 'ي'); m('ئ', 'ي'); m('ؤ', 'و'); m('ک', 'ك'); m('ہە', 'ه');
  m('ءـ\u200c\u200d\u200e\u200f\u00ac\u00ad\ufeff', null);
  for (let d = 0; d < 10; d++) { TBL[0x660 + d] = 48 + d; TBL[0x6f0 + d] = 48 + d; }
})();

export function tokenize(s) { // [{t, s, e}]
  const out = []; let cur = '', st = -1, en = 0;
  for (let i = 0; i < s.length; i++) {
    const v = TBL[s.charCodeAt(i)];
    if (v === SEP) { if (cur) out.push({ t: cur, s: st, e: en }); cur = ''; st = -1; }
    else if (v === SKIP) { if (st >= 0) en = i + 1; }
    else { if (st < 0) st = i; cur += String.fromCharCode(v); en = i + 1; }
  }
  if (cur) out.push({ t: cur, s: st, e: en });
  return out;
}
export function norm(s) { // tokenize ile ayni sonuc, daha hizli
  if (!s) return '';
  const out = new Uint16Array(s.length); let n = 0, inWord = false;
  for (let i = 0; i < s.length; i++) {
    const v = TBL[s.charCodeAt(i)];
    if (v === SKIP) continue;
    if (v === SEP) { if (inWord) { out[n++] = 32; inWord = false; } }
    else { out[n++] = v; inWord = true; }
  }
  if (n && out[n - 1] === 32) n--;
  return Buffer.from(out.buffer, 0, n * 2).toString('utf16le');
}

// Kelime ortasindaki hemze icin yazim farklari: مسألة / مسئلة / مسالة
export function hamzaVariants(raw) {
  let acc = [''];
  const s = [...raw.normalize('NFC')].filter((c) => TBL[c.charCodeAt(0)] !== SKIP || c === 'ء');
  s.forEach((c, i) => {
    let opts;
    if ('أؤئء'.includes(c)) {
      if (i === 0) opts = c === 'ء' ? ['', 'ا'] : [norm(c)];
      else if (i === s.length - 1) opts = c === 'ء' ? [''] : [...new Set([norm(c), 'ا'])];
      else opts = ['ا', 'و', 'ي', ''];
    } else opts = [norm(c)];
    acc = acc.flatMap((a) => opts.map((o) => a + o)).slice(0, 64);
  });
  const base = norm(raw);
  return [...new Set([base, ...acc])].filter(Boolean);
}

const PRE = ['', 'و', 'ف', 'ب', 'ك', 'ل', 'وب', 'فب', 'ول', 'فل', 'وك'];
const DEF = ['ال', 'وال', 'فال', 'بال', 'كال', 'لل', 'ولل', 'فلل', 'وبال', 'فبال'];
export function withClitics(w, short = false) {
  const hasAl = w.startsWith('ال') && w.length > 4;
  const stem = hasAl ? w.slice(2) : w;
  const def = (short ? ['ال', 'وال', 'بال', 'لل'] : DEF).map((p) => p + stem);
  if (hasAl) return [...new Set([w, ...def])];
  return [...new Set([w, ...(short ? ['و', 'ب', 'ل'] : PRE).map((p) => p + stem), ...def])];
}

export const FOOT = /^[ \t]*(?:_{5,}|ـ{8,})/m; // sayfa alti cizgisi: ____ (dipnot) veya ـــــ (metin / serh ayrimi)
export function splitFoot(s) {
  const m = FOOT.exec(s);
  return m ? [s.slice(0, m.index), s.slice(m.index)] : [s, ''];
}
export const clean = (s) => (s || '').replace(/\r\n?/g, '\n').replace(/¬/g, '');
