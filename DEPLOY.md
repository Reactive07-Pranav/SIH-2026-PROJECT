# Deploy: everything on Vercel

One Vercel project serves the web app and the API on the same domain. The data lives in a free Neon Postgres database
that you add from Vercel's Storage tab. Time: about 10 minutes.

```
Phone / laptop ──► Vercel ──┬── the PWA (static files from FRONTEND/dist)
                            └── /api/*  ──► Python function (api/index.py → BACKEND/app) ──► Neon Postgres
```

Everything else is configured in the repo:

| File | What it does |
| --- | --- |
| `vercel.json` | builds `FRONTEND` into `FRONTEND/dist`; sends `/api/*` to the Python function, everything else to the app; runs functions in Singapore (`sin1`) |
| `api/index.py` | the Vercel function: loads the FastAPI app from `BACKEND/app`, creates tables and seeds the reference colours on start |
| `requirements.txt` | the function's Python packages: a copy of `BACKEND/requirements.txt` (Vercel cannot follow `-r` includes; a test keeps them equal) |

Because the web app and the API share one domain, there is no CORS to configure and no separate API URL to set.

---

## 1. Add the database

1. Open https://vercel.com → your project (`sih-2026-project`) → **Storage** → **Create Database** → **Neon** (Serverless Postgres) → **Continue**.
2. **Region:** choose **AWS Asia Pacific (Singapore)**. The API runs in Singapore too (`vercel.json`), so each query stays local.
3. **Plan:** Free. Name it anything, for example `sih-evidence`.
4. **Connect** it to the project for the **Production** environment (Preview too, if you want preview deployments to work).
   This adds `DATABASE_URL` (and `POSTGRES_URL`) to the project's environment variables. You never copy the password.

## 2. Environment variables

Vercel → project → **Settings → Environment Variables**:

| Name | Value | Notes |
| --- | --- | --- |
| `DATABASE_URL` | set by the Neon integration in step 1 | required: without it the API refuses to start rather than lose data |
| `SEED_DEMO` | `1` | creates `OP001`/`test123`, `OP002`/`test123`, `admin`/`admin123` and 28 synthetic signed records. **Set to `0` for real use.** |
| `JWT_SECRET` | a long random string | recommended. If unset, it is derived from `DATABASE_URL`, so changing the database password signs everyone out |
| `VITE_API_URL` | **delete it** | the app now calls `/api` on its own domain. A leftover Render URL here keeps it calling Render |

## 3. Deploy and check

1. **Deployments** → ⋯ on the latest → **Redeploy**. Variable changes only reach new deployments; a push to `main` works too.
2. Open `https://<your-app>.vercel.app/api/health`. It must show:

   ```json
   {"status":"ok","service":"drug-evidence-api","demo":true,
    "database":{"dialect":"postgresql","driver":"psycopg","host":"…neon.tech","database":"neondb","connected":true,"records":28},
    "reference":{"version":"2026-12-01-8b7a4cfc62","kits":13,"colours":170},"warnings":[]}
   ```

3. Open the app and sign in with `admin` / `admin123`. The dashboard shows the demo records on the map.

The first request after a quiet spell takes a second or two longer (the function starts and Neon wakes up); nothing
sleeps for a minute and nothing expires after 30 days.

---

## Before the demo

- **Phone capture needs HTTPS:** the Vercel URL is HTTPS, so camera and GPS work on a phone.
- **Bring a ColorChecker.** A genuine X-Rite ColorChecker Classic (or Mini / Passport) gives true calibration. In a pinch, print `https://<your-app>/reference-card.svg` at 100% scale (151 × 111 mm), but printed patches are off by the printer's error.
- **No camera or chart?** `https://<your-app>/test-cards.zip` has 32 test photos (8 reactions × 4 colour casts) to use with *Use a saved photo*.
- **Map tiles** come from OpenStreetMap over the internet; with no venue internet the map is blank (records and the table still work).

---

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| Sign-in shows *Network Error* | the app was built while `VITE_API_URL` still pointed at Render | delete `VITE_API_URL` in Settings → Environment Variables, then **Redeploy** |
| `/api/health` fails; the function log says `DATABASE_URL is not set` | no database connected to this environment | step 1 (connect Neon to Production), then **Redeploy** |
| `/api/health` returns the app's HTML page | the deployment predates the `/api` rewrite | redeploy the latest `main` |
| `/api/health` shows a `JWT_SECRET` warning | the secret is derived from the database URL | set `JWT_SECRET` (step 2) and redeploy; everyone signs in once more |
| Old UI still showing after a deploy | the app runs offline from a cached copy until the new version is switched in | the app shows *A new version of the app is ready* within an hour, or when it is brought back to the foreground: tap **Reload**. Copies installed before this prompt existed (December 2026) need one last switch by hand: close every tab of the site, or press Ctrl+Shift+R |
| Function logs: slow queries | Neon and the function are in different regions | create the Neon database in Singapore, or change `regions` in `vercel.json` to match it |

---

## Moving off Render

After `/api/health` on Vercel shows `"dialect":"postgresql"`, the Render service and database are no longer used:
delete them in the Render dashboard, or leave them. `render.yaml` stays in the repo for anyone who prefers hosting the
API on Render; in that case set `VITE_API_URL` on Vercel to the Render URL. Records on the old Render database are not
copied; the demo data is re-created on Neon by `SEED_DEMO=1`.
