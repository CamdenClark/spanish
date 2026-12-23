import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start } from '../dev.mjs'
import { handleTogether } from '../src/together/server.ts'
import type { State } from '../src/together/rounds.ts'

test('Together keeps the pick secret until a match, then switches roles once', async t => {
  const mf = await start()
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  async function play(learner: State['learner'], action?: string, choice?: number, round = 0, status = 200) {
    const response = await handleTogether(new Request('https://palabra.example.org/api/together', {
      method: action ? 'POST' : 'GET', headers: { 'x-tutor': '1' },
      body: action ? JSON.stringify({ round, action, choice }) : undefined,
    }), db, learner)
    assert.equal(response.status, status)
    if (response.ok) return await response.json() as State
  }
  assert.equal((await play('camden', 'guess', 0))?.ready, false)
  await play('aaron', 'pick', 4, 0, 400)
  assert.equal((await play('aaron', 'pick', 0))?.target, 0)
  assert.equal((await play('aaron', 'pick', 2))?.target, 0)
  await play('aaron', 'guess', 0, 0, 403)
  assert.equal((await play('camden', 'next'))?.round, 0)
  assert.deepEqual(await play('camden', 'guess', 3),
    { learner: 'camden', ready: true, round: 0, solved: false, target: null })
  assert.equal((await play('camden', 'guess', 0))?.target, 0)
  assert.equal((await play('aaron'))?.solved, true)
  const both = await Promise.all([play('aaron', 'next'), play('camden', 'next')])
  for (const state of both) assert.equal(state?.round, 1)
  assert.equal((await play('aaron', 'pick', 2))?.ready, false)
  assert.equal((await play('camden', 'pick', 3, 1))?.target, 3)
  assert.equal((await play('aaron', 'guess', 3, 1))?.solved, true)
})
