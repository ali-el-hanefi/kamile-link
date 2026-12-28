import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { openStore, field, MUL, HANEFI, FIRST_BOOK } from './store.js';
import { Library, findLibrary } from './library.js';
import { search, searchTitles, scope as resolveScope, chapterEnd, chain, nameToks, nameMatch, nameHit, UserError } from './search.js';

const VERSION = '1.1.2';
const here = path.dirname(fileURLToPath(import.meta.url));
const env = (k) => { const v = process.env[k]; return v && !v.includes('${') ? v.trim() : ''; };
const ROOT = findLibrary(env('KAMILE_LIBRARY'));
const DIR = env('KAMILE_INDEX') || path.join(os.homedir(), 'KamileDizini');

let store, lib, worker = null, workerError = null;
const owner = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;

function ready() { // ilk cagrida acilir; hata olursa anlasilir bir cumle doner
  if (store) return store;
  const l = new Library(ROOT); l.check();
  const s = openStore(DIR, ROOT);
  try { s.syncCatalog(l); } catch (e) { s.db.close(); throw e; }
  lib = l; store = s;
  if (s.meta('ixver') !== 2) { // dizin kurali degisti: mevcut kitaplar yenilenir
    const old = s.q('SELECT bkid FROM books WHERE canon IS NOT NULL').all().map((x) => x.bkid);
    s.tx(() => { for (const i of old) s.q('UPDATE books SET stamp=NULL WHERE bkid=?').run(i); s.meta('ixver', 2); });
    s.enqueue(l, old);
  }
  if (!s.meta('first')) { s.meta('first', 1); if (s.book(FIRST_BOOK)) s.enqueue(l, [FIRST_BOOK]); }
  kick();
  return s;
}
const queued = () => store.q('SELECT count(*) n FROM queue').get().n;
function kick() {
  if (worker || store.meta('paused') || !queued()) return;
  workerError = null;
  const w = (worker = new Worker(path.join(here, 'worker.mjs'), { workerData: { root: ROOT, dir: DIR, owner } }));
  w.on('error', (e) => { workerError = e.message; });
  w.on('exit', () => { if (worker === w) worker = null; });
}

const nf = (n) => Number(n || 0).toLocaleString('tr-TR');
const mb = (n) => (n > 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.round(n / 1e6) + ' MB');
const loc = (r) => [r.part ? `cilt ${r.part}` : '', r.page != null && r.page > 0 ? `s. ${r.page}` : 'basılı sayfa no yok'].filter(Boolean).join(', ');
const label = (b) => `${b.name}${b.author ? ' — ' + b.author : ''}${b.death ? ` (ö. ${b.death})` : ''}`;
const shortLabel = (b) => { const a = (b.author || '').split(/[،,(]/)[0].trim(); const n = b.name; return n + (a ? ' — ' + a : '') + (b.death && !n.includes(String(b.death)) ? ` (ö. ${b.death})` : ''); };
const state = (b) => (b.canon != null ? 'dizinde' : b.error ? 'okunamadı: ' + b.error : 'dizinde değil');
function numbering(b) {
  const s = b.betaka || '';
  if (/غير موافق|ترقيم آلي|آليا|الترقيم آلي/.test(s)) return 'UYARI: Katalog kaydına göre sayfa numaraları basılı nüshaya uymuyor (آلي / غير موافق للمطبوع).';
  if (/موافق/.test(s)) return 'Sayfa numaraları basılı nüshaya uygundur (katalog kaydı).';
  return 'Sayfa numaralarının basılı nüshaya uyup uymadığı katalogda belirtilmemiş.';
}
function need(id) { // kitabi getir; dizinde yoksa hemen ekle
  const s = ready(); let b = s.book(id);
  if (!b) throw new UserError(`${id} numaralı kitap katalogda yok. Numarayı kamile_find ile bulun.`);
  if (b.canon == null) { s.indexBook(lib, id); lib.close(); b = s.book(id); }
  if (b.canon == null) throw new UserError(`"${b.name}" okunamadı: ${b.error}`);
  return b;
}
const coverage = () => {
  const n = store.q('SELECT count(*) n FROM books WHERE canon IS NOT NULL').get().n, all = store.q('SELECT count(*) n FROM books').get().n, q = queued();
  return `Kâmile dizininde ${nf(n)} / ${nf(all)} kitap var${q ? `; ${nf(q)} kitap sırada` : ''}.`;
};
const scopeNote = (sc) => (sc && !sc.matched ? 'UYARI: Verilen kapsama (müellif/kategori/kitap/vefat yılı) uyan hiç kitap bulunamadı; arama yapılmadı. Bu, "geçmiyor" demek değildir. Müellif adını kamile_find ile denetleyin.' : sc?.missing.length ? `Dikkat: Kapsama giren ${nf(sc.matched)} kitabın ${nf(sc.missing.length)} tanesi henüz dizinde değil, onlarda aranmadı.` : '');

const RULE = 'Aktarım kuralı: Bu metinden naklettiğin her görüş için Arapça ibareyi aynen alıntıla, kitap, cilt ve sayfasını yaz, açıklamasını kullanıcının dilinde yanına ekle. Atladığın yeri (...) ile göster. Çizgi altındaki söz başka müellifin veya muhakkikin olabilir, muhakkikin mukaddimesi de müellifin sözü değildir; çağdaş müelliflerden alıntıyı kısa tut. Kaynağın Kâmile olduğunu belirt; aynı eser Şamile\'de de çıkarsa bu ikinci bir delil değildir.';

const server = new McpServer({ name: 'kamile', version: VERSION }, {
  instructions: `al-Maktaba al-Kamila (المكتبة الكاملة, ~10,300 Arabic books, very strong in Hanafi works) on the user's computer, read-only.
- Attribute text to a book only when a tool returned it; never complete a text from memory. Read the page (kamile_read) before quoting from a search snippet.
- ALWAYS quote the original Arabic wording for every view, evidence or ruling you report, copied exactly from kamile_read output, with book, volume and page; explain it in the user's language next to it. Never replace the Arabic with a paraphrase alone, and never quote Arabic you have not read here. Mark omissions with (...). Keep quotes from modern authors short.
- Kamile and Shamela (shamela_* tools) are separate libraries. book_id, page_id and title_id from one are meaningless in the other: never pass a Shamela id to a kamile_* tool or the reverse; find the book again by name.
- The same work found in both libraries is ONE witness, not two. Volume and page numbers can differ between editions; if wordings differ, show both and leave the decision to the printed edition.
- Say which library (Kamile or Shamela) each quotation comes from. Search the library the user names; if they say both, report the results separately.
- Search covers only books already in the index. When results are empty or the scope note says books are missing, say so; it proves nothing about the tradition. Add books with kamile_index (ask the user before adding 'hanefi' or 'all').
- Text below the ____ or ـــــ line may be the editor's footnote OR a hashiya/commentary by another author. Editors' introductions stand in the body text too. Do not attribute either to the main author without checking.
- Bracketed labels such as [البناية] or [كشف الأسرار] mark where the commentary starts: text before it is the matn, text after it is the commentary.
- page_id is internal; cite volume and printed page, and pass on any numbering warning. Never invent edition, publisher or editor.
- Author death years are extracted automatically from the catalogue; verify before relying on them.`,
});

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
function tool(name, title, description, inputSchema, fn, annotations = RO) {
  server.registerTool(name, { title, description, inputSchema, annotations }, async (a) => {
    try { ready(); return { content: [{ type: 'text', text: (await fn(a)).filter((x) => x !== '' && x != null).join('\n') }] }; }
    catch (e) {
      if (!(e instanceof UserError)) console.error(e);
      return { isError: true, content: [{ type: 'text', text: e.message }] };
    }
  });
}
const id = z.number().int().min(1);
const limit = (d, m = 100) => z.number().int().min(1).max(m).default(d);
const offset = z.number().int().min(0).default(0);
const Scope = z.object({
  book_ids: z.array(id).optional(), category_ids: z.array(id).optional().describe('From kamile_list_categories.'),
  author: z.string().optional().describe("Words of the author's Arabic name, e.g. السرخسي."),
  death_from: z.number().int().optional().describe('Author death year, Hijri.'), death_to: z.number().int().optional(),
}).optional().describe('Filters; given filters intersect.');

tool('kamile_find', 'Kitap veya müellif bul', 'Find books or authors by (partial) Arabic name in the whole catalogue, indexed or not. Returns book ids, valid only in kamile_* tools (Shamela ids are different).',
  { query: z.string().min(1), type: z.enum(['any', 'book', 'author']).default('any'), limit: limit(15, 50) }, ({ query, type, limit }) => {
    const q = nameToks(query); if (!q.length) throw new UserError('Arapça bir ad yazın.');
    const all = store.q('SELECT bkid,name,author,afull,death,canon,error,cat FROM books').all(), out = [];
    if (type !== 'author') {
      const r = all.map((b) => {
        const n = nameToks(b.name), inName = q.filter((x) => n.some((y) => y === x || (x.length > 2 && y.startsWith(x)))).length;
        const rest = q.length - inName, au = rest ? (() => { const an = nameToks(b.author + ' ' + b.afull); return q.filter((x) => an.some((y) => nameHit(x, y))).length; })() : 0;
        if (!inName || inName + au < q.length) return null;
        return { b, k: inName / Math.max(n.length, 1) + (n.join(' ').startsWith(q.join(' ')) ? 1 : 0) + (rest ? 0 : 0.5) };
      }).filter(Boolean).sort((x, y) => y.k - x.k);
      out.push(`**Kitaplar** (${nf(r.length)} eşleşme)`, ...r.slice(0, limit).map(({ b }) => `- [${b.bkid}] ${label(b)} · ${store.q('SELECT name FROM cats WHERE id=?').get(b.cat)?.name ?? ''} · ${state(b)}`));
    }
    if (type !== 'book') {
      const m = new Map();
      for (const b of all) if (nameMatch(query, b.author + ' ' + b.afull)) { const k = b.author || '?'; const e = m.get(k) || { n: 0, d: b.death, s: b.afull }; e.n++; e.d ??= b.death; m.set(k, e); }
      const r = [...m].sort((x, y) => y[1].n - x[1].n);
      out.push(`**Müellifler** (${nf(r.length)} eşleşme)`, ...r.slice(0, limit).map(([k, e]) => `- ${k}${e.d ? ` (ö. ${e.d})` : ''} · ${e.n} kitap`), r.length ? 'Kitapları için: kamile_list_books(author).' : '');
    }
    return out;
  });

tool('kamile_list_categories', 'Kategoriler', 'All catalogue categories with ids, book counts and how many are indexed.', {}, () => [
  '| no | kategori | kitap | dizinde |', '|---|---|---|---|',
  ...store.q('SELECT c.id, c.name, count(b.bkid) n, count(b.canon) i FROM cats c LEFT JOIN books b ON b.cat=c.id GROUP BY c.id ORDER BY c.ord').all().map((c) => `| ${c.id} | ${c.name} | ${nf(c.n)} | ${nf(c.i)} |`), coverage()]);

tool('kamile_list_books', 'Kitapları listele', "List books by category, author name and/or author's death year (Hijri), oldest author first.",
  { category_id: id.optional(), author: z.string().optional(), death_from: z.number().int().optional(), death_to: z.number().int().optional(), limit: limit(30), offset }, (a) => {
    const w = ['1=1'], v = [];
    if (a.category_id) { w.push('cat=?'); v.push(a.category_id); }
    if (a.death_from) { w.push('death>=?'); v.push(a.death_from); }
    if (a.death_to) { w.push('death<=?'); v.push(a.death_to); }
    let r = store.db.prepare(`SELECT * FROM books WHERE ${w.join(' AND ')} ORDER BY death IS NULL, death, name`).all(...v);
    if (a.author) r = r.filter((b) => nameMatch(a.author, b.author + ' ' + b.afull));
    const p = r.slice(a.offset, a.offset + a.limit);
    return [`${nf(r.length)} kitap${p.length ? ` (${a.offset + 1}-${a.offset + p.length})` : ''}`, ...p.map((b) => `- [${b.bkid}] ${label(b)} · ${state(b)}`), a.offset + p.length < r.length ? `Devamı: offset=${a.offset + p.length}` : ''];
  });

tool('kamile_get_book', 'Kitap bilgisi', 'Catalogue record of a book: bibliography, author, category, volumes, page count, numbering note.', { book_id: id }, ({ book_id }) => {
  const b = need(book_id);
  const parts = store.q('SELECT part, count(*) n, min(page) a, max(page) z FROM pages WHERE rid BETWEEN ? AND ? GROUP BY part ORDER BY min(rid)').all(b.canon * MUL, b.canon * MUL + MUL - 1);
  const twins = store.q('SELECT bkid FROM books WHERE canon=? AND bkid<>?').all(b.canon, b.bkid).map((x) => x.bkid);
  return [`**${b.name}** [${b.bkid}]`, `Müellif: ${b.author || 'belirtilmemiş'}${b.death ? ` (ö. ${b.death})` : ''}`, `Kategori: ${b.catname ?? b.cat}`, '', b.betaka, b.inf ? '\n' + b.inf.slice(0, 1500) : '', '',
    `${nf(b.pages)} sayfa kaydı, ${nf(b.titles)} fihrist başlığı.${b.titles <= 1 ? ' (Bu kitabın kütüphanede fihristi yok.)' : ''}`,
    parts.length > 1 ? 'Ciltler: ' + parts.slice(0, 60).map((p) => `${p.part || '—'} (s. ${p.a}-${p.z})`).join('; ') : '',
    numbering(b), b.skipped ? `UYARI: Dosyadaki ${b.skipped} satır bozuk olduğu için okunamadı.` : '', twins.length ? `Aynı metin şu numaralarda da kayıtlı: ${twins.join(', ')}` : ''];
});

tool('kamile_search', 'Metinde ara', "Search page text. Ignores tashkeel, hamza, ة/ه and ى/ي differences. match: all = every word anywhere on the page; phrase = consecutive words; near = within distance. In 'all' and 'near', attached prefixes (و ف ب ك ل ال) are also matched unless prefixes=false. A trailing * matches any ending. Then open the relevant pages with kamile_read and quote the original Arabic in the answer; snippets here are only for finding places. Say the source is Kamile; the same work also found in Shamela is one witness, not two, and ids are not shared between the two libraries.",
  { query: z.string().min(1).describe('Arabic words.'), match: z.enum(['all', 'phrase', 'near']).default('all'), distance: z.number().int().min(0).max(50).default(5).describe("Most words allowed in between, for 'near'."),
    prefixes: z.boolean().optional().describe("Match attached prefixes. Default true for all/near, false for phrase (when true there, first word only)."),
    any_of: z.array(z.string()).optional().describe('OR: at least one of these too.'), none_of: z.array(z.string()).optional().describe('NOT: drop pages holding any of these.'),
    search_in: z.enum(['everywhere', 'matn', 'below_line']).default('everywhere').describe('matn = above the separator line; below_line = footnotes, hashiya or commentary printed below it.'),
    sort: z.enum(['relevance', 'death', 'book']).default('relevance').describe('death = earliest author first.'), scope: Scope, limit: limit(20, 60), offset }, (a) => {
    const r = search(store, { ...a, clitics: a.prefixes });
    const out = [`"${a.query}": ${nf(r.total)} sayfa, ${nf(r.books)} kitap${r.rows.length ? ` (${a.offset + 1}-${a.offset + r.rows.length} gösteriliyor)` : ''}`, ...r.p.notes, scopeNote(r.sc), ''];
    const cache = new Map(), bk = (i) => cache.get(i) || (cache.set(i, store.book(i)), cache.get(i));
    r.rows.forEach((h, i) => out.push(`${a.offset + i + 1}. **${shortLabel(bk(h.bkid))}** · ${loc(h)}${h.foot ? ' · *çizgi altında (dipnot, hâşiye veya şerh)*' : ''}  \n   ${h.s}  \n   [book_id=${h.bkid}, page_id=${h.pid}]`));
    if (r.books > 1) out.push('', 'En çok geçtiği kitaplar: ' + r.top.map((t) => `${bk(t.b).name} [${t.b}]: ${nf(t.n)}`).join('; '));
    if (a.offset + r.rows.length < r.total && r.rows.length) out.push(`Devamı: offset=${a.offset + r.rows.length}`);
    out.push(coverage()); return out;
  });

tool('kamile_search_titles', 'Başlıklarda ara', 'Search chapter titles (fihrist) of indexed books. Some books have no table of contents in this library.', { query: z.string().min(1), scope: Scope, limit: limit(20), offset }, (a) => {
  const r = searchTitles(store, a);
  return [`Başlıklarda "${a.query}": ${nf(r.total)} sonuç`, scopeNote(r.sc), ...r.rows.map((t) => { const g = store.q('SELECT page, part FROM pages WHERE rid=?').get(t.bkid * MUL + t.pid); return `- ${t.tit} — **${shortLabel(store.book(t.bkid))}**${g ? ' · ' + loc(g) : ''} [book_id=${t.bkid}, title_id=${t.tid}, page_id=${t.pid}]`; }),
    a.offset + r.rows.length < r.total ? `Devamı: offset=${a.offset + r.rows.length}` : '', coverage()];
});

tool('kamile_get_toc', 'Fihrist', 'Table of contents of a book. max_level limits depth; title_id lists only what is under that title; containing_page_id returns the chapter chain of a page.',
  { book_id: id, max_level: z.number().int().min(1).max(20).default(2), title_id: id.optional(), containing_page_id: z.number().int().min(0).optional(), limit: limit(150, 400), offset }, (a) => {
    const b = need(a.book_id), c = b.canon;
    if (a.containing_page_id != null) { const ch = chain(store, c, a.containing_page_id); return [label(b), ch.length ? ch.map((t) => `${t.tit} [title_id=${t.tid}]`).join(' › ') : 'Bu sayfa için başlık bulunamadı.']; }
    let r = store.q('SELECT t.*, p.page, p.part FROM titles t LEFT JOIN pages p ON p.rid=t.bkid*1000000+t.pid WHERE t.bkid=? ORDER BY t.pid, t.tid').all(c), base = 0;
    if (r.length <= 1) return [label(b), 'Bu kitabın kütüphanede fihristi yok (yalnızca kitap adı kayıtlı). İçinde yer bulmak için kamile_search kullanın.'];
    if (a.title_id) { const i = r.findIndex((t) => t.tid === a.title_id); if (i < 0) throw new UserError('Başlık bu kitapta yok.'); base = r[i].lvl; let j = i + 1; while (j < r.length && r[j].lvl > base) j++; r = r.slice(i, j); }
    const f = r.filter((t) => t.lvl <= base + a.max_level), p = f.slice(a.offset, a.offset + a.limit);
    return [`**${label(b)}** — ${nf(f.length)} başlık${f.length < r.length ? ` (daha derinde ${nf(r.length - f.length)} başlık daha var; max_level artırın)` : ''}`, ...p.map((t) => `${'  '.repeat(Math.max(0, t.lvl - 1 - base))}- ${t.tit} · ${t.page != null ? loc(t) : ''} [title_id=${t.tid}, page_id=${t.pid}]`), a.offset + p.length < f.length ? `Devamı: offset=${a.offset + p.length}` : ''];
  });

tool('kamile_read', 'Sayfa oku', 'Read a book: consecutive pages from page_id, or from a printed_page (+ part), or a whole chapter by title_id. With none given, starts at the beginning. Text is shown as in the library, with its tashkeel. When answering from it, ALWAYS quote the original Arabic wording exactly, with book, volume and page, and explain it in the language of the user; a paraphrase alone is not enough.',
  { book_id: id, page_id: z.number().int().min(0).optional().describe('Internal id from search or toc.'), printed_page: z.number().int().min(0).optional(), part: z.string().optional().describe('Volume, with printed_page.'), title_id: id.optional(), count: z.number().int().min(1).max(40).optional().describe('Number of pages; default 1 (chapter: up to 20).') }, (a) => {
    const b = need(a.book_id), lo = b.canon * MUL, hi = lo + MUL - 1; let from = lo, to = hi, n = a.count ?? 1; const notes = [];
    if (a.title_id) {
      const t = store.q('SELECT * FROM titles WHERE tid=?').get(a.title_id);
      if (!t || t.bkid !== b.canon) throw new UserError('Başlık bu kitapta yok.');
      from = lo + t.pid; const e = chapterEnd(store, t); if (e != null) to = lo + e; n = a.count ?? 20; notes.push(`Bölüm: ${t.tit}`);
    } else if (a.page_id != null) {
      from = lo + a.page_id;
      if (!store.q('SELECT 1 FROM pages WHERE rid=?').get(from)) throw new UserError('Bu page_id kitapta yok. Basılı sayfa numarası içinse printed_page kullanın.');
    } else if (a.printed_page != null) {
      const m = store.q('SELECT rid, part FROM pages WHERE rid BETWEEN ? AND ? AND page=? ORDER BY rid').all(lo, hi, a.printed_page).filter((x) => a.part == null || x.part === a.part.trim());
      if (!m.length) throw new UserError(`Basılı ${a.part ? a.part + '. cilt ' : ''}${a.printed_page}. sayfa bu kitapta bulunamadı. Ciltleri görmek için kamile_get_book kullanın.`);
      const parts = [...new Set(m.map((x) => x.part))];
      if (parts.length > 1) notes.push(`Bu sayfa numarası birden çok ciltte var (${parts.slice(0, 20).join(', ')}); ilki açıldı. Cilt için part verin.`);
      from = m[0].rid;
    }
    const rows = store.q('SELECT * FROM pages WHERE rid BETWEEN ? AND ? ORDER BY rid LIMIT ?').all(from, to, n + 1);
    const more = rows.length > n; const show = rows.slice(0, n);
    const out = [`**${label(b)}** [${b.bkid}] · Kâmile (المكتبة الكاملة)`, ...notes, numbering(b)]; let used = 0, last = -1;
    for (const r of show) {
      const t = store.text(r.z);
      if (used && used + t.length > 60000) break;
      used += t.length; last = r.rid; out.push('', `--- ${loc(r)} [page_id=${r.rid - lo}] ---`, t.trim());
    }
    const next = last < 0 ? null : store.q('SELECT rid FROM pages WHERE rid>? AND rid<=? ORDER BY rid LIMIT 1').get(last, more || a.title_id ? to : hi);
    if (next) out.push('', `Devamı: page_id=${next.rid - lo}`);
    out.push('', RULE);
    return out;
  });

tool('kamile_get_citation', 'Künye', 'Citations for up to 20 book/page references. Fields the catalogue lacks are listed as missing; never fill them in.',
  { citations: z.array(z.object({ book_id: id, page_id: z.number().int().min(0).optional().describe('Omit to cite the book.') })).min(1).max(20), style: z.enum(['short', 'full']).default('full') }, ({ citations, style }) => citations.flatMap((c) => {
    const b = need(c.book_id), g = c.page_id != null ? store.q('SELECT * FROM pages WHERE rid=?').get(b.canon * MUL + c.page_id) : null;
    if (c.page_id != null && !g) return [`- [${c.book_id}] page_id=${c.page_id} bu kitapta yok.`, ''];
    const where = g ? (g.page > 0 ? (g.part ? `${g.part}/${g.page}` : `ص ${g.page}`) : '(basılı sayfa no yok)') : '';
    if (style === 'short') return [`- ${b.name}${b.author ? '، ' + b.author : ''}${where ? '، ' + where : ''}`, g ? `  ${numbering(b)}` : ''];
    const F = { 'الكتاب': field(b.betaka, ['الكتاب']) || b.name, 'المؤلف': field(b.betaka, ['المؤلف', 'المؤلفون', 'تأليف']) || b.author, 'المحقق': field(b.betaka, ['المحقق', 'تحقيق', 'دراسة وتحقيق', 'المحققون']), 'اعتنى به': field(b.betaka, ['اعتنى به']), 'الناشر': field(b.betaka, ['الناشر', 'دار النشر']), 'الطبعة': field(b.betaka, ['الطبعة', 'الطبعة الرقمية', 'تاريخ الطبع', 'سنة النشر']) };
    const has = Object.entries(F).filter((x) => x[1]), miss = Object.entries(F).filter((x) => !x[1] && x[0] !== 'اعتنى به').map((x) => x[0]);
    return [`- ${[F['المؤلف'], F['الكتاب'], F['المحقق'] && 'تحقيق: ' + F['المحقق'], F['اعتنى به'] && 'اعتنى به: ' + F['اعتنى به'], F['الناشر'], F['الطبعة']].filter(Boolean).map((x) => x.replace(/[.،\s]+$/, '')).join('، ')}${where ? '، ' + where : ''}.`,
      '  ' + has.map(([k, v]) => `${k}: ${v}`).join(' | '), miss.length ? `  Katalogda bulunmayan bilgiler: ${miss.join('، ')}` : '', `  ${numbering(b)}`, ''];
  }));

tool('kamile_index', 'Dizin durumu ve kurulum', "Search index status, or add books to it. action 'status' (default) also serves as a health check. action 'add' needs a target: 'hanefi' (all Hanafi fiqh and usul categories, about 3,100 books), 'all', or category_ids/book_ids. Runs in the background and resumes after a restart. 'pause'/'resume' control it. Writes only to its own folder, never to the library. Ask the user before adding 'hanefi' or 'all'.",
  { action: z.enum(['status', 'add', 'pause', 'resume']).default('status'), target: z.enum(['hanefi', 'all']).optional(), category_ids: z.array(id).optional(), book_ids: z.array(id).optional() }, (a) => {
    const out = [];
    if (a.action === 'pause') { store.meta('paused', 1); worker?.postMessage('stop'); out.push('Dizin kurulumu durduruldu. Sürdürmek için "resume".'); }
    if (a.action === 'resume') { store.meta('paused', null); out.push('Dizin kurulumu sürüyor.'); }
    if (a.action === 'add') {
      const cats = a.target === 'hanefi' ? store.q('SELECT id, name FROM cats').all().filter((c) => HANEFI.test(c.name)).map((c) => c.id) : a.category_ids || [];
      const all = store.q('SELECT bkid, cat FROM books').all();
      const ids = a.target === 'all' ? all.map((b) => b.bkid) : [...all.filter((b) => cats.includes(b.cat)).map((b) => b.bkid), ...(a.book_ids || [])];
      if (!ids.length) throw new UserError("Neyin ekleneceği belirtilmedi: target='hanefi', target='all', category_ids veya book_ids verin.");
      store.meta('paused', null); const n = store.enqueue(lib, [...new Set(ids)]);
      out.push(n ? `${nf(n)} kitap sıraya alındı. Arka planda ilerler; Claude kapanırsa sonraki açılışta kaldığı yerden sürer.` : 'Bu kitapların hepsi zaten dizinde veya sırada.');
    }
    kick();
    const err = store.q('SELECT bkid, name, error FROM books WHERE error IS NOT NULL').all(), st = store.q('SELECT coalesce(sum(CASE WHEN canon=bkid THEN pages END),0) p, count(CASE WHEN canon<>bkid THEN 1 END) d, count(CASE WHEN skipped>0 THEN 1 END) s FROM books').get();
    let free = ''; try { const f = fs.statfsSync(DIR); free = `, diskte boş yer ${mb(f.bavail * f.bsize)}`; } catch {}
    const busy = queued() && !store.meta('paused');
    out.push(coverage(), `Dizindeki sayfa: ${nf(st.p)}; tekrar kaydı olduğu için bir kez tutulan kitap: ${nf(st.d)}.`, busy ? 'Durum: dizin arka planda kuruluyor.' : store.meta('paused') ? 'Durum: duraklatıldı.' : 'Durum: hazır.',
      `Dizin klasörü: ${DIR} (${mb(store.size())}${free})`, `Kütüphane (yalnızca okunur): ${ROOT}`, st.s ? `${nf(st.s)} kitapta bozuk satır atlandı.` : '',
      err.length ? `Okunamayan ${nf(err.length)} kitap: ` + err.slice(0, 15).map((e) => `[${e.bkid}] ${e.name} (${e.error})`).join('; ') : '', workerError ? 'Dizin kurucusu hata verdi: ' + workerError : '', `Sürüm ${VERSION}`);
    return out;
  }, { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false });

await server.connect(new StdioServerTransport());
setTimeout(() => { try { ready(); } catch (e) { console.error(e.message); } }, 200); // katalogu ve Mirkat'i onceden hazirla
const bye = () => process.exit(0);
process.stdin.on('end', bye); process.stdin.on('close', bye); process.on('SIGTERM', bye); process.on('SIGINT', bye);
