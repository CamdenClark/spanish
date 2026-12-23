import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start } from '../dev.mjs'
import { minutes, queue, type Card } from '../src/review.ts'
import { pending, remember, sendReview, settleReviews } from '../src/pending.ts'
import worker from '../src/worker.ts'
import { hashPassword } from 'better-auth/crypto'

const headers = { 'x-tutor': '1', 'Content-Type': 'application/json' }

test('only Camden can generate Aaron’s password once and both sessions stay isolated', async t => {
  const origin = 'https://palabra.example.org'
  const password = crypto.randomUUID()
  const ADMIN_HASH = await hashPassword(password)
  const mf = await start({}, { ORIGIN: origin, BETTER_AUTH_SECRET: crypto.randomUUID(), ADMIN_HASH })
  t.after(() => mf.dispose())
  const call = (path: string, body?: object, cookie = '') => mf.dispatchFetch(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET', headers: { ...headers, origin, cookie }, body: JSON.stringify(body),
  })
  for (const route of ['cards', 'together', 'speech/'+crypto.randomUUID()+'/en', 'conjugations', 'conjugations/review', 'lesson', 'review', 'voice']) {
    assert.equal((await call(route, ['lesson','review','voice','conjugations/review'].includes(route) ? {} : undefined)).status, 401)
  }
  const email = 'camden@palabra.invalid'
  assert.equal((await call('auth/sign-up/email', { email, password, name: 'Other' })).status, 404)
  assert.equal((await call('auth/sign-in/email', { email, password: 'wrong' })).status, 401)
  const login = await call('auth/sign-in/email', { email, password })
  assert.equal(login.status, 200)
  const session = login.headers.get('set-cookie')!
  assert.ok(session.includes('HttpOnly') && session.includes('Secure'))
  const cookie = session.split(';')[0]
  type State = { learner: string, canGeneratePassword: boolean, cards: Card[], assessment: string | null }
  const cards = async (session: string) => (await call('cards', undefined, session)).json() as Promise<State>
  assert.equal((await cards(cookie)).canGeneratePassword, true)
  for (const route of ['auth/invite', 'auth/activate']) assert.equal((await call(route, {}, cookie)).status, 404)
  const generate = (session: string) => call('auth/generate-password', {}, session)
  assert.equal((await generate('')).status, 403)
  const attempts = await Promise.all([generate(cookie), generate(cookie)])
  assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409])
  const created = attempts.find(r => r.ok)!
  assert.equal(created.headers.get('cache-control'), 'no-store')
  const { password: aaronPassword } = await created.json() as { password: string }
  assert.ok(/^[A-Za-z0-9_-]{32}$/.test(aaronPassword))
  const db = await mf.getD1Database('DB')
  const stored = await db.prepare("SELECT password FROM account WHERE userId='aaron'").first('password')
  assert.ok(stored && stored !== aaronPassword)
  assert.equal((await generate(cookie)).status, 409)
  assert.ok(await db.prepare("SELECT password FROM account WHERE userId='camden'").first('password') === ADMIN_HASH)
  const second = await call('auth/sign-in/email', { email: 'aaron@palabra.invalid', password: aaronPassword })
  assert.equal(second.status, 200)
  const aaron = second.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await generate(aaron)).status, 403)
  assert.equal((await cards(aaron)).learner, 'aaron')
  assert.equal((await cards(cookie)).learner, 'camden')
  const pick = { round: 0, action: 'pick', choice: 2, learner: 'aaron' }
  assert.equal((await call('together', pick, cookie)).status, 403)
  assert.equal((await call('together', pick, aaron)).status, 200)
  assert.deepEqual(await (await call('together', undefined, cookie)).json(),
    { round: 0, learner: 'camden', ready: true, solved: false, target: null })
  const queued = { id: 'bread', reviews: 0, rating: 'good', expectedLearner: 'camden' }
  assert.equal((await call('review', queued, aaron)).status, 403)
  for (const [route, id] of [['review', 'bread'], ['conjugations/review', 'present:ser:tú']]) {
    assert.equal((await call(route, { id, reviews: 0, rating: 'again', learner: 'camden' }, aaron)).status, 200)
    assert.equal((await call(route, { id, reviews: 0, rating: 'easy' }, cookie)).status, 200)
  }
  await db.prepare("INSERT INTO assessments VALUES ('camden','Private')").run()
  const privateId = crypto.randomUUID()
  await db.prepare("INSERT INTO cards(learner,id,spanish,english,example,translation) VALUES ('camden',?,'mi','my','mi casa','my house')").bind(privateId).run()
  await db.prepare("INSERT INTO speech VALUES ('camden',?,'es',x'01')").bind(privateId).run()
  assert.equal((await call('review', { id: privateId, reviews: 0, rating: 'easy' }, aaron)).status, 404)
  assert.equal((await call(`speech/${privateId}/es`, undefined, aaron)).status, 503)
  assert.equal((await call(`speech/${privateId}/es`, undefined, cookie)).status, 200)
  for (const session of [aaron, cookie]) {
    const state = await cards(session)
    const { forms } = await (await call('conjugations', undefined, session)).json() as { forms: Pick<Card, 'id' | 'rating'>[] }
    const rating = session === aaron ? 'again' : 'easy'
    assert.equal(state.cards.find(c => c.id === 'bread')?.rating, rating)
    assert.equal(forms.find(f => f.id === 'present:ser:tú')?.rating, rating)
    assert.equal(state.assessment, session === aaron ? null : 'Private')
    assert.equal(state.cards.length, session === aaron ? 85 : 86)
    assert.equal(state.canGeneratePassword, false)
  }
  const word = { spanish: '  la nube ', english: 'cloud', example: '', translation: '', learner: 'camden' }
  assert.equal((await call('cards', word)).status, 401)
  assert.equal((await call('cards', { ...word, spanish: '  ' }, aaron)).status, 400)
  const added = await (await call('cards', word, aaron)).json() as { id: string }
  assert.ok(added.id)
  assert.equal((await call('cards', word, aaron)).status, 409)
  assert.equal((await call('cards', { ...word, id: privateId }, aaron)).status, 404)
  assert.equal((await call('cards/remove', added, cookie)).status, 404)
  assert.equal((await cards(cookie)).cards.some(c => c.spanish === 'la nube'), false)
  assert.equal((await call('cards', word, cookie)).status, 200)
  await db.prepare("INSERT INTO speech VALUES ('aaron','hello','en',x'01'), ('camden','hello','en',x'02')").run()
  await call('review', { id: 'hello', reviews: 0, rating: 'good' }, aaron)
  const hello = async (session: string) => (await cards(session)).cards.find(c => c.id === 'hello')!
  const before = await hello(aaron)
  assert.equal((await call('cards', { ...word, id: 'hello' }, aaron)).status, 409)
  assert.equal((await call('cards', { ...before, spanish: 'buenas', english: 'hi' }, aaron)).status, 200)
  assert.deepEqual(await hello(aaron), { ...before, spanish: 'buenas', english: 'hi', edited_cue: 1 })
  assert.equal((await hello(cookie)).spanish, 'hola')
  assert.deepEqual((await db.prepare("SELECT learner FROM speech WHERE card='hello'").all()).results, [{ learner: 'camden' }])
  assert.equal((await call('cards/remove', { id: 'hello', learner: 'aaron' }, cookie)).status, 200)
  assert.equal(await hello(cookie), undefined)
  assert.equal((await hello(aaron)).spanish, 'buenas')
  assert.equal((await call('cards/remove', added, aaron)).status, 200)
  assert.equal((await cards(cookie)).cards.at(-1)?.spanish, 'la nube')
  assert.equal((await call('voice', { check:true }, cookie)).status, 200)
  assert.equal((await call('auth/sign-out', {}, cookie)).status, 200)
  assert.equal((await call('cards', undefined, cookie)).status, 401)
  assert.equal((await call('cards', undefined, aaron)).status, 200)
})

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
  assert.equal(cards.length, 85)
  assert.equal(cards.find(c => c.id === 'hello')?.chapter, 1)
  for (const chapter of [1, 2, 3]) assert.equal(cards.filter(c => c.chapter === chapter).length, 24)
  const starter = cards.filter(c => !c.id.includes('-'))
  for (const name of ['correct', 'incorrect', ...starter.flatMap(c => [`${c.id}-en`, `${c.id}-es`])]) {
    const audio = await fetch(new URL(`/audio/${name}.mp3`, url))
    assert.equal(audio.headers.get('content-type'), 'audio/mpeg', name)
    assert.ok((await audio.arrayBuffer()).byteLength > 1000, name)
  }
  const bread = cards.find(c => c.id === 'bread')!
  assert.equal(bread.misses, 1)
  assert.equal(bread.reviews, 1)
  assert.ok(bread.due >= before + 60000 && bread.due <= Date.now() + 60000)
  assert.equal(queue(cards, bread.due - 1).length, cards.length - 1)
  assert.equal(queue(cards, bread.due - 1)[0].id, 'coffee')
  assert.equal(queue(cards, bread.due).length, cards.length)
  assert.equal(queue(cards, bread.due)[0].id, 'bread')
  assert.equal(minutes(4 * 1440, 'good'), 10 * 1440)
  assert.equal(minutes(4 * 1440, 'again'), 1)
  assert.equal((await post('/api/voice', { check: true })).status, 200)
})

test('rapid ratings survive failed requests and lost acknowledgements without repeating reviews', async t => {
  const mf = await start()
  t.after(() => mf.dispose())
  const url = await mf.ready
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const items: Record<string, string> = {}
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: Object.assign(items, {
    setItem(key: string, value: string) { items[key] = value },
    getItem(key: string) { return items[key] },
    removeItem(key: string) { delete items[key] },
  }) })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const api = async (path: string, data: object) => {
    const response = await fetch(new URL(`/api/${path}`, url), { method: 'POST', headers, body: JSON.stringify(data) })
    if (!response.ok) throw new Error(String(response.status))
    return await response.json() as Card
  }
  const [coffee, bread, water] = ['coffee', 'bread', 'water'].map(id =>
    remember({ expectedLearner: 'camden', id, reviews: 0, rating: 'again' })!)
  assert.deepEqual(pending('aaron'), [])
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const slow = sendReview(coffee, async (...args) => { await gate; return api(...args) })
  await assert.rejects(sendReview(bread, async () => { throw new Error('offline') }), /offline/)
  await assert.rejects(sendReview(water, async (...args) => { await api(...args); throw new Error('lost') }), /lost/)
  assert.equal(pending('camden').length, 3)
  const draining = settleReviews()
  release()
  await draining
  assert.deepEqual(pending('camden'), [bread, water])
  assert.equal((await slow)?.id, 'coffee')
  await Promise.all(pending('camden').map(key => sendReview(key, api)))
  assert.deepEqual(pending('camden'), [])
  const db = await mf.getD1Database('DB')
  const { results } = await db.prepare('SELECT learner,id,reviews,misses FROM cards WHERE reviews>0 ORDER BY id').all()
  assert.deepEqual(results, ['bread', 'coffee', 'water'].map(id => ({ learner: 'camden', id, reviews: 1, misses: 1 })))
})

test('lesson uses reviewed words, rejects malformed output and saves assessment without duplicates', async t => {
  const mf = await start()
  t.after(() => mf.dispose())
  const DB = await mf.getD1Database('DB')
  await DB.prepare("UPDATE cards SET reviews=2, misses=1, rating='hard' WHERE learner='camden' AND id='bread'").run()
  const env = { DB, LOCAL: 'true', OPENROUTER_API_KEY: 'example' }
  const background: Promise<unknown>[] = []
  const request = (path: string) => worker.fetch(new Request('https://example.org/api/'+path, {
    method: path === 'lesson' ? 'POST' : 'GET', headers,
  }), env, { waitUntil: task => background.push(task) })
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
  assert.equal(await DB.prepare("SELECT id FROM cards WHERE learner='aaron' AND spanish='el queso'").first(), null)
  assert.equal(await DB.prepare("SELECT assessment FROM assessments WHERE learner='aaron'").first(), null)
})
