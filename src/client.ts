import { mountVoice } from './voice/client.ts'
import { unlock } from './voice/playback.ts'
import { queue, minutes, ratings, type Card, type Rating } from './review.ts'

const main = document.querySelector('main')!
const deck = document.querySelector<HTMLSelectElement>('#deck')!
const logout = document.querySelector<HTMLButtonElement>('#logout')!
deck.onchange = () => {
  localStorage.setItem('chapter', deck.value)
  if (location.hash === '#voice') unlock()
  void render()
}
logout.onclick = async () => {
  try {
    await api('auth/sign-out', {})
    location.reload()
  } catch {
    logout.textContent = 'Couldn’t sign out. Retry'
  }
}
let cleanup: (() => void) | undefined
let page = 0
let notice = ''

async function api(path: string, data?: object) {
  const response = await fetch(`/api/${path}`, data && {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-tutor': '1' }, body: JSON.stringify(data),
  })
  if (response.status === 401 && !path.startsWith('auth/')) signIn()
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

function signIn() {
  page++
  cleanup?.()
  document.body.classList.add('locked')
  main.innerHTML = `<form><h1>Sign in to Palabra</h1>
    <input type="hidden" autocomplete="username" value="camden">
    <label>Admin password<input type="password" autocomplete="current-password" required maxlength="128"></label>
    <button class="primary">Sign in</button><p role="alert"></p></form>`
  const form = main.querySelector('form')!
  form.onsubmit = async event => {
    event.preventDefault()
    const button = form.querySelector('button')!
    button.disabled = true
    try {
      await api('auth/sign-in/email', { email: 'camden@palabra.invalid', password: form.querySelector<HTMLInputElement>('input[type=password]')!.value })
      void render()
    } catch (error) {
      button.disabled = false
      form.querySelector('[role=alert]')!.textContent = error instanceof Error && error.message === '429'
        ? 'Too many attempts. Wait a minute and try again.' : 'Couldn’t sign in. Check your password and try again.'
    }
  }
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

async function render(skipped = false) {
  cleanup?.()
  cleanup = undefined
  const current = ++page
  const mode = location.hash || '#cards'
  for (const a of document.querySelectorAll('nav a, header a:not(.brand)')) {
    if (a.getAttribute('href') === mode) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  main.textContent = 'Loading cards…'
  let state: { cards: Card[], now: number, ai: boolean, authenticated: boolean, assessment: string | null }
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
  const { now, ai } = state
  document.body.classList.remove('locked')
  logout.hidden = !state.authenticated
  const chapters = new Map(state.cards.filter(c => c.chapter).map(c => [c.chapter, c.title]))
  deck.replaceChildren(new Option('All words', '0'))
  for (const [number, title] of chapters) deck.add(new Option(`${number} · ${title}`, String(number)))
  deck.value = localStorage.getItem('chapter') ?? '0'
  if (!deck.value) deck.value = '0'
  deck.hidden = !chapters.size
  const cards = deck.value === '0' ? state.cards : state.cards.filter(c => c.chapter === Number(deck.value))
    .sort((a,b) => a.position! - b.position!)
  if (mode === '#progress') {
    progress(cards, now, ai, state.assessment)
    if (deck.value !== '0') {
      main.querySelector('button')?.remove()
      main.querySelector('[role=status]')!.textContent = 'Original practice aligned with the chapter topics in ¿Cómo se dice? (11th edition).'
    }
    return
  }
  const batch = queue(cards, now)
  const started = Date.now()
  if (skipped || !batch.length) {
    const next = Math.min(...cards.map(c => c.due))
    main.innerHTML = `<h1>${batch.length ? 'End of deck' : 'All caught up'}</h1>
      <p>${batch.length ? 'Only graded answers count toward progress.' : `Next review: ${when(next, now)}`}</p>
      <button class="primary">${batch.length ? 'Practice again' : 'Check for reviews'}</button> <a href="#progress">View progress</a>`
    main.querySelector('button')!.onclick = () => {
      if (mode === '#voice') unlock()
      void render()
    }
    return
  }
  main.innerHTML = '<div class="row count"></div><div id="study"></div>'
  const root = document.getElementById('study')!
  let index = 0
  let eligible = cards
  function count() {
    main.querySelector('.count')!.innerHTML = `<strong>Card ${index + 1} of ${batch.length}</strong><div class="meter"><i style="width:${100 * (index + 1) / batch.length}%"></i></div>`
  }
  async function save(id: string, rating: Rating | null, feedback?: Promise<void>) {
    const card = batch[index]
    try {
      if (rating === null) eligible = eligible.filter(c => c !== card)
      else Object.assign(card, await api('review', { id, rating, reviews: card.reviews }))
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
    // Keep Voice's array in sync as reviews become due during a long session.
    batch.splice(index, batch.length - index, ...queue(eligible, now + Date.now() - started))
    if (index === batch.length) return void render(eligible.length !== cards.length)
    count()
    if (mode !== '#voice') flashcard()
  }
  function flashcard(revealed = false) {
    const card = batch[index]
    root.innerHTML = `<article class="card" aria-live="polite">
      <span class="tag">${card.reviews ? 'Review' : 'New word'}</span>
      <h1 class="word${card.spanish.length > 14 ? ' long' : ''}" lang="es">${escape(card.spanish)}</h1>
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
