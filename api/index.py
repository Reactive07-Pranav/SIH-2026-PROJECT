"""Vercel serverless entry point: the FastAPI backend (BACKEND/app), served at /api/* on the web app's own domain.

vercel.json rewrites /api/* here; the request keeps its original path, so FastAPI's routes match unchanged.
"""

import json
import re
import sys
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "BACKEND"))

try:
    from app.main import app, init_db

    # Serverless platforms may not run ASGI lifespan events, so create tables and seed the reference data when this
    # function instance starts. init_db() is idempotent: a no-op if lifespan already ran it.
    init_db()
except Exception as exc:  # noqa: BLE001 - report any startup failure instead of a bare 500
    traceback.print_exc()  # full detail in the Vercel function logs
    # Say why on every request, without echoing a connection string (and its password) back to the caller.
    _reason = re.sub(r"\w+://\S+", "<url>", f"{type(exc).__name__}: {exc}")[:400]
    _body = json.dumps({"status": "error", "detail": "The API could not start.", "reason": _reason}).encode()

    async def app(scope, receive, send):  # minimal ASGI app
        if scope["type"] != "http":
            return
        await send({"type": "http.response.start", "status": 503,
                    "headers": [(b"content-type", b"application/json"), (b"cache-control", b"no-store")]})
        await send({"type": "http.response.body", "body": _body})

__all__ = ["app"]
