# FarmWise Complete Production Deployment Guide (100% Free Stack)

Deploy **FarmWise** completely free using:
- **Source Code:** GitHub
- **Database:** MongoDB Atlas Free Tier (`M0` Cluster)
- **Backend:** Render Free Web Service (`backend/`)
- **Frontend:** Render Static Site (`frontend/`)

---

## 1. Complete Render Setup Options

You can deploy in either of two ways:
1. **Render Blueprint (`render.yaml` in repo root):** Connect your GitHub repository in Render Dashboard -> **New + -> Blueprint**, select `FarmWise`, review both services (`farmwise-backend` and `farmwise-frontend`), and enter the secret environment variables (`MONGODB_URI`, `EMAIL_USER`, `EMAIL_APP_PASSWORD`, etc.).
2. **Manual Service Setup:** Follow Sections 2 and 3 below in order (deploy **Backend first**, copy its live `https://...onrender.com` URL, then deploy **Frontend** with `VITE_API_URL` set to that backend URL, and finally update `FRONTEND_URL` on the Backend).

---

## 2. Backend Deployment Settings (Render Free Web Service)

1. In Render Dashboard, click **New + -> Web Service** and connect your GitHub repository.
2. Configure exact service settings:
   - **Name:** `farmwise-backend` (or any name)
   - **Root Directory:** `backend`
   - **Runtime:** `Node` (Node `>= 20.0.0`, verified from `backend/package.json`)
   - **Instance Type:** `Free`
   - **Build Command:**
     ```bash
     npm install
     ```
   - **Start Command:**
     ```bash
     npm start
     ```
     *(Runs `node src/server.js`, binding `0.0.0.0:$PORT`, validating required env vars, connecting MongoDB Atlas, and safely seeding empty default crop/task configs.)*
   - **Health Check Path:** `/api/health`

### Required Backend Environment Variables

| Variable | Required | Value / Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `PORT` | Yes | `10000` (Render's default web port) |
| `MONGODB_URI` | Yes | MongoDB Atlas `mongodb+srv://...` URI with database `/farmwise` |
| `JWT_SECRET` | Yes | Strong 32+ char hex secret (`openssl rand -hex 32`) |
| `OTP_SECRET` | Yes | Distinct 32+ char hex secret (`openssl rand -hex 32`) |
| `FRONTEND_URL` | Yes | Exact Render Frontend URL, e.g. `https://farmwise-frontend.onrender.com` (comma-separated for multiple domains) |
| `ENABLE_DEV_OTP` | Yes | `false` (never expose OTP in production JSON) |
| `EMAIL_USER` | Yes* | Gmail sender address for real Email OTP delivery |
| `EMAIL_APP_PASSWORD` | Yes* | 16-character Google App Password (no spaces) |
| `AI_PROVIDER` | Optional | Default AI routing (`auto`, `gemini`, or `nvidia`) — `auto` tries Gemini and fails over to NVIDIA |
| `GEMINI_API_KEY` | Yes* | Official Google Gemini API key from Google AI Studio (`@google/genai`) |
| `GEMINI_MODEL` | Optional | Active free-tier Gemini model ID (defaults to `gemini-3.5-flash-lite`; auto-falls back to `gemini-3.6-flash` on high demand) |
| `NVIDIA_API_KEY` | Yes* | NVIDIA NIM API key from [build.nvidia.com](https://build.nvidia.com) (`nvapi-...`) |
| `NVIDIA_BASE_URL` | Optional | Defaults to `https://integrate.api.nvidia.com/v1` |
| `NVIDIA_MODEL` | Optional | NVIDIA text/chat model (defaults to `nvidia/nemotron-3.5-super-vl-120b-a12b`) |
| `NVIDIA_VISION_MODEL` | Optional | NVIDIA multimodal Crop Doctor vision model (defaults to `nvidia/nemotron-3.5-super-vl-120b-a12b`) |
| `MANDI_API_KEY` | Optional*** | `data.gov.in` AGMARKNET API key for live Mandi prices |
| `MANDI_API_BASE_URL` | Optional*** | Defaults to `https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070` |
| `REDIS_URL` | Optional | Leave empty on Render Free Tier (automatically uses in-memory OTP/cache fallback cleanly) |

\* Without `EMAIL_USER` and `EMAIL_APP_PASSWORD`, `/api/auth/request-otp` returns `503`.  
\** Without `GEMINI_API_KEY`, AI chat/voice/Crop Doctor endpoints return `503` while the rest of the app runs normally. Generate your free key at [Google AI Studio](https://aistudio.google.com/apikey).  
\*** Without `MANDI_API_KEY`, `/api/mandi/*` returns `503` without crashing server boot.

---

## 3. Frontend Deployment Settings (Render Static Site)

1. In Render Dashboard, click **New + -> Static Site** and select the same GitHub repository.
2. Configure exact build settings:
   - **Name:** `farmwise-frontend`
   - **Root Directory:** `frontend`
   - **Build Command:**
     ```bash
     npm install && npm run build
     ```
   - **Publish Directory:** `dist`

3. **Environment Variable (must be set BEFORE building):**
   - `VITE_API_URL=https://YOUR-BACKEND-URL.onrender.com` (no trailing slash)

4. **SPA Rewrite Rule for React Router:**
   - Already included in `frontend/public/_redirects` (`/* /index.html 200`), which Vite copies into `dist/_redirects`, AND declared in root `render.yaml`.
   - In Render Dashboard -> **Redirects/Rewrites**, confirm one rule exists:
     - **Source:** `/*`
     - **Destination:** `/index.html`
     - **Action:** `Rewrite`

---

## 4. MongoDB Atlas Free Cluster (`M0`) Setup

1. Sign in to [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) and click **+ Create** -> choose **M0 FREE** shared tier -> pick nearest region (e.g., AWS Mumbai `ap-south-1` for lowest India latency).
2. **Database Access:** Click **+ Add New Database User**:
   - Create a username/password (if your password contains special characters like `@`, `#`, `%`, URL-encode them cleanly).
   - Assign role **Read and write to any database** (or `readWrite` on database `farmwise`).
3. **Network Access:** Click **+ Add IP Address** -> select **Allow Access from Anywhere (`0.0.0.0/0`)** (required because Render Free Web Services use dynamic outbound IPs). TLS encryption remains enforced automatically via `mongodb+srv://`.
4. **Connect String:** Click **Connect -> Drivers**, copy the URI, insert your database name `farmwise` before `?`:
   ```env
   MONGODB_URI=mongodb+srv://<db_user>:<db_password>@cluster0.xxxxx.mongodb.net/farmwise?retryWrites=true&w=majority
   ```
5. **Initial Data & Existing Collections Compatibility:**
   - All Mongoose schemas (`Farmer`, `Field`, `Crop`, `CropConfig`, `TaskConfig`, `CompletedTask`, `Settings`, `Scheme`, `CropDiagnosis`) remain 100% backward-compatible.
   - On startup, `backend/src/server.js` invokes `seedDefaultConfigsIfEmpty()` cleanly (`$setOnInsert` only when `CropConfig` or `TaskConfig` is empty) so existing database records are never deleted or overwritten.
   - You can also run non-destructive seeding manually at any time from `backend/`:
     ```bash
     npm run seed
     ```

---

## 5. Email OTP Configuration (Gmail App Password)

1. Use the Google account that will send OTP emails (`EMAIL_USER`).
2. Enable **2-Step Verification** in Google Account -> **Security**.
3. Open **App Passwords**, create one named `FarmWise`, and copy the 16-character password into `EMAIL_APP_PASSWORD` in Render Backend environment variables (no spaces).
4. Ensure `ENABLE_DEV_OTP=false` and `NODE_ENV=production`. Never invent or hardcode email credentials in git.

---

## 6. CORS Configuration

`backend/src/app.js` enforces strict CORS origin matching:
- Reads `FRONTEND_URL` as comma-separated origins (trailing slashes are normalized automatically):
  ```env
  FRONTEND_URL=https://farmwise-frontend.onrender.com
  ```
- In `NODE_ENV=production`, unknown browser origins receive `403 Origin not allowed by CORS` (`localhost` wildcard is automatically disabled in production).

---

## 7. GitHub Deployment Workflow

1. Verify `.env` files are **not** tracked (`git status` must never show `backend/.env` or `frontend/.env`).
2. Commit and push all verified changes to your GitHub `main` branch:
   ```bash
   git add .
   git commit -m "Configure FarmWise for Render and MongoDB Atlas production deployment"
   git push origin main
   ```
3. Render automatically triggers builds when `main` updates (via Auto-Deploy enabled by default).
4. GitHub Actions CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs backend tests (`npm test`) and frontend build (`npm run build`) on pushes/PRs.

---

## 8. Common Deployment Errors & Solutions

| Error | Cause | Solution |
| --- | --- | --- |
| First login/API request takes ~30-50s | Render Free Web Service sleeps after 15 min idle | Wait for cold wake-up (normal on Render Free); `/api/health` wakes service cleanly |
| Browser console calls `http://localhost:5000` or relative `/api/...` fails | `VITE_API_URL` missing or edited after build | Set `VITE_API_URL=https://<backend>.onrender.com` in Render Static Site Env -> **Manual Deploy / Clear build cache & deploy** |
| Browser shows `CORS policy` / `403 Origin not allowed by CORS` | `FRONTEND_URL` on Render Backend does not match live frontend URL | Set exact `FRONTEND_URL=https://<frontend>.onrender.com` on Render Backend and redeploy/save |
| Browser refresh on `/crops`, `/calendar`, `/crop-doctor`, `/ai`, or `/profile` gives `404` | Missing SPA rewrite rule | Ensure `frontend/public/_redirects` exists and Render Redirects/Rewrites has `/* -> /index.html (Rewrite)` |
| `503 Email provider is not configured` or Gmail auth error | Missing Gmail App Password or regular password used | Generate 16-char Gmail App Password with 2FA enabled and set `EMAIL_USER` & `EMAIL_APP_PASSWORD` |
| MongoDB connection timeout on Render | Atlas Network Access blocks Render outbound IP | Add `0.0.0.0/0` in MongoDB Atlas **Network Access** and verify encoded password in `MONGODB_URI` |
| Backend restarts cleanly without `REDIS_URL` | Normal behavior on Render Free | Leave `REDIS_URL` blank; `otpRedisStore` & `redisCacheStore` automatically use in-memory fallback |
| `503` / `429` on Mandi or Gemini AI features | Missing key, unsupported `GEMINI_MODEL`, or Gemini free-tier quota exceeded | Set valid `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.8-flash` (or `gemini-3.5-flash-lite`) or `MANDI_API_KEY` on Render Backend |

---

## 9. Local Verification & Pre-Deployment Commands

```bash
# 1. Backend tests (from backend/)
npm ci
npm test

# 2. Frontend unit tests, lint, and production bundle (from frontend/)
npm ci
node --test src/utils/*.test.js
npm run lint
npm run build
```

---

## 10. Post-Deployment Live Verification Checklist

Test against your live Render URLs (`https://<frontend>.onrender.com` and `https://<backend>.onrender.com`):

1. **Backend Health & Atlas Connection:** Open `https://<backend>.onrender.com/api/health` -> verify HTTP `200` and `"database": "connected"`.
2. **SPA Routing:** Navigate to `/crops`, `/crop-doctor`, `/ai`, and refresh the browser (`F5`) -> confirms `index.html` loads cleanly (no `404`).
3. **New User Registration & Email OTP:** Enter a new email -> receive real 6-digit OTP in inbox -> verify OTP -> verify onboarding steps (`2` to `9`) complete and redirect to Dashboard.
4. **Existing User Login & JWT Persistence:** Log in again with existing email OTP -> verify direct Dashboard load and refresh persistence (`localStorage` token + `/api/farmer/profile/:id`).
5. **Protected Routes & Logout:** Hit `GET /api/fields/farmer/...` without token (`401`); click Logout -> confirms token cleared and redirect to `/login`.
6. **Core CRUD & Crop Features:** Add/edit/delete a Field, add a Crop, verify Dashboard metrics, toggle a Crop Calendar task, upload a sample image in AI Crop Doctor, and test AI Sahayak text/voice assistant (when `GEMINI_API_KEY` is configured).
