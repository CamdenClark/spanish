import type { Card } from '../review.ts'

type Cue = Pick<Card, 'id' | 'edited_cue'>

// Mobile browsers require resume() inside the tap, before the deck request.
let context: AudioContext | undefined
export function unlock() {
  if (!window.AudioContext) return
  context ??= new AudioContext()
  void context.resume().catch(() => {})
}

export function playback(signal: AbortSignal) {
  const buffers = new Map<string, Promise<AudioBuffer | null>>()
  let active: AudioBufferSourceNode | undefined
  let generation = 0

  function stop() {
    generation++
    active?.stop()
    active = undefined
  }
  signal.addEventListener('abort', stop, { once: true })

  function load(url: string) {
    const cached = buffers.get(url)
    if (cached) return cached
    const task = fetch(url, {
      headers: { 'x-tutor': '1' }, signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    }).then(async response => {
      if (!response.ok) throw new Error('Audio unavailable')
      const bytes = await response.arrayBuffer()
      return (context ?? new OfflineAudioContext(1, 1, 24000)).decodeAudioData(bytes)
    }).catch(() => {
      buffers.delete(url)
      return null
    })
    buffers.set(url, task)
    return task
  }

  function word({ id, edited_cue }: Cue, lang: 'en' | 'es') {
    // Bypass old immutable chapter responses cached before cards were editable.
    return id.includes('-') || edited_cue ? `/api/speech/${id}/${lang}?v=2` : `/audio/${id}-${lang}.mp3`
  }

  function prepare(card: Cue, upcoming: Cue[]) {
    void load(word(card, 'en'))
    void load(word(card, 'es'))
    for (const next of upcoming) void load(word(next, 'en'))
    if (upcoming[0]) void load(word(upcoming[0], 'es'))
  }

  async function play(url: string, feedback = false) {
    stop()
    const turn = generation
    const pending = load(url)
    // Never hold the round for a missing clip. Keep its text readable instead.
    const buffer = feedback ? await Promise.race([pending, new Promise<null>(resolve => setTimeout(() => resolve(null), 900))]) : await pending
    if (turn !== generation || signal.aborted || document.hidden) return
    if (context?.state === 'suspended') await Promise.race([context.resume(), new Promise(r => setTimeout(r, 250))])
    if (turn !== generation) return
    if (!buffer || context?.state !== 'running') {
      if (feedback) await new Promise(r => setTimeout(r, 1400))
      return
    }
    const source = active = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    await new Promise<void>(resolve => {
      const timeout = window.setTimeout(resolve, buffer.duration * 1000 + 400)
      source.onended = () => { clearTimeout(timeout); resolve() }
      source.start()
    })
    if (turn === generation) active = undefined
  }

  return {
    stop, prepare,
    prompt(card: Cue) { return play(word(card, 'en')) },
    answer(card: Cue) { return play(word(card, 'es'), true) },
  }
}
