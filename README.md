# Property AI

Evidence-first visual property condition inspection assistant built with **Next.js App Router (TypeScript + Tailwind)** and **FastAPI (Pydantic v2 + PyMongo + Google Gen AI SDK + ReportLab)**.

> **Notice:** This AI-assisted assessment describes visible conditions only. It does not replace a licensed inspection.

## Quick Start (Windows PowerShell)
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for full local setup, offline demo instructions, provider testing, and Ubuntu EC2 + Nginx + HTTPS deployment.

## Verification Commands
- Backend tests: `cd backend; .\.venv\Scripts\pytest.exe -v`
- Frontend checks: `cd frontend; npm run typecheck; npm run lint; npm run build`
- E2E Playwright tests: `cd frontend; npx playwright test`
