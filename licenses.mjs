// Pakete giren kutuphanelerin lisans metinlerini toplar
import { build } from 'esbuild'; import fs from 'node:fs';
const r = await build({ entryPoints: ['src/server.js'], bundle: true, platform: 'node', format: 'esm', write: false, metafile: true });
const p = new Set(); for (const f of Object.keys(r.metafile.outputs['server.js'].inputs)) { const m = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f); if (m) p.add(m[1]); }
let out = ''; for (const d of [...p].sort()) { const j = JSON.parse(fs.readFileSync(d + '/package.json')); const l = fs.readdirSync(d).find((x) => /^licen[sc]e/i.test(x)); out += `==== ${j.name} ${j.version} (${j.license})\n${l ? fs.readFileSync(`${d}/${l}`, 'utf8').trim() : ''}\n\n`; console.log(j.name, j.license, !!l); }
fs.writeFileSync('THIRD_PARTY_LICENSES.txt', out);
