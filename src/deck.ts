import type { Card } from './review.ts'

export function mountDeck(main: HTMLElement, cards: Card[], api: (path: string, data?: object) => Promise<any>, escape: (s: string) => string) {
  main.innerHTML = `<section class="deck">
    <div class="row"><h1>My cards</h1><button class="primary">+ Add card</button></div>
    <input type="search" placeholder="Search Spanish or English" aria-label="Search Spanish or English">
    <div class="note" role="status"></div><div class="words"></div></section>
    <dialog><form>
      <h1></h1>
      <label>Spanish<input name="spanish" required pattern=".*\\S.*" maxlength="150" lang="es" autocapitalize="none"></label>
      <label>English<input name="english" required pattern=".*\\S.*" maxlength="150" autocapitalize="none"></label>
      <label>Spanish example <span class="note">(optional)</span><input name="example" maxlength="250" lang="es"></label>
      <label>English translation <span class="note">(optional)</span><input name="translation" maxlength="250"></label>
      <p role="alert"></p>
      <div class="actions"><button type="button">Cancel</button><button class="primary">Save card</button></div>
      <button type="button" class="remove">Remove card</button>
    </form></dialog>`
  const search = main.querySelector('input')!
  const list = main.querySelector<HTMLElement>('.words')!
  const status = main.querySelector('[role=status]')!
  const dialog = main.querySelector('dialog')!
  const form = dialog.querySelector('form')!
  const alert = form.querySelector('[role=alert]')!
  const [cancel, save, remove] = form.querySelectorAll('button')
  const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  function show(message = '') {
    const query = fold(search.value.trim())
    const matches = cards.filter(c => fold(`${c.spanish} ${c.english}`).includes(query))
    status.textContent = message + (query ? `${matches.length} of ${cards.length} cards` : `${cards.length} cards`)
    list.innerHTML = matches.map(c => `<button><span lang="es">${escape(c.spanish)}<small lang="en">${escape(c.english)}</small></span>
      ${c.chapter ? `<small>Ch. ${c.chapter}</small>` : ''} <span>Edit</span></button>`).join('') ||
      `<p>${cards.length ? 'No matching cards.' : 'Add your first card to start practicing.'}</p>`
    list.querySelectorAll('button').forEach((button, i) => button.onclick = () => edit(matches[i]))
  }
  function edit(card?: Card) {
    form.querySelector('h1')!.textContent = card ? 'Edit card' : 'Add card'
    for (const key of ['spanish', 'english', 'example', 'translation'] as const) {
      form.querySelector<HTMLInputElement>(`[name=${key}]`)!.value = card?.[key] ?? ''
    }
    alert.textContent = ''
    remove.hidden = !card
    cancel.onclick = () => dialog.close()
    remove.onclick = () => {
      if (card && confirm(`Remove “${card.spanish}” and its review history from your deck?`)) void submit(true)
    }
    form.onsubmit = event => { event.preventDefault(); void submit(false) }
    dialog.showModal()
    async function submit(deleting: boolean) {
      const data = Object.fromEntries(new FormData(form))
      save.disabled = remove.disabled = cancel.disabled = true
      dialog.oncancel = event => event.preventDefault()
      try {
        const result = deleting ? await api('cards/remove', { id: card!.id }) : await api('cards', { ...data, id: card?.id })
        try {
          cards = (await api('cards')).cards
        } catch {
          dialog.close()
          status.textContent = 'Saved. Reload to see your changes.'
          return
        }
        dialog.close()
        if (!deleting) {
          search.value = ''
          cards.sort((a, b) => Number(b.id === result.id) - Number(a.id === result.id))
        }
        show(deleting ? 'Removed. ' : 'Saved. ')
        if (!deleting && main.contains(list)) window.scrollTo(0, 0)
      } catch (error) {
        alert.textContent = error instanceof Error && error.message === '409' ? 'That Spanish word is already in your deck.'
          : error instanceof Error && error.message === '404' ? 'This card was removed. Reload your deck.' : 'Couldn’t save. Please try again.'
      } finally {
        save.disabled = remove.disabled = cancel.disabled = false
        dialog.oncancel = null
      }
    }
  }
  main.querySelector('button')!.onclick = () => edit()
  search.oninput = () => show()
  show()
}
