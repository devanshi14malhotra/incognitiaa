# Incognitiaa: 3-minute demo script

**Before you start:** run the backend, load the extension, sign in to the dashboard, add sample alerts in Settings, and
set your team in the extension options. Open tabs for ChatGPT (or Practice), Overview and the viewer. Clear the popup log.
Record a backup video.

**0:00 Problem (20 s)**
"People paste client data into AI tools every day. Blocking the tools drives them to their phones. Reading everything they
type invades their privacy. Incognitiaa does neither."

**0:20 Catch it (50 s)**
1. On the practice page, copy **Client budget**, then paste it on ChatGPT. If ChatGPT is unavailable, stay on Practice.
2. "The paste was held before the site saw it. It is high risk because a client is linked to a figure."
3. Point to the tool verdict and its official source. If it says **Simulated**, say so.
4. Choose **Writing**, then **Paste a safer version**. "The AI can still help, and the client stays private."

**1:10 Prove the privacy (30 s)**
1. Open the extension popup. "This is everything that left my device, exactly as sent."
2. Show the alert: "Type, tool, severity, choice and team. No text and no name."

**1:40 What security sees (40 s)**
1. Open Overview. The alert is already there. "Sample alerts are labelled."
2. Show the next steps on an alert and press **Mark done**.
3. Show Unmet needs. "This tells you which approved tool to offer, not who to punish."
4. Press **Write the brief**. Say it is simulated unless Nebius is live.

**2:20 Protected documents (25 s)**
1. Open the sample budget in the desktop viewer with your name and the reveal key.
2. Take a screenshot, if you tested this beforehand.
3. Hold a value. "Five seconds, watermarked, and recorded."

**2:45 Honest close (15 s)**
"On our 76 made-up test texts, 89% of warnings were right and we caught 87% of private texts. We miss vague secrets, and we
do not check typing. We will not stop every leak, but we make the safe choice the easy one."

## Likely questions
- **Is Nebius live?** Say what the Settings page shows. The live code is `ask()` in `backend/ai.py`.
- **Can the page read the warning?** It sits in a closed shadow root, which normal page scripts cannot open.
- **What if the server is down?** Text is still checked and masked on the device. The verdict is unknown, and the user is told the alert was not sent.
- **Can managers identify someone?** Alerts hold no names, and teams with fewer than 3 alerts are hidden from the team chart. Each alert does show its team, so a very small team could still be guessed.
