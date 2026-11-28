# REZA MANAGEMENT SYSTEM (RMS)

Enterprise-level integrated management platform featuring **REZA HR DEPARTMENT**, employee directory & PDF QR ID cards, GPS/QR/selfie attendance, leave & centralized applications, payroll & salary slips, 12 configurable operational activities, Qafila & Ijtima operations, organizational hierarchy tree, tasks, unified calendar, trainings & meetings, secure document vault, feedback & welfare fund, RBAC, usage/budget monitoring, multilingual UI (English, বাংলা, اردو RTL), light/dark modes, and a server-side AI Assistant.

## Architecture
- **Web Application (Vite + React 19 + TypeScript + Tailwind CSS v4):** Deployable directly to **Vercel** from GitHub.
- **Shared Production Backend (Express + SQLite / PostgreSQL Prisma):** Deployable on Render, Railway, Cloud Run, Fly.io, or any Node.js 20+ server.
- **Native Android Client (Kotlin + Jetpack Compose + Room + WorkManager):** Packaged separately in `RMS-ANDROID-STUDIO-PROJECT.zip`.

## Quick Start (Local Development)
```bash
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:3000`.

## Available Scripts
- `npm run dev` — Run local development server
- `npm run build` — Build production bundle into `dist/`
- `npm run preview` — Preview production build locally
- `npm run typecheck` — Strict TypeScript verification (`tsc --noEmit`)
- `npm run lint` — TypeScript & static lint check
- `npm test` — Run automated verification suite

## Deploying Frontend to Vercel (from GitHub)
1. Push this project root to a new GitHub repository.
2. In **Vercel Dashboard**, click **Add New → Project** and import your GitHub repository.
3. Verify detected settings (automatically configured via `vercel.json`):
   - **Framework Preset:** `Vite`
   - **Install Command:** `npm install`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Add Environment Variable in **Vercel → Settings → Environment Variables**:
   - `VITE_API_BASE_URL` = `https://your-rms-backend-host.com/api`
5. Click **Deploy**.

## Deploying the Shared Backend (`RMS-BACKEND-PRODUCTION.zip`)
1. Deploy the backend package to Render, Railway, Google Cloud Run, or a Node.js 20+ VPS.
2. Set environment variables: `PORT=3000`, `CORS_ALLOWED_ORIGINS=https://your-app.vercel.app`, `RMS_ENCRYPTION_KEY`, `GEMINI_API_KEY` (optional for AI Assistant).
3. Start with `npm install && npm start` and verify `GET /api/health`.
