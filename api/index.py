"""Vercel serverless entry point: the FastAPI backend (BACKEND/app), served at /api/* on the web app's own domain.

vercel.json rewrites /api/* here; the request keeps its original path, so FastAPI's routes match unchanged.
Vercel looks for a module-level `app`, so it is assigned at the top level below.
"""

import json
import re
import sys
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "BACKEND"))


def _startup_failed(exc: Exception):
    """An ASGI app that says why the API could not start, without echoing a connection string or its password."""
    traceback.print_exc()  # full detail in the Vercel function logs
    reason = re.sub(r"\w+://\S+", "<url>", f"{type(exc).__name__}: {exc}")[:400]
    body = json.dumps({"status": "error", "detail": "The API could not start.", "reason": reason}).encode()

    async def failed(scope, receive, send):
        if scope["type"] != "http":
            return
        await send({"type": "http.response.start", "status": 503,
                    "headers": [(b"content-type", b"application/json"), (b"cache-control", b"no-store")]})
        await send({"type": "http.response.body", "body": body})
    return failed


try:
    from app.main import app as _api, init_db

    # Serverless platforms may not run ASGI lifespan events, so create tables and seed the reference data when this
    # function instance starts. init_db() is idempotent: a no-op if lifespan already ran it.
    init_db()
except Exception as _exc:  # noqa: BLE001 - report any startup failure instead of a bare 500
    _api = _startup_failed(_exc)

app = _api
