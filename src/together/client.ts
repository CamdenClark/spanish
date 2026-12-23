import { scenario, type State } from './rounds.ts'

const names = { camden: 'Camden', aaron: 'Aaron' }

export function mountTogether(main: HTMLElement, api: (path: string, data?: object) => Promise<State>) {
  const root = document.createElement('section')
  root.className = 'together'
  root.setAttribute('aria-live', 'polite')
  root.textContent = 'Opening Together…'
  const notice = document.createElement('p')
  notice.setAttribute('role', 'status')
  main.replaceChildren(root, notice)
  let current: State | undefined
  let timer: number
  let stopped = false
  let sequence = 0

  async function sync(step?: { round: number, action: string, choice?: number }) {
    clearTimeout(timer)
    const request = ++sequence
    if (step) root.inert = true
    try {
      const state = await api('together', step)
      if (stopped || request !== sequence) return
      notice.textContent = ''
      if (current?.round !== state.round || current.ready !== state.ready || current.solved !== state.solved || current.learner !== state.learner) {
        current = state
        render(state)
      } else if (step?.action === 'guess' && state.ready && !state.solved) {
        root.querySelector('.sentence')!.textContent = 'Not quite. Ask another question!'
      }
    } catch {
      if (stopped || request !== sequence) return
      notice.textContent = 'Reconnecting… If nothing changes, tap again.'
    }
    root.inert = false
    if (!document.hidden) timer = window.setTimeout(sync, 1500)
  }

  function render({ learner, round, ready, solved, target }: State) {
    const { title, goal, choices, picker } = scenario(round)
    const picking = picker === learner
    const partner = names[learner === 'camden' ? 'aaron' : 'camden']
    const heading = solved ? '¡Eso es!' : picking ? `What do you want ${goal}?` : `What does ${partner} want ${goal}?`
    const prompt = picking
      ? ready ? `Answer ${partner} in Spanish.` : `Pick one. Keep it secret from ${partner}.`
      : ready ? `Ask ${partner} in Spanish, then tap your guess.` : `${partner} is choosing…`
    const picture = (i: number) => `<span aria-hidden="true">${choices[i][0]}</span><strong lang="es-MX">${choices[i][1]}</strong>`
    root.innerHTML = `<div class="row count"><strong>${names[learner]} (you)</strong>${title}</div>
      <div class="card">
        <h1 class="word long">${heading}</h1>
        ${solved ? '' : `<p class="sentence">${prompt}</p>`}
        ${target !== null ? `<div class="answer">${picture(target)}</div>` :
          `<div class="choices">${choices.map((_, i) => `<button ${!picking && !ready ? 'disabled' : ''}>${picture(i)}</button>`).join('')}</div>`}
        ${solved ? '<button class="primary">Switch roles →</button>' : ready ? `<details><summary>Need a hint?</summary>
          ${picking ? 'Sí / No · Yes / No' : '¿Quieres…? · Do you want…?'}</details>` : ''}
      </div>`
    root.querySelectorAll<HTMLButtonElement>('.choices button').forEach((button, choice) => {
      button.onclick = () => sync({ round, action: picking ? 'pick' : 'guess', choice })
    })
    const next = root.querySelector<HTMLButtonElement>('.primary')
    if (next) next.onclick = () => sync({ round, action: 'next' })
  }

  function onVisibility() {
    clearTimeout(timer)
    if (!document.hidden) void sync()
  }
  document.addEventListener('visibilitychange', onVisibility)
  onVisibility()
  return () => {
    stopped = true
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
