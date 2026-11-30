# Kaam Ka Hisaab · काम का हिसाब

**Speak your workdays, find your missing wages.**

Kaam Ka Hisaab is a voice-first mobile app for rural workers under India's **VB-G RAM G** rural jobs scheme (it replaced MGNREGA on 1 July 2026 and guarantees 125 days of work a year). A worker taps one big mic button and says, in Hindi or Hinglish, what happened:

> *"October mein 12 din kaam kiya, pond pe aur road pe, paisa sirf 8 din ka aaya, 20 tarikh ko."*

The app turns that into a ledger (worked / paid / pending), reads every number back in Hindi, fixes misheard numbers by voice, flags payments that came later than the 15-day limit (with an approximate delay-compensation estimate), and produces a short note to show or play at the panchayat or a helpdesk.

Built for the Wispr hackathon (Round 2, Livelihoods and small business).

> All workers in the demo are fictional. Amounts are always approximate. The app never says money is officially owed, never files anything and is not connected to any government system. Data stays on the device; there is no login.

---

## Run it with one command (judges)

```bash
docker compose up --build
```

Then open **http://localhost:8080** (best in Chrome or Edge, phone-sized window).

- **No keys needed.** The main screen and the full flow work with no `.env` file.
- Tap the mic and allow microphone access to speak Hindi (browser speech recognition, `hi-IN`). `localhost` counts as a secure origin, so the mic works there.
- No mic? Pick a **demo worker** at the bottom of the screen and tap **"▶ Say this line"** to step through the conversation, or type in the text box.

## Run it on a phone (Expo Go)

Needs Node 20+ (tested with Node 24) and the free **Expo Go** app on an Android phone or iPhone, on the same Wi-Fi as your computer.

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go (Android) or the Camera app (iPhone). Press `w` in the terminal to open the web version instead.

On the phone the app speaks Hindi through the phone's own text-to-speech. Expo Go has no built-in speech recognition, so for voice input on a phone either:

- tap the text box and use the **keyboard's mic** (Gboard / iOS dictation in Hindi) — no key needed, or
- run the helper API with a speech key (below) and set `EXPO_PUBLIC_API_URL` so the big mic button records and transcribes.

## Optional keys (nothing breaks without them)

Copy `.env.example` to `.env` and fill in what you have:

| Variable | What it adds | Without it |
|---|---|---|
| `SARVAM_API_KEY` | Server speech-to-text for Indian languages (Sarvam `saaras:v4`). Used by the phone app and by browsers with no speech recognition. | Browser speech (Chrome/Edge) or keyboard mic + typing. The API answers `503 key_not_set` and the app shows "Speech key not set". |
| `OPENAI_API_KEY` | Speech-to-text fallback (if no Sarvam key) and AI extraction for sentences the rule-based parser can't read. | The built-in rule-based Hindi/Hinglish parser does all extraction. |
| `EXPO_PUBLIC_API_URL` | Phone only: where the helper API runs, e.g. `http://192.168.1.20:8787`. | Phone uses keyboard mic + typing. |

To run the helper API without Docker: `npm run api` (listens on port 8787).

## How it works

```
 mic / typing / demo line
          │
          ▼
 speech-to-text ── browser Web Speech API (hi-IN, no key)
          │       └ or helper API → Sarvam / OpenAI (optional key)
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
          ▼
 Hindi voice reply (expo-speech / speechSynthesis) + same text on screen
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
src/logic/fromLlm.ts       optional LLM output → sentence for the same parser
src/voice/                 speech recognition, text-to-speech, helper API client
src/ui/                    mic button, ledger card, number pad, note card
src/demo/workers.ts        the three fictional demo workers
server/index.mjs           serves the web build and the optional helper API (no dependencies)
docker-compose.yml         one service: builds the web app, serves it + /api on :8080
Dockerfile                 multi-stage: expo export → node server
```

## License

MIT — see [LICENSE](LICENSE).
