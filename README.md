# Incognitiaa: use AI, keep secrets

## Backend
    cd backend
    python -m venv .venv
    .venv\Scripts\activate        # mac/linux: source .venv/bin/activate
    pip install -r requirements.txt
    # backend/.env is included: paste your Tavily key there
    uvicorn main:app --port 8000

- Dashboard: http://localhost:8000/dashboard (password: admin-demo)
- Practice page: http://localhost:8000/demo

## Extension
chrome://extensions > Developer mode > Load unpacked > `extension/`.
Reload the AI tab afterwards.

## Windows viewer
    cd viewer
    npm install
    npm start

## Demo data (all fake)
    Acme's budget is ₹50 lakh
    api key sk-test1234567890abcdef

## Limits
Typed text is not checked. Rules miss vaguely worded secrets. Screen capture
protection is not a guarantee, and a phone camera gets around it.
The demo keys are not real authentication.

## Cost control and simulation
Both services start in `mock` mode: no calls, no cost. To run one real check, set
`TAVILY_MODE=live`, restart, and paste a fake secret on ChatGPT, Claude or Gemini
(the practice page never searches). Each site is searched once, then cached in
`backend/usage.db`. Don't delete that file: it also holds the call count.
Nebius stays simulated until credits arrive; the live code is in `backend/ai.py`
(set `NEBIUS_MODE=live` and `NEBIUS_API_KEY`).
