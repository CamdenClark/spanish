import type { Learner } from '../auth.ts'

const topics = [
  { title: 'Dinner', goal: 'for dinner', choices: [['🌮','tacos'], ['🍕','pizza'], ['🍔','hamburguesa'], ['🥗','ensalada']] },
  { title: 'Drinks', goal: 'to drink', choices: [['💧','agua'], ['☕','café'], ['🍺','cerveza'], ['🥛','leche']] },
  { title: 'Dessert', goal: 'for dessert', choices: [['🍦','helado'], ['🍰','pastel'], ['🍮','flan'], ['🍪','galletas']] },
]

export function scenario(round: number) {
  return { ...topics[round % topics.length], picker: round % 2 ? 'camden' : 'aaron' }
}

export type State = {
  round: number, learner: Learner, ready: boolean, solved: boolean, target: number | null
}
