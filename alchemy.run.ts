import * as Alchemy from 'alchemy'
import * as Cloudflare from '@alchemy.run/cloudflare'
import { Config, Effect } from 'effect'

export default Alchemy.Stack('Spanish', {
  providers: Cloudflare.providers(), state: Alchemy.localState(),
}, Effect.gen(function* () {
  const DB = yield* Cloudflare.D1.Database('Vocabulary', { migrations: './migrations' })
  const tutor = yield* Cloudflare.Worker('Tutor', {
    main: './src/worker.ts', assets: './dist/public',
    env: { DB, PASSWORD: Config.Redacted('TUTOR_PASSWORD'), OPENROUTER_API_KEY: Config.Redacted('OPENROUTER_API_KEY') },
  })
  return { url: tutor.url }
}))
