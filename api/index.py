"""Vercel serverless entry point: the FastAPI backend (BACKEND/app), served at /api/* on the web app's own domain.

vercel.json rewrites /api/* here; the request keeps its original path, so FastAPI's routes match unchanged.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "BACKEND"))

from app.main import app, init_db  # noqa: E402

# Serverless platforms may not run ASGI lifespan events, so create tables and seed the reference data when this
# function instance starts. init_db() is idempotent: a no-op if lifespan already ran it.
init_db()

__all__ = ["app"]
