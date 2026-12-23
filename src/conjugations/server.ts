import type { D1Database } from '@cloudflare/workers-types'
import type { Learner } from '../auth.ts'
import { Option, Schema } from 'effect'
import { minutes, ratings } from '../review.ts'
import { forms, type Review } from './forms.ts'

const Rating = Schema.Struct({ id: Schema.String, reviews: Schema.Int, rating: Schema.Literals(ratings) })

export async function handleConjugations(request: Request, db: D1Database, learner: Learner) {
  const { pathname } = new URL(request.url)
  if (pathname === '/api/conjugations' && request.method === 'GET') {
    const rows = await db.prepare('SELECT * FROM conjugation_reviews WHERE learner=?').bind(learner).all<Review>()
    const saved = new Map(rows.results.map(row => [row.id, row]))
    return Response.json({
      now: Date.now(),
      forms: forms.map(form => ({ ...form, interval: 0, due: 0, reviews: 0, misses: 0, rating: null, ...saved.get(form.id) })),
    }, { headers: { 'cache-control': 'no-store' } })
  }
  if (pathname !== '/api/conjugations/review' || request.method !== 'POST' || request.headers.get('x-tutor') !== '1') {
    return new Response(null, { status: 403 })
  }
  const input = Schema.decodeUnknownOption(Rating)(await request.json().catch(() => null))
  if (Option.isNone(input)) return new Response(null, { status: 400 })
  const { id, reviews, rating } = input.value
  if (!forms.some(form => form.id === id)) return new Response(null, { status: 404 })
  const prior = await db.prepare('SELECT * FROM conjugation_reviews WHERE learner=? AND id=?').bind(learner, id).first<Review>()
  const now = Date.now()
  if ((prior?.reviews ?? 0) !== reviews || (prior && prior.due > now)) return new Response(null, { status: 409 })
  const interval = minutes(prior?.interval ?? 0, rating)
  const saved = await db.prepare(`INSERT INTO conjugation_reviews (learner, id, interval, due, reviews, misses, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(learner,id) DO UPDATE SET interval=excluded.interval, due=excluded.due,
    reviews=excluded.reviews, misses=excluded.misses, rating=excluded.rating WHERE reviews=? RETURNING *`)
    .bind(learner, id, interval, now + interval * 60000, reviews + 1, (prior?.misses ?? 0) + Number(rating === 'again'), rating, reviews)
    .first<Review>()
  return saved ? Response.json(saved) : new Response(null, { status: 409 })
}
