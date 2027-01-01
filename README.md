<div align="center">

# AeroMind Traffic Center

### *Smart-City Traffic Analytics & Adaptive Signal Simulation Platform*

[![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-183447?style=for-the-badge&logo=vercel&logoColor=white)](https://aeromind-traffic-center.vercel.app)
[![API Docs](https://img.shields.io/badge/API_Docs-Swagger-397C83?style=for-the-badge&logo=fastapi&logoColor=white)](https://aeromind-traffic.onrender.com/docs)
[![Next.js](https://img.shields.io/badge/Next.js-14.2-000000?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-336791?style=for-the-badge&logo=postgresql&logoColor=white)](https://neon.tech/)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?style=for-the-badge&logo=github-actions&logoColor=white)](https://github.com/vanshikarwt/AEROMIND-traffic-center/actions)

**Explore live traffic telemetry, intersection diagnostics, adaptive signal simulations, linear congestion forecasts, and RBAC-protected emergency green corridors in a calm, modern urban-mobility interface.**

[🚀 **Open Live Dashboard**](https://aeromind-traffic-center.vercel.app) · [⚡ **Explore API Docs**](https://aeromind-traffic.onrender.com/docs) · [💚 **API Health Check**](https://aeromind-traffic.onrender.com/api/v1/health)

</div>

> **First load note:** The FastAPI backend runs on Render's free tier and sleeps after ~15 minutes of inactivity. Please allow **30–60 seconds** for the first request to wake the API up.
>
> **Simulation disclaimer:** AeroMind is an educational and portfolio simulation platform. It does **not** connect to or control physical traffic signal infrastructure. All simulated signal recommendations, corridors, and fallback baselines are explicitly labeled in both the API and UI.

---

## ✨ What It Does

| Capability | Highlights |
| :--- | :--- |
| **Editorial Smart-City Dashboard** | Minimal light interface (`#F5F7F8` / `#183447` / `#397C83`) with daylight aerial hero, live API KPIs, image-styled intersection cards, and mobile navigation drawer. |
| **Interactive Network Topology** | Directed city graph (`INT-A` → `INT-F`) displaying congestion states, selected nodes, travel times, and animated simulated corridor paths. |
| **Intersection Details & History** | Coordinates, operational status, vehicle/congestion snapshot, lane priority recommendation, and paginated historical `TrafficLog` table with source badges (`YOLO`, `Simulated`, `No Data`). |
| **Adaptive Signal Simulation** | Deterministic weighted priority engine allocating `15–60s` recommended green durations with clean red/amber/green phase heads and countdown timer. |
| **Congestion Forecasting** | Ordinary least-squares linear extrapolation for `+5`, `+15`, and `+30` minute horizons over the last 60 minutes of logs, with transparent methodology and `insufficient_data` handling. |
| **Emergency Corridor Simulation** | Authorized (`Traffic Operator` / `Admin`) `POST` Dijkstra route preemption persisted in PostgreSQL (`signal_overrides` & `green_corridors`) with automatic expiration countdowns. |
| **Security & RBAC** | Env-driven `JWT_SECRET_KEY`, per-user randomly salted **PBKDF2-HMAC-SHA256** (`310,000` iterations) via `AUTH_USERS_JSON`, sliding-window login rate limiting (`429`), strict CORS allowlist, and zero hardcoded credentials. |
| **Optional Video Analysis** | Validates `.mp4/.avi/.mov/.mkv` uploads (chunked streaming, `50 MB` cap, MIME + extension checks). Uses YOLOv8 when `ENABLE_AI_DETECTION=true` and optional CV packages are installed; otherwise labels output `Simulated` (or returns `503` when simulation mode is off). |

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    U[Browser / Recruiter] -->|HTTPS| FE[Next.js 14 Frontend<br/>Vercel]
    FE -->|REST + JWT<br/>NEXT_PUBLIC_API_URL| API[FastAPI Backend<br/>Render]
    API -->|SQLAlchemy 2.0| DB[(PostgreSQL<br/>Neon)]
    API -.->|Optional when enabled| CV[YOLOv8 / OpenCV<br/>First-Frame Analyzer]
    GH[GitHub Push / PR] --> CI[GitHub Actions CI<br/>pytest + tsc + lint + build]
```

**Production Deployments**
- **Frontend (Vercel):** https://aeromind-traffic-center.vercel.app
- **Backend API (Render):** https://aeromind-traffic.onrender.com
- **Interactive Swagger Docs:** https://aeromind-traffic.onrender.com/docs
- **Live Health Endpoint:** https://aeromind-traffic.onrender.com/api/v1/health
- **Database (Neon):** Managed PostgreSQL (connected privately via `DATABASE_URL`)

---

## 🧰 Tech Stack

- **Frontend:** Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Lucide React, Recharts
- **Backend:** FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.0, PyJWT, NumPy, `psycopg2-binary`
- **Database:** PostgreSQL (production & Docker Compose), SQLite (local/tests with `PRAGMA foreign_keys=ON`)
- **DevOps & Quality:** Docker (multi-stage non-root images + `.dockerignore`), Docker Compose, Render Blueprint (`render.yaml`), Vercel (`vercel.json`), GitHub Actions CI, `pytest`

---

## 📂 Project Structure

```text
AEROMIND-traffic-center/
├── .github/workflows/ci.yml      # Automated backend pytest + frontend tsc/lint/build
├── backend/
│   ├── app/
│   │   ├── api/                  # auth.py (JWT/RBAC/rate limit), endpoints/traffic.py
│   │   ├── core/                 # config.py (env validation), database.py (pooling + health)
│   │   ├── models/               # 7 SQLAlchemy tables with indexes & constraints
│   │   ├── schemas/              # Pydantic v2 contracts with provenance fields
│   │   ├── services/             # density, signal, network, priority, forecast, video
│   │   └── main.py               # FastAPI lifespan seeding, CORS, /health
│   ├── tests/                    # 15 pytest tests (auth, RBAC, API, upload, forecast, DB)
│   ├── .dockerignore
│   ├── .env.example
│   ├── Dockerfile
│   ├── pytest.ini
│   ├── requirements.txt          # Lean core API deps (fits free-tier hosting)
│   └── requirements-dev.txt      # Core + pytest & httpx
├── frontend/
│   ├── public/images/            # Daylight aerial smart-city hero image
│   ├── src/
│   │   ├── app/                  # layout.tsx, globals.css, page.tsx
│   │   ├── components/           # Navbar, IntersectionCard, NetworkTopologyMap,
│   │   │                         # IntersectionDetailView, SignalControlCenter,
│   │   │                         # AIPredictionDashboard, EmergencyControlCenter,
│   │   │                         # LoginModal, VideoUploadModal
│   │   │   └── ui/               # Button, Card, Badge, Skeleton, ErrorState, EmptyState
│   │   └── lib/                  # config.ts, api.ts (typed REST client)
│   ├── .dockerignore
│   ├── .env.local.example
│   ├── Dockerfile
│   └── tailwind.config.ts
├── docker-compose.yml            # PostgreSQL + FastAPI + Next.js local stack
├── render.yaml                   # Render Free Web Service blueprint
└── vercel.json                   # Minimal Next.js Vercel config
```

---

## 🔌 API Endpoints

| Method | Endpoint | Description | Access |
| :---: | :--- | :--- | :---: |
| `GET` | `/api/v1/health` | Live API & database readiness check (`200` / `503`) | Public |
| `POST` | `/api/v1/auth/login` | Authenticate credentials and return JWT bearer token | Public (rate-limited) |
| `GET` | `/api/v1/auth/me` | Return current authenticated user & role | Viewer+ |
| `GET` | `/api/v1/intersections` | List all registered intersections & coordinates | Public |
| `POST` | `/api/v1/intersections` | Register a new intersection (`201`) | Admin |
| `GET` | `/api/v1/intersections/{id}/logs` | Fetch recent historical `TrafficLog` records | Public |
| `POST` | `/api/v1/intersections/{id}/process` | Validate & analyze uploaded video first frame (`201`) | Traffic Operator+ |
| `GET` | `/api/v1/intersections/{id}/signal-state` | Simulated signal timing recommendation | Public |
| `GET` | `/api/v1/network/grid-telemetry` | Latest network telemetry & active simulated corridor | Public |
| `POST` | `/api/v1/network/green-corridor` | Activate DB-backed simulated emergency corridor (`201`) | Traffic Operator+ |
| `GET` | `/api/v1/analytics/forecast/{id}` | 5-, 15-, and 30-minute linear congestion forecast | Public |

---

## 🚀 Run Locally

### Option 1 — Docker Compose (Fastest)
```powershell
git clone https://github.com/vanshikarwt/AEROMIND-traffic-center.git
cd AEROMIND-traffic-center
docker compose up --build
```
- **Dashboard:** `http://localhost:3000`
- **API Docs:** `http://localhost:8000/docs`
- **Health:** `http://localhost:8000/api/v1/health`

*(To test sign-in locally in Compose, set `JWT_SECRET_KEY` and `AUTH_USERS_JSON` in a root `.env` file.)*

### Option 2 — Manual Setup

**Backend**
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
copy .env.example .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Frontend**
```powershell
cd frontend
npm ci
copy .env.local.example .env.local
npm run dev
```

Generate secure auth values locally (never commit real secrets):
```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -c "from app.api.auth import hash_password; print(hash_password('YOUR_STRONG_PASSWORD'))"
```

---

## ✅ Testing & Verification

```powershell
# Backend (from backend/)
pytest -v

# Frontend (from frontend/)
npx tsc --noEmit
npm run lint
npm run build
```

Latest verified results:
- **Backend (`pytest -v` in Docker `python:3.10-slim`):** `15 passed, 1 warning in 1.69s`
- **Frontend:** `tsc --noEmit` (`0` errors), `next lint` (`0` warnings/errors), `next build` (`/` `29.5 kB`, First Load JS `117 kB`)
- **Docker optimization:** `.dockerignore` reduced the frontend build context from ~465 MB to ~1 MB

---

## 🧭 Honest Engineering Limitations

- Video upload analysis evaluates only the **first readable frame** (no long-running frame tracking inside the HTTP request).
- Heavy ML/CV packages (`torch`, `torchvision`, `ultralytics`, `opencv-python-headless`) are separated from core `requirements.txt` so the API stays fast and fits free-tier memory limits.
- Login rate limiting uses an in-memory per-worker sliding window (Redis is recommended for multi-worker deployments).
- Tables are initialized via `Base.metadata.create_all()` on startup (Alembic migrations are recommended for future schema evolution).

---

<div align="center">

Built with care for clean architecture, honest data labeling, and modern urban mobility UI.

**MIT License** · © AeroMind Traffic Center

</div>
