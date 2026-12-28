// Uctan uca: yapay kutuphane + paketlenen sunucu. KAMILE_RUNTIME verilirse sunucu onunla (ornegin Electron) calisir.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js'; import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { writeMdb, LONG, TEXT, MEMO } from './fixture.mjs';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kamile e2e ')), home = path.join(tmp, 'ev'), root = path.join(home, 'المكتبة الكاملة الإصدار 3');
for (const d of ['Files', 'Books/7', 'Books/Archive']) fs.mkdirSync(path.join(root, d), { recursive: true });
const B = [['id', LONG], ['page', LONG], ['Part', TEXT], ['nass', MEMO]], T = [['id', LONG], ['lvl', LONG], ['sub', LONG], ['tit', TEXT]];
writeMdb(path.join(root, 'Files/main.mdb'), {
  '0bok': { cols: [['bkid', LONG], ['cat', LONG], ['Archive', LONG], ['IslamShort', LONG], ['bk', TEXT], ['betaka', MEMO]], rows: [
    { bkid: 17, cat: 1, Archive: 0, IslamShort: 0, bk: 'كتاب التجربة', betaka: 'المؤلف: فلان المعروف بملا علي (المتوفى: 900هـ)' }, { bkid: 8, cat: 1, Archive: 2, IslamShort: 1, bk: 'شرح التجربة', betaka: 'المؤلف: زيد' }] },
  '0cat': { cols: [['id', LONG], ['catord', LONG], ['name', TEXT]], rows: [{ id: 1, catord: 1, name: 'المذهب الحنفي' }] } });
writeMdb(path.join(root, 'Books/7/17.mdb'), { book: { cols: B, rows: [{ id: 2, page: 6, Part: '1', nass: 'وَالْمَسْأَلَةُ الثَّانِيَةُ' }, { id: 1, page: 5, Part: '1', nass: 'بابُ القِيَاسِ وَالِاسْتِحْسَانِ' }] }, title: { cols: T, rows: [{ id: 1, lvl: 1, sub: 0, tit: 'باب القياس' }, { id: 2, lvl: 1, sub: 0, tit: 'فصل' }] } });
writeMdb(path.join(root, 'Books/Archive/2.mdb'), { b8: { cols: B, rows: [{ id: 1, page: 1, Part: '', nass: 'قال رسول الله A كذا' }] }, t8: { cols: T, rows: [] } });
const snap = () => fs.readdirSync(root, { recursive: true }).sort().map((f) => { const p = path.join(root, f), s = fs.statSync(p); return s.isFile() ? `${f} ${s.mtimeMs} ${crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex')}` : f; }).join('\n');

test('paketlenen sunucu', async () => {
  const before = snap(), server = fileURLToPath(new URL('../dist/server/server.mjs', import.meta.url));
  // Kutuphane yolu bilerek verilmiyor: ev klasorunde kendisi bulmali
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', HOME: home, USERPROFILE: home, KAMILE_LIBRARY: '${user_config.library}', KAMILE_INDEX: path.join(tmp, 'dizin') };
  const c = new Client({ name: 'test', version: '1' }); await c.connect(new StdioClientTransport({ command: process.env.KAMILE_RUNTIME || process.execPath, args: [server], env, stderr: 'inherit' }));
  const call = async (n, a = {}) => (await c.callTool({ name: 'kamile_' + n, arguments: a })).content[0].text;
  assert.equal((await c.listTools()).tools.length, 10);
  assert.match(await call('index', { action: 'add', target: 'hanefi' }), /2 kitap sıraya alındı/);
  let s; for (let i = 0; i < 50; i++) { s = await call('index'); if (/Durum: hazır/.test(s)) break; await new Promise((r) => setTimeout(r, 200)); } // arka plan iscisi
  assert.match(s, /dizininde 2 \/ 2 kitap/); assert.doesNotMatch(s, /hata verdi|Okunamayan/);
  assert.match(await call('search', { query: 'مسئلة' }), /1 sayfa, 1 kitap/);
  assert.match(await call('search', { query: 'قياس', scope: { author: 'ملا علي' } }), /cilt 1, s\. 5/);
  const p = await call('read', { book_id: 17, printed_page: 5, count: 2 }); assert.ok(p.includes('بابُ القِيَاسِ وَالِاسْتِحْسَانِ') && p.indexOf('s. 5') < p.indexOf('s. 6'));
  assert.match(await call('read', { book_id: 8 }), /رسول الله صلى الله عليه وسلم كذا/);
  assert.match(await call('get_toc', { book_id: 17 }), /باب القياس/); assert.match(await call('get_citation', { citations: [{ book_id: 17, page_id: 1 }] }), /1\/5/);
  await c.close(); assert.equal(snap(), before, 'kutuphane degismemeli');
  console.log('calisan:', process.platform, process.arch, process.env.KAMILE_RUNTIME ? 'Electron' : 'Node ' + process.version);
});
