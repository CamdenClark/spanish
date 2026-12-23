export const ratings = ['again', 'hard', 'good', 'easy'] as const
export type Rating = typeof ratings[number]
export type Card = {
  edited_cue: number,
  chapter: number | null, title: string | null, position: number | null,
  id: string, spanish: string, english: string, example: string, translation: string,
  interval: number, due: number, reviews: number, misses: number, rating: Rating | null
}

// Intervals are whole minutes. A lapse restarts learning.
export function minutes(previous: number, rating: Rating) {
  const day = 1440
  if (rating === 'again') return 1
  if (previous < day) return { hard: 10, good: day, easy: 4 * day }[rating]
  const factor = { hard: 1.2, good: 2.5, easy: 3.5 }[rating]
  return Math.min(365 * day, Math.ceil(previous / day * factor) * day)
}

export function queue(cards: Card[], now: number) {
  return cards.filter(c => c.due <= now).sort((a, b) => Number(!a.reviews) - Number(!b.reviews) || a.due - b.due)
}
