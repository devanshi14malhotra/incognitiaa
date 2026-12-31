# Incognitiaa: use AI, keep secrets

Shadow AI track, Hack the New Year 2027.

People paste confidential data into AI tools their company never approved. Blocking the tools causes
workarounds, and monitoring people invades their privacy. Incognitiaa catches the secret at the moment of
pasting, offers a safer version, and tells the security team what kind of risk happened without collecting the text.

## What it does

| Part | What you get |
|---|---|
| Chrome extension | Checks pastes and drops on ChatGPT, Claude, Gemini and the practice page. Offers a version with placeholders such as `[CLIENT_1]`. The popup lists everything that left the device. |
| Dashboard | Alerts within 5 seconds, next steps, charts, unmet needs and a weekly brief. No pasted text and no names. |
| Documents | Mark secrets in a document. Readers see `*****`, and people with the reveal key can hold a value to read it for 5 seconds. |
| Desktop viewer | The same viewer in Electron, with screen capture protection. |

## Run it

You need Python 3.11 or later and Chrome 120 or later.

**1. Backend** (Windows)

    cd backend
    python -m venv .venv
    .venv\Scripts\activate
    pip install -r requirements.txt
    copy .env.example .env
    uvicorn main:app --port 8000

On Mac or Linux use `source .venv/bin/activate` and `cp .env.example .env`. If you already have a `.env`, skip the copy.

**2. Extension:** open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick the
`extension` folder. Reload any AI tabs that were already open.

**3. Try it:** open http://localhost:8000/practice, copy an example and paste it into the message box.

| Page | Address | Key |
|---|---|---|
| Dashboard | http://localhost:8000/dashboard | admin key: `admin-demo` |
| Practice | http://localhost:8000/practice | none |
| Viewer | http://localhost:8000/viewer | reveal key, only to see hidden values: `reveal-demo` |

**4. Desktop viewer (optional):** needs Node.js. `npm install` downloads Electron.

    cd viewer
    npm install
    npm start

## How it works

1. The extension holds the paste and checks it on the device with the rules in `extension/detector.js`.
2. Harmless text goes straight in, and nothing is sent.
3. Otherwise it shows the risk, a safer version and what is known about the AI tool. High-risk originals cannot be pasted.
4. The backend receives one alert per paste: the most serious type, the tool, severity, choice, optional reason and team. The API refuses anything else.

Only the backend talks to outside services:

| Service | Job | Receives |
|---|---|---|
| Tavily | Find official privacy policies and key-cancelling steps | Tool name or kind of key |
| Nebius | Judge the policy | Policy passages |
| Nebius | Second check for missed secrets | Masked text, only after the user agrees |
| Nebius | Suggest secrets in a document | The made-up document |
| Nebius | Weekly brief | Counts |

## Simulated and live modes

Both services start in `mock` mode: no calls and no cost, and every result is labelled "Simulated".

- **Tavily live:** add `TAVILY_API_KEY` to `backend/.env`, set `TAVILY_MODE=live` and restart. Each lookup is saved and
  not repeated until someone presses "Check again". `TAVILY_MAX_CALLS` is a hard limit for the whole project. The count
  is kept in `backend/incognitiaa.db`, so do not delete that file.
- **Nebius live:** add `NEBIUS_API_KEY`, set `NEBIUS_MODE=live` and restart. The code is `ask()` in `backend/ai.py`:
  the OpenAI-compatible endpoint, a JSON schema, a 30 second limit and no retries. Confirm that `NEBIUS_MODEL` supports
  JSON schema output. An answer that fails the schema is shown as "unavailable".

## Tests

    node --test tests/detector.test.js
    cd backend && python -m pytest ../tests
    node tests/e2e.js
    node tests/accuracy.js

`e2e.js` needs Node.js 22. It drives the real extension in your installed Chrome with a throwaway profile. Tests never call the real services.

**Accuracy:** 76 made-up texts, half of them harmless. Precision 89%, recall 87%. The first run scored 83% and 79%; we
then fixed general rule bugs. We wrote the texts ourselves, so expect lower numbers on real text.

## Status

| Area | State |
|---|---|
| Detection, dialog, alerts, dashboard, documents, browser viewer | Works, tested end to end |
| Tool check, second check, tag suggestions, weekly brief, key-cancelling steps | Simulated by default. Live code tested with stand-ins only, never against the real services |
| Real ChatGPT, Claude and Gemini pages | Not tested yet. Stand-in pages on those addresses pass |
| Electron viewer and screenshot blocking | Written, not run yet |

**Manual checks to do:**
- [ ] Paste a made-up secret on ChatGPT, Claude and Gemini, and use the safer version.
- [ ] Take a Windows screenshot of the desktop viewer.
- [ ] Run one live Tavily check and open its source link.
- [ ] Run each Nebius job live, once credits arrive.

## Limits

- Text that is typed, and files that are uploaded, are not checked.
- Rules miss vague secrets such as "the merger is on Friday".
- A phone camera defeats the viewer, and capture protection is not guaranteed.
- The demo keys are not real authentication.
