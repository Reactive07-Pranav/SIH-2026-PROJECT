import hashlib
import hmac
import logging
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

# Vercel sets VERCEL=1 in its builds and functions: many short-lived instances, a read-only disk.
ON_VERCEL = bool(os.getenv("VERCEL"))

BACKEND_PORT = int(os.getenv("BACKEND_PORT", "8000"))
SEED_DEMO = os.getenv("SEED_DEMO", "").lower() in ("1", "true", "yes")

def _find_database_url() -> tuple[str, str]:
    """DATABASE_URL, else POSTGRES_URL, else any variable holding a Postgres URL.

    Vercel's Neon/Supabase integrations name their variables after an optional prefix (STORAGE_URL, NEON_DATABASE_URL,
    ...), so a database connected with a prefix is still found. Pooled URLs win over *_UNPOOLED / *_NON_POOLING.
    """
    for name in ("DATABASE_URL", "POSTGRES_URL"):
        if os.getenv(name):
            return name, os.environ[name]
    found = sorted((name for name, value in os.environ.items() if value.startswith(("postgres://", "postgresql://"))),
                   key=lambda n: ("UNPOOLED" in n or "NON_POOLING" in n, n))
    return (found[0], os.environ[found[0]]) if found else ("", "")


DATABASE_URL_SOURCE, DATABASE_URL = _find_database_url()
if not DATABASE_URL:
    if ON_VERCEL:
        # A serverless disk is wiped between instances: SQLite there would silently lose every record.
        raise RuntimeError("No Postgres URL in this deployment's environment variables (DATABASE_URL or any "
                           "postgres:// value). Connect the Neon database to the Production environment "
                           "(Storage -> database -> Connect Project), then redeploy. See DEPLOY.md.")
    DATABASE_URL = "sqlite:///./drugdb.sqlite"
if DATABASE_URL.startswith("postgres://"):  # Render/Heroku style; SQLAlchemy 2 needs postgresql://
    DATABASE_URL = "postgresql://" + DATABASE_URL[len("postgres://"):]

JWT_SECRET = os.getenv("JWT_SECRET", "")
JWT_SECRET_GENERATED = False   # random per process: sign-ins reset on restart
JWT_SECRET_DERIVED = False     # derived from DATABASE_URL: stable across serverless instances
if not JWT_SECRET and ON_VERCEL:
    # Each serverless instance would otherwise pick its own random secret and reject the others' tokens.
    # The database URL is already a server-only secret, so a key derived from it is as private as the data.
    JWT_SECRET = hmac.new(DATABASE_URL.encode(), b"field-evidence-logger/jwt", hashlib.sha256).hexdigest()
    JWT_SECRET_DERIVED = True
elif not JWT_SECRET:
    # Never fall back to a known string: anyone could mint supervisor tokens.
    JWT_SECRET = secrets.token_urlsafe(48)
    JWT_SECRET_GENERATED = True
    logging.getLogger("uvicorn.error").warning(
        "JWT_SECRET not set; using a random per-process secret (tokens reset on restart)."
    )
JWT_EXPIRES_MINUTES = int(os.getenv("JWT_EXPIRES_MINUTES", "1440"))
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]
# Matches Vercel production + preview URLs, which change per deploy, e.g. https://sih-2026-project[a-z0-9-]*\.vercel\.app
CORS_ORIGIN_REGEX = os.getenv("CORS_ORIGIN_REGEX") or None
FRONTEND_DIST = Path(os.getenv("FRONTEND_DIST", "")).expanduser() if os.getenv("FRONTEND_DIST") else None
MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))


def cors_origin_list() -> list[str]:
    return CORS_ORIGINS or ["http://localhost:5173"]
