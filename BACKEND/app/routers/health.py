from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.config import JWT_SECRET_DERIVED, JWT_SECRET_GENERATED
from app.database import database_info, get_db
from app.models import Operator, ReagentKit, ReferenceColour, ReferenceMeta, TestRecord

router = APIRouter()


@router.get("/api/health")
def health(db: Session = Depends(get_db)):
    warnings = []
    if JWT_SECRET_GENERATED:
        warnings.append("JWT_SECRET is not set: sign-ins reset whenever the server restarts.")
    if JWT_SECRET_DERIVED:
        warnings.append("JWT_SECRET is not set: derived from DATABASE_URL, so changing the database password "
                        "signs everyone out. Set JWT_SECRET to decouple them.")
    version = db.get(ReferenceMeta, "version")
    return {
        "status": "ok",
        "service": "drug-evidence-api",
        "demo": db.get(Operator, "admin") is not None and db.get(Operator, "OP001") is not None,
        "database": {**database_info(), "connected": True, "records": db.query(TestRecord).count()},
        "reference": {"version": version.value if version else None, "kits": db.query(ReagentKit).count(),
                      "colours": db.query(ReferenceColour).count()},
        "warnings": warnings,
    }
