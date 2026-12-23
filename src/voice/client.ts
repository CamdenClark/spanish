import { encodeAnswer } from "./audio";
import { playback, unlock } from "./playback";
import type { Card } from "../review.ts";

type Options = {
  cards: readonly Card[];
  ai: boolean;
  onResult: (id: string, rating: "again" | "good" | null, feedback: Promise<void>) => Promise<void>;
};

export function mountVoice(root: HTMLElement, { cards, ai, onResult }: Options) {
  const session = new AbortController();
  const { signal } = session;
  const audio = playback(signal);
  let position = 0;
  const available = ai && typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof MediaRecorder !== "undefined" && typeof OfflineAudioContext !== "undefined";
  let recorder: MediaRecorder | undefined;
  let timer: number | undefined;

  const panel = document.createElement("section");
  panel.className = "card";
  const cue = document.createElement("h2");
  cue.className = "word";
  const status = document.createElement("p");
  status.className = "sentence";
  status.setAttribute("role", "status");
  status.setAttribute("aria-atomic", "true");
  const controls = document.createElement("div");
  controls.className = "actions voice";
  const note = document.createElement("p");
  note.className = "note";
  panel.append(cue, status);
  root.replaceChildren(panel, controls, note);

  function show(message: string, hint = "") {
    status.textContent = message;
    note.textContent = hint;
    controls.replaceChildren();
  }

  function button(label: string, action: () => void, primary = false) {
    const item = document.createElement("button");
    item.type = "button";
    item.textContent = label;
    if (primary) item.className = "primary";
    item.onclick = action;
    controls.append(item);
  }

  async function post(body: object) {
    const response = await fetch("/api/voice", {
      method: "POST", headers: { "Content-Type": "application/json", "x-tutor": "1" },
      body: JSON.stringify(body), signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    });
    if (!response.ok) throw new Error("Voice unavailable");
    return response;
  }

  function prompt(message?: string) {
    const card = cards[position];
    cue.classList.toggle('long', card.english.length > 14);
    cue.textContent = card.english;
    show(message ?? "Say it in Spanish.", available ? "Gemini checks your recording via OpenRouter (up to 8 seconds)." :
      "Listening only. Answers won’t be graded.");
    if (available) button("Record answer", record, true);
    button("Show answer", () => { unlock(); void reveal(); }, !available);
    button("Listen", () => { unlock(); void audio.prompt(card); });
    if (!message) void audio.prompt(card);
    audio.prepare(card, cards.slice(position + 1, position + 3));
  }

  async function reveal(verdict?: "correct" | "incorrect") {
    const card = cards[position]!;
    show("", verdict ? "" : "Not graded.");
    if (verdict) {
      const badge = document.createElement("strong");
      badge.className = `voice-result ${verdict}`;
      badge.textContent = verdict === "correct" ? "✓ Correct" : "✕ Not quite";
      status.append(badge);
    }
    const answer = document.createElement("span");
    answer.lang = "es";
    answer.textContent = card.spanish;
    status.append(answer);
    const correct = verdict === "correct";
    const feedback = correct ? new Promise<void>(resolve => setTimeout(resolve, 750)) : audio.answer(card);
    try {
      await onResult(card.id, !verdict ? null : correct ? "good" : "again", feedback);
    } catch {
      if (!signal.aborted) {
        audio.stop();
        prompt("Couldn’t save your answer. Please try again.");
      }
      return;
    }
    if (signal.aborted) return;
    position++;
    prompt();
  }

  function release() {
    window.clearTimeout(timer);
    recorder?.stream.getTracks().forEach(track => track.stop());
    recorder = undefined;
  }

  async function check(recording: Blob) {
    const { english, spanish } = cards[position]!;
    show("Checking…");
    try {
      const audio = await encodeAnswer(recording);
      if (signal.aborted) return;
      const response = await post({ english, spanish, audio });
      const { verdict } = await response.json() as { verdict: string };
      if (signal.aborted) return;
      if (verdict === "correct" || verdict === "incorrect") await reveal(verdict);
      else prompt("Couldn’t hear that. Try again.");
    } catch {
      if (!signal.aborted) prompt("Couldn’t check that. Try again or show the answer.");
    }
  }

  async function record() {
    audio.stop();
    unlock();
    show("Waiting for microphone access…");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (signal.aborted || document.hidden) {
        stream.getTracks().forEach(track => track.stop());
        if (!signal.aborted) prompt();
        return;
      }
      const active = recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      active.ondataavailable = event => chunks.push(event.data);
      active.onstop = () => {
        if (active !== recorder) return;
        release();
        void check(new Blob(chunks, { type: active.mimeType }));
      };
      active.onerror = () => {
        if (active !== recorder) return;
        release();
        prompt("Recording failed. Try again or show the answer.");
      };
      active.start();
      show("Listening…");
      const finish = () => {
        unlock();
        if (active.state === "recording") active.stop();
        show("Checking…");
      };
      timer = window.setTimeout(finish, 8000);
      button("Stop and check", finish, true);
      button("Cancel", () => { release(); prompt(); });
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      recorder = undefined;
      if (!signal.aborted) prompt("Allow microphone access to record, or show the answer.");
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) audio.stop();
    if (document.hidden && recorder) {
      release();
      prompt("Recording canceled.");
    }
  }, { signal });

  prompt();
  return () => {
    session.abort();
    release();
    panel.remove();
    controls.remove();
    note.remove();
  };
}
