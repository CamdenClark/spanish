import { test } from 'node:test'
import assert from 'node:assert/strict'
import { playback } from '../src/voice/playback.ts'

test('Voice reuses pending prompts only inside one practice session', t => {
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', (url: string, { signal }: RequestInit) => {
    requests.push(url)
    return new Promise((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason)))
  })
  const first = new AbortController()
  const audio = playback(first.signal)
  const coffee = { id: 'coffee', edited_cue: 0 }
  const edited = { id: 'bread', edited_cue: 1 }
  const chapter = { id: 'chapter-1-3', edited_cue: 0 }
  audio.prepare(coffee, [edited, chapter])
  assert.deepEqual(requests, [
    '/audio/coffee-en.mp3', '/audio/coffee-es.mp3',
    '/api/speech/bread/en?v=2', '/api/speech/chapter-1-3/en?v=2', '/api/speech/bread/es?v=2',
  ])
  audio.prepare(edited, [chapter])
  assert.deepEqual(requests.slice(5), ['/api/speech/chapter-1-3/es?v=2'])
  first.abort()

  const second = new AbortController()
  playback(second.signal).prepare(edited, [])
  assert.deepEqual(requests.slice(6), ['/api/speech/bread/en?v=2', '/api/speech/bread/es?v=2'])
  second.abort()
})
