# Mapache

Camden is learning Mexican Spanish. Use Mexican vocabulary and examples. For plural “you,” use *ustedes*, which takes the same verb forms as *ellos*. Omit *vosotros* from practice.

Choose Flashcards, Voice or Conjugations on the home screen. Flashcards and Voice share one vocabulary schedule across all chapters and continue until no cards are ready. Conjugations tracks 40 present-tense verb forms separately. Due reviews come before new material. Again resets the interval to one minute. Good and Easy extend it. Gemini Decision 2 grades recorded answers automatically: correct saves Good, incorrect saves Again and unclear prompts a retry. Show answer in Voice skips grading.

For Together, sign in separately on two phones. One person secretly picks a picture. Talk in Spanish, then the other person taps their guess. A match lets either person switch roles. Together never records speech or changes solo reviews.

Use **Progress → Manage my cards** to search, add, edit or remove vocabulary. Spanish and English are required. Examples are optional. Edits keep your review schedule and chapter tags. Removing a card deletes its review history and audio from your account only.

At setup Aaron gets the current vocabulary, including previously generated words, without Camden’s progress. Each account keeps its existing reviews. Setup never synchronizes later changes or restores deleted cards. Flashcards, Voice and personalized lessons use the signed-in learner’s deck.

## Run locally

Use Node 24.18+ and `npm ci`, then `npm run dev`. Restart after editing. `npm run check` checks types and `npm test` runs the Worker and voice tests with isolated data. The local Miniflare server keeps D1 in `.data/` and trusts the development environment. Keep it behind a private portal. Anyone with access shares the deck and can spend API credit.

Set `OPENROUTER_API_KEY` in the server environment before starting for Gemini grading and personalized lessons. Recording needs HTTPS or localhost and microphone permission. Only Record answer sends a recording (up to eight seconds) and the word pair to OpenRouter. The app never stores learner audio. Progress → Analyze progress & add words sends vocabulary and review statistics, then saves the assessment and new cards.

Voice shows a check or cross with the verdict and Spanish answer. Correct answers advance silently. Misses and Show answer play the Spanish pronunciation. English cues and Spanish answers use Gemini 2.5 Flash TTS (Kore). The starter deck uses bundled MP3s in `public/audio` named `<card id>-en.mp3` and `<card id>-es.mp3`, playable without a key. The Worker caches generated clips per learner in D1. Each Voice session prepares both sides of the current and next card, plus the English prompt one card further ahead. Tap Listen to replay or start sound if you opened Voice directly.

For a two-account preview, set `ORIGIN` to the exact HTTPS portal origin without a trailing slash and supply `TUTOR_PASSWORD` securely before `npm run dev`. This uses a separate database in `.data/private`. Restarting signs both learners out but retains their accounts and progress. Without `ORIGIN`, local development skips authentication and uses Camden’s local deck.

## Cloudflare

Following [Rat Stack](https://ratstack.sh/), Effect schemas check ratings and model replies, and an Alchemy Effect program declares the Worker, assets, D1 binding and migrations. Configure Cloudflare with `npx alchemy profile edit --profile default --add Cloudflare`. Set `TUTOR_PASSWORD` (16–128 characters) and `OPENROUTER_API_KEY` securely. Run `npm run deploy -- --stage prod --dry-run` to plan and omit `--dry-run` to deploy. Preserve the private `.alchemy/` state. The Worker receives Camden’s salted password hash. A new deployment starts with its own deck, separate from the local preview.

Better Auth accepts only `camden` and `aaron`. Public signup stays closed. Camden is the sole admin. As `camden`, go to Progress → Aaron’s account → Generate password. Copy it before leaving the page and share it privately with Aaron. The app stores only the salted hash and cannot show or generate the password again. Each learner has separate reviews, personalized lessons and assessments.

The three chapter decks are original practice aligned to [¿Cómo se dice?, 11th edition](https://faculty.cengage.com/works/9781337104647). The build turns `content/chapters.json` into a D1 migration. Starter overlaps share one review record. New chapter clips are synthesized and cached on demand.
