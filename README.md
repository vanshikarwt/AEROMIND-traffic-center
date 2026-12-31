# AeroMind Traffic Center

**Full-stack smart-city traffic analytics and adaptive signal simulation platform** built with **Next.js 14**, **FastAPI**, **SQLAlchemy**, **PostgreSQL / SQLite**, and optional **YOLOv8** video analysis.

> **Simulation Disclaimer:** AeroMind Traffic Center is an educational and portfolio simulation platform. It does **not** connect to or control physical traffic signal infrastructure. All signal recommendations, emergency green corridors, and fallback baselines are explicitly labeled as simulated in both the API and UI.

---

## Key Features

- **Editorial Light Smart-City Dashboard** — Responsive Next.js 14 App Router UI with hero overview, live API-backed KPI cards, destination-style intersection cards, and interactive directed network topology visualization.
- **Intersection Detail & History View** — Coordinates, operational status, congestion breakdown, simulated signal recommendations, and recent database `TrafficLog` records with honest provenance labels (`YOLO`, `Simulated`, or `No Data`).
- **Adaptive Signal Simulation** — Deterministic lane priority scoring and `15–60s` recommended green-phase durations with readable red/amber/green indicators and active override status.
- **Congestion Forecasting** — Ordinary least-squares linear extrapolation (`+5`, `+15`, `+30` min horizons) using recent 60-minute logs, with transparent methodology and `insufficient_data` handling when simulation mode is disabled.
- **Emergency Corridor Simulation** — Authorized (`Traffic Operator` / `Admin`) `POST` route preemption using Dijkstra shortest path, persisted in SQLAlchemy (`signal_overrides` and `green_corridors` tables) with automatic expiration.
- **Hardened Authentication & RBAC** — Environment-based `JWT_SECRET_KEY`, per-user randomly salted PBKDF2-HMAC-SHA256 hashes (`310,000` iterations) loaded from `AUTH_USERS_JSON`, sliding-window login rate limiting (`429`), strict CORS allowlist, and role hierarchy (`Viewer`, `Traffic Operator`, `Admin`).
- **Optional First-Frame Video Analysis** — Strict extension/MIME/size upload validation (`.mp4`, `.avi`, `.mov`, `.mkv`, up to `50 MB`). Runs YOLOv8 only when `ENABLE_AI_DETECTION=true` and optional CV packages are installed; otherwise tags results as `Simulated` (or returns `503` if `SIMULATION_MODE=false`).

---

## Architecture

```text
Next.js 14 Frontend (Vercel)
        │  HTTPS / REST (NEXT_PUBLIC_API_URL)
        ▼
FastAPI Backend (Render)
  ├── JWT + RBAC + Rate Limiter
  ├── Density, Signal, Propagation, Forecast & Corridor Services
  └── Optional YOLOv8 / OpenCV single-frame analyzer
        │  SQLAlchemy 2.0
        ▼
PostgreSQL (Render / Neon / Supabase) or SQLite (local dev)
```

---

## Repository Structure

```text
AEROMIND-traffic-center/
├── .github/workflows/ci.yml    # GitHub Actions CI (pytest + tsc/lint/build)
├── backend/
│   ├── app/
│   │   ├── api/                # auth.py, endpoints/traffic.py
│   │   ├── core/               # config.py, database.py
│   │   ├── models/             # SQLAlchemy models (7 tables)
│   │   ├── schemas/            # Pydantic v2 request/response contracts
│   │   ├── services/           # density, signal, network, priority, forecast, video
│   │   └── main.py             # FastAPI app, lifespan seeding, /health
│   ├── tests/                  # pytest suite (15 tests)
│   ├── .dockerignore
│   ├── .env.example
│   ├── Dockerfile
│   ├── pytest.ini
│   ├── requirements.txt        # Lean core API dependencies
│   └── requirements-dev.txt    # Core + pytest/httpx
├── frontend/
│   ├── public/images/          # Local aerial hero image
│   ├── src/
│   │   ├── app/                # layout.tsx, globals.css, page.tsx
│   │   ├── components/         # Navbar, cards, topology, detail, signals, forecast, modals
│   │   │   └── ui/             # Shared primitives (Button, Card, Badge, Skeleton, etc.)
│   │   └── lib/                # config.ts, api.ts
│   ├── .dockerignore
│   ├── .env.local.example
│   ├── Dockerfile
│   ├── package.json
│   └── tailwind.config.ts
├── docker-compose.yml          # Local PostgreSQL + FastAPI + Next.js stack
├── render.yaml                 # Render Free Web Service blueprint
└── vercel.json                 # Next.js-only Vercel config
```

---

## Environment Variables

Copy the example templates and replace placeholders (never commit `.env` files):

- **Backend** ([backend/.env.example](backend/.env.example)):
  - `DATABASE_URL` — `sqlite:///./traffic.db` locally, or `postgresql://...` in production
  - `ENVIRONMENT` — `development` | `staging` | `production` | `test`
  - `JWT_SECRET_KEY` — required `>= 32` random chars in `staging`/`production`
  - `AUTH_USERS_JSON` — JSON map of pre-hashed `pbkdf2_sha256$` users and roles (`Admin`, `Traffic Operator`, `Viewer`)
  - `CORS_ALLOWED_ORIGINS` — comma-separated exact frontend origins (no `*` in production)
  - `SIMULATION_MODE` — `true` (default for portfolio demos)
  - `ENABLE_AI_DETECTION` — `false` (default on free-tier hosting)
- **Frontend** ([frontend/.env.local.example](frontend/.env.local.example)):
  - `NEXT_PUBLIC_API_URL` — backend base URL with no trailing slash

Generate secure values locally (Python):
```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -c "from app.api.auth import hash_password; print(hash_password('YOUR_STRONG_PASSWORD'))"
```

---

## Quick Start

### Option A: Docker Compose (Recommended)
```powershell
docker compose up --build
```
- Frontend: `http://localhost:3000`
- Backend API Docs: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/api/v1/health`

*(To test login locally in Compose, set `AUTH_USERS_JSON` and `JWT_SECRET_KEY` in a root `.env` file before running `docker compose up`.)*

### Option B: Local Manual Setup

#### Backend
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
copy .env.example .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

#### Frontend
```powershell
cd frontend
npm ci
copy .env.local.example .env.local
npm run dev
```

---

## Running Tests & Checks

```powershell
# Backend (from backend/)
pytest -v

# Frontend (from frontend/)
npx tsc --noEmit
npm run lint
npm run build
```

*(On Windows PowerShell, use `npm.cmd` if script execution policy blocks `npm.ps1`.)*

---

## API Reference

| Method | Endpoint | Purpose | Auth |
| :---: | :--- | :--- | :---: |
| `GET` | `/api/v1/health` | Live API & database readiness check (`200` / `503`) | Public |
| `POST` | `/api/v1/auth/login` | Authenticate and receive JWT bearer token | Public (rate-limited) |
| `GET` | `/api/v1/auth/me` | Return current authenticated username and role | Viewer+ |
| `GET` | `/api/v1/intersections` | List registered intersections and coordinates | Public |
| `POST` | `/api/v1/intersections` | Register a new intersection (`201`) | Admin |
| `GET` | `/api/v1/intersections/{id}/logs` | Fetch recent `TrafficLog` records | Public |
| `POST` | `/api/v1/intersections/{id}/process` | Upload video for first-frame analysis (`201`) | Traffic Operator+ |
| `GET` | `/api/v1/intersections/{id}/signal-state` | Simulated signal timing recommendation | Public |
| `GET` | `/api/v1/network/grid-telemetry` | Latest telemetry & active simulated corridor | Public |
| `POST` | `/api/v1/network/green-corridor` | Activate simulated emergency corridor (`201`) | Traffic Operator+ |
| `GET` | `/api/v1/analytics/forecast/{id}` | 5/15/30-min linear congestion forecast | Public |

---

## Deployment Overview

- **Backend (Render):** Use [render.yaml](render.yaml) or create a Web Service with `Root Directory: backend`, build `pip install --no-cache-dir -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/api/v1/health`. Provide `DATABASE_URL`, `CORS_ALLOWED_ORIGINS`, `AUTH_USERS_JSON`, and `JWT_SECRET_KEY` privately in Render.
- **Database (PostgreSQL):** Use Render PostgreSQL, Neon, or Supabase (note: Render Free PostgreSQL expires after 30 days).
- **Frontend (Vercel):** Import this repository with `Root Directory: frontend`, framework `Next.js`, and set `NEXT_PUBLIC_API_URL` to your Render HTTPS URL. Then update `CORS_ALLOWED_ORIGINS` on Render to match your exact Vercel HTTPS origin.

---

## Known Limitations

- Single-frame upload analysis only; full multi-frame tracking is not run on the HTTP request thread.
- In-memory login rate limiting applies per worker (use Redis for multi-worker deployments).
- Schema creation uses `Base.metadata.create_all()` on startup (Alembic migrations are recommended for evolving production schemas).
- Heavy AI/CV dependencies (`torch`, `ultralytics`, `opencv-python-headless`) are intentionally excluded from core `requirements.txt` so free-tier cloud deployments remain fast and within memory limits.

---

MIT License © AeroMind Traffic Center
