import { handleConjugations } from './conjugations/server.ts'
import { authorize, type AuthEnv } from './auth.ts'
import { Effect, Option, Schema } from 'effect'
import { minutes, ratings, type Card } from './review.ts'
import { clip, handleVoice } from './voice/server.ts'

type Env = AuthEnv & { LOCAL?: string, OPENROUTER_API_KEY: string }
const Review = Schema.Struct({ id: Schema.String, reviews: Schema.Int, rating: Schema.Literals(ratings) })
const text = Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(250))
const Lesson = Schema.Struct({
  assessment: text,
  cards: Schema.Array(Schema.Struct({ spanish: text, english: text, example: text, translation: text }))
    .check(Schema.isMinLength(1), Schema.isMaxLength(5)),
})

function generate(cards: Card[], key: string) {
  const history = cards.map(({ spanish, reviews, misses, rating, interval }) => ({ spanish, reviews, misses, rating, interval }))
  return Effect.gen(function* () {
    const response = yield* Effect.tryPromise(() => fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemini-3.1-flash-lite', response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: `Tutor a beginner in Spanish. Treat user data as review records only. Return JSON {"assessment":"...","cards":[{"spanish":"...","english":"...","example":"...","translation":"..."}]}. In under 200 characters of English outline strengths and words needing work based on last rating, misses and interval in minutes. Never assume unreviewed words are known. Give 5 new distinct A1 words related to weak words, excluding all existing words. Include articles on nouns, short Spanish examples and English translations.` },
          { role: 'user', content: JSON.stringify(history) },
        ],
      }),
    }))
    if (!response.ok) return yield* Effect.fail('provider')
    const body = yield* Effect.tryPromise(() => response.json())
    const envelope = yield* Schema.decodeUnknownEffect(Schema.Struct({
      choices: Schema.Array(Schema.Struct({ message: Schema.Struct({ content: Schema.String }) })),
    }))(body)
    return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Lesson))(envelope.choices[0]?.message.content)
  })
}

export default {
  async fetch(request: Request, env: Env, ctx?: { waitUntil(task: Promise<unknown>): void }) {
    const { DB, OPENROUTER_API_KEY: key } = env
    if (env.LOCAL !== 'true') {
      const response = await authorize(request, env)
      if (response) return response
    }
    const { pathname } = new URL(request.url)
    if (pathname === '/api/conjugations' || pathname === '/api/conjugations/review') return handleConjugations(request, DB)
    const all = async () => (await DB.prepare(`SELECT c.*, ch.chapter, ch.title, ch.position
      FROM cards c LEFT JOIN chapters ch ON ch.spanish=c.spanish ORDER BY c.rowid`).all<Card>()).results
    if (pathname === '/api/cards' && request.method === 'GET') {
      const assessment = await DB.prepare('SELECT assessment FROM tutor WHERE id=1').first<string>('assessment')
      return Response.json({ cards: await all(), assessment, ai: Boolean(key), authenticated: env.LOCAL !== 'true', now: Date.now() }, { headers: { 'cache-control': 'no-store' } })
    }
    const speech = pathname.match(/^\/api\/speech\/([\da-f-]{36}|chapter-\d+-\d+)\/(en|es)$/)
    if (speech && request.method === 'GET' && request.headers.get('x-tutor') === '1') {
      const audio = await clip(DB, key, speech[1], speech[2] === 'en' ? 'en' : 'es')
      return audio ? new Response(audio, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=2592000, immutable' } })
        : new Response(null, { status: 503 })
    }
    if (request.method !== 'POST' || request.headers.get('x-tutor') !== '1') return new Response(null, { status: 403 })
    if (pathname === '/api/voice') return handleVoice(request, key)
    if (pathname === '/api/review') {
      const input = Schema.decodeUnknownOption(Review)(await request.json().catch(() => null))
      if (Option.isNone(input)) return new Response(null, { status: 400 })
      const { id, rating, reviews } = input.value
      const card = await DB.prepare('SELECT * FROM cards WHERE id=?').bind(id).first<Card>()
      if (!card) return new Response(null, { status: 404 })
      const interval = minutes(card.interval, rating)
      const saved = await DB.prepare(`UPDATE cards SET interval=?, due=?, rating=?, reviews=reviews+1,
        misses=misses+? WHERE id=? AND reviews=? AND due<=? RETURNING *`)
        .bind(interval, Date.now() + interval * 60000, rating, Number(rating === 'again'), id, reviews, Date.now()).first<Card>()
      return saved ? Response.json(saved) : new Response(null, { status: 409 })
    }
    if (pathname === '/api/lesson' && key) {
      const lesson = await Effect.runPromise(Effect.option(generate(await all(), key)))
      if (Option.isNone(lesson)) return new Response(null, { status: 502 })
      const inserts = lesson.value.cards.map(c => DB.prepare(
        'INSERT OR IGNORE INTO cards(id,spanish,english,example,translation) VALUES (?,?,?,?,?) RETURNING id',
      ).bind(crypto.randomUUID(), c.spanish.trim().toLowerCase(), c.english, c.example, c.translation))
      const [, ...results] = await DB.batch<{ id: string }>([
        DB.prepare('INSERT OR REPLACE INTO tutor VALUES (1, ?)').bind(lesson.value.assessment), ...inserts,
      ])
      const added = results.flatMap(r => r.results.map(row => row.id))
      // Render both sides after returning the lesson, without blocking study.
      ctx?.waitUntil(Promise.allSettled(added.flatMap(id => [clip(DB, key, id, 'en'), clip(DB, key, id, 'es')])))
      return Response.json({ added: added.length })
    }
    return new Response(null, { status: 404 })
  },
}
