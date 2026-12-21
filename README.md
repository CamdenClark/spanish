# Palabra

Camden is learning Mexican Spanish. Use Mexican vocabulary and examples. For plural “you,” use *ustedes*, which takes the same verb forms as *ellos*. Omit *vosotros* from practice.

Choose Flashcards, Voice or Conjugations on the home screen. Flashcards and Voice share one vocabulary schedule across all chapters and continue until no cards are ready. Conjugations tracks 40 present-tense verb forms separately. Due reviews come before new material. Again resets the interval to one minute. Good and Easy extend it. Gemini Decision 2 grades recorded answers automatically: correct saves Good, incorrect saves Again and unclear prompts a retry. Show answer in Voice skips grading.

## Run locally

Use Node 24.18+ and `npm ci`, then `npm run dev`. Restart after editing. `npm run check` checks types and `npm test` runs the Worker and voice tests with isolated data. The local Miniflare server keeps D1 in `.data/` and trusts the development environment. Keep it behind a private portal. Anyone with access shares the deck and can spend API credit.

Set `OPENROUTER_API_KEY` in the server environment before starting for Gemini grading and personalized lessons. Recording needs HTTPS or localhost and microphone permission. Only Record answer sends a recording (up to eight seconds) and the word pair to OpenRouter. The app never stores learner audio. Progress → Analyze progress & add words sends vocabulary and review statistics, then saves the assessment and new cards.

Voice plays Gemini 2.5 Flash TTS (Kore) for English cues, Spanish answers and feedback. The starter deck uses bundled MP3s in `public/audio` named `<card id>-en.mp3` and `<card id>-es.mp3`, playable without a key. For new words the Worker requests two clips per card in the background through OpenRouter and caches them in D1. The browser prepares the current and next card while you practice. Tap Listen to replay or start sound if you opened Voice directly.

## Cloudflare

Following [Rat Stack](https://ratstack.sh/), Effect schemas check ratings and model replies, and an Alchemy Effect program declares the Worker, assets, D1 binding and migrations. Configure Cloudflare with `npx alchemy profile edit --profile default --add Cloudflare`. Set `TUTOR_PASSWORD` (16–128 characters) and `OPENROUTER_API_KEY` securely. Run `npm run deploy -- --stage prod --dry-run` to plan and omit `--dry-run` to deploy. Preserve the private `.alchemy/` state. Only a Better Auth session for the seeded Camden account can access the API. Public signup is disabled. The Worker receives the salted password hash, not the password. A new deployment starts with its own deck, separate from the local preview.

The three chapter decks are original practice aligned to [¿Cómo se dice?, 11th edition](https://faculty.cengage.com/works/9781337104647). The build turns `content/chapters.json` into a D1 migration. Starter overlaps share one review record. New chapter clips are synthesized and cached on demand.
