import { encodeAnswer } from "./audio";
import { ratings, type Rating } from "../review";

type Options = {
  cards: readonly { id: string; english: string; spanish: string }[];
  onResult: (id: string, rating: Rating) => Promise<void>;
};

export function mountVoice(root: HTMLElement, { cards, onResult }: Options) {
  const session = new AbortController();
  const { signal } = session;
  const speech = window.speechSynthesis;
  let position = 0;
  let available = false;
  let recorder: MediaRecorder | undefined;
  let timer: number | undefined;

  const panel = document.createElement("section");
  panel.className = "card";
  const cue = document.createElement("h2");
  cue.className = "word";
  const status = document.createElement("p");
  status.className = "sentence";
  status.setAttribute("role", "status");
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

  function speak(text: string, lang: string) {
    if (!speech) return;
    speech.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.85;
    speech.speak(utterance);
  }

  async function post(body: object) {
    const response = await fetch("/api/voice", {
      method: "POST", headers: { "Content-Type": "application/json", "x-tutor": "1" },
      body: JSON.stringify(body), signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    });
    if (!response.ok) throw new Error("Voice unavailable");
    return response.json() as Promise<{ available?: boolean; verdict?: string }>;
  }

  function prompt(message = "Say it in Spanish.") {
    const card = cards[position];
    if (!card) return;
    cue.textContent = card.english;
    show(message, available ? "Gemini checks your recording via OpenRouter (up to 8 seconds)." :
      "Check your own answer. No recording needed.");
    if (available) button("Record answer", record, true);
    button("Show answer", () => reveal(), !available);
    if (speech) button("Listen", () => speak(`How do you say ${card.english} in Spanish?`, "en-US"));
  }

  function reveal(verdict?: string) {
    const card = cards[position]!;
    const feedback = verdict === "correct" ? "Correct!" : verdict === "incorrect" ? "Not quite." : "";
    show(`${feedback} ${card.spanish}`.trim(), "Choose a rating to save and continue.");
    speak(card.spanish, "es-MX");
    for (const rating of ratings) {
      button(rating[0]!.toUpperCase() + rating.slice(1), async () => {
        show("Saving…");
        try {
          await onResult(card.id, rating);
        } catch {
          if (!signal.aborted) {
            reveal(verdict);
            note.textContent = "Couldn’t save. Choose your rating again.";
          }
          return;
        }
        if (signal.aborted) return;
        position++;
        prompt();
        const next = cards[position];
        if (next) speak(`How do you say ${next.english} in Spanish?`, "en-US");
      });
    }
    if (speech) button("Listen", () => speak(card.spanish, "es-MX"));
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
      const { verdict } = await post({ english, spanish, audio });
      if (signal.aborted) return;
      if (verdict === "correct" || verdict === "incorrect") reveal(verdict);
      else prompt("Couldn’t hear that. Try again.");
    } catch {
      if (!signal.aborted) prompt("Couldn’t check that. Try again or show the answer.");
    }
  }

  async function record() {
    speech?.cancel();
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
    if (document.hidden && recorder) {
      release();
      prompt("Recording canceled.");
    }
  }, { signal });

  prompt();
  if (cards.length && typeof navigator.mediaDevices?.getUserMedia === "function" && typeof MediaRecorder !== "undefined" &&
      typeof OfflineAudioContext !== "undefined") {
    const initialButton = controls.firstChild;
    void post({ check: true }).then(result => {
      available = result.available === true;
      if (!signal.aborted && available && controls.firstChild === initialButton) prompt();
    }).catch(() => { /* Self-rating stays available offline. */ });
  }
  return () => {
    session.abort();
    release();
    speech?.cancel();
    panel.remove();
  };
}
