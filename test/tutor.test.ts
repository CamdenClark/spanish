import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start } from '../dev.mjs'
import { minutes, queue, type Card } from '../src/review.ts'
import worker from '../src/worker.ts'

const headers = { 'x-tutor': '1', 'Content-Type': 'application/json' }

test('both modes see one schedule, stale ratings cannot double-count, and due reviews come first', async t => {
  const mf = await start()
  t.after(() => mf.dispose())
  const url = await mf.ready
  const post = (path: string, body: object) => fetch(new URL(path, url), { method: 'POST', headers, body: JSON.stringify(body) })
  const rate = (rating: string) => post('/api/review', { id: 'bread', reviews: 0, rating })
  assert.equal((await rate('invalid')).status, 400)
  const before = Date.now()
  const results = await Promise.all([rate('again'), rate('again')])
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409])
  const { cards }: { cards: Card[] } = await (await fetch(new URL('/api/cards', url))).json()
  for (const name of ['correct', 'incorrect', ...cards.flatMap(c => [`${c.id}-en`, `${c.id}-es`])]) {
    const audio = await fetch(new URL(`/audio/${name}.mp3`, url))
    assert.equal(audio.headers.get('content-type'), 'audio/mpeg', name)
    assert.ok((await audio.arrayBuffer()).byteLength > 1000, name)
  }
  const bread = cards.find(c => c.id === 'bread')!
  assert.equal(bread.misses, 1)
  assert.equal(bread.reviews, 1)
  assert.ok(bread.due >= before + 60000 && bread.due <= Date.now() + 60000)
  assert.equal(queue(cards, bread.due - 1)[0].id, 'coffee')
  assert.equal(queue(cards, bread.due)[0].id, 'bread')
  assert.equal(minutes(4 * 1440, 'good'), 10 * 1440)
  assert.equal(minutes(4 * 1440, 'again'), 1)
  assert.equal((await post('/api/voice', { check: true })).status, 200)
})

test('lesson uses reviewed words, rejects malformed output and saves assessment without duplicates', async t => {
  const mf = await start()
  t.after(() => mf.dispose())
  const DB = await mf.getD1Database('DB')
  await DB.prepare("UPDATE cards SET reviews=2, misses=1, rating='hard' WHERE id='bread'").run()
  const env = { DB, PASSWORD: 'test', OPENROUTER_API_KEY: 'example' }
  const background: Promise<unknown>[] = []
  const request = (path: string) => worker.fetch(new Request('https://example.org/api/'+path, {
    method: path === 'lesson' ? 'POST' : 'GET', headers: { ...headers, authorization: `Basic ${btoa('camden:test')}` },
  }), env, { waitUntil: task => background.push(task) })
  assert.equal((await worker.fetch(new Request('https://example.org/api/cards'), env)).status, 401)
  let content = '{}'
  const spoken: string[] = []
  const mock = t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    if (url === 'https://openrouter.ai/api/v1/audio/speech') {
      const { input, model } = JSON.parse(String(init?.body))
      assert.equal(model, 'google/gemini-2.5-flash-tts')
      spoken.push(input)
      return new Response('RIFF' + input.padEnd(60))
    }
    return Response.json({ choices: [{ message: { content } }] })
  })
  assert.equal((await request('lesson')).status, 502)
  const prompt = JSON.parse(String(mock.mock.calls[0].arguments[1]?.body))
  assert.equal(JSON.parse(prompt.messages[1].content).find((c: Card) => c.spanish === 'el pan').misses, 1)
  const card = { spanish: 'el queso', english: 'cheese', example: 'Como queso.', translation: 'I eat cheese.' }
  content = JSON.stringify({ assessment: 'Review el pan.', cards: [card, card] })
  assert.deepEqual(await (await request('lesson')).json(), { added: 1 })
  const state = await (await request('cards')).json()
  assert.equal(state.assessment, 'Review el pan.')
  assert.equal(state.cards.at(-1).spanish, 'el queso')
  await Promise.all(background)
  assert.deepEqual(spoken.sort(), ['Translate: cheese.', 'el queso.'])
  for (const lang of ['en', 'es']) {
    const clip = await request(`speech/${state.cards.at(-1).id}/${lang}`)
    assert.equal(clip.headers.get('content-type'), 'audio/wav')
    assert.equal((await clip.text()).trim(), lang === 'en' ? 'RIFFTranslate: cheese.' : 'RIFFel queso.')
  }
  assert.equal(spoken.length, 2)
})
