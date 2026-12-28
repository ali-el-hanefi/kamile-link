import { build } from 'esbuild'; import fs from 'node:fs';
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist/server', { recursive: true });
await build({ entryPoints: ['src/server.js', 'src/worker.js'], bundle: true, platform: 'node', target: 'node22', format: 'esm', outdir: 'dist/server', outExtension: { '.js': '.mjs' }, charset: 'utf8', legalComments: 'none', banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" } });
for (const f of ['manifest.json', 'LICENSE', 'THIRD_PARTY_LICENSES.txt']) fs.copyFileSync(f, 'dist/' + f);
// Mac paketi: ayni kod. Mac'te kutuphanenin belli bir yeri olmadigi icin klasor kurulumda sorulur.
fs.rmSync('dist-mac', { recursive: true, force: true }); fs.cpSync('dist', 'dist-mac', { recursive: true });
const m = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
m.compatibility.platforms = ['darwin'];
const u = m.user_config.library; delete u.default; u.required = true;
u.description = 'İçinde Books ve Files klasörleri bulunan klasörü seçin. Yalnızca okunur, asla yazılmaz. / Choose the folder that contains Books and Files. / اختر المجلد الذي فيه Books و Files.';
fs.writeFileSync('dist-mac/manifest.json', JSON.stringify(m, null, 2));
