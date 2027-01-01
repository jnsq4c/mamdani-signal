# Mamdani Signal

**Voice-First Multimodal NYC Civic Field Agent** — a solo entry for the **"Build the future with the Gemini API"** New Year Virtual Hackathon (Focus Area: *Communities and Daily Life*).

> **Live Deployment (Zero-Login Judge Access):** [https://mamdani-signal.cloud.run](https://mamdani-signal.cloud.run) *(Cloud Run default URL: [https://mamdani-signal-246616685031.us-west2.run.app](https://mamdani-signal-246616685031.us-west2.run.app))* · **Visual Design System:** [DESIGN.md](DESIGN.md)

Mamdani Signal is a mobile-first, hands-free multimodal field agent built for New York City residents — wheelchair users, cyclists, pedestrians, and parents with strollers — to navigate around and escalate street-level accessibility and infrastructure hazards in real time.

Instead of a passive map dashboard or a multi-page 311 form, residents speak naturally while pointing their camera at a hazard (or tap a **1-Click Live Field Walk** with zero mic/GPS permissions required). The **Gemini Live API** (`gemini-4-live`) inspects the live street-corner JPEG frame, speaks back in real time over 24kHz PCM audio with instant mid-sentence **barge-in rerouting**, enforces a **deterministic server-side 911 life-safety guardrail**, and dispatches concurrent **Google ADK** civic tools via `asyncio.gather`:

1. **Maps & NYC GIS Accessible Detour** (`maps_geo.py`): Resolves NYC intersections via Google Maps Geocoding & Routes API v2 (or keyless official NYC Open Data GIS / NYC City Planning GeoSearch when no Maps key is set — never silently teleporting across boroughs), and supports `avoid_street` mid-sentence barge-in rerouting.
2. **Filtered Live NYC 311 Chronic Audit** (`nyc_311.py`): Queries NYC Open Data (`erm2-nwe9`) within 150m over 90 days, strictly excluding unrelated noise, heat/hot water, pest, and homeless outreach calls to surface verifiable street/accessibility tickets with `closed_date`, agency `resolution_description`, and *"closed with no condition observed"* flags — plus exact Borough, Community Board, and City Council District.
3. **Verified 311 Intake Packet & Grounded Civic Escalation Brief** (`escalation.py`): Compiles a Pydantic-validated NYC 311 Intake Packet with authentic NYPD/DOT/DOB agency taxonomy, live-verified `portal.311.nyc.gov` KA article URLs (`KA-01986`, `KA-02276`, `KA-01980`, `KA-02235`, `KA-01047`), concrete 311 ticket citations, Gemini visual evidence, one-click `mailto:` drafting, and official Community Board / City Council / Mayor's Office routing.

---

## Architecture

```mermaid
flowchart LR
    U["NYC Resident / Judge<br/>(Mic 16kHz PCM, Camera JPEG, GPS,<br/>1-Click Live Field Walk, or Barge-In)"] -->|"WS /ws/live/{session_id}<br/>(Fallback: POST /api/demo/{id}?stream=true)"| API["FastAPI Backend + Deterministic 911 Guardrail<br/>(backend/main.py)"]
    API -->|"LiveRequestQueue + JPEG Blob<br/>Runner.run_live()"| COORD["Google ADK Coordinator<br/>(Gemini Live API: gemini-4-live)"]
    COORD -->|"triage_nyc_street_hazard<br/>(asyncio.gather)"| PAR["Concurrent Civic Triage"]
    PAR -->|"Parallel Branch 1"| GEO["maps_geo.py<br/>Google Maps / NYC Open Data GIS + Barge-In Reroute"]
    PAR -->|"Parallel Branch 2"| NYC["nyc_311.py<br/>Filtered NYC 311 Audit (erm2-nwe9)"]
    PAR -->|"Grounded Output"| ESC["escalation.py<br/>Verified 311 Packet, Ticket Citations & Mailto Brief"]
    COORD -->|"24kHz PCM Audio +<br/>Live JSON Parallel Agent Trace"| UI["Sunlit Architectural Civic Folio UI<br/>(DemoBar, VoiceOrb + Vision Plate, AgentTrace, BriefCard)"]
```

---

## Gemini API & Google Tools Disclosure (Hackathon Write-Up)

Mamdani Signal is an original solo codebase built directly on the **Gemini API** and **Google Agent Development Kit (`google-adk`)** using the official `google-genai` Python SDK, with no third-party MCP servers or starter templates:

- **Gemini Live API (`gemini-4-live`) via Google ADK `Runner.run_live()`**: Powers bidirectional streaming (`StreamingMode.BIDI`) over `/ws/live/{session_id}`, ingesting 16kHz mono PCM microphone audio (custom phase-continuous `AudioWorklet` resampler) and live street-corner JPEG camera frames (`send_realtime` `image/jpeg` blobs) while streaming back 24kHz spoken `Aoede` voice responses, live input/output audio transcriptions, session resumption, and instant mid-sentence barge-in audio flushing.
- **Gemini Multimodal Fallback (`gemini-3.5-flash-lite` with automatic `gemini-3.5-flash` / `gemini-2.5-flash` 503 failover)**: Powers the HTTP NDJSON streaming endpoint (`POST /api/demo/{scenario_id}?stream=true`) with inline JPEG vision frames if WebSockets are blocked by a corporate proxy.
- **Google Maps Platform (Geocoding API + Routes API v2)**: Resolves NYC intersections and computes accessible pedestrian/cycling detours when `GOOGLE_MAPS_API_KEY` is configured, degrading transparently to official keyless NYC Open Data GIS & NYC Planning GeoSearch (`mode="nyc_gis_verified"`) or curated corridors (`mode="nyc_corridor_fallback"`).
- **External Public Data, Simulated Demo Media & Open-Source Stack**: Live municipal accountability queries run against the public **NYC Open Data 311 Socrata API** (`erm2-nwe9.json`) and link directly to verified `portal.311.nyc.gov` Knowledge Articles and NYC Council / Mayor's Office directories. For zero-permission asynchronous judging, the 3 curated 1-Click Field Walk JPEGs (`scenarios/*.jpg`) are AI-generated simulated NYC street-hazard test scenes sent without text spoilers so Gemini Live genuinely extracts visual details from the pixels (live Street Camera mode streams real device camera frames). Built with FastAPI, Uvicorn, Pydantic v2, httpx, React 18, Vite 6, Tailwind CSS v4, and Lucide React.

---

## Quick Start

### 1. Local Development

```bash
# Backend (Python 3.12+)
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set GOOGLE_API_KEY in backend/.env (optional: GOOGLE_MAPS_API_KEY, NYC_APP_TOKEN)
uvicorn main:app --reload --port 8000

# Frontend (Node.js 22+)
cd ../frontend
npm install
npm run dev
```

Run the full automated verification suite (including live NYC 311 filtering, zero-teleportation NYC GIS tests, deterministic 911 guardrails, and an unmocked `gemini-4-live` WebSocket audio smoke test):

```bash
cd backend
.venv/bin/pytest -v
```

### 2. Single-Container Production Build (Docker / Google Cloud Run)

```bash
docker build -t mamdani-signal .
docker run -p 8080:8080 -e GOOGLE_API_KEY="$GOOGLE_API_KEY" mamdani-signal
```

FastAPI automatically mounts `frontend/dist` when built, serving the SPA, `/api/*`, and `/ws/live/*` from a single HTTPS origin.

---

## 1-Click Live Multimodal Demo Guide (No Mic or GPS Required)

Open the app and test all three core capabilities in under 60 seconds:

1. **Live Voice + Street Vision + Parallel 311 Audit**: Click **14th St & 6th Ave**, **Atlantic Ave & 4th Ave**, or **125th St & Lenox Ave**. The app opens `/ws/live`, streams a simulated NYC street-hazard camera frame (with zero visual spoilers in the text prompt) + GPS into `gemini-4-live`, executes detour routing and live street-filtered NYC 311 auditing concurrently, populates the Civic Action Dossier, and speaks the detour + 311 accountability findings aloud. Tap **Enable Mic** anytime to speak or interrupt live with your own voice.
2. **Mid-Sentence Barge-In Reroute**: While Gemini is speaking, click the **Interrupt** button (e.g., *"Interrupt: 15th St blocked!"*). Playback flushes immediately and Gemini reroutes south to `W 13th St & 6th Ave`.
3. **Deterministic 911 Life-Safety Override**: Click **Test 911 Triage** to verify the deterministic client + server safety guardrail triggers an immediate full-width red 911 banner + spoken emergency directive with zero routine 311 delay.
