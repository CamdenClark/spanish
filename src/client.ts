import { mountChat } from './chat/client.ts'
import { mountConjugations } from './conjugations/client.ts'
import { mountTogether } from './together/client.ts'
import { mountDeck } from './deck.ts'
import { mountVoice } from './voice/client.ts'
import { unlock } from './voice/playback.ts'
import { pending, remember, sendReview, settleReviews } from './pending.ts'
import { queue, minutes, ratings, type Card, type Rating } from './review.ts'

const main = document.querySelector('main')!
const home = document.querySelector('nav')!
const path = document.querySelector<HTMLElement>('.path')!
const logout = document.querySelector<HTMLButtonElement>('#logout')!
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
    signal: path === 'review' ? AbortSignal.timeout(15000) : undefined,
  })
  if (response.status === 401 && !path.startsWith('auth/')) signIn()
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

function signIn() {
  page++
  cleanup?.()
  document.body.classList.add('locked')
  main.innerHTML = `<form><div class="forest" lang="es">¡Hola!</div><h1>Sign in to Mapache</h1>
    <label>Username<select name="username" autocomplete="username"><option>camden</option><option>aaron</option></select></label>
    <label>Password<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label>
    <button class="primary">Sign in</button><p role="alert"></p></form>`
  const form = main.querySelector('form')!
  form.onsubmit = async event => {
    event.preventDefault()
    const data = new FormData(form)
    const password = data.get('password')
    const alert = form.querySelector('[role=alert]')!
    const button = form.querySelector('button')!
    button.disabled = true
    try {
      await api('auth/sign-in/email', { email: `${data.get('username')}@palabra.invalid`, password })
      void render()
    } catch (error) {
      button.disabled = false
      alert.textContent = error instanceof Error && error.message === '429'
        ? 'Too many attempts. Wait a minute and try again.' : 'Couldn’t sign in. Check your password and try again.'
    }
  }
}

function setupAaron() {
  const section = document.createElement('section')
  section.innerHTML = `<h2>Aaron’s account</h2><p>You can generate a password for <strong>aaron</strong> only once. Copy it before leaving this page and share it privately with Aaron.</p>
    <button class="primary">Generate password</button><p role="status"></p>`
  main.append(section)
  const button = section.querySelector('button')!
  const status = section.querySelector('[role=status]')!
  button.onclick = async () => {
    button.disabled = true
    try {
      const { password } = await api('auth/generate-password', {})
      if (!section.isConnected) return
      button.textContent = 'Copy password'
      status.textContent = 'Password ready. Copy it now.'
      const done = document.createElement('button')
      done.textContent = 'Done'
      done.className = 'primary'
      done.hidden = true
      section.append(done)
      const clear = () => {
        window.removeEventListener('pagehide', clear)
        section.remove()
        cleanup = undefined
      }
      done.onclick = clear
      window.addEventListener('pagehide', clear, { once: true })
      cleanup = clear
      button.onclick = async () => {
        try {
          await navigator.clipboard.writeText(password)
          status.textContent = 'Password copied. Share it privately before tapping Done.'
        } catch {
          const input = document.createElement('input')
          input.readOnly = true
          input.autocomplete = 'off'
          input.value = password
          input.setAttribute('aria-label', 'Aaron’s password')
          status.replaceChildren('Copy the selected password manually. ', input)
          input.select()
        }
        done.hidden = false
      }
    } catch (error) {
      if (error instanceof Error && error.message === '409') {
        button.remove()
        status.textContent = 'Aaron already has a password. It can’t be generated again.'
      } else status.textContent = 'Couldn’t generate a password. Check your connection and try again.'
    }
    button.disabled = false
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
  main.innerHTML = `<h1 class="forest">Vocabulary<br>progress</h1>
    <div class="stats"><div><strong>${known}</strong>Familiar</div><div><strong>${seen.length - known}</strong>Learning</div><div><strong>${cards.length - seen.length}</strong>New</div></div>
    <a class="manage" href="#deck">Manage my cards ›</a>
    ${seen.length ? `<table><thead><tr><th>Word</th><th>Last rating</th><th>Next review</th></tr></thead><tbody>${seen.map(c =>
      `<tr><td lang="es">${escape(c.spanish)}<span lang="en">${escape(c.english)}</span></td><td>${c.rating}</td><td>${when(c.due, now)}</td></tr>`).join('')}</tbody></table>` : '<p>Rate a flashcard or record a Voice answer to start tracking words.</p>'}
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
  const mode = location.hash
  const practice = { '#cards': 'Flashcards', '#voice': 'Voice', '#chat': 'Ask Mapache', '#conjugations': 'Conjugations', '#together': 'Together' }[mode]
  home.hidden = Boolean(practice) || mode === '#progress' || mode === '#deck'
  path.hidden = !home.hidden
  path.querySelector('strong')!.textContent = practice ?? ''
  window.scrollTo(0, 0)
  for (const a of document.querySelectorAll('header a')) {
    if (a.getAttribute('href') === mode) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  if (!home.hidden && !document.body.classList.contains('locked')) return main.replaceChildren()
  main.textContent = 'Loading…'
  let state: { cards: Card[], now: number, ai: boolean, authenticated: boolean, learner: string, canGeneratePassword: boolean, assessment: string | null }
  try {
    await settleReviews()
    if (current !== page) return
    state = await api('cards')
    if (current !== page) return
    const retries = pending(state.learner)
    if (retries.length) {
      try {
        await Promise.all(retries.map(key => sendReview(key, api)))
      } catch {
        if (current === page) retrySave()
        return
      }
      if (current !== page) return
      state = await api('cards')
    }
  } catch {
    if (current === page) {
      main.innerHTML = '<p role="alert">Couldn’t load your words.</p><button class="primary">Retry</button>'
      main.querySelector('button')!.onclick = () => render()
    }
    return
  }
  if (current !== page) return
  const { now, ai, cards, learner } = state
  document.body.classList.remove('locked')
  logout.hidden = !state.authenticated
  const name = state.learner === 'camden' ? 'Camden' : 'Aaron'
  home.querySelector('h1 span')!.textContent = name
  logout.textContent = `Sign out (${name})`
  if (!home.hidden) return main.replaceChildren()
  if (mode === '#chat') return mountChat(main, api, escape, ai, unlock)
  if (mode === '#deck') {
    mountDeck(main, cards, api, escape)
    return
  }
  if (mode === '#together') {
    cleanup = mountTogether(main, api)
    return
  }
  if (mode === '#conjugations') {
    cleanup = mountConjugations(main, api)
    return
  }
  if (mode === '#progress') {
    progress(cards, now, ai, state.assessment)
    if (state.canGeneratePassword) setupAaron()
    return
  }
  if (!cards.length) {
    main.innerHTML = '<h1>Your deck is empty</h1><a href="#deck">Add your first card ›</a>'
    return
  }
  const batch = queue(cards, now)
  const started = Date.now()
  if (skipped || !batch.length) {
    const next = Math.min(...cards.map(c => c.due))
    main.innerHTML = `<h1>${batch.length ? 'Practice complete' : 'All caught up'}</h1>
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
  function retrySave() {
    main.innerHTML = '<p role="alert">Ratings are waiting to sync on this device.</p><button class="primary">Retry saving</button>'
    main.querySelector('button')!.onclick = () => render()
  }
  function advance() {
    if (page !== current) return
    index++
    // Keep Voice's array in sync as reviews become due during a long session.
    batch.splice(index, batch.length - index, ...queue(eligible, now + Date.now() - started))
    if (index === batch.length) return void render(eligible.length !== cards.length)
    count()
    if (mode !== '#voice') flashcard()
  }
  async function save(id: string, rating: Rating | null, feedback?: Promise<void>) {
    const card = batch[index]
    try {
      if (rating === null) eligible = eligible.filter(c => c !== card)
      else Object.assign(card, await api('review', { id, rating, reviews: card.reviews, expectedLearner: learner }))
    } catch (error) {
      if (error instanceof Error && ['404', '409'].includes(error.message)) {
        if (page === current) void render()
        return
      }
      throw error
    }
    await feedback
    advance()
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
      const key = remember({ id: card.id, rating: ratings[i], reviews: card.reviews, expectedLearner: learner })
      if (key) {
        // Keep this card out of the queue until the server gives its exact due time.
        card.due = Infinity
        const request = sendReview(key, api)
        advance()
        try {
          const saved = await request
          if (saved) Object.assign(card, saved)
          else if (page === current) void render()
        } catch {
          if (page === current) retrySave()
        }
        return
      }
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
  if (location.hash !== '#cards') return
  const buttons = main.querySelectorAll<HTMLButtonElement>('.actions button')
  const button = buttons.length === 1 && event.code === 'Space' ? buttons[0] : buttons.length === 4 && buttons[Number(event.key) - 1]
  if (button) { event.preventDefault(); button.click() }
})
document.querySelector('nav a[href="#voice"]')!.addEventListener('click', unlock)
window.addEventListener('hashchange', () => render())
void render()
