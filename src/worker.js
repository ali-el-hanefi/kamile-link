// Arka planda dizin kurar. Kitap kitap ilerler; kapanirsa kaldigi yerden surer.
import { workerData, parentPort } from 'node:worker_threads';
import { openStore } from './store.js';
import { Library } from './library.js';
const { root, dir, owner } = workerData;
const store = openStore(dir, root), lib = new Library(root);
let stop = false;
parentPort.on('message', (m) => { if (m === 'stop') stop = true; });
// Ayni anda iki Claude penceresi iki kez dizin kurmasin
const claim = () => store.tx(() => {
  const [o, t] = String(store.meta('lease') || '|0').split('|');
  if (o && o !== owner && Date.now() - Number(t) < 120000) return false;
  store.meta('lease', `${owner}|${Date.now()}`); return true;
});
try {
  while (!stop && claim() && !store.meta('paused')) {
    const n = store.q('SELECT bkid FROM queue ORDER BY ord LIMIT 1').get();
    if (!n) break;
    store.indexBook(lib, n.bkid);
    await new Promise((r) => setImmediate(r));
  }
} finally {
  lib.close();
  if (String(store.meta('lease') || '').startsWith(owner + '|')) store.meta('lease', '|0');
  store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  store.db.close();
  parentPort.close();
}
