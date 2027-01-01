# Mamdani Signal

**Voice-First NYC Civic Field Agent** — a solo entry for the **"Build the future with the Gemini API"** New Year Virtual Hackathon (Focus Area: *Communities and Daily Life*).

Mamdani Signal is a mobile-first, hands-free multimodal field agent built for New York City residents — wheelchair users, cyclists, pedestrians, and parents with strollers — to navigate around and escalate street-level accessibility and infrastructure hazards in real time.

Instead of a passive map dashboard or a multi-page 311 web form, residents speak naturally (with optional live camera frames and GPS) while standing at a hazard. The **Gemini Live API** voice coordinator converses with them in real time with barge-in interruption support and immediate **911 life-safety triage**, while **Google ADK** tools execute in parallel to:

1. **Geocode & Route Accessible Detours** (`maps_geo.py`): Pinpoints the intersection and generates a wheelchair/stroller-aware pedestrian detour via Google Maps Geocoding & Routes APIs (with graceful fallback when running locally without a Maps key).
2. **Audit Live NYC 311 History** (`nyc_311.py`): Queries NYC Open Data (`erm2-nwe9`) within 150m over the past 90 days to flag chronic, *"closed-but-unfixed"* infrastructure failures and resolve the exact Borough, Community Board, and City Council District.
3. **Compile Civic Intake & Escalation Briefs** (`escalation.py`): Generates a Pydantic-validated NYC 311 Intake Packet and a formal escalation brief addressed to the local Community Board, City Council Member / District Office, and the NYC Mayor's Office.

---

## Architecture

```mermaid
flowchart LR
    U["NYC Resident / Judge<br/>(Mic 16kHz PCM, Camera JPEG, GPS,<br/>or 1-Click Demo Bar)"] -->|"WS /ws/live/{session_id}<br/>or POST /api/demo/{scenario_id}"| API["FastAPI Backend<br/>(backend/main.py)"]
    API -->|"LiveRequestQueue<br/>Runner.run_live()"| COORD["ADK Coordinator Agent<br/>(Gemini Live API: gemini-4-live)"]
    COORD -->|"Tool 1"| GEO["maps_geo.py<br/>Google Maps Geocoding & Routes"]
    COORD -->|"Tool 2"| NYC["nyc_311.py<br/>NYC Open Data 311 (erm2-nwe9)"]
    COORD -->|"Tool 3"| ESC["escalation.py<br/>311 Intake Packet & Escalation Brief"]
    COORD -->|"24kHz PCM Audio +<br/>Live JSON Agent Trace"| UI["Mobile-First React UI<br/>(VoiceOrb, AgentTrace, BriefCard, DemoBar)"]
```

---

## Repository Structure

```text
mamdani-signal/
├── backend/
│   ├── main.py                     # FastAPI server: /ws/live/{session_id} (ADK run_live) + POST /api/demo/{scenario_id} + /health
│   ├── agents/
│   │   ├── __init__.py
│   │   ├── coordinator.py          # Root ADK Agent (Gemini Live API) + unary demo agent with 911 safety triage
│   │   └── tools/
│   │       ├── __init__.py
│   │       ├── nyc_311.py          # Async Socrata API client for NYC 311 (erm2-nwe9.json)
│   │       ├── maps_geo.py         # Google Maps Geocoding + accessible walking detour Routes API
│   │       └── escalation.py       # Pydantic-validated 311 Intake Packet & civic escalation brief generator
│   ├── tests/                      # 30 pytest unit, live Socrata, WebSocket, 911 triage & Demo Mode contract tests
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── public/
│   │   ├── favicon.svg             # NYC civic signal favicon (+ favicon.ico)
│   │   └── pcm-processor.js        # AudioWorklet for 16kHz 16-bit PCM mic capture
│   ├── src/
│   │   ├── hooks/
│   │   │   └── useLiveAudio.ts     # WebSocket client: 16kHz PCM upload, 24kHz PCM playback, live JSON trace
│   │   ├── components/
│   │   │   ├── VoiceOrb.tsx        # Mic/camera controls + live speaking/listening/interrupted state
│   │   │   ├── AgentTrace.tsx      # Real-time streaming log of ADK tool calls, timings, and verification badges
│   │   │   ├── BriefCard.tsx       # Live-updating 311 Intake Packet, Chronic Audit, Detour link, Escalation Brief
│   │   │   └── DemoBar.tsx         # 1-Click "Simulate Field Walk" buttons for judges
│   │   ├── utils/
│   │   │   └── inlineText.tsx      # Shared inline typography formatter for transcripts & municipal letters
│   │   ├── App.tsx
│   │   └── main.tsx
│   └── package.json
├── docs/
│   ├── DESIGN_PRINCIPLES.md        # NYC Wayfinding (Vignelli / MTA) design system & 5-dimension craft rubric
│   └── AUDIT_REPORT.md             # Consolidated Functional QA, Browser Usability & Design Taste sign-off
├── .gitignore
└── README.md
```

---

## Quick Start

### 1. Backend Setup (Python 3.12+)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env and set GOOGLE_API_KEY (and optionally GOOGLE_MAPS_API_KEY, NYC_APP_TOKEN)
uvicorn main:app --reload --port 8000
```

Run backend tests (including live NYC 311 Socrata query at 14th St & 6th Ave):

```bash
cd backend
.venv/bin/pytest -v
```

### 2. Frontend Setup (Node.js 22+)

```bash
cd frontend
npm install
npm run dev
```

Open the local Vite dev URL in your browser (proxies `/api` and `/ws` to `http://localhost:8000`).

### 3. 1-Click "Simulate Field Walk" Demo Mode (No Mic or GPS Required)

Judges can test the complete live Gemini + ADK tool-calling pipeline with one tap using the **Simulate Field Walk** bar at the top of the app:

1. **14th St & 6th Ave** — Blocked pedestrian curb cut (wheelchair accessibility hazard)
2. **Atlantic Ave (Brooklyn)** — Commercial box truck blocking protected bike lane
3. **125th St (Harlem)** — Collapsed sidewalk scaffolding / uneven pavement hazard

Each scenario triggers real ADK tool calls against live NYC 311 Open Data, computes an accessible detour, surfaces every tool invocation in the live **Agent Trace**, and populates the downloadable/copyable **311 Intake Packet** and **Civic Escalation Brief**.
