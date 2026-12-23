import type { D1Database } from '@cloudflare/workers-types'
import type { Learner } from '../auth.ts'
import { scenario, type State } from './rounds.ts'

export async function handleTogether(request: Request, db: D1Database, learner: Learner) {
  if (request.method !== 'GET') {
    if (request.method !== 'POST' || request.headers.get('x-tutor') !== '1') return new Response(null, { status: 403 })
    const input = await request.json().catch(() => null)
    if (!Number.isSafeInteger(input?.round) || input.round < 0) return new Response(null, { status: 400 })
    const { round, action, choice } = input
    const { picker, choices } = scenario(round)
    // Each write matches the previous phase so stale taps can't change a pick or skip a round.
    if (action === 'next') {
      await db.prepare('UPDATE guessing SET round=round+1, target=NULL, solved=0 WHERE round=? AND solved=1').bind(round).run()
    } else {
      if (!Number.isInteger(choice) || !choices[choice]) return new Response(null, { status: 400 })
      if (picker === learner && action === 'pick') {
        await db.prepare('UPDATE guessing SET target=? WHERE round=? AND target IS NULL').bind(choice, round).run()
      } else if (picker !== learner && action === 'guess') {
        await db.prepare('UPDATE guessing SET solved=1 WHERE round=? AND target=?').bind(round, choice).run()
      } else return new Response(null, { status: 403 })
    }
  }
  const row = (await db.prepare('SELECT round, target, solved FROM guessing WHERE id=1')
    .first<{ round: number, target: number | null, solved: number }>())!
  const state: State = {
    learner, round: row.round, ready: row.target !== null, solved: Boolean(row.solved),
    target: row.solved || scenario(row.round).picker === learner ? row.target : null,
  }
  return Response.json(state, { headers: { 'cache-control': 'no-store' } })
}
