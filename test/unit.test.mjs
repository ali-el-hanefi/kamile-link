// Kutuphane dosyasi gerektirmeyen testler: sahte bir kutuphane ile dizin kurar ve arar.
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { norm, tokenize, splitFoot, hamzaVariants } from '../src/text.js';
import { openStore, MUL } from '../src/store.js';
import { search, searchTitles, nameMatch, UserError } from '../src/search.js';
import { findLibrary } from '../src/library.js';
import { decode1256 } from '../src/jet3.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kamile-')); const root = path.join(tmp, 'lib'); fs.mkdirSync(root);
const book = (bkid, bk, author, extra = {}) => ({ bkid, bk, cat: 1, betaka: `الكتاب: ${bk}\r\nالمؤلف: ${author}`, inf: '', authno: 0, auth: '', archive: 0, islamshort: 0, ...extra });
const DATA = {
  1: { pages: [{ id: 1, page: 5, part: '1', text: 'فَالْقِيَاسُ أَوْلَى مِنَ الِاسْتِحْسَانِ' }, { id: 2, page: 6, part: '1', text: 'هذه مسئلة معروفة\n__________\n(1) تعليق المحقق على القياس' }], titles: [{ id: 1, tit: 'باب القياس', lvl: 1, sub: 0 }] },
  2: { pages: [{ id: 1, page: 9, part: '', text: 'متن قصير\nـــــــــــــــــــــ [الشرح] قوله قصير أي وجيز' }], titles: [] },
};
DATA[3] = DATA[1];
const lib = {
  stamp: () => 'x', fileStamp: (b) => 'f' + b.bkid,
  catalog: () => ({ books: [book(1, 'كتاب أول', 'محمد، المعروف بملا خسرو (المتوفى: 885هـ)'), book(2, 'كتاب ثان', 'فلان (المتوفى: ق 12هـ)'), book(3, 'كتاب أول مكرر', 'محمد (المتوفى: 885هـ)'), book(4, 'مفقود', 'أحمد')], cats: [{ id: 1, name: 'المذهب الحنفي', catord: 1 }], authors: new Map(), shorts: [] }),
  read: (b) => { if (!DATA[b.bkid]) throw new Error('yok'); return { ...structuredClone(DATA[b.bkid]), skipped: 0 }; },
};
const st = openStore(path.join(tmp, 'idx'), root); st.syncCatalog(lib); for (const i of [1, 2, 3, 4]) st.indexBook(lib, i);
const n = (a) => search(st, a).total;

test('sadelestirme: hareke, hemze, te, elif', () => {
  assert.equal(norm('الأُصُولُ وَالْمَسْأَلَةُ إلى'), 'الاصول والمساله الي');
  const s = 'قَالَ: (الأَوَّلُ) ١٢'; assert.equal(tokenize(s).map((t) => t.t).join(' '), norm(s));
  assert.ok(hamzaVariants('مسألة').includes(norm('مسئلة')));
});
test('cp1256', () => assert.equal(decode1256(Buffer.from([0xde, 0xc7, 0xe1])), 'قال'));
test('arama: ekler, ibare, yakinlik', () => {
  assert.equal(n({ query: 'قياس' }), 2); assert.equal(n({ query: 'قياس', clitics: false }), 0);
  assert.equal(n({ query: 'أولى من الاستحسان', match: 'phrase' }), 1); assert.equal(n({ query: 'القياس الاستحسان', match: 'near', distance: 2 }), 1);
  assert.equal(n({ query: 'القياس الاستحسان', match: 'near', distance: 1 }), 0); assert.equal(n({ query: 'مسألة' }), 1); assert.equal(n({ query: 'استحس*' }), 1);
  assert.equal(n({ query: 'القياس', none_of: ['المحقق'] }), 1); assert.throws(() => n({ query: '؟!' }), UserError);
});
test('metin ile cizgi alti ayrimi', () => {
  assert.equal(n({ query: 'المحقق', search_in: 'matn' }), 0); assert.equal(n({ query: 'وجيز', search_in: 'matn' }), 0);
  assert.equal(n({ query: 'وجيز', search_in: 'below_line' }), 1); assert.equal(search(st, { query: 'وجيز' }).rows[0].foot, true); assert.equal(splitFoot('أ ـ ب')[1], '');
});
test('muellif filtresi ve bos kapsam', () => {
  assert.equal(n({ query: 'القياس', scope: { author: 'ملا خسرو' } }), 2); assert.ok(nameMatch('ابن خسرو', 'محمد بن خسرو'));
  const r = search(st, { query: 'القياس', scope: { author: 'زيد' } }); assert.equal(r.sc.matched, 0);
});
test('tekrar kayit, vefat yili, okunamayan kitap', () => {
  assert.equal(st.book(3).canon, 1); assert.equal(st.book(1).death, 885); assert.equal(st.book(2).death, null); assert.equal(st.book(4).error, 'yok');
  assert.equal(st.q('SELECT count(*) n FROM pages').get().n, 3); assert.equal(searchTitles(st, { query: 'القياس' }).total, 1);
  assert.equal(st.text(st.q('SELECT z FROM pages WHERE rid=?').get(MUL + 1).z), DATA[1].pages[0].text);
});
test('dizin kutuphanenin icine kurulamaz', () => { assert.throws(() => openStore(path.join(root, 'x'), root)); assert.throws(() => openStore(root, root)); });
test('kutuphaneyi kendisi bulur', () => {
  const l = path.join(tmp, 'disk', 'المكتبة الكاملة الإصدار 3'); fs.mkdirSync(path.join(l, 'Files'), { recursive: true }); fs.mkdirSync(path.join(l, 'Books')); fs.writeFileSync(path.join(l, 'Files', 'main.mdb'), '');
  assert.equal(findLibrary('/yok', [path.join(tmp, 'disk')]), l); assert.equal(findLibrary(l, []), l); assert.equal(findLibrary('/yok', []), '/yok');
});
