type Turn = { message: string, added: { spanish: string, english: string }[] }

export async function mountChat(main: HTMLElement, api: (path: string, data?: object) => Promise<any>,
  escape: (s: string) => string, ai: boolean, unlock: () => void) {
  main.innerHTML = `<section class="chat">
    <div class="intro"><img src="/mapache.svg#face" alt="" width="48" height="42">
      <div><h1>What do you want to learn?</h1>I’ll add up to 5 new cards to your deck.</div></div>
    <div role="log"></div>
    <button class="sample" hidden>Add five words for ordering breakfast in Mexico</button>
    <form><div role="status">Loading messages…</div><div class="row">
      <textarea rows="2" maxlength="500" required aria-label="Vocabulary request" placeholder="Ask for words or phrases…" disabled></textarea>
      <button class="primary" disabled>Send</button></div></form>
    <div class="row"><a href="#deck">My cards</a><a href="#cards">Flashcards</a><a href="#voice">Voice</a></div>
  </section>`
  const chat = main.querySelector<HTMLElement>('.chat')!
  const log = chat.querySelector('[role=log]')!
  const sample = chat.querySelector<HTMLButtonElement>('.sample')!
  const form = chat.querySelector('form')!
  const input = form.querySelector('textarea')!
  const send = form.querySelector('button')!
  const status = form.querySelector('[role=status]')!
  chat.querySelector('a[href="#voice"]')!.addEventListener('click', unlock)
  function show({ message, added }: Turn) {
    log.insertAdjacentHTML('beforeend', `<p>${escape(message)}</p><article>
      <strong>${added.length ? `Added ${added.length} ${added.length === 1 ? 'card' : 'cards'} to your deck` : 'No new cards. Try another topic or word.'}</strong>
      ${added.map(c => `<div class="row"><b lang="es">${escape(c.spanish)}</b><span>${escape(c.english)}</span></div>`).join('')}</article>`)
  }
  try {
    const turns: Turn[] = await api('chat')
    turns.forEach(show)
    sample.hidden = !!turns.length || !ai
    if (turns.length) chat.lastElementChild!.scrollIntoView({ block: 'nearest' })
    status.textContent = ai ? '' : 'Chat is unavailable. You can still add words in My cards.'
  } catch {
    status.textContent = 'Couldn’t load chat. Reload to try again.'
    return
  }
  if (!ai) return
  input.disabled = false
  let id = crypto.randomUUID()
  input.oninput = () => {
    id = crypto.randomUUID()
    send.disabled = !input.value.trim()
  }
  sample.onclick = () => {
    input.value = sample.textContent!
    input.dispatchEvent(new Event('input'))
    input.focus()
  }
  form.onsubmit = async event => {
    event.preventDefault()
    if (send.disabled) return
    input.disabled = send.disabled = sample.hidden = true
    status.textContent = 'Finding new words…'
    try {
      show(await api('chat', { id, message: input.value.trim() }))
      input.value = ''
      status.textContent = ''
      chat.lastElementChild!.scrollIntoView({ block: 'nearest' })
    } catch {
      status.textContent = 'Couldn’t confirm your cards. Tap Send to retry.'
      send.disabled = false
    } finally {
      input.disabled = false
    }
  }
}
