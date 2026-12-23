import { Miniflare } from 'miniflare'
import { hashPassword } from 'better-auth/crypto'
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
  await db.prepare('CREATE TABLE IF NOT EXISTS dev_migrations (file TEXT PRIMARY KEY)').run()
  for (const file of (await readdir('dist/migrations')).sort()) {
    if (await db.prepare('SELECT file FROM dev_migrations WHERE file=?').bind(file).first()) continue
    const sql = await readFile(`dist/migrations/${file}`, 'utf8')
    await db.batch([...sql.split(';').filter(s => s.trim()).map(s => db.prepare(s)),
      db.prepare('INSERT INTO dev_migrations VALUES (?)').bind(file)])
  }
  return mf
}

if (import.meta.main) {
  const { ORIGIN, TUTOR_PASSWORD } = process.env
  if (ORIGIN && (!TUTOR_PASSWORD || TUTOR_PASSWORD.length < 16 || TUTOR_PASSWORD.length > 128)) {
    throw new Error('Authenticated preview requires a 16–128 character TUTOR_PASSWORD')
  }
  const auth = ORIGIN ? { ORIGIN, ADMIN_HASH: await hashPassword(TUTOR_PASSWORD), BETTER_AUTH_SECRET: crypto.randomUUID() } : undefined
  const mf = await start({ port: Number(process.env.PORT || 8787), host: '0.0.0.0', resourcePersistencePath: auth ? '.data/private' : '.data' }, auth)
  console.log(`Listening on ${await mf.ready}`)
}
