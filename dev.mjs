import { Miniflare } from 'miniflare'
import { readFile, readdir } from 'node:fs/promises'

export async function start(options = {}, auth) {
  const contents = await readFile('dist/worker.mjs', 'utf8')
  const mf = new Miniflare({
    workers: [{ config: {
      name: 'tutor', compatibilityDate: '2026-06-01', compatibilityFlags: ['nodejs_compat'],
      manifest: { mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm', contents } } },
      assets: { directory: 'dist/public', hasUserWorker: true },
      env: {
        DB: { type: 'd1', id: 'DB' },
        ...Object.fromEntries(Object.entries(auth ?? { LOCAL: 'true' }).map(([k, value]) => [k, { type: 'text', value }])),
        OPENROUTER_API_KEY: { type: 'text', value: process.env.OPENROUTER_API_KEY ?? '' },
      },
    } }], ...options,
  })
  const db = await mf.getD1Database('DB')
  for (const file of (await readdir('dist/migrations')).sort()) {
    const sql = await readFile(`dist/migrations/${file}`, 'utf8')
    await db.batch(sql.split(';').filter(s => s.trim()).map(s => db.prepare(s)))
  }
  return mf
}

if (import.meta.main) {
  const mf = await start({ port: Number(process.env.PORT || 8787), host: '0.0.0.0', resourcePersistencePath: '.data' })
  console.log(`Listening on ${await mf.ready}`)
}
