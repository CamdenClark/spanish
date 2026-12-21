import * as Alchemy from 'alchemy'
import * as Cloudflare from '@alchemy.run/cloudflare'
import { Config, Effect, Layer, Redacted } from 'effect'
import { hashPassword } from 'better-auth/crypto'

export default Alchemy.Stack('Spanish', {
  providers: Layer.merge(Cloudflare.providers(), Alchemy.RandomProvider()), state: Alchemy.localState(),
}, Effect.gen(function* () {
  const password = Redacted.value(yield* Config.Redacted('TUTOR_PASSWORD'))
  if (password.length < 16 || password.length > 128) throw new Error('Use 16–128 characters for TUTOR_PASSWORD')
  const ADMIN_HASH = Redacted.make(yield* Effect.promise(() => hashPassword(password)))
  const BETTER_AUTH_SECRET = yield* Alchemy.makeRandom('SessionSecret')
  const DB = yield* Cloudflare.D1.Database('Vocabulary', { migrations: './dist/migrations' })
  const domain = 'spanish.camden.sh'
  const tutor = yield* Cloudflare.Worker('Tutor', {
    name: 'palabra', domain, main: './dist/worker.mjs', assets: './dist/public',
    compatibility: { date: '2026-06-01', flags: ['nodejs_compat'] },
    env: { DB, ADMIN_HASH, BETTER_AUTH_SECRET, ORIGIN: `https://${domain}`,
      OPENROUTER_API_KEY: Config.Redacted('OPENROUTER_API_KEY') },
  })
  return { url: tutor.url }
}))
