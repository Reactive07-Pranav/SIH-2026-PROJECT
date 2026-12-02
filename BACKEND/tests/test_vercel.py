"""The Vercel deployment: api/index.py serves the same app, and the serverless-only config rules hold."""

import os
import runpy
import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "BACKEND"


def test_vercel_entry_point_serves_the_api():
    module = runpy.run_path(str(ROOT / "api" / "index.py"))
    with TestClient(module["app"]) as c:
        res = c.get("/api/health")
    assert res.status_code == 200
    assert res.json()["reference"]["colours"] > 100


def _config_on_vercel(**env: str) -> subprocess.CompletedProcess:
    # Empty values count as set, so a developer's local .env cannot fill them in.
    full = {**os.environ, "VERCEL": "1", "DATABASE_URL": "", "POSTGRES_URL": "", "JWT_SECRET": "", **env}
    code = "from app import config; print(config.JWT_SECRET, config.JWT_SECRET_DERIVED)"
    return subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=full, capture_output=True, text=True)


def test_vercel_refuses_to_run_without_a_database():
    out = _config_on_vercel()
    assert out.returncode != 0 and "No Postgres URL" in out.stderr


def test_vercel_jwt_secret_is_the_same_on_every_instance():
    url = "postgresql://user:pass@db.example/evidence"
    first, second = _config_on_vercel(DATABASE_URL=url), _config_on_vercel(POSTGRES_URL=url)
    assert first.returncode == 0, first.stderr
    secret, derived = first.stdout.split()
    assert derived == "True" and len(secret) == 64
    assert second.stdout == first.stdout          # another instance (or POSTGRES_URL) signs identically
    assert url not in first.stdout                 # the database URL itself is never the key


def test_root_requirements_match_backend():
    """Vercel installs the function's packages from the root file, which cannot include the backend's."""
    def pins(path: Path) -> list[str]:
        return sorted(line.strip() for line in path.read_text().splitlines() if line.strip() and not line.startswith("#"))
    assert pins(ROOT / "requirements.txt") == pins(BACKEND / "requirements.txt")


def test_vercel_finds_a_prefixed_database_variable():
    """Neon connected with a prefix names its variables e.g. STORAGE_URL; the pooled one is used."""
    url = "postgresql://user:pass@db.example/evidence"
    code = "from app import config; print(config.DATABASE_URL_SOURCE)"
    env = {**os.environ, "VERCEL": "1", "DATABASE_URL": "", "POSTGRES_URL": "", "JWT_SECRET": "",
           "STORAGE_URL_UNPOOLED": url + "?direct", "STORAGE_URL": url}
    out = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env, capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip() == "STORAGE_URL"
