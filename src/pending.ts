import type { Card, Rating } from './review.ts'

type Review = { expectedLearner: string, id: string, reviews: number, rating: Rating }
const prefix = (learner: string) => `mapache:review:${learner}:`
const saving = new Set<Promise<unknown>>()

// Separate keys keep simultaneous taps and tabs from overwriting one another.
export function remember(review: Review) {
  try {
    const key = prefix(review.expectedLearner) + crypto.randomUUID()
    localStorage.setItem(key, JSON.stringify(review))
    return key
  } catch {
    // Without durable storage, wait for confirmation before advancing.
    return null
  }
}

export function pending(learner: string) {
  let keys: string[]
  try { keys = Object.keys(localStorage) } catch { return [] }
  return keys.filter(key => key.startsWith(prefix(learner)))
}

export function settleReviews() {
  return Promise.allSettled(saving)
}

export async function sendReview(key: string, api: (path: string, data: Review) => Promise<Card>) {
  const data = localStorage.getItem(key)
  if (!data) return null
  const request = api('review', JSON.parse(data))
  saving.add(request)
  try {
    const saved = await request
    localStorage.removeItem(key)
    return saved
  } catch (error) {
    // A missing card or superseded review count can never accept this rating.
    if (!(error instanceof Error && ['404', '409'].includes(error.message))) throw error
    localStorage.removeItem(key)
    return null
  } finally {
    saving.delete(request)
  }
}
