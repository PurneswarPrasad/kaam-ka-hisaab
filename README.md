# Kaam Ka Hisaab · काम का हिसाब

**Speak your workdays, find your missing wages.**

Kaam Ka Hisaab is a voice-first mobile app for rural workers under India's **VB-G RAM G** rural jobs scheme (it replaced MGNREGA on 1 July 2026 and guarantees 125 days of work a year). A worker taps one big mic button and says, in Hindi or Hinglish, what happened:

> *"October mein 12 din kaam kiya, pond pe aur road pe, paisa sirf 8 din ka aaya, 20 tarikh ko."*

The app turns that into a ledger (worked / paid / pending), reads every number back in Hindi, fixes misheard numbers by voice, flags payments that came later than the 15-day limit (with an approximate delay-compensation estimate), and produces a short note to show or play at the panchayat or a helpdesk.

Built for the Wispr hackathon (Round 2, Livelihoods and small business).

> All workers in the demo are fictional. Amounts are always approximate. The app never says money is officially owed, never files anything and is not connected to any government system. The hisaab stays on the device and there is no login. With a Sarvam key, voice clips go to Sarvam AI only to be turned into text.

---

## Run it with one command (judges)

Needs Docker (Docker Desktop on Mac/Windows, or Docker Engine + Compose on Linux). Works on Intel and Apple Silicon.

```bash
git clone <this-repo-url> kaam-ka-hisaab
cd kaam-ka-hisaab
cp .env.example .env     # optional: add SARVAM_API_KEY=... to turn on Sarvam voice; skip this for the no-key run
docker compose up --build
```

Then open **http://localhost:8080** (Chrome or Edge, phone-sized window works best).

- **No keys needed.** With no `.env` file the main screen and the whole flow work: browser speech recognition (`hi-IN`) for the mic, the device voice for replies, and the built-in rule-based Hindi parser.
- **With a Sarvam key** in `.env` (`SARVAM_API_KEY=…`, see `.env.example`), Docker Compose picks it up automatically and the app switches to Sarvam speech-to-text, the Bulbul Hindi voice and Sarvam-105B as a backup for hard sentences. The key stays on the server and is never sent to the app.
- Port 8080 busy (for example `npm run api` is running)? Stop that first. Stop the app with `Ctrl+C` or `docker compose down`.
- No mic? Pick a **demo worker** and tap **"▶ Say this line"** to step through the conversation, or type in the text box.

## Run it on a Mac without Docker

Needs Node 22+ (tested with Node 24).

```bash
npm install
npm run serve:web        # builds the web app and serves app + /api on http://localhost:8080 (reads .env)
```

## Run it on a phone (Expo Go)

Install **Expo Go** on an Android phone or iPhone, on the same Wi-Fi as the Mac. Use two terminals:

```bash
npm run api              # terminal 1: the server on port 8080 (reads SARVAM_API_KEY from .env)
npx expo start           # terminal 2: scan the QR code with Expo Go (Android) or the Camera app (iPhone)
```

The phone app finds the server by itself: it uses the address of the Mac running `npx expo start`, port 8080 (e.g. `http://192.168.1.20:8080`). If that doesn't work (different network, `--tunnel` mode, firewall), set it explicitly in `.env` and restart Expo:

```bash
EXPO_PUBLIC_API_URL=http://<your-mac-lan-ip>:8080     # find the IP with: ipconfig getifaddr en0
```

On the phone the big mic records with `expo-audio`, stops by itself when you pause, and sends the clip to the server for Sarvam speech-to-text. Replies play in the Sarvam Bulbul voice. Without the server or key, replies use the phone's own Hindi voice and you can type or use the keyboard mic. If macOS asks whether Node may accept incoming connections, click **Allow**.

## Sarvam AI integration

One `SARVAM_API_KEY`, read only by `server/index.mjs`, turns on three things:

| What | Sarvam model / endpoint | How the app uses it | Without the key |
|---|---|---|---|
| **Speech-to-text** | Saaras v4 (`saaras:v4`), `POST /speech-to-text`, `mode=codemix`, `language_code=hi-IN`, keyterms like *tarikh, mazdoori, talab, muster roll* | The mic on phones and in every browser. Output is Hindi in Devanagari with English words kept in English, which the parser reads directly. | Browser speech recognition (Chrome/Edge) or keyboard mic + typing |
| **Hindi voice** | Bulbul v4 Flash (`bulbul:v4-flash`, speaker `ritu_hi_conversation`), `POST /text-to-speech/stream`, MP3 64 kbps | Every reply and the "Play aloud" note. Streamed, so it starts playing in about 1.3 s; repeated lines are cached on the server. | Device text-to-speech (expo-speech / speechSynthesis) |
| **Backup understanding** | Sarvam-105B (`sarvam-105b`), `POST /v2/chat/completions`, JSON mode, reasoning off | Only when the rule-based parser clearly misses the day counts in a long answer (e.g. *"do hafte talab khodne gaya, ek hafte ka paisa aaya"*). Its answer goes through the same read-back and "Sahi hai?" confirmation; it never writes to the ledger directly. | Rule-based parser only (the app asks a follow-up question) |

App endpoints: `GET /api/health`, `POST /api/stt`, `GET /api/tts?text=…`, `POST /api/extract`. Each one answers `503 {"error":"key_not_set"}` without a key, and the app shows "key not set" instead of failing. `/api/*` is rate-limited per IP (`RATE_LIMIT_PER_MIN`, default 60) to protect credits on a public link. Models and voice can be changed with `SARVAM_STT_MODEL`, `SARVAM_STT_MODE`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER` and `SARVAM_LLM_MODEL`.

Privacy: the worker's hisaab stays on the phone. When the key is on, voice clips and reply text go to Sarvam AI only to transcribe or speak them; the app's server stores nothing except an in-memory cache of spoken reply audio.

## Optional keys (nothing breaks without them)

| Variable | What it adds |
|---|---|
| `SARVAM_API_KEY` | Sarvam speech-to-text, Bulbul Hindi voice and Sarvam-105B backup (above). |
| `OPENAI_API_KEY` | Used only if there is no Sarvam key: speech-to-text and AI extraction fallback. |
| `EXPO_PUBLIC_API_URL` | Phone only: where the server runs, if the automatic address doesn't work. This value is public, so never put a key in it. |

## How it works

```
 mic / typing / demo line
          │
          ▼
 speech-to-text ── Sarvam Saaras v4 via the server (if SARVAM_API_KEY is set)
          │       └ or browser Web Speech API (hi-IN, no key) / keyboard mic
          ▼
 rule-based parser (src/logic/parser.ts)
   Hindi number words (baarah=12, bees=20, aath=8, do=2, dus=10, chaudah=14 …),
   Devanagari or Latin script, Hindi/English month names, "din", "paisa", "tarikh",
   "X nahi Y tha" corrections, "do hafte" = 12 working days, amounts like "do sau pachas"
          │
          ▼
 conversation state machine (src/logic/conversation.ts)
   collect → (misheard-number check) → read back & confirm → daily wage → summary note
          │
          │      (Sarvam-105B restates hard sentences, only if the key is set)
          ▼
 Hindi voice reply: Sarvam Bulbul (if key) or device voice + same text on screen
```

### The conversation

1. **Start:** "Bataiye, aapne kitne din kaam kiya aur kitne din ka paisa mila?"
2. The worker speaks freely; the ledger card fills in (worked, paid in green, pending in red, late payment in orange).
3. **Read back:** "Aapne October mein 12 din kaam kiya, 8 din ka paisa mila, 4 din baaki hai. Sahi hai?" → *haan* or a correction.
4. **At most two follow-ups**, only when the answer changes the result: "20 tarikh wala paisa ek hafte ka tha ya do hafte ka?", or when the work ended if the payment came in a later month.
5. **Late-pay check:** wages are due within 15 days of the work period closing. If later: "Yeh paisa der se aaya. Aapko der ka muavza mil sakta hai." Compensation is estimated at 0.05% of the late wages per day of delay beyond day 16.
6. **Daily wage:** "Ek din ki mazdoori kitni hai?" (or *pata nahi* to skip and show days only).
7. **Summary note:** month, days worked / paid / pending, approximate pending amount, late payments, and two questions to ask at the panchayat. Buttons: **Play aloud**, **Share** (share sheet, or copy on desktop), **Start over**.

### When things go wrong

- Noise or silence → "Aawaz saaf nahi aayi, dobara boliye." After two failures, big **number buttons 0–31** appear for that one field (months for the month question).
- Paid days more than worked days, or a likely baarah/bees mix-up → "Aapne 20 kaha ya 12?"
- "Nahi, 12 nahi, 14 tha" → only that field changes, and it's read back.
- No month → "Yeh kaunse mahine ki baat hai?"
- "Shikayat file karo" / "bank balance" → explains the app only prepares the note, then repeats the question.

## Demo workers (fictional)

| Worker | What it shows |
|---|---|
| 👨🏽‍🌾 **Ramesh** (Barabanki, UP) | The simple case: 12 days worked, paid for 8, wage ₹250 → 4 days pending, about ₹1,000. |
| 👩🏽‍🌾 **Sunita** (Tonk, Rajasthan) | Background noise first ("Aawaz saaf nahi aayi"), then "baarah" misheard as "bees" (20) and fixed by voice: "Nahi, 20 nahi, 12 tha". Wage skipped. |
| 🧑🏽‍🌾 **Mohan** (Sehore, MP) | Late payment: work ended 14 Sep, paid 20 Oct (36 days later). Flagged in orange with an approximate compensation of ₹28. |

## Development

```bash
npm install
npm test            # parser + conversation unit tests (node:test)
npm run typecheck   # TypeScript
npm run export:web  # static web build in web-dist/
```

Project layout:

```
App.tsx                    main screen
src/logic/lexicon.ts       Hindi/Hinglish/Devanagari words, numbers, months
src/logic/parser.ts        rule-based understanding of an utterance
src/logic/conversation.ts  the voice flow as a pure state machine
src/logic/ledger.ts        pending days, 15-day rule, compensation
src/logic/messages.ts      everything the app says (Hinglish, Devanagari, English) and the note
src/logic/fromLlm.ts       Sarvam-105B output → sentence for the same parser
src/logic/aiAssist.ts      when to ask the AI for help
src/voice/                 recording + Sarvam STT, Bulbul / device voice, server client
src/ui/                    mic button, ledger card, number pad, note card
src/demo/workers.ts        the three fictional demo workers
server/index.mjs           serves the web build + /api (Sarvam STT, TTS, LLM); no dependencies
docker-compose.yml         one service: builds the web app, serves it + /api on :8080
Dockerfile                 multi-stage: expo export → node server
```

## License

MIT — see [LICENSE](LICENSE).
