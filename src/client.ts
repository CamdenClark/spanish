import { mountVoice } from './voice/client.ts'
import { unlock } from './voice/playback.ts'
import { queue, minutes, ratings, type Card, type Rating } from './review.ts'

const main = document.querySelector('main')!
let cleanup: (() => void) | undefined
let page = 0
let notice = ''

async function api(path: string, data?: object) {
  const response = await fetch(`/api/${path}`, data && {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-tutor': '1' }, body: JSON.stringify(data),
  })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

function escape(value: string) {
  const span = document.createElement('span')
  span.textContent = value
  return span.innerHTML
}

function when(due: number, now: number) {
  if (due <= now) return 'Due now'
  const m = Math.ceil((due - now) / 60000)
  if (m < 60) return `In ${m} min`
  return new Date(due).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function progress(cards: Card[], now: number, ai: boolean, assessment: string | null) {
  const seen = cards.filter(c => c.reviews).sort((a,b) => a.due - b.due)
  const known = seen.filter(c => c.interval >= 1440).length
  main.innerHTML = `<h1>Progress</h1>
    <p>${known} familiar · ${seen.length - known} learning · ${cards.length - seen.length} new</p>
    ${seen.length ? `<table><thead><tr><th>Word</th><th>Last rating</th><th>Next review</th></tr></thead><tbody>${seen.map(c =>
      `<tr><td lang="es">${escape(c.spanish)}<span lang="en">${escape(c.english)}</span></td><td>${c.rating}</td><td>${when(c.due, now)}</td></tr>`).join('')}</tbody></table>` : '<p>Rate your first card in either mode to start tracking words.</p>'}
    <p class="note">Familiar words have a review interval of at least one day.</p>
    <p role="status">${escape(assessment ?? '')} ${escape(notice)}</p>
    ${ai ? '<button class="primary">Analyze progress &amp; add words</button>' : '<p class="note">Connect OpenRouter to get personalized words and feedback.</p>'}`
  notice = ''
  const button = main.querySelector('button')
  if (!button) return
  button.onclick = async () => {
    button.disabled = true
    button.textContent = 'Preparing words…'
    try {
      const lesson = await api('lesson', {})
      notice = `Added ${lesson.added} new words.`
      if (button.isConnected) void render()
    } catch {
      button.disabled = false
      button.textContent = 'Couldn’t get words. Try again'
    }
  }
}

async function render(finished = false) {
  cleanup?.()
  cleanup = undefined
  const current = ++page
  const mode = location.hash || '#cards'
  for (const a of document.querySelectorAll('nav a, header a:not(.brand)')) {
    if (a.getAttribute('href') === mode) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  main.textContent = 'Loading cards…'
  let state: { cards: Card[], now: number, ai: boolean, assessment: string | null }
  try {
    state = await api('cards')
  } catch {
    if (current === page) {
      main.innerHTML = '<p role="alert">Couldn’t load your words.</p><button class="primary">Retry</button>'
      main.querySelector('button')!.onclick = () => render()
    }
    return
  }
  if (current !== page) return
  const { cards, now, ai } = state
  if (mode === '#progress') return progress(cards, now, ai, state.assessment)
  const batch = queue(cards, now)
  if (finished || !batch.length) {
    const next = Math.min(...cards.map(c => c.due))
    main.innerHTML = `<h1>${finished ? '¡Muy bien! Round complete.' : 'All caught up'}</h1>
      <p>${batch.length ? (mode === '#voice' ? 'Only graded answers count toward progress.' : 'Your ratings are saved.') : `Next review: ${when(next, now)}`}</p>
      <button class="primary">${batch.length ? 'Start next round' : 'Check for reviews'}</button> <a href="#progress">View progress</a>`
    main.querySelector('button')!.onclick = () => {
      if (mode === '#voice') unlock()
      void render()
    }
    return
  }
  main.innerHTML = '<div class="row count"></div><div id="study"></div>'
  const root = document.getElementById('study')!
  let index = 0
  function count() {
    main.querySelector('.count')!.innerHTML = `<strong>Card ${index + 1} of ${batch.length}</strong><div class="meter">${batch.map((_, i) => `<i class="${i <= index ? 'active' : ''}"></i>`).join('')}</div>`
  }
  async function save(id: string, rating: Rating | null, feedback?: Promise<void>) {
    try {
      if (rating !== null) await api('review', { id, rating, reviews: batch[index].reviews })
    } catch (error) {
      if (error instanceof Error && error.message === '409') {
        if (page === current) void render()
        return
      }
      throw error
    }
    await feedback
    if (page !== current) return
    index++
    if (index === batch.length) return void render(true)
    count()
    if (mode !== '#voice') flashcard()
  }
  function flashcard(revealed = false) {
    const card = batch[index]
    root.innerHTML = `<article class="card" aria-live="polite">
      <span class="tag">${card.reviews ? 'Review' : 'New word'}</span>
      <h1 class="word" lang="es">${escape(card.spanish)}</h1>
      ${revealed ? `<p class="meaning">${escape(card.english)}</p>` : ''}
      <p class="sentence" lang="es">${escape(card.example)}</p>
      ${revealed ? `<p class="translation">${escape(card.translation)}</p>` : ''}</article>
      <div class="actions">${revealed ? ratings.map(rating => {
        const m = minutes(card.interval, rating)
        return `<button>${rating[0].toUpperCase()+rating.slice(1)}<small>${m < 1440 ? `${m} min` : `${m/1440}d`}</small></button>`
      }).join('') : '<button class="primary">Show answer</button>'}</div>
      <p class="hint">${revealed ? 'Press <kbd>1</kbd> to <kbd>4</kbd> to rate' : 'Press <kbd>Space</kbd> to reveal'}</p>`
    const buttons = root.querySelectorAll('button')
    buttons.forEach((button, i) => button.onclick = async () => {
      if (!revealed) return flashcard(true)
      buttons.forEach(b => b.disabled = true)
      try { await save(card.id, ratings[i]) } catch {
        buttons.forEach(b => b.disabled = false)
        root.querySelector('article')!.setAttribute('aria-label', 'Not saved')
        root.querySelector('.hint')!.outerHTML = '<p class="hint" role="alert" style="display:block">Couldn’t save. Try rating again.</p>'
      }
    })
  }
  count()
  if (mode === '#voice') cleanup = mountVoice(root, { cards: batch, ai, onResult: save })
  else flashcard()
}

window.addEventListener('keydown', event => {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.target !== document.body) return
  const buttons = main.querySelectorAll<HTMLButtonElement>('.actions:not(.voice) button')
  const button = buttons.length === 1 && event.code === 'Space' ? buttons[0] : buttons.length === 4 && buttons[Number(event.key) - 1]
  if (button) { event.preventDefault(); button.click() }
})
document.querySelector('nav a[href="#voice"]')!.addEventListener('click', unlock)
window.addEventListener('hashchange', () => render())
void render()
