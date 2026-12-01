from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.reference.colorimetry import srgb8_to_lab
from app.reference.identify import MATCH_MAX, WINDOW, identify
from app.reference.store import load_reference

router = APIRouter()


@router.get("/api/reference")
def reference(request: Request, response: Response, db: Session = Depends(get_db)):
    """Kits, reference reaction colours, calibration chart and colour names, read from the database.

    Public and read-only: it holds published reference data only, and the app caches it for offline use.
    """
    data = load_reference(db)
    if not data.get("version"):
        raise HTTPException(status_code=503, detail="Reference data not loaded")
    etag = f'"{data["version"]}"'
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers={"ETag": etag})
    response.headers["ETag"] = etag
    response.headers["Cache-Control"] = "public, max-age=300"
    return {**data, "thresholds": {"matchMax": MATCH_MAX, "window": WINDOW}}


@router.get("/api/reference/kits")
def kits(db: Session = Depends(get_db)):
    data = load_reference(db)
    return {"version": data["version"], "kits": data["kits"]}


class IdentifyRequest(BaseModel):
    kit: str
    rgb: list[float] = Field(min_length=3, max_length=3)
    calibrationError: float = 0.0


@router.post("/api/reference/identify")
def identify_colour(body: IdentifyRequest, db: Session = Depends(get_db)):
    """Match an (already colour-corrected) sRGB colour against one kit. Same method the app runs on the device."""
    data = load_reference(db)
    subs = {s["id"]: s for s in data["substances"]}
    try:
        return identify(srgb8_to_lab(body.rgb), body.kit, data["reactions"], subs, body.calibrationError)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
