import time

from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import DATABASE_URL, ON_VERCEL


class Base(DeclarativeBase):
    pass


engine_options: dict = {"pool_pre_ping": True}
if DATABASE_URL.startswith("sqlite"):
    engine_options["connect_args"] = {"check_same_thread": False}
else:
    # Connection poolers (Neon, Supabase, PgBouncer in transaction mode) cannot keep server-side prepared
    # statements between transactions; psycopg would otherwise prepare repeated queries automatically.
    engine_options["connect_args"] = {"prepare_threshold": None}
if ON_VERCEL:
    # A serverless instance can be frozen between requests: hold no idle connections, let the pooler pool.
    engine_options["poolclass"] = NullPool

engine = create_engine(DATABASE_URL, **engine_options)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def add_missing_columns() -> None:
    """create_all() never alters existing tables; add columns introduced after first deploy."""
    columns = {c["name"] for c in inspect(engine).get_columns("test_records")}
    added = {
        "payload_canonical": "TEXT DEFAULT ''",
        "kit": "VARCHAR(64)",
        "substance": "VARCHAR(64)",
        "calibration_error": "FLOAT",
    }
    with engine.begin() as conn:
        for name, ddl in added.items():
            if name not in columns:
                conn.exec_driver_sql(f"ALTER TABLE test_records ADD COLUMN {name} {ddl}")


def database_info() -> dict:
    """Which database this process is connected to, without credentials."""
    url = engine.url
    return {"dialect": url.get_backend_name(), "driver": url.get_driver_name(),
            "host": url.host, "database": (url.database or "").replace("\\", "/").split("/")[-1]}


def wait_for_database(attempts: int = 30, delay: float = 1.0) -> None:
    last_error: Exception | None = None
    for _ in range(attempts):
        try:
            with engine.connect() as conn:
                conn.exec_driver_sql("SELECT 1")
            return
        except Exception as exc:  # noqa: BLE001 — startup retry against Postgres
            last_error = exc
            time.sleep(delay)
    raise RuntimeError(f"Database not reachable: {last_error}") from last_error
