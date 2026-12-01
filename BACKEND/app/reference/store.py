"""Load the colour reference dataset into the database, and read it back out.

The JSON file in this package is the build artefact (scripts/build_reference_data.py). At startup it is written into
the reference_* tables of whatever DATABASE_URL points at (SQLite, Postgres...). Every API answer is assembled from
those tables, so the database is the single source the app and the API read.
"""

from __future__ import annotations

import json
from pathlib import Path

from sqlalchemy.orm import Session

from app.models import (CalibrationPatch, ColourName, NotDetected, ReagentKit, ReferenceColour, ReferenceMeta,
                        ReferenceSource, Substance)

DATA_FILE = Path(__file__).with_name("reference_data.json")
TABLES = (ReferenceSource, ReagentKit, Substance, ReferenceColour, NotDetected, CalibrationPatch, ColourName)
_CACHE: dict = {}  # {'version', 'data'}: the assembled dataset for the version in the database


def _rgb(v) -> str:
    return ",".join(str(int(x)) for x in v)


def _nums(s: str) -> list[float]:
    return [float(x) for x in s.split(",")]


def file_version() -> str:
    return json.loads(DATA_FILE.read_text(encoding="utf-8"))["version"]


def seed_reference(db: Session, force: bool = False) -> bool:
    """Replace the reference tables with the bundled dataset if its version differs. Returns True if it loaded."""
    data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    current = db.get(ReferenceMeta, "version")
    if current is not None and current.value == data["version"] and not force:
        return False

    for table in TABLES:
        db.query(table).delete()
    for s in data["sources"]:
        db.add(ReferenceSource(id=s["id"], title=s["title"], publisher=s["publisher"], year=s.get("year"),
                               url=s.get("url", ""), note=s.get("note", "")))
    for k in data["kits"]:
        db.add(ReagentKit(id=k["id"], nij_code=k.get("nijCode"), name=k["name"], kind=k["kind"],
                          preparation=k.get("preparation", ""), detects=",".join(k.get("detects", []))))
    for s in data["substances"]:
        db.add(Substance(id=s["id"], name=s["name"], group=s["group"], klass=s.get("class", "")))
    for r in data["reactions"]:
        db.add(ReferenceColour(
            id=r["id"], kit_id=r["kit"], substance_id=r["substance"], colour_name=r["colourName"], step=r["step"],
            phase=r.get("phase"), evidence=r["evidence"], source_id=r["source"], munsell=r.get("munsell"),
            iscc_number=r.get("iscc"), srgb=_rgb(r["srgb"]), lab_l=r["lab"][0], lab_a=r["lab"][1], lab_b=r["lab"][2],
            usual=bool(r.get("usual")), limit_ug=r.get("limitUg"), bac=r.get("bac"), note=r.get("note")))
    for n in data["notDetected"]:
        db.add(NotDetected(kit_id=n["kit"], substance_id=n["substance"], source_id=n["source"], note=n.get("note", "")))
    chart = data["chart"]
    for p in chart["patches"]:
        db.add(CalibrationPatch(chart_id=chart["id"], index=p["index"], name=p["name"], row=p["row"], col=p["col"],
                                lab_d50=_rgb_f(p["labD50"]), linear=_rgb_f(p["linear"]), srgb=_rgb(p["srgb"]),
                                lab=_rgb_f(p["lab"])))
    for c in data["iscc"]:
        db.add(ColourName(name=c["name"], srgb=_rgb(c["srgb"]), lab=_rgb_f(c["lab"])))
    meta = {"version": data["version"], "colourSpace": data["colourSpace"], "chartId": chart["id"],
            "chartName": chart["name"], "chartSource": chart["source"]}
    for key, value in meta.items():
        db.merge(ReferenceMeta(key=key, value=value))
    db.commit()
    _CACHE.clear()
    return True


def _rgb_f(v) -> str:
    return ",".join(repr(float(x)) for x in v)


def load_reference(db: Session) -> dict:
    """The full dataset, assembled from the database tables (cached per dataset version)."""
    meta = {m.key: m.value for m in db.query(ReferenceMeta).all()}
    version = meta.get("version")
    if version and _CACHE.get("version") == version:
        return _CACHE["data"]

    kits = []
    for k in db.query(ReagentKit).order_by(ReagentKit.kind.desc(), ReagentKit.nij_code).all():
        kits.append({"id": k.id, "nijCode": k.nij_code, "name": k.name, "kind": k.kind, "preparation": k.preparation,
                     "detects": [d for d in k.detects.split(",") if d]})
    reactions = []
    for r in db.query(ReferenceColour).order_by(ReferenceColour.kit_id, ReferenceColour.substance_id, ReferenceColour.step).all():
        row = {"id": r.id, "kit": r.kit_id, "substance": r.substance_id, "colourName": r.colour_name, "step": r.step,
               "evidence": r.evidence, "source": r.source_id, "srgb": [int(x) for x in r.srgb.split(",")],
               "lab": [r.lab_l, r.lab_a, r.lab_b]}
        for key, value in (("phase", r.phase), ("munsell", r.munsell), ("iscc", r.iscc_number), ("limitUg", r.limit_ug),
                           ("bac", r.bac), ("note", r.note)):
            if value is not None:
                row[key] = value
        if r.usual:
            row["usual"] = True
        reactions.append(row)
    for k in kits:
        k["reactions"] = sum(1 for r in reactions if r["kit"] == k["id"])

    data = {
        "version": version,
        "colourSpace": meta.get("colourSpace", ""),
        "sources": [{"id": s.id, "title": s.title, "publisher": s.publisher, "year": s.year, "url": s.url, "note": s.note}
                    for s in db.query(ReferenceSource).all()],
        "chart": {"id": meta.get("chartId"), "name": meta.get("chartName"), "rows": 4, "cols": 6, "source": meta.get("chartSource"),
                  "patches": [{"index": p.index, "name": p.name, "row": p.row, "col": p.col, "labD50": _nums(p.lab_d50),
                               "linear": _nums(p.linear), "srgb": [int(x) for x in p.srgb.split(",")], "lab": _nums(p.lab)}
                              for p in db.query(CalibrationPatch).order_by(CalibrationPatch.index).all()]},
        "kits": kits,
        "substances": [{"id": s.id, "name": s.name, "group": s.group, "class": s.klass} for s in db.query(Substance).all()],
        "reactions": reactions,
        "notDetected": [{"kit": n.kit_id, "substance": n.substance_id, "source": n.source_id, "note": n.note}
                        for n in db.query(NotDetected).all()],
        "iscc": [{"name": c.name, "srgb": [int(x) for x in c.srgb.split(",")], "lab": _nums(c.lab)} for c in db.query(ColourName).all()],
    }
    _CACHE.update(version=version, data=data)
    return data
