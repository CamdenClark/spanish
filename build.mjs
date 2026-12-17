import { build } from 'esbuild'
import { cp } from 'node:fs/promises'

await cp('public', 'dist/public', { recursive: true })
for (const [entry, outfile] of [['client', 'dist/public/app.js'], ['worker', 'dist/worker.mjs']]) {
  await build({ entryPoints: [`src/${entry}.ts`], outfile, bundle: true, format: 'esm', minify: true })
}
