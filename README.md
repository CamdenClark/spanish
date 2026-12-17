# Palabra

A single-learner Spanish tutor. Flashcards and Voice share five-word rounds. Due reviews come before new words. Again resets the interval to one minute. Good and Easy extend it. Gemini Decision 2 grades recorded answers automatically: correct saves Good, incorrect saves Again and unclear prompts a retry. Show answer in Voice skips grading.

## Run locally

Use Node 24.18+ and `npm ci`, then `npm run dev`. Restart after editing. `npm run check` checks types and `npm test` runs the Worker and voice tests with isolated data. The local Miniflare server keeps D1 in `.data/` and trusts the development environment. Keep it behind a private portal. Anyone with access shares the deck and can spend API credit.

Set `OPENROUTER_API_KEY` in the server environment before starting for Gemini grading and personalized lessons. Without it, Voice uses browser playback without grading. Recording needs HTTPS or localhost and microphone permission. Only Record answer sends audio (up to eight seconds) and the word pair to OpenRouter. Gemini Flash TTS receives the Spanish feedback text for playback. The app doesn't store audio. Progress → Analyze progress & add words sends the vocabulary and review statistics, then saves the assessment and new cards.

## Cloudflare

Following [Rat Stack](https://ratstack.sh/), Effect schemas check ratings and model replies, and an Alchemy Effect program declares the Worker, assets, D1 binding and migration. Configure the Cloudflare provider with `npx alchemy profile edit --profile default --add Cloudflare`. Set `TUTOR_PASSWORD` (strong ASCII password) and `OPENROUTER_API_KEY` securely. Run `npm run deploy -- --stage prod --dry-run` to plan and omit `--dry-run` to deploy. Preserve the private `.alchemy/` state for subsequent deployments. The API requires HTTP Basic username `camden` and the configured password over HTTPS. A new deployment starts with its own deck, separate from the local preview.
