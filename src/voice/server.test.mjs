import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleVoice } from './server.ts';

function request(body) {
  return new Request('https://example.org/api/voice', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

const answer = { english: 'Water', spanish: 'agua', audio: 'UklGR' + 'A'.repeat(95) };

test('keyless practice and bad recordings never contact OpenRouter', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', () => assert.fail());
  assert.deepEqual(await (await handleVoice(request({ check: true }), '')).json(), { available: false });
  assert.equal((await handleVoice(request(answer), '')).status, 503);
  for (const audio of ['', 'not audio', 'UklGR' + 'A'.repeat(400000)]) {
    assert.equal((await handleVoice(request({ ...answer, audio }), 'key')).status, 400);
  }
  assert.equal(upstream.mock.callCount(), 0);
});

test('forwards WAV and returns only valid Gemini decisions', async t => {
  let verdict;
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({
    choices: [{ message: { content: JSON.stringify({ verdict, extra: 'private' }) } }],
  }));
  for (verdict of ['correct', 'incorrect', 'unclear']) {
    assert.deepEqual(await (await handleVoice(request(answer), 'key')).json(), { verdict });
  }
  const [url, options] = upstream.mock.calls[0].arguments;
  assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(options.headers.Authorization, 'Bearer key');
  assert.deepEqual(JSON.parse(options.body).messages[1].content[1].input_audio, { data: answer.audio, format: 'wav' });
  verdict = 'unexpected';
  assert.equal((await handleVoice(request(answer), 'key')).status, 502);
});
