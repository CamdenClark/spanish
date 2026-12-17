import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleVoice } from './server.ts';

function request(body) {
  return new Request('https://example.org/api/voice', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

function recording(sample) {
  const wav = Buffer.alloc(44 + 32000);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(32000, 40);
  for (let i = 44; i < wav.length; i += 2) wav.writeInt16LE(sample, i);
  return wav.toString('base64');
}

const answer = { english: 'Water', spanish: 'agua', audio: recording(-800) };

test('keyless practice and bad recordings never contact OpenRouter', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', () => assert.fail());
  assert.deepEqual(await (await handleVoice(request({ check: true }), '')).json(), { available: false });
  assert.equal((await handleVoice(request(answer), '')).status, 503);
  for (const audio of [recording(0), recording(-1)]) {
    const response = await handleVoice(request({ ...answer, audio }), 'key');
    assert.deepEqual(await response.json(), { verdict: 'unclear' });
  }
  for (const audio of ['', 'not audio', 'UklGR' + 'A'.repeat(400000)]) {
    assert.equal((await handleVoice(request({ ...answer, audio }), 'key')).status, 400);
  }
  assert.equal(upstream.mock.callCount(), 0);
});

test('forwards WAV and returns only valid Gemini decisions', async t => {
  let verdict;
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({
    answers: { translation: { type: 'choice', choice: verdict, confidence: 0.98 } },
  }));
  for (verdict of ['correct', 'incorrect', 'unclear']) {
    assert.deepEqual(await (await handleVoice(request(answer), 'key')).json(), { verdict });
  }
  const [url, options] = upstream.mock.calls[0].arguments;
  assert.equal(url, 'https://openrouter.ai/api/v1/decisions');
  assert.equal(options.headers.Authorization, 'Bearer key');
  const body = JSON.parse(options.body);
  assert.equal(body.model, 'google/gemini-decision-2');
  assert.equal(body.questions.translation.type, 'choice');
  assert.deepEqual(body.state[1].input_audio, { data: answer.audio, format: 'wav' });
  verdict = 'unexpected';
  assert.equal((await handleVoice(request(answer), 'key')).status, 502);
});

test('voices the correction without sending learner audio to TTS', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('wav bytes'));
  const response = await handleVoice(request({ ...answer, speak: true, verdict: 'incorrect' }), 'key');
  assert.equal(response.headers.get('content-type'), 'audio/wav');
  assert.equal(await response.text(), 'wav bytes');
  const [url, options] = upstream.mock.calls[0].arguments;
  assert.equal(url, 'https://openrouter.ai/api/v1/audio/speech');
  const body = JSON.parse(options.body);
  assert.equal(body.model, 'google/gemini-2.5-flash-tts');
  assert.equal(body.response_format, 'wav');
  assert.match(body.input, /Se dice: agua/);
  assert.ok(!options.body.includes(answer.audio));
});
