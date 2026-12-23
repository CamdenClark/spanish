type Turn = { message: string, added: { spanish: string, english: string }[], source: string | null }

async function pagePhoto(file: File) {
  const image = await createImageBitmap(file)
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  const url = canvas.toDataURL('image/jpeg', 0.82)
  if (url.length > 2_000_000 || url === 'data:,') throw new Error('size')
  return url
}

export async function mountChat(main: HTMLElement, api: (path: string, data?: object) => Promise<any>,
  escape: (s: string) => string, ai: boolean, unlock: () => void) {
  main.innerHTML = `<section class="chat">
    <div class="intro"><img src="/mapache.svg#face" alt="" width="48" height="42">
      <div><h1>What do you want to learn?</h1>I’ll add up to 30 new cards to your deck.</div></div>
    <div role="log"></div>
    <button class="sample" hidden>Add five words for ordering breakfast in Mexico</button>
    <form><div class="pages"><button type="button" disabled>＋ Page photos</button>
      <input type="file" accept="image/*" multiple hidden><div class="thumbs"></div></div>
      <small>Attach up to 3 photos or ask for pages from <i>¿Cómo se dice?</i> (11th ed.). Photos go to OpenRouter and aren’t saved in Mapache.</small>
      <div role="status">Loading messages…</div><div class="row">
      <textarea rows="2" maxlength="500" aria-label="Vocabulary request" placeholder="Add words from pages 42–43…" disabled></textarea>
      <button class="primary" disabled>Send</button></div></form>
    <div class="row"><a href="#deck">My cards</a><a href="#cards">Flashcards</a><a href="#voice">Voice</a></div>
  </section>`
  const chat = main.querySelector<HTMLElement>('.chat')!
  const log = chat.querySelector('[role=log]')!
  const sample = chat.querySelector<HTMLButtonElement>('.sample')!
  const form = chat.querySelector('form')!
  const input = form.querySelector('textarea')!
  const send = form.querySelector<HTMLButtonElement>('.primary')!
  const attach = form.querySelector('button')!
  const picker = form.querySelector('input')!
  const thumbs = form.querySelector('.thumbs')!
  const photos: string[] = []
  const status = form.querySelector('[role=status]')!
  chat.querySelector('a[href="#voice"]')!.addEventListener('click', unlock)
  function show({ message, added, source }: Turn) {
    log.insertAdjacentHTML('beforeend', `<p>${escape(message)}</p><article>
      <strong>${added.length ? `Added ${added.length} ${added.length === 1 ? 'card' : 'cards'} to your deck` : 'No new cards. Try another topic or word.'}</strong>
      ${source === 'photos' ? '<small>From your page photos</small>' : ''}
      ${added.map(c => `<div class="row"><b lang="es">${escape(c.spanish)}</b><span>${escape(c.english)}</span></div>`).join('')}</article>`)
    if (source?.startsWith('https://')) {
      const link = document.createElement('a')
      link.href = source
      link.target = '_blank'
      link.rel = 'noreferrer'
      link.textContent = 'View textbook source ↗'
      log.lastElementChild!.append(link)
    }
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
  let id = crypto.randomUUID()
  function busy(value: boolean) {
    input.disabled = value
    attach.disabled = value || photos.length === 3
    send.disabled = value || (!input.value.trim() && !photos.length)
    thumbs.querySelectorAll('button').forEach(button => button.disabled = value)
  }
  function changed() {
    id = crypto.randomUUID()
    status.textContent = ''
    busy(false)
  }
  function renderPhotos() {
    thumbs.replaceChildren(...photos.map((url, i) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('aria-label', `Remove page ${i + 1}`)
      const image = document.createElement('img')
      image.src = url
      image.alt = ''
      button.append(image, '×')
      button.onclick = () => { photos.splice(i, 1); renderPhotos() }
      return button
    }))
    changed()
  }
  busy(false)
  input.oninput = changed
  attach.onclick = () => picker.click()
  picker.onchange = async () => {
    const files = Array.from(picker.files!)
    picker.value = ''
    if (photos.length + files.length > 3) {
      status.textContent = 'Choose up to 3 pages at a time.'
      return
    }
    busy(true)
    status.textContent = 'Preparing photos…'
    try {
      const ready = []
      for (const file of files) ready.push(await pagePhoto(file))
      photos.push(...ready)
      renderPhotos()
    } catch {
      status.textContent = 'Couldn’t read that photo. Try a smaller JPEG or PNG.'
      busy(false)
    }
  }
  sample.onclick = () => {
    input.value = sample.textContent!
    input.dispatchEvent(new Event('input'))
    input.focus()
  }
  form.onsubmit = async event => {
    event.preventDefault()
    if (send.disabled) return
    busy(true)
    sample.hidden = true
    status.textContent = photos.length ? 'Reading your pages…' : 'Finding new words…'
    try {
      show(await api('chat', { id, message: input.value.trim() || 'Add vocabulary from these pages.', photos }))
      input.value = ''
      photos.length = 0
      renderPhotos()
      chat.lastElementChild!.scrollIntoView({ block: 'nearest' })
    } catch (error) {
      status.textContent = error instanceof Error && error.message === '422'
        ? photos.length ? 'No new words found. Check the photo is clear and the words aren’t already in your deck.'
          : 'I couldn’t verify those pages. Attach a photo of the vocabulary list. No cards added.'
        : 'Couldn’t confirm your cards. Tap Send to retry.'
    } finally {
      busy(false)
    }
  }
}
