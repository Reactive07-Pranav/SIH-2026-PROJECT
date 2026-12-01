import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    # Naive UTC: callers format as isoformat() + "Z".
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Operator(Base):
    __tablename__ = "operators"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), default="OFFICER")
    badge_number: Mapped[str | None] = mapped_column(String(64), nullable=True)
    department: Mapped[str | None] = mapped_column(String(128), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    operator_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    public_key: Mapped[str] = mapped_column(Text, nullable=False)
    device_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    registered_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class TestRecord(Base):
    __tablename__ = "test_records"

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    timestamp: Mapped[str] = mapped_column(String(64), nullable=False)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    operator_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    device_id: Mapped[str] = mapped_column(String(128), nullable=False)
    image_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    classification: Mapped[str] = mapped_column(String(32), nullable=False)
    delta_e: Mapped[float] = mapped_column(Float, default=0)
    corrected_rgb: Mapped[str] = mapped_column(String(128), default="")
    signature: Mapped[str] = mapped_column(Text, default="")
    signature_valid: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 1 ok, 0 bad, None unverifiable
    payload_canonical: Mapped[str] = mapped_column(Text, default="")  # exact signed bytes
    kit: Mapped[str | None] = mapped_column(String(64), nullable=True)  # reagent kit id (reference data)
    substance: Mapped[str | None] = mapped_column(String(64), nullable=True)  # best-matching substance id
    calibration_error: Mapped[float | None] = mapped_column(Float, nullable=True)  # chart fit, mean CIEDE2000
    received_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class ScanHistory(Base):
    __tablename__ = "scan_history"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    operator_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(128), nullable=False)
    classification: Mapped[str] = mapped_column(String(32), nullable=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    mean_rgb: Mapped[str] = mapped_column(String(64), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


# ── Colour reference data (seeded from app/reference/reference_data.json, served at /api/reference) ──────────────


class ReferenceSource(Base):
    __tablename__ = "reference_sources"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    publisher: Mapped[str] = mapped_column(Text, default="")
    year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    url: Mapped[str] = mapped_column(Text, default="")
    note: Mapped[str] = mapped_column(Text, default="")


class ReagentKit(Base):
    __tablename__ = "reagent_kits"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    nij_code: Mapped[str | None] = mapped_column(String(16), nullable=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # drug | alcohol
    preparation: Mapped[str] = mapped_column(Text, default="")
    detects: Mapped[str] = mapped_column(Text, default="")  # comma-separated


class Substance(Base):
    __tablename__ = "substances"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    group: Mapped[str] = mapped_column("substance_group", String(16), nullable=False)  # drug | other
    klass: Mapped[str] = mapped_column("substance_class", String(64), default="")


class ReferenceColour(Base):
    """One expected final colour for a substance with a reagent."""

    __tablename__ = "reference_colours"

    id: Mapped[str] = mapped_column(String(160), primary_key=True)
    kit_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    substance_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    colour_name: Mapped[str] = mapped_column(String(64), nullable=False)
    step: Mapped[int] = mapped_column(Integer, default=1)
    phase: Mapped[str | None] = mapped_column(String(32), nullable=True)
    evidence: Mapped[str] = mapped_column(String(16), nullable=False)  # munsell | named | interpolated
    source_id: Mapped[str] = mapped_column(String(64), nullable=False)
    munsell: Mapped[str | None] = mapped_column(String(32), nullable=True)
    iscc_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    srgb: Mapped[str] = mapped_column(String(16), nullable=False)  # "r,g,b"
    lab_l: Mapped[float] = mapped_column(Float, nullable=False)
    lab_a: Mapped[float] = mapped_column(Float, nullable=False)
    lab_b: Mapped[float] = mapped_column(Float, nullable=False)
    usual: Mapped[bool] = mapped_column(Boolean, default=False)
    limit_ug: Mapped[float | None] = mapped_column(Float, nullable=True)
    bac: Mapped[float | None] = mapped_column(Float, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)


class NotDetected(Base):
    __tablename__ = "reference_not_detected"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    kit_id: Mapped[str] = mapped_column(String(64), nullable=False)
    substance_id: Mapped[str] = mapped_column(String(64), nullable=False)
    source_id: Mapped[str] = mapped_column(String(64), nullable=False)
    note: Mapped[str] = mapped_column(Text, default="")


class CalibrationPatch(Base):
    __tablename__ = "calibration_patches"

    chart_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    index: Mapped[int] = mapped_column("patch_index", Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    row: Mapped[int] = mapped_column("patch_row", Integer, nullable=False)
    col: Mapped[int] = mapped_column("patch_col", Integer, nullable=False)
    lab_d50: Mapped[str] = mapped_column(String(64), nullable=False)
    linear: Mapped[str] = mapped_column(String(96), nullable=False)
    srgb: Mapped[str] = mapped_column(String(16), nullable=False)
    lab: Mapped[str] = mapped_column(String(64), nullable=False)


class ColourName(Base):
    __tablename__ = "colour_names"

    name: Mapped[str] = mapped_column(String(64), primary_key=True)
    srgb: Mapped[str] = mapped_column(String(16), nullable=False)
    lab: Mapped[str] = mapped_column(String(64), nullable=False)


class ReferenceMeta(Base):
    __tablename__ = "reference_meta"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(Text, nullable=False)
