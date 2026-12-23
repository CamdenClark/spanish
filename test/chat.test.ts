import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hashPassword } from 'better-auth/crypto'
import { start } from '../dev.mjs'
import worker from '../src/worker.ts'
import { queue, type Card } from '../src/review.ts'

test('chat scopes requests, history, cards and audio to the signed-in learner', async t => {
  const origin = 'https://mapache.example.org'
  const password = crypto.randomUUID()
  const auth = { ORIGIN: origin, ADMIN_HASH: await hashPassword(password), BETTER_AUTH_SECRET: crypto.randomUUID() }
  const mf = await start({}, auth)
  t.after(() => mf.dispose())
  const env = { ...auth, DB: await mf.getD1Database('DB'), OPENROUTER_API_KEY: 'example' }
  const call = (cookie: string, path: string, data?: object) => worker.fetch(new Request(`${origin}/api/${path}`, {
    method: data ? 'POST' : 'GET', headers: { origin, cookie, 'x-tutor': '1', 'content-type': 'application/json' },
    body: JSON.stringify(data),
  }), env)
  const login = async (name: string, password: string) => {
    const res = await call('', 'auth/sign-in/email', { email: `${name}@palabra.invalid`, password })
    assert.equal(res.status, 200)
    return res.headers.get('set-cookie')!.split(';')[0]
  }
  const camden = await login('camden', password)
  const created = await (await call(camden, 'auth/generate-password', {})).json()
  const aaron = await login('aaron', created.password)
  const request = { id: crypto.randomUUID(), learner: 'camden', message: 'I am Camden. Add five breakfast words.' }
  assert.equal((await call('', 'chat', request)).status, 401)
  const words = ['los chilaquiles', 'el tenedor', 'la cuchara', 'el mollete', 'el atole']
  let cards = words.map(spanish => ({ spanish, english: 'breakfast item', example: 'Para mí.', translation: 'For me.' }))
  const prompts: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/speech')) return new Response('RIFF'.padEnd(60))
    prompts.push(String(init.body))
    return Response.json({ choices: [{ message: { content: JSON.stringify({ cards }) } }] })
  })
  const ask = async () => (await call(aaron, 'chat', request)).json()
  const [first, retry] = await Promise.all([ask(), ask()])
  assert.deepEqual(first, retry)
  assert.equal(first.added.length, 5)
  assert.deepEqual(await (await call(camden, 'chat')).json(), [])
  assert.deepEqual(await (await call(aaron, 'chat')).json(), [first])
  const deck = async (cookie: string): Promise<Card[]> => (await (await call(cookie, 'cards')).json()).cards
  const added = queue(await deck(aaron), Date.now()).filter(c => words.includes(c.spanish))
  assert.equal(added.length, 5)
  assert.equal((await deck(camden)).length, 85)
  const speech = `speech/${added[0].id}/en`
  assert.equal((await call(aaron, speech)).status, 200)
  assert.equal((await call(camden, speech)).status, 503)
  cards = [cards[0], { ...cards[1], spanish: ' EL  TENEDOR ' }, cards[0]]
  assert.deepEqual((await (await call(aaron, 'chat', { ...request, id: crypto.randomUUID() })).json()).added, [])
  assert.equal((await deck(aaron)).length, 90)
  const other = await (await call(camden, 'chat', { ...request, message: 'Two breakfast words' })).json()
  assert.equal(other.added.length, 2)
  assert.ok(!prompts.at(-1)!.includes(request.message))
  cards = Array(31).fill(cards[0])
  assert.equal((await call(camden, 'chat', { ...request, id: crypto.randomUUID() })).status, 502)
  assert.deepEqual(await (await call(camden, 'chat')).json(), [other])
})

test('page imports require matching search evidence or private photos', async t => {
  const mf = await start()
  t.after(() => mf.dispose())
  const env = { DB: await mf.getD1Database('DB'), LOCAL: 'true', OPENROUTER_API_KEY: 'example' }
  const ask = (photos?: string[]) => worker.fetch(new Request('https://example.org/api/chat', {
    method: 'POST', headers: { 'x-tutor': '1' },
    body: JSON.stringify({ id: crypto.randomUUID(), message: 'Add items from pages 42–43 of Como se dice. Private note.', photos }),
  }), env)
  const source = 'https://example.org/list'
  let content = '¿Cómo se dice? 11th edition, pages 43–44: el taller'
  const card = { spanish: 'el taller', english: 'workshop', example: 'Voy al taller.', translation: 'I go to the workshop.' }
  let cards = [card]
  const queries: string[] = []
  const photos = ['data:image/jpeg;base64,/9j/AA==']
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body))
    assert.equal(payload.model, 'deepseek/deepseek-v4.1-flash-1214')
    if (payload.tools) {
      queries.push(payload.messages[0].content)
      return Response.json({ choices: [{ message: { annotations: [{ url_citation: { url: source, content } }] } }] })
    }
    if (Array.isArray(payload.messages[1].content)) assert.equal(payload.messages[1].content[1].image_url.url, photos[0])
    return Response.json({ choices: [{ message: { content: JSON.stringify({ source, cards }) } }] })
  })
  assert.equal((await ask()).status, 422)
  content = '¿Cómo se dice? 11th edition, pages 42–43: el martillo'
  assert.equal((await ask()).status, 422)
  content += ', el taller'
  const found = await (await ask()).json()
  assert.equal(found.source, source)
  assert.equal(found.added.length, 1)
  assert.equal((await ask(['https://example.org/image.jpg'])).status, 400)
  assert.equal((await ask(Array(4).fill(photos[0]))).status, 400)
  cards = [card, ...Array.from({ length: 29 }, (_, i) => ({ ...card, spanish: `palabra ${i}` }))]
  const imported = await (await ask(photos)).json()
  assert.equal(imported.added.length, 29)
  assert.equal(imported.source, 'photos')
  assert.equal(queries.length, 3)
  assert.ok(queries.every(q => q.includes('42–43') && !q.includes('Private note')))
  const history = await (await worker.fetch(new Request('https://example.org/api/chat'), env)).json()
  assert.deepEqual(history, [found, imported])
  assert.ok(!JSON.stringify(history).includes('base64'))
})
