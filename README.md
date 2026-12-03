# Field Evidence Logger

**Live demo:** https://sih-2026-project-brown.vercel.app · API: https://sih-2026-project-brown.vercel.app/api/health

> Demo logins: `admin` / `admin123` (supervisor), `OP001` / `test123` (officer). Web app and API both run on Vercel, with a Neon Postgres database.

Smart India Hackathon 2026. A field officer photographs a presumptive test (a drug reagent or a saliva alcohol strip) next to a ColorChecker 24 chart. The app colour-corrects the photo, matches the reaction colour against published reference colours for that kit (positive / negative / inconclusive, with the likely substance), and **signs the record on the device** before it leaves the phone. Supervisors see every synced record on a map and can prove any record is untampered.

- **Calibrated, not eyeballed.** The 24 chart patches have known values (X-Rite reference data), so the photo's colour error can be measured and removed. The corrected pad colour is matched in CIEDE2000 against 170 reference colours for 12 NIJ reagents and a saliva alcohol strip.
- **Sourced data, in the database.** Every reference colour cites its source (NIJ Standard-0604.01, X-Rite, ISCC-NBS, FDA 510(k)). The API seeds it into the database and serves it at `/api/reference`; the app works offline from a bundled copy.
- **Tamper-evident.** Each record is signed with a non-extractable ECDSA P-256 key (WebCrypto). The server verifies the exact signed bytes against the device's registered public key.
- **Offline-first.** Records queue in IndexedDB and sync when the network returns. Offline sign-in uses a PBKDF2-hashed credential cache.
- **English + हिन्दी**, switchable on every screen.

## Layout

```
vercel.json         Vercel: builds FRONTEND, routes /api/* to the Python function, region sin1
api/index.py        Vercel Python function: the FastAPI app from BACKEND/app
requirements.txt    that function's packages (a copy of BACKEND/requirements.txt, kept equal by a test)
render.yaml         optional: Render Blueprint (API + Postgres) for hosting the API on Render instead
BACKEND/            FastAPI + SQLAlchemy API (SQLite locally, Postgres on Vercel / Docker)
  app/              main, config, models, security (JWT), signatures (ECDSA), predict (quick scan), demo (seed data)
  app/reference/    colour maths, identify(), database seeding; sources/ holds the transcribed source tables (CSV)
  app/routers/      auth, records, operators, scan, history, health, reference
  scripts/          seed_demo.py (demo accounts + records), build_reference_data.py (sources -> reference JSON)
  tests/            pytest suite
FRONTEND/           React 18 + Vite PWA
  public/reference-card.svg   printable ColorChecker 24 layout (151 × 111 mm)
  public/test-cards/          synthetic test photos: known reactions under 4 colour casts
  src/pipeline/     homography, chart fit, CIELAB / CIEDE2000, identify (runs in the browser)
  src/reference/    reference data: bundled copy + refresh from /api/reference
  src/crypto/       device key, signing, canonical JSON
  src/records/      record builder, offline sync queue
  src/pages/        Login, Capture, Result, Quick scan, Evidence log, Record detail, Dashboard
  scripts/          validate-pipeline.ts (npm run validate), make_test_card.py
```

## Run locally (two terminals)

Tested with Python 3.14 and Node 24.

### 1. Backend: http://localhost:8000

```bash
cd BACKEND
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
python scripts/seed_demo.py       # optional: demo accounts + 28 synthetic signed records
uvicorn app.main:app --reload --port 8000
```

Check: `curl http://localhost:8000/api/health` → `{"status":"ok",...}`

### 2. Frontend: http://localhost:5173

```bash
cd FRONTEND
npm ci
npm run dev
```

`FRONTEND/.env.local` must contain `VITE_API_URL=http://localhost:8000` (see `.env.example`). Restart Vite after changing it.

### Demo accounts

The API ships with **no built-in accounts**. Officers register in the app. The demo accounts below exist only after `python scripts/seed_demo.py` (or `SEED_DEMO=1`). The login page does not show them; share them with your team directly.

| Operator ID | Password | Role |
| --- | --- | --- |
| `OP001` | `test123` | Officer |
| `OP002` | `test123` | Officer |
| `admin` | `admin123` | Supervisor |

Self-registration always creates an **Officer**. Supervisors are provisioned on the server only.

## Demo script (about 3 minutes)

1. **Laptop, sign in as `admin`.** The dashboard shows synced records across India, the result split, and *Signatures verified 96%* with one **Invalid** record: a seeded record whose result was changed after signing.
2. **Phone, sign in as `OP001`.** Open *Capture* and pick the test kit (for example *Marquis*). Frame the ColorChecker and the pad, take the photo, then tap the 4 outer corners of the patch grid (top-left of dark skin, top-right of bluish green, bottom-right of black, bottom-left of white) and the pad centre.
   - No chart to hand? Print `FRONTEND/public/reference-card.svg` at 100% (151 × 111 mm; also linked on the Capture screen). A print is only a stand-in: see *Known limits*.
   - No camera? *Use a saved photo* with one of `FRONTEND/public/test-cards/*.jpg` (on the deployed site: `/test-cards.zip`). The chart corners are at (150, 60), (940, 60), (940, 582), (150, 582) and the pad at (600, 830).
3. **Result.** The verdict, the closest reference colours with their ΔE00, the source of the best match (NIJ table entry, Munsell notation), and the chart's own error. When a colour is shared by a drug and a non-drug (for example cobalt thiocyanate: cocaine and procaine), the verdict is *inconclusive* and the app names the reagent that separates them. The chain of custody shows *Captured → Signed*.
4. **Sync** (side rail or the phone's top bar). Open the record and press **Verify on server**: *ECDSA P-256 signature matches the registered device key.*
5. Switch to **हिन्दी** at any point.

Camera, WebCrypto and GPS need a secure context: `localhost`, or HTTPS on a phone (for example `cloudflared tunnel --url http://localhost:5173`).

## Tests

```bash
cd BACKEND
.venv\Scripts\python -m pytest -q
```

Covers login, no built-in accounts on a plain boot, CORS for Vercel deployments, the supervisor self-promotion block, signed-record verification (WebCrypto raw r‖s and DER formats), tamper detection, operator scoping, date filters, stats, upload decompression-bomb rejection, and SPA path traversal. The colour tests check CIEDE2000 against Sharma et al.'s published pairs, check that every reference colour has a source, and check that no reference colour is ever read as the opposite verdict. They also cover out-of-gamut references, the alcohol levels, and `/api/reference` (served from the database, with ETag).

```bash
cd FRONTEND
npm run build                    # tsc --noEmit + vite build
npm run validate                 # pipeline on synthetic photos: 170 reference colours × 5 lightings (~2 min)
```

`npm run validate` renders every reference colour beside the chart under five lightings, with noise, an unknown tone curve and JPEG-like clipping. It then runs the real pipeline:

| | calibrated | uncalibrated |
| --- | --- | --- |
| pad colour error, ΔE00 median / p90 | 0.8 / 3.8 | 5.5 / 16.9 |
| same verdict as the exact colour | 94.1% | 67.4% |
| verdict flipped (drug ↔ not a drug) | 0 | 20 |

This shows that calibration removes lighting error. It is not a field accuracy figure: real reagents, pads and cameras vary more than a simulation.

## Deploy: everything on Vercel

Step-by-step guide with every setting, checks and troubleshooting: **[DEPLOY.md](DEPLOY.md)**.

In short: import this repo into Vercel. In **Storage**, add a **Neon** Postgres database (region Singapore) and connect it, which sets `DATABASE_URL`. Set `SEED_DEMO=1` for the demo accounts and, ideally, `JWT_SECRET`. Leave `VITE_API_URL` unset, then **Deploy**. The web app and the API (`api/index.py`, the FastAPI app as a Python function) share one domain, so there is no CORS to configure.

## Docker (Postgres + both apps)

```bash
docker compose up --build
```

- UI: http://localhost:5173 · API: http://localhost:8000/api/health · Postgres: localhost:5432 (`user` / `pass` / `drugdb`)
- Compose sets `SEED_DEMO=1`, so the demo accounts exist. Remove it for real use.
- Set `JWT_SECRET` in a root `.env` for tokens that survive restarts. If it is empty, the API generates a random secret on each start. **Always set it when running more than one uvicorn worker**, or each worker rejects the others' tokens.

## Production: one origin

```bash
cd FRONTEND && npm run build
cd ../BACKEND
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

FastAPI serves `FRONTEND/dist` (or `FRONTEND_DIST`) so the UI and `/api/*` share one origin and CORS is not needed.

## API

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/api/health` | none | |
| POST | `/api/auth/register` | none | always creates `OFFICER` |
| POST | `/api/auth/login` | none | returns JWT |
| POST | `/api/operators/register-device` | Bearer | `deviceId`, base64 SPKI P-256 `publicKey(Spki)` |
| POST | `/api/records` | Bearer | `{record, payloadCanonical, signature}`; verified on arrival |
| GET | `/api/records` | Bearer | `page`, `size`, `operator`, `result`, `from`, `to` (YYYY-MM-DD); officers see only their own |
| GET | `/api/records/stats` | Bearer | totals by result and signature status |
| GET | `/api/records/verify?recordId=` | Bearer | re-verifies the stored signature live |
| POST | `/api/scan` | Bearer | multipart `file` (≤10 MB, ≤40 MP) and `kit` (default `marquis`); uncalibrated quick check |
| GET | `/api/history` | Bearer | last 50 quick scans |
| GET | `/api/reference` | none | kits, reference colours, chart values, colour names, thresholds; from the database, with `ETag` |
| GET | `/api/reference/kits` | none | the 13 kits with what each detects |
| POST | `/api/reference/identify` | none | `{kit, rgb: [r, g, b], calibrationError?}`, a corrected sRGB colour; same result the app computes |

### How identification works

1. **Locate.** The 4 chart taps define a homography. Each of the 24 patches is read as the median of the middle 40% of its cell, and the pad as the median of a small disc, which rejects glare specks.
2. **Correct.** Two models are fitted in linear RGB from measured to true patch values: affine (3×4) and root-polynomial. The model with the lower leave-one-out ΔE00 is kept, and that error is shown as *chart error*. Saturated patches are left out.
3. **Match.** The corrected pad colour goes to CIELAB (D65) and is compared with CIEDE2000 to every reference colour of the chosen kit. Some NIJ colours (deep cobalt blues, Mecke greens) lie outside sRGB, which no phone JPEG can hold. Those are compared as a camera records them.
4. **Decide.** Over ΔE 15 from everything means *inconclusive*: no listed reaction matches. Otherwise the candidates are every substance within best + 6. All drugs gives *positive*, none gives *negative*, and a mix gives *inconclusive*, with the reagent that separates them. A chart error over 8 forces *inconclusive*. Any chart error above 2 widens the window, so a poor photo can only make the verdict more cautious.

The same `identify` runs on the phone (`src/pipeline/identify.ts`) and on the server (`app/reference/identify.py`).

## Colour reference data

| Data | Source |
| --- | --- |
| Final colours for 12 reagents (cobalt thiocyanate, Dille-Koppanyi, Duquenois-Levine, Mandelin, Marquis, nitric acid, p-DMAB, ferric chloride, Froehde, Mecke, Zwikker, Simon's), as Munsell notation and ISCC-NIST numbers; detection limits | [NIJ Standard-0604.01](https://www.ojp.gov/pdffiles1/nij/183258.pdf), Tables 1–2 and Appendix A.1–A.12 |
| Munsell notation → colour | Munsell Renotation data (Newhall, Nickerson & Judd 1943), via [colour-science](https://www.colour-science.org/) |
| Extra reactions (Marquis + MDMA, Mandelin + ketamine, cobalt thiocyanate + lidocaine, …) | [Wikipedia](https://en.wikipedia.org/wiki/Marquis_reagent) reagent articles (Marquis, Mandelin, Froehde, cobalt(II) thiocyanate), named colours only |
| ColorChecker 24 patch values (L\*a\*b\* D50) | [X-Rite](https://www.xrite.com/service-support/new_color_specifications_for_colorchecker_sg_and_classic_charts), charts made after November 2014 |
| Colour names, and colours given only by name | ISCC-NBS centroids ([tx4.us](http://tx4.us/nbs-iscc.htm)) |
| Saliva alcohol strip levels (0.00, 0.02, 0.30% BAC; 0.04 and 0.08 interpolated in CIELAB) | ALCO-SCREEN package insert, [FDA 510(k) K121247](https://fda.innolitics.com/device/K121247) |

The transcribed tables live in `BACKEND/app/reference/sources/*.csv`. To add or correct data, edit a CSV and rebuild:

```bash
cd BACKEND
pip install colour-science         # build-time only; the app never imports it
python scripts/build_reference_data.py
```

This writes `BACKEND/app/reference/reference_data.json` and `FRONTEND/src/reference/reference-data.json`, and regenerates `FRONTEND/public/reference-card.svg`. On its next start the API sees the new version, replaces the reference tables, and phones pick it up on their next online start. Records keep the reference version they were judged with.

## Database

`DATABASE_URL` (or `POSTGRES_URL`, as Vercel's Postgres integrations name it) selects the database: SQLite (`sqlite:///./drugdb.sqlite`) when unset, Postgres for `postgresql://…` (or `postgres://…`). On Vercel it is required, because a serverless disk does not keep files. On start the API creates missing tables, adds new columns to an existing `test_records` table, and seeds the reference tables (`reagent_kits`, `substances`, `reference_colours`, `reference_not_detected`, `calibration_patches`, `colour_names`, `reference_sources`, `reference_meta`) when their version changes.

`/api/health` shows what it is connected to, without credentials:

```json
"database": {"dialect": "postgresql", "driver": "psycopg", "host": "…", "database": "drugdb", "connected": true, "records": 28},
"reference": {"version": "2026-12-01-8b7a4cfc62", "kits": 13, "colours": 170}
```

### Signature model

The browser builds the record, canonicalises it (recursive key sort, no whitespace) and signs those bytes with ECDSA P-256 / SHA-256. Sync sends the canonical string itself, so the server verifies the exact bytes. Records from a device with no registered key are stored as *unverified* and checked again whenever `/verify` is called.

## Known limits

- Presumptive only. A colour test indicates; it does not identify. Every positive needs laboratory confirmation, and a saliva strip only estimates blood alcohol.
- Reference colours are the published final colours (NIJ, judged by eye under daylight). Reagent age, pad material, timing and mixtures shift real colours. Measuring your own kits with this app and adding them as a source would tighten the match.
- Calibration assumes the chart's patches have X-Rite's values. A genuine ColorChecker Classic (or Mini / Passport) does. A home print of `reference-card.svg` does not: the printer and paper shift every patch, so the correction carries that error. The chart error shown does not catch it.
- Chart corners are tapped by hand; auto-detection is not implemented.
- The captured photo stays on the device; only its SHA-256 is synced.
- The dashboard map loads live OpenStreetMap tiles; with no venue internet the map is blank (markers and the table still work).
- Clearing site data deletes the device signing key. A new key is generated and registered on the next sync.
