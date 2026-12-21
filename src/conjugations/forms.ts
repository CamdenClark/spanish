import type { Card } from '../review.ts'

const subjects = ['yo', 'tú', 'ella', 'nosotros', 'vosotros', 'ellos']
const verbs = [
  ['hablar', 'to speak', 'hablo hablas habla hablamos habláis hablan'],
  ['ser', 'to be', 'soy eres es somos sois son'],
  ['comer', 'to eat', 'como comes come comemos coméis comen'],
  ['tener', 'to have', 'tengo tienes tiene tenemos tenéis tienen'],
  ['vivir', 'to live', 'vivo vives vive vivimos vivís viven'],
  ['ir', 'to go', 'voy vas va vamos vais van'],
  ['estar', 'to be', 'estoy estás está estamos estáis están'],
  ['hacer', 'to do or make', 'hago haces hace hacemos hacéis hacen'],
]

// Mix subjects and verbs so the previous answer doesn't give away the next one.
export const forms = subjects.flatMap((_, round) => verbs.map(([verb, meaning, present], index) => {
  const person = (round + index) % subjects.length
  const subject = subjects[person]
  return { id: `present:${verb}:${subject}`, verb, meaning, subject, answer: present.split(' ')[person] }
}))

export type Review = Pick<Card, 'id' | 'interval' | 'due' | 'reviews' | 'misses' | 'rating'>
export type Form = typeof forms[number] & Review

export function dueForms(forms: Form[], now: number) {
  return forms.filter(form => form.due <= now).sort((a, b) => Number(!a.reviews) - Number(!b.reviews) || a.due - b.due)
}
