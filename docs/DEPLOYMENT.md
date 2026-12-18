# Local Setup & Ubuntu EC2 Deployment Guide

## 1. Windows PowerShell Local Startup

### Backend (FastAPI)
```powershell
cd backend
Copy-Item .env.example .env -ErrorAction SilentlyContinue
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
- By default `backend/.env.example` sets `USE_MOCK_DB=true` so you can run offline without a local MongoDB daemon.
- For real MongoDB, set `USE_MOCK_DB=false` and `MONGODB_URI=mongodb://localhost:27017`.

### Frontend (Next.js)
```powershell
cd frontend
Copy-Item .env.example .env.local -ErrorAction SilentlyContinue
npm run dev
```
- Open `http://localhost:3000`. Next.js proxies `/api/*` to `http://127.0.0.1:8000/api/*`.

### Offline Demo & Provider Tests
1. Register or sign in on `http://localhost:3000/login`.
2. Click **Explore sample** on the dashboard to generate a deterministic offline demo inspection (`is_demo: true`, synthetic images, 32-component checklist).
3. Open **Providers & Keys** (`/providers`) to inspect missing keys, disabled providers, and live connectivity checks.

---

## 2. Ubuntu EC2 Production Deployment (Nginx + HTTPS + Private DB + Worker Restart)

### Architecture
- **Nginx** terminates TLS (Let's Encrypt Certbot) on `:443`, redirects `:80` -> `:443`, and proxies `/api/*` to FastAPI (`127.0.0.1:8000`) and `/` to Next.js (`127.0.0.1:3000`).
- **MongoDB** binds only to `127.0.0.1:27017` (or Docker internal network, never exposed in EC2 Security Groups).
- **Private Media**: stored on EBS volume or private S3 bucket via EC2 IAM Instance Role (`S3_BUCKET=my-private-bucket`, no static AWS keys).
- **Systemd Services**:
  - `property-ai-backend.service`: `uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 2` with `Restart=always`. On startup, `_recover_stale_jobs()` marks any interrupted `analyzing` jobs as `failed` so users can retry safely.
  - `property-ai-frontend.service`: `npm run start -- --port 3000` with `Restart=always`.

### HTTPS with Certbot
```bash
sudo apt-get update && sudo apt-get install -y nginx certbot python3-certbot-nginx
sudo cp nginx/default.conf /etc/nginx/sites-available/property-ai
sudo ln -sf /etc/nginx/sites-available/property-ai /etc/nginx/sites-enabled/property-ai
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d your-domain.example.com
```
Set `COOKIE_SECURE=true` and `ALLOWED_ORIGINS=https://your-domain.example.com` in `backend/.env`.
