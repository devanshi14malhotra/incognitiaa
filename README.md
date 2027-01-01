<div align="center">

<img src="backend/static/icon.svg" width="80" alt="Incognitiaa logo">

# Incognitiaa

### Use AI. Keep secrets.

Catches confidential data the moment it is pasted into an AI tool, offers a safer version, and shows security teams the risk without ever showing them the text.

**Hack the New Year 2027 · Shadow AI track**

![Python](https://img.shields.io/badge/Python-3.11+-3d35b0) ![FastAPI](https://img.shields.io/badge/FastAPI-backend-3d35b0) ![Chrome](https://img.shields.io/badge/Chrome-Manifest_V3-3d35b0) ![Tavily](https://img.shields.io/badge/Tavily-search-3d35b0) ![Nebius](https://img.shields.io/badge/Nebius-Token_Factory-3d35b0)

</div>

![A paste held by Incognitiaa, with a safer version ready](assets/warning.png)

## The problem

Employees paste client budgets, API keys and customer details into AI tools their company never approved. This is **Shadow AI**, and the usual answers both fail:

- **Block the tools**, and people switch to their phones.
- **Monitor everything**, and you invade the privacy of the people you are trying to protect.

## Our solution

Incognitiaa steps in at the one moment that matters: the paste.

> **You paste:** Acme's budget is ₹50 lakh for Project Falcon.
>
> **The AI tool gets:** [CLIENT_1]'s budget is [AMOUNT_1] for [PROJECT_1].

The AI can still help. The secret never leaves the device. The security team learns that a client figure was nearly shared, but not what it was or who pasted it.

## Features

### For employees
- **Paste and drop protection** on ChatGPT, Claude and Gemini. Harmless text goes straight in.
- **File uploads too:** Word and text files are read on the device before the site gets them, and swapped for a safe copy if they hold secrets.
- **Gmail attachments:** the same check before a file joins a draft. What you write in the email is never read.
- **Nine kinds of secret:** API keys, passwords, card numbers, government IDs (PAN and Aadhaar), client names, project names, emails, phone numbers and money amounts.
- **Safer version in one click,** with numbered placeholders that stay consistent, so the AI's answer still makes sense.
- **Clear risk levels** with a plain reason. High-risk originals cannot be pasted.
- **"This isn't a secret":** report a wrong warning in two clicks. Only the kind of warning and a reason from a fixed list are sent, never the text.
- **AI tool check:** a verdict on the tool's data policy with a link to the official source.
- **Second check by AI** for secrets the rules missed. It sees only masked text, and only after you agree.
- **"What left my device":** a popup listing every request, exactly as it was sent.

### For security teams
- **Live dashboard:** new alerts appear within 5 seconds.
- **Next steps for every alert,** which can be marked done.
- **Reported mistakes:** confirm or reject each report. After three confirmed mistakes, that rule still warns but no longer blocks, and you can undo it.
- **Unmet needs:** see why people turn to AI tools, so you can offer an approved one.
- **Weekly brief:** three suggested actions, written from counts alone.
- **Leaked key help:** official steps for cancelling OpenAI, GitHub, AWS and Tavily keys.
- **Privacy by design:** no text and no names, and small teams are hidden from the team chart.

### For document owners
- **Open a Word or text file:** the app suggests the keys, passwords and names to hide, and a person approves them.
- **Safe copy:** download the document with every secret replaced by `*****`, ready to send to anyone.
- **Protected window:** goes black in screenshots, recordings and screen sharing, like a film on a streaming app.
- **Hold to reveal:** in that window only, authorised readers see one value for up to 5 seconds. Every reveal is logged.
- **Browser view:** stars only, with the reader's name watermarked across the page. Real values are never sent to it.

## Screenshots

| Security dashboard | What left my device |
|---|---|
| ![Dashboard with alerts, next steps and usage](assets/dashboard.png) | ![Popup listing every request sent](assets/popup.png) |

![Protected document with hidden values and a watermark](assets/viewer.png)

*All data shown is made up.*

## How it works

```mermaid
flowchart LR
  A[Paste or drop] --> B{Checked on<br>the device}
  B -- Harmless --> C[AI tool]
  B -- Private --> D[Warning and<br>safer version]
  D -- Masked text --> C
  D -- Type of risk only --> E[Backend]
  E --> F[(SQLite)]
  F --> G[Security dashboard]
  E -- Tool name or key type --> H[Tavily]
  E -- Policy passages, counts,<br>agreed masked text --> I[Nebius]
```

### How we use Tavily and Nebius

| Feature | Tavily | Nebius |
|---|---|---|
| AI tool check | Finds the official privacy policy | Judges the risk from that evidence only |
| Leaked key help | Finds the provider's official instructions | Turns them into short steps |
| Second check | – | Looks for missed secrets in masked text |
| Document suggestions | – | Proposes values to hide |
| Weekly brief | – | Suggests three actions from counts |

- **Grounded:** a verdict needs evidence from an official site, and a source must be a page Tavily returned. Otherwise the answer is "unknown".
- **Shown, not summarised:** the warning quotes the exact sentence Tavily found on the official page, marked **Live**. Forum posts do not count.
- **Checked:** model answers must match a strict schema, or they are not shown.
- **Frugal:** searches are cached and counted against a hard limit.

**What is live:** Tavily has been run live in the app with a real key. Nebius is simulated until credits arrive, and its results are labelled "Simulated". Its integration is written in [backend/ai.py](backend/ai.py) and tested with stand-in clients only. A fresh copy starts with both simulated, so it runs without any keys.

### How it learns from mistakes

1. An employee presses **This isn't a secret** and picks a reason. The value stays hidden for now.
2. Security sees the report on the Alerts page and marks it wrong or right.
3. After three confirmed mistakes, if at least three in four reviews agree, the rule is relaxed for everyone. It still warns and still offers the safer version, but the person can choose.

Reports alone never change anything, so nobody can report their way past a warning. Rules that match an exact format, such as `sk-…` keys, card numbers and government IDs, are never relaxed. This adjusts the detection rules. It does not train an AI model, because that would mean collecting the text.

## Privacy and security

- Pasted text and uploaded files are checked entirely on the device. The original is never stored, logged or sent to our server.
- The extension runs only on ChatGPT, Claude, Gemini, Gmail and the practice page. It looks at the moment something is pasted, dropped or attached, and does not record typing.
- In Gmail it looks only at attachments, not at your inbox or what you write.
- The alert and report APIs accept only fixed lists of values, so there is nowhere to put text or a name.
- The warning sits in a closed shadow root, out of reach of the page's own scripts.
- Only the extension's background worker uses the network, and only to reach the local backend.
- A broken tag hides the whole document instead of risking a leak.
- If the server is down, text is still checked and masked.

## Results

We tested the detector on 76 made-up texts, half of them harmless, including deliberately tricky ones.

| Precision | Recall |
|---|---|
| **89%** of warnings were right | **87%** of private texts were caught |

These are texts we wrote ourselves, and we improved some rules after a first run of 83% and 79%. The full breakdown, including every miss, is on the Settings page.

The project also has 20 detector tests, 74 backend and viewer tests and 22 end-to-end checks that drive the real extension in Chrome, using stand-in pages for the AI sites.

## Tech stack

| Part | Built with |
|---|---|
| Extension | Chrome Manifest V3, plain JavaScript, no dependencies |
| Backend | Python, FastAPI, SQLite |
| AI and search | Nebius Token Factory, Tavily |
| Dashboard | HTML, CSS and JavaScript, no build step |
| Protected window | Python and Tkinter, using Windows' own capture protection |
| Tests | pytest, Node test runner, Chrome DevTools Protocol |

## Getting started

**You need** Python 3.11+ and Chrome 120+.

**1. Start the backend**

```bash
git clone https://github.com/devanshi14malhotra/incognitiaa
cd incognitiaa/backend
python -m venv .venv
.venv\Scripts\activate          # Mac or Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env          # Mac or Linux: cp .env.example .env
python -m uvicorn main:app --port 8000
```

**2. Load the extension**

Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select the `extension` folder.

**3. Open the app**

| Page | Address | Demo key |
|---|---|---|
| Practice chat | http://localhost:8000/practice | – |
| Dashboard | http://localhost:8000/dashboard | `admin-demo` |
| Documents | http://localhost:8000/documents-page | `admin-demo` |

**4. Open the protected window (Windows)**

On the Documents page, press **Protected window** next to a document. Use the key `reveal-demo` to reveal values. Take a screenshot to see it go black.

## Try it with a real document

[samples/project-handover.docx](samples/project-handover.docx) is a Word file with nine made-up secrets.

1. **Upload it to ChatGPT, or attach it in Gmail.** The file is held. Choose **Attach a safe copy** and the site gets a version with no secrets.
2. **Paste it into ChatGPT.** Open the file, copy everything and paste it into the chat. The paste is held, and the safer version has all nine replaced.
3. **Make a copy you can share.** On the Documents page, open the file, press **Suggest secrets**, approve them and save. Then press **Safe copy**. That file is safe to upload to ChatGPT or email.
4. **Read the real values.** Press **Protected window**, enter your name and `reveal-demo`, and hold a hidden value.
5. **Try to screenshot it.** The window is black.
6. **See who looked.** Refresh the Documents page to see the reveal log.

<details>
<summary><b>Use the live services</b></summary>

Edit `backend/.env`, then restart the backend.

| Setting | Purpose |
|---|---|
| `TAVILY_MODE=live`, `TAVILY_API_KEY` | Real searches |
| `TAVILY_MAX_CALLS` | Hard limit on searches |
| `NEBIUS_MODE=live`, `NEBIUS_API_KEY`, `NEBIUS_MODEL` | Real model answers |
| `APPROVED_DOMAINS` | AI tools your company has approved |

</details>

<details>
<summary><b>Run the tests</b></summary>

From the project folder, with Node.js 22 and the backend environment active:

```bash
node --test tests/detector.test.js
python -m pytest tests
node tests/e2e.js
node tests/accuracy.js
```

</details>

## Project structure

```
extension/   Chrome extension: detection, warning, popup, options
backend/     API, AI and search, storage
  static/    Dashboard, practice chat, documents, viewer
viewer/      Protected window that goes black in screenshots
samples/     A made-up Word file to try
tests/       Unit, API, end-to-end and accuracy tests
```

## Limits

Incognitiaa lowers the risk of a leak but cannot remove it. It does not check typed text. PDFs, spreadsheets and other files it cannot read are held for you to check yourself, and images are not checked. Files added from Google Drive or another cloud service are not seen. A safe copy is plain text, so formatting is lost. Rules can miss vaguely worded secrets. The protected window needs Windows, and cannot stop a phone camera. Saved documents are not encrypted yet. The demo keys stand in for real sign-in.

## What's next

- Company sign-in and roles
- Checks for typed text, PDFs and spreadsheets
- More AI tools and more languages
- Detection rules that each company can tune

---

<div align="center">

Built by [Devanshi Malhotra](https://github.com/devanshi14malhotra) and [Charushi](https://github.com/Charushi06) for Hack the New Year 2027

</div>
