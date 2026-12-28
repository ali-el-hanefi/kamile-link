import { build } from 'esbuild'; import fs from 'node:fs';
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist/server', { recursive: true });
await build({ entryPoints: ['src/server.js', 'src/worker.js'], bundle: true, platform: 'node', target: 'node22', format: 'esm', outdir: 'dist/server', outExtension: { '.js': '.mjs' }, charset: 'utf8', legalComments: 'none', banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" } });
for (const f of ['manifest.json', 'LICENSE', 'THIRD_PARTY_LICENSES.txt']) fs.copyFileSync(f, 'dist/' + f);
