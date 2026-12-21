import { minutes, ratings } from '../review.ts'
import { dueForms, type Form } from './forms.ts'

export function mountConjugations(main: HTMLElement, api: (path: string, data?: object) => Promise<any>) {
  const root = document.createElement('section')
  root.className = 'conjugations'
  root.setAttribute('aria-live', 'polite')
  main.replaceChildren(root)

  async function load() {
    root.textContent = 'Loading verb forms…'
    let state: { forms: Form[], now: number }
    try {
      state = await api('conjugations')
    } catch {
      root.innerHTML = '<p role="alert">Couldn’t load verb forms.</p><button class="primary">Retry</button>'
      root.querySelector('button')!.onclick = load
      return
    }
    const started = Date.now()
    const { forms, now } = state
    function next() {
      const batch = dueForms(forms, now + Date.now() - started)
      if (!batch.length) {
        const due = new Date(Math.min(...forms.map(form => form.due)))
        root.innerHTML = `<h2>All caught up</h2><p>Next review: ${due.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
          <button class="primary">Check for reviews</button>`
        root.querySelector('button')!.onclick = load
        return
      }
      const form = batch[0]
      const seen = forms.filter(f => f.reviews).length
      root.innerHTML = `<div class="row count"><strong>${seen} of ${forms.length} forms studied</strong>
        <div class="meter"><i style="width:${100 * seen / forms.length}%"></i></div></div>
        <article class="card">
          <span class="tag">${form.reviews ? 'Review' : 'New'} · Present tense</span>
          <h2 class="word" lang="es">${form.verb}</h2>
          <p class="sentence">${form.meaning}</p>
          <p class="meaning" lang="es">${form.subject} <span aria-label="blank">____</span></p>
        </article>
        <div class="actions"><button class="primary">Show answer</button></div>
        <p class="note">Say the missing verb form, then check your answer.</p>`
      const actions = root.querySelector('.actions')!
      const note = root.querySelector('.note')!
      root.querySelector('button')!.onclick = () => {
        root.querySelector('.meaning span')!.outerHTML = `<strong>${form.answer}</strong>`
        note.textContent = 'How easily did you remember it?'
        actions.innerHTML = ratings.map(rating => {
          const m = minutes(form.interval, rating)
          return `<button>${rating[0].toUpperCase() + rating.slice(1)}<small>${m < 1440 ? `${m} min` : `${m / 1440}d`}</small></button>`
        }).join('')
        const buttons = actions.querySelectorAll('button')
        buttons.forEach((button, index) => button.onclick = async () => {
          buttons.forEach(b => b.disabled = true)
          try {
            Object.assign(form, await api('conjugations/review', { id: form.id, reviews: form.reviews, rating: ratings[index] }))
          } catch (error) {
            if (error instanceof Error && error.message === '409') return load()
            buttons.forEach(b => b.disabled = false)
            note.setAttribute('role', 'alert')
            note.textContent = 'Couldn’t save. Try rating again.'
            return
          }
          next()
        })
      }
    }
    next()
  }
  void load()
  return () => root.remove()
}
