import { encodeAnswer } from "./audio";

type Options = {
  cards: readonly { id: string; english: string; spanish: string }[];
  onResult: (id: string, rating: "again" | "good" | null) => Promise<void>;
};

export function mountVoice(root: HTMLElement, { cards, onResult }: Options) {
  const session = new AbortController();
  const { signal } = session;
  const speech = window.speechSynthesis;
  let position = 0;
  let available = false;
  let output: AudioContext | undefined;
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
    return response;
  }

  // Unlock playback on the tap, before waiting for the microphone or network.
  function enableAudio() {
    if (!available || !window.AudioContext) return;
    output ??= new AudioContext();
    void output.resume().catch(() => {});
  }

  async function feedback(spanish: string, verdict?: string) {
    if (output) {
      try {
        const response = await post({ speak: true, spanish, verdict });
        const buffer = await output.decodeAudioData(await response.arrayBuffer());
        if (signal.aborted) return;
        if (output.state === "running") {
          const source = output.createBufferSource();
          source.buffer = buffer;
          source.connect(output.destination);
          source.start();
          await new Promise<void>(resolve => {
            const timeout = window.setTimeout(resolve, buffer.duration * 1000 + 500);
            source.onended = () => { window.clearTimeout(timeout); resolve(); };
          });
          return;
        }
      } catch {
        // Keep the grade even if the voice service fails.
      }
    }
    if (signal.aborted) return;
    speak(spanish, "es-MX");
    await new Promise(resolve => window.setTimeout(resolve, 2000));
  }

  function prompt(message = "Say it in Spanish.") {
    const card = cards[position];
    if (!card) {
      cue.textContent = "Practice complete";
      show("");
      return;
    }
    cue.textContent = card.english;
    show(message, available ? "Gemini checks your recording via OpenRouter (up to 8 seconds)." :
      "Listening only. Answers won’t be graded.");
    if (available) button("Record answer", record, true);
    button("Show answer", () => { enableAudio(); void reveal(); }, !available);
    if (speech) button("Listen", () => speak(`How do you say ${card.english} in Spanish?`, "en-US"));
  }

  async function reveal(verdict?: "correct" | "incorrect") {
    const card = cards[position]!;
    speech?.cancel();
    const label = verdict === "correct" ? "Correct!" : verdict === "incorrect" ? "Not quite." : "";
    show(`${label} ${card.spanish}`.trim(), verdict ? "" : "Not graded.");
    await feedback(card.spanish, verdict);
    if (signal.aborted) return;
    try {
      await onResult(card.id, !verdict ? null : verdict === "correct" ? "good" : "again");
    } catch {
      if (!signal.aborted) prompt("Couldn’t save your answer. Please try again.");
      return;
    }
    if (signal.aborted) return;
    position++;
    prompt();
    const next = cards[position];
    if (next) speak(`How do you say ${next.english} in Spanish?`, "en-US");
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
    speech?.cancel();
    enableAudio();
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
    void post({ check: true }).then(response => response.json()).then(result => {
      available = result.available === true;
      if (!signal.aborted && available && controls.firstChild === initialButton) prompt();
    }).catch(() => { /* Listening stays available offline. */ });
  }
  return () => {
    session.abort();
    release();
    void output?.close();
    speech?.cancel();
    panel.remove();
    controls.remove();
    note.remove();
  };
}
