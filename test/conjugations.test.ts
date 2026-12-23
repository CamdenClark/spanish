import assert from 'node:assert/strict'
import { test } from 'node:test'
import { start } from '../dev.mjs'
import { dueForms, type Form } from '../src/conjugations/forms.ts'
import { handleConjugations } from '../src/conjugations/server.ts'

test('present forms have separate schedules and due reviews precede new forms', async t => {
  const mf = await start()
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  const url = 'https://example.org/api/conjugations'
  const load = async (): Promise<Form[]> => (await (await handleConjugations(new Request(url), db, 'camden')).json()).forms
  const rate = (id: string, rating: string, reviews = 0, header = '1') => handleConjugations(new Request(url + '/review', {
    method: 'POST', headers: { 'x-tutor': header }, body: JSON.stringify({ id, rating, reviews }),
  }), db, 'camden')
  const forms = await load()
  assert.equal(new Set(forms.map(f => f.id)).size, 40)
  assert.ok(forms.every(f => f.subject !== 'vosotros'))
  assert.equal(forms.find(f => f.id === 'present:tener:ellos')?.answer, 'tienen')
  assert.ok(forms.every(f => f.answer && !f.reviews))
  assert.equal(forms.find(f => f.id === 'present:hablar:yo')?.answer, 'hablo')
  assert.equal(forms.find(f => f.id === 'present:estar:tú')?.answer, 'estás')
  const id = 'present:ser:tú'
  assert.equal(forms.find(f => f.id === id)?.answer, 'eres')
  const vocabulary = () => db.prepare('SELECT * FROM cards ORDER BY id').all().then(result => result.results)
  const before = await vocabulary()
  assert.equal((await rate('bread', 'good')).status, 404)
  assert.equal((await rate(id, 'unknown')).status, 400)
  assert.equal((await rate(id, 'easy', 0, '')).status, 403)
  const responses = await Promise.all([rate(id, 'again'), rate(id, 'again')])
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409])
  assert.equal((await rate(id, 'good', 1)).status, 409)
  const saved = await load()
  const form = saved.find(f => f.id === id)!
  assert.deepEqual([form.reviews, form.misses, form.interval], [1, 1, 1])
  assert.deepEqual(dueForms(saved, form.due - 1), forms.filter(f => f.id !== id))
  assert.equal(dueForms(saved, form.due)[0].id, id)
  await db.prepare('UPDATE conjugation_reviews SET due=0 WHERE id=?').bind(id).run()
  assert.equal((await rate(id, 'good', 1)).status, 200)
  const updated = (await load()).find(f => f.id === id)!
  assert.deepEqual([updated.reviews, updated.misses, updated.interval], [2, 1, 1440])
  assert.deepEqual(await vocabulary(), before)
})
