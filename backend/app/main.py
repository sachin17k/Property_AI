"""Property AI FastAPI application."""

import asyncio
import secrets
import uuid
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .config import get_settings
from .db import get_db
from .models import (
    LEGAL_DISCLAIMER,
    AnalysisJobRecord,
    ApprovalRecord,
    ApproveRequest,
    ComponentAssessment,
    FindingStatus,
    InspectionCreate,
    InspectionRecord,
    InspectionStatus,
    InspectionUpdate,
    LoginRequest,
    PhotoRecord,
    RedactionBox,
    RegisterRequest,
    UserPublic,
    build_default_components,
    utc_now_iso,
)
from .security import (
    CSRF_COOKIE_NAME,
    DEFAULT_WORKSPACE_USER_ID,
    SESSION_COOKIE_NAME,
    create_session_token,
    enforce_rate_limit,
    get_current_user,
    hash_password,
    verify_csrf,
    verify_password,
)
from .services.ai_service import merge_ai_draft_preserving_human_edits, run_gemini_analysis
from .services.demo_fixtures import create_demo_inspection
from .services.export_service import build_json_export, build_pdf_export
from .services.media import (
    delete_inspection_media,
    delete_photo_media,
    load_bytes,
    redact_stored_photo,
    rotate_stored_photo,
    validate_and_process_upload,
)
from .services.providers import (
    enrich_location_context,
    geocode_search,
    get_providers_status,
    test_provider_connection,
)


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


_upload_lock = asyncio.Lock()
_active_uploads = 0
_analysis_start_lock = asyncio.Lock()


@asynccontextmanager
async def _upload_slot():
    """Bound simultaneous upload processing per process and report retryable overload clearly."""
    global _active_uploads
    async with _upload_lock:
        limit = max(1, get_settings().max_concurrent_uploads)
        if _active_uploads >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many concurrent uploads (limit {limit}). Please retry in a moment.",
            )
        _active_uploads += 1
    try:
        yield
    finally:
        async with _upload_lock:
            _active_uploads = max(0, _active_uploads - 1)


def _recover_stale_jobs(max_age_seconds: int | None = None) -> int:
    """Fail active jobs whose heartbeat has gone stale.

    A grace window prevents a second worker that starts or restarts alongside a healthy
    worker from failing jobs that are still making progress.
    """
    db = get_db()
    cfg = get_settings()
    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()
    cutoff = now_dt - timedelta(seconds=cfg.stale_job_seconds if max_age_seconds is None else max_age_seconds)
    stale_statuses = ["queued", "validating", "analyzing", "repairing"]
    stale = list(db.analysis_jobs.find({"status": {"$in": stale_statuses}}))
    recovered = 0
    for job in stale:
        updated = _parse_iso(job.get("updated_at"))
        if updated is not None and updated > cutoff:
            continue
        db.analysis_jobs.update_one(
            {"id": job["id"]},
            {
                "$set": {
                    "status": "failed",
                    "error": "Worker restarted or stopped heartbeating during analysis. Please retry.",
                    "message": "Interrupted analysis recovered after worker restart.",
                    "updated_at": now,
                }
            },
        )
        db.inspections.update_one(
            {"id": job["inspection_id"], "status": InspectionStatus.ANALYZING.value},
            {"$set": {"status": InspectionStatus.DRAFT.value, "updated_at": now}},
        )
        recovered += 1
    return recovered


def _purge_expired_inspections() -> int:
    """Apply configured retention by deleting inspections older than RETENTION_DAYS."""
    cfg = get_settings()
    if cfg.retention_days <= 0:
        return 0
    db = get_db()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=cfg.retention_days)).isoformat()
    expired = list(db.inspections.find({"updated_at": {"$lt": cutoff}}, {"id": 1, "photos": 1, "_id": 0}))
    for doc in expired:
        inspection_id = doc["id"]
        db.inspections.delete_one({"id": inspection_id})
        db.analysis_jobs.delete_many({"inspection_id": inspection_id})
        db.audit_logs.delete_many({"inspection_id": inspection_id})
        db.inspection_revisions.delete_many({"inspection_id": inspection_id})
        delete_inspection_media(inspection_id)
    return len(expired)


async def _maintenance_loop() -> None:
    while True:
        await asyncio.sleep(15)
        try:
            _recover_stale_jobs()
            _purge_expired_inspections()
        except Exception:
            # Maintenance must never take down the API; the next tick retries.
            continue


@asynccontextmanager
async def lifespan(_app: FastAPI):
    get_db()
    _recover_stale_jobs()
    _purge_expired_inspections()
    sweeper = asyncio.create_task(_maintenance_loop())
    try:
        yield
    finally:
        sweeper.cancel()
        with suppress(asyncio.CancelledError):
            await sweeper


settings = get_settings()
app = FastAPI(title=settings.app_name, version=settings.app_version, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _set_auth_cookies(response: Response, user_id: str) -> str:
    csrf = secrets.token_urlsafe(24)
    token = create_session_token(user_id, csrf)
    cfg = get_settings()
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=cfg.cookie_secure,
        max_age=cfg.session_ttl_seconds,
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf,
        httponly=False,
        samesite="lax",
        secure=cfg.cookie_secure,
        max_age=cfg.session_ttl_seconds,
        path="/",
    )
    return csrf


def _get_owned_inspection(inspection_id: str, user_id: str) -> InspectionRecord:
    db = get_db()
    doc = db.inspections.find_one({"id": inspection_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")
    if user_id != DEFAULT_WORKSPACE_USER_ID and doc.get("owner_id") != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    return InspectionRecord(**doc)


def _invalidate_evidence_for_photo(components: list[ComponentAssessment], photo_id: str) -> list[ComponentAssessment]:
    """Flag components/defects referencing a modified/removed photo so human reviewers re-verify."""
    updated: list[ComponentAssessment] = []
    for comp in components:
        c = comp.model_copy(deep=True)
        affected = photo_id in c.evidence_ids or any(photo_id in d.evidence_ids for d in c.defects)
        if affected:
            c.evidence_invalidated = True
            if c.status == FindingStatus.ACCEPTED:
                c.status = FindingStatus.PENDING
            c.evidence_ids = [pid for pid in c.evidence_ids if pid != photo_id]
            for d in c.defects:
                if photo_id in d.evidence_ids:
                    d.evidence_ids = [pid for pid in d.evidence_ids if pid != photo_id]
                    if d.status == FindingStatus.ACCEPTED:
                        d.status = FindingStatus.PENDING
        updated.append(c)
    return updated


def _record_audit(inspection_id: str, actor_id: str, action: str, details: dict[str, Any]) -> None:
    get_db().audit_logs.insert_one({
        "id": f"aud_{uuid.uuid4().hex[:12]}",
        "inspection_id": inspection_id,
        "actor_id": actor_id,
        "action": action,
        "details": details,
        "created_at": utc_now_iso(),
    })


def _validate_component_references(components: list[ComponentAssessment], photos: list[PhotoRecord]) -> None:
    """Reject human edits that reference unowned photos or duplicate defect IDs."""
    owned_photo_ids = {p.photo_id for p in photos}
    seen_defects: set[str] = set()
    for comp in components:
        for pid in comp.evidence_ids:
            if pid not in owned_photo_ids:
                raise HTTPException(status_code=422, detail=f"Unowned photo reference '{pid}' in {comp.component_key}.")
        for defect in comp.defects:
            if defect.id in seen_defects:
                raise HTTPException(status_code=422, detail=f"Duplicate defect id '{defect.id}'.")
            seen_defects.add(defect.id)
            for pid in defect.evidence_ids:
                if pid not in owned_photo_ids:
                    raise HTTPException(status_code=422, detail=f"Unowned photo reference '{pid}' in defect '{defect.title}'.")


def _archive_revision(insp: InspectionRecord, snapshot: dict[str, Any] | None = None) -> None:
    """Store an immutable snapshot for an inspection revision."""
    db = get_db()
    data = snapshot if snapshot is not None else insp.model_dump(exclude={"frozen_snapshot"})
    db.inspection_revisions.update_one(
        {"inspection_id": insp.id, "revision": insp.revision},
        {
            "$setOnInsert": {
                "inspection_id": insp.id,
                "revision": insp.revision,
                "snapshot": data,
                "created_at": utc_now_iso(),
            }
        },
        upsert=True,
    )


def _load_revision_record(inspection_id: str, user_id: str, revision: int | None) -> InspectionRecord:
    """Return the current record or an archived immutable revision snapshot owned by the user."""
    current = _get_owned_inspection(inspection_id, user_id)
    if revision is None or revision == current.revision:
        if current.status == InspectionStatus.APPROVED and current.frozen_snapshot:
            return InspectionRecord.model_validate(current.frozen_snapshot)
        return current
    archived = get_db().inspection_revisions.find_one(
        {"inspection_id": inspection_id, "revision": revision},
        {"_id": 0},
    )
    if not archived:
        raise HTTPException(status_code=404, detail=f"Revision {revision} not found.")
    return InspectionRecord.model_validate(archived["snapshot"])


@app.get("/api/health")
def health() -> dict[str, Any]:
    cfg = get_settings()
    return {
        "status": "ok",
        "service": cfg.app_name,
        "version": cfg.app_version,
        "limits": {
            "min_photos": cfg.min_photos_per_inspection,
            "max_photos": cfg.max_photos_per_inspection,
            "max_photo_size_mb": cfg.max_photo_size_mb,
            "max_photo_pixels": cfg.max_photo_pixels,
            "max_concurrent_uploads": cfg.max_concurrent_uploads,
            "allowed_mime_types": ["image/jpeg", "image/png", "image/webp"],
        },
        "disclaimer": LEGAL_DISCLAIMER,
    }


# ---------------- Auth ----------------
@app.post("/api/auth/register")
def register(payload: RegisterRequest, request: Request, response: Response) -> dict[str, Any]:
    enforce_rate_limit(request, "auth", 15, 60)
    db = get_db()
    email = payload.email.strip().lower()
    if db.users.find_one({"email": email}):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    now = utc_now_iso()
    user_doc = {
        "id": f"usr_{uuid.uuid4().hex[:12]}",
        "email": email,
        "full_name": payload.full_name.strip(),
        "password_hash": hash_password(payload.password),
        "created_at": now,
    }
    db.users.insert_one(user_doc)
    csrf = _set_auth_cookies(response, user_doc["id"])
    return {
        "user": UserPublic(id=user_doc["id"], email=email, full_name=user_doc["full_name"], created_at=now),
        "csrf_token": csrf,
    }


@app.post("/api/auth/login")
def login(payload: LoginRequest, request: Request, response: Response) -> dict[str, Any]:
    enforce_rate_limit(request, "auth", 20, 60)
    db = get_db()
    email = payload.email.strip().lower()
    user_doc = db.users.find_one({"email": email})
    if not user_doc or not verify_password(payload.password, user_doc.get("password_hash", "")):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    csrf = _set_auth_cookies(response, user_doc["id"])
    return {
        "user": UserPublic(
            id=user_doc["id"],
            email=user_doc["email"],
            full_name=user_doc["full_name"],
            created_at=user_doc["created_at"],
        ),
        "csrf_token": csrf,
    }


@app.post("/api/auth/logout", dependencies=[Depends(verify_csrf)])
def logout(response: Response) -> dict[str, bool]:
    response.delete_cookie(SESSION_COOKIE_NAME, path="/")
    response.delete_cookie(CSRF_COOKIE_NAME, path="/")
    return {"ok": True}


@app.get("/api/auth/me")
def me(request: Request, user: UserPublic = Depends(get_current_user)) -> dict[str, Any]:
    return {"user": user, "csrf_token": request.cookies.get(CSRF_COOKIE_NAME, "")}


# ---------------- Providers ----------------
@app.get("/api/providers/status")
def providers_status(_user: UserPublic = Depends(get_current_user)) -> dict[str, Any]:
    return get_providers_status()


@app.post("/api/providers/test/{provider}", dependencies=[Depends(verify_csrf)])
async def providers_test(provider: str, _user: UserPublic = Depends(get_current_user)) -> dict[str, Any]:
    return await test_provider_connection(provider)


@app.get("/api/providers/geocode")
async def providers_geocode(q: str = Query(min_length=2, max_length=200), _user: UserPublic = Depends(get_current_user)) -> dict[str, Any]:
    return await geocode_search(q)


class EnrichLocationRequest(BaseModel):
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)
    formatted_address: str = Field(default="", max_length=300)


@app.post("/api/providers/enrich", dependencies=[Depends(verify_csrf)])
async def providers_enrich(payload: EnrichLocationRequest, _user: UserPublic = Depends(get_current_user)) -> dict[str, Any]:
    loc = await enrich_location_context(payload.lat, payload.lng, payload.formatted_address)
    return loc.model_dump()


# ---------------- Inspections ----------------
@app.get("/api/inspections")
def list_inspections(
    q: str = "",
    status_filter: str = "",
    user: UserPublic = Depends(get_current_user),
) -> dict[str, Any]:
    db = get_db()
    query_filter = {} if user.id == DEFAULT_WORKSPACE_USER_ID else {"owner_id": user.id}
    all_docs = list(db.inspections.find(query_filter, {"_id": 0}).sort("updated_at", -1))

    counts = {"total": len(all_docs), "draft": 0, "analyzing": 0, "in_review": 0, "approved": 0}
    for d in all_docs:
        st = d.get("status", "draft")
        if st in counts:
            counts[st] += 1

    filtered = all_docs
    if status_filter:
        filtered = [d for d in filtered if d.get("status") == status_filter]
    if q.strip():
        needle = q.strip().lower()
        filtered = [
            d for d in filtered
            if needle in d.get("property", {}).get("name", "").lower()
            or needle in d.get("property", {}).get("address", "").lower()
            or needle in d.get("id", "").lower()
        ]

    return {"items": filtered, "counts": counts}


@app.post("/api/inspections", status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_csrf)])
def create_inspection(payload: InspectionCreate, user: UserPublic = Depends(get_current_user)) -> InspectionRecord:
    now = utc_now_iso()
    record = InspectionRecord(
        id=f"insp_{uuid.uuid4().hex[:12]}",
        owner_id=user.id,
        is_demo=False,
        provenance_mode="live",
        property=payload.property,
        location=payload.location or InspectionRecord.model_fields["location"].default_factory(),
        components=build_default_components(),
        created_at=now,
        updated_at=now,
    )
    get_db().inspections.insert_one(record.model_dump())
    _record_audit(record.id, user.id, "inspection_created", {"revision": 1})
    return record


@app.post("/api/inspections/demo", status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_csrf)])
def create_demo(user: UserPublic = Depends(get_current_user)) -> InspectionRecord:
    cfg = get_settings()
    if not cfg.demo_mode_enabled:
        raise HTTPException(status_code=403, detail="Offline demo mode is disabled.")
    record = create_demo_inspection(user.id)
    get_db().inspections.insert_one(record.model_dump())
    _record_audit(record.id, user.id, "demo_created", {"provenance_mode": "offline_demo"})
    return record


@app.get("/api/inspections/{inspection_id}")
def get_inspection(inspection_id: str, user: UserPublic = Depends(get_current_user)) -> InspectionRecord:
    return _get_owned_inspection(inspection_id, user.id)


@app.patch("/api/inspections/{inspection_id}", dependencies=[Depends(verify_csrf)])
def update_inspection(
    inspection_id: str,
    payload: InspectionUpdate,
    user: UserPublic = Depends(get_current_user),
) -> InspectionRecord:
    current = _get_owned_inspection(inspection_id, user.id)
    if current.status == InspectionStatus.APPROVED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Approved revision is frozen. Create a new revision before making edits.",
        )
    if payload.expected_version is not None and payload.expected_version != current.version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Revision conflict: expected version {payload.expected_version}, current is {current.version}.",
        )

    updates: dict[str, Any] = {"version": current.version + 1, "updated_at": utc_now_iso()}
    if payload.property is not None:
        updates["property"] = payload.property.model_dump()
    if payload.location is not None:
        updates["location"] = payload.location.model_dump()
    if payload.components is not None:
        _validate_component_references(payload.components, current.photos)
        updates["components"] = [c.model_dump() for c in payload.components]
    if payload.ai_consent_given is not None:
        updates["ai_consent_given"] = payload.ai_consent_given
        updates["ai_consent_at"] = payload.ai_consent_at or utc_now_iso()

    get_db().inspections.update_one({"id": inspection_id}, {"$set": updates})
    if payload.components is not None:
        _record_audit(inspection_id, user.id, "components_edited", {"version": updates["version"]})
    return _get_owned_inspection(inspection_id, user.id)


@app.delete("/api/inspections/{inspection_id}", dependencies=[Depends(verify_csrf)])
def delete_inspection(inspection_id: str, user: UserPublic = Depends(get_current_user)) -> dict[str, bool]:
    _get_owned_inspection(inspection_id, user.id)
    db = get_db()
    db.inspections.delete_one({"id": inspection_id, "owner_id": user.id})
    db.analysis_jobs.delete_many({"inspection_id": inspection_id})
    db.audit_logs.delete_many({"inspection_id": inspection_id})
    db.inspection_revisions.delete_many({"inspection_id": inspection_id})
    delete_inspection_media(inspection_id)
    return {"deleted": True}


# ---------------- Photos ----------------
@app.post("/api/inspections/{inspection_id}/photos", dependencies=[Depends(verify_csrf)])
async def upload_photo(
    inspection_id: str,
    request: Request,
    file: UploadFile = File(...),
    category: str = Form("Exterior"),
    caption: str = Form(""),
    user: UserPublic = Depends(get_current_user),
) -> InspectionRecord:
    enforce_rate_limit(request, "upload", 30, 60)
    insp = _get_owned_inspection(inspection_id, user.id)
    if insp.status == InspectionStatus.APPROVED:
        raise HTTPException(status_code=409, detail="Approved revision is frozen. Create a new revision first.")

    async with _upload_slot():
        raw = await file.read(get_settings().max_photo_bytes + 1)
        existing_hashes = [p.sha256 for p in insp.photos]
        photo = validate_and_process_upload(
            inspection_id=inspection_id,
            filename=file.filename or "upload.jpg",
            raw_bytes=raw,
            category=category,
            caption=caption,
            existing_hashes=existing_hashes,
            existing_count=len(insp.photos),
        )
        new_photos = [*insp.photos, photo]
        get_db().inspections.update_one(
            {"id": inspection_id},
            {"$set": {"photos": [p.model_dump() for p in new_photos], "version": insp.version + 1, "updated_at": utc_now_iso()}},
        )
        _record_audit(inspection_id, user.id, "photo_uploaded", {"photo_id": photo.photo_id})
        return _get_owned_inspection(inspection_id, user.id)


class PhotoRotateRequest(BaseModel):
    degrees: int = 90


@app.post("/api/inspections/{inspection_id}/photos/{photo_id}/rotate", dependencies=[Depends(verify_csrf)])
def rotate_photo(
    inspection_id: str,
    photo_id: str,
    payload: PhotoRotateRequest,
    user: UserPublic = Depends(get_current_user),
) -> InspectionRecord:
    insp = _get_owned_inspection(inspection_id, user.id)
    if insp.status == InspectionStatus.APPROVED:
        raise HTTPException(status_code=409, detail="Approved revision is frozen.")
    new_photos: list[PhotoRecord] = []
    found = False
    for p in insp.photos:
        if p.photo_id == photo_id:
            new_photos.append(rotate_stored_photo(p, payload.degrees))
            found = True
        else:
            new_photos.append(p)
    if not found:
        raise HTTPException(status_code=404, detail="Photo not found.")
    comps = _invalidate_evidence_for_photo(insp.components, photo_id)
    get_db().inspections.update_one(
        {"id": inspection_id},
        {
            "$set": {
                "photos": [p.model_dump() for p in new_photos],
                "components": [c.model_dump() for c in comps],
                "version": insp.version + 1,
                "updated_at": utc_now_iso(),
            }
        },
    )
    _record_audit(inspection_id, user.id, "photo_rotated", {"photo_id": photo_id, "degrees": payload.degrees})
    return _get_owned_inspection(inspection_id, user.id)


class PhotoRedactRequest(BaseModel):
    boxes: list[RedactionBox]


@app.post("/api/inspections/{inspection_id}/photos/{photo_id}/redact", dependencies=[Depends(verify_csrf)])
def redact_photo(
    inspection_id: str,
    photo_id: str,
    payload: PhotoRedactRequest,
    user: UserPublic = Depends(get_current_user),
) -> InspectionRecord:
    insp = _get_owned_inspection(inspection_id, user.id)
    if insp.status == InspectionStatus.APPROVED:
        raise HTTPException(status_code=409, detail="Approved revision is frozen.")
    new_photos: list[PhotoRecord] = []
    found = False
    for p in insp.photos:
        if p.photo_id == photo_id:
            new_photos.append(redact_stored_photo(p, payload.boxes))
            found = True
        else:
            new_photos.append(p)
    if not found:
        raise HTTPException(status_code=404, detail="Photo not found.")
    comps = _invalidate_evidence_for_photo(insp.components, photo_id)
    get_db().inspections.update_one(
        {"id": inspection_id},
        {
            "$set": {
                "photos": [p.model_dump() for p in new_photos],
                "components": [c.model_dump() for c in comps],
                "version": insp.version + 1,
                "updated_at": utc_now_iso(),
            }
        },
    )
    _record_audit(inspection_id, user.id, "photo_redacted", {"photo_id": photo_id, "boxes": len(payload.boxes)})
    return _get_owned_inspection(inspection_id, user.id)


class ReorderPhotosRequest(BaseModel):
    photo_ids: list[str]


@app.post("/api/inspections/{inspection_id}/photos/reorder", dependencies=[Depends(verify_csrf)])
def reorder_photos(
    inspection_id: str,
    payload: ReorderPhotosRequest,
    user: UserPublic = Depends(get_current_user),
) -> InspectionRecord:
    insp = _get_owned_inspection(inspection_id, user.id)
    by_id = {p.photo_id: p for p in insp.photos}
    if set(payload.photo_ids) != set(by_id.keys()):
        raise HTTPException(status_code=400, detail="photo_ids must match existing inspection photos.")
    reordered = [by_id[pid].model_copy(update={"order_index": idx}) for idx, pid in enumerate(payload.photo_ids)]
    get_db().inspections.update_one(
        {"id": inspection_id},
        {"$set": {"photos": [p.model_dump() for p in reordered], "version": insp.version + 1, "updated_at": utc_now_iso()}},
    )
    return _get_owned_inspection(inspection_id, user.id)


@app.delete("/api/inspections/{inspection_id}/photos/{photo_id}", dependencies=[Depends(verify_csrf)])
def delete_photo(inspection_id: str, photo_id: str, user: UserPublic = Depends(get_current_user)) -> InspectionRecord:
    insp = _get_owned_inspection(inspection_id, user.id)
    if insp.status == InspectionStatus.APPROVED:
        raise HTTPException(status_code=409, detail="Approved revision is frozen.")
    target = next((p for p in insp.photos if p.photo_id == photo_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Photo not found.")
    remaining = [p for p in insp.photos if p.photo_id != photo_id]
    reindexed = [p.model_copy(update={"order_index": idx}) for idx, p in enumerate(remaining)]
    comps = _invalidate_evidence_for_photo(insp.components, photo_id)
    get_db().inspections.update_one(
        {"id": inspection_id},
        {
            "$set": {
                "photos": [p.model_dump() for p in reindexed],
                "components": [c.model_dump() for c in comps],
                "version": insp.version + 1,
                "updated_at": utc_now_iso(),
            }
        },
    )
    delete_photo_media(target)
    _record_audit(inspection_id, user.id, "photo_deleted", {"photo_id": photo_id})
    return _get_owned_inspection(inspection_id, user.id)


@app.get("/api/inspections/{inspection_id}/photos/{photo_id}/file")
def get_photo_file(inspection_id: str, photo_id: str, user: UserPublic = Depends(get_current_user)) -> Response:
    insp = _get_owned_inspection(inspection_id, user.id)
    photo = next((p for p in insp.photos if p.photo_id == photo_id), None)
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found.")
    data = load_bytes(photo.storage_key)
    return Response(content=data, media_type=photo.mime_type, headers={"Cache-Control": "private, max-age=300"})


@app.get("/api/inspections/{inspection_id}/photos/{photo_id}/thumb")
def get_photo_thumb(inspection_id: str, photo_id: str, user: UserPublic = Depends(get_current_user)) -> Response:
    insp = _get_owned_inspection(inspection_id, user.id)
    photo = next((p for p in insp.photos if p.photo_id == photo_id), None)
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found.")
    data = load_bytes(photo.thumb_key)
    return Response(content=data, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=300"})


# ---------------- AI Analysis Jobs ----------------
async def _execute_analysis_job(job_id: str, inspection_id: str, owner_id: str) -> None:
    db = get_db()
    cfg = get_settings()

    def update_job(st: str, prog: int, msg: str, err: str | None = None, incomplete: bool = False) -> None:
        db.analysis_jobs.update_one(
            {"id": job_id},
            {
                "$set": {
                    "status": st,
                    "progress": prog,
                    "message": msg,
                    "error": err,
                    "incomplete_results": incomplete,
                    "updated_at": utc_now_iso(),
                }
            },
        )

    try:
        update_job("validating", 15, "Validating sanitized photo manifest...")
        insp = _get_owned_inspection(inspection_id, owner_id)
        if not insp.photos:
            update_job("failed", 100, "No photos uploaded.", err="Upload at least 1 photo before analysis.")
            db.inspections.update_one({"id": inspection_id}, {"$set": {"status": InspectionStatus.DRAFT.value}})
            return

        draft, incomplete, logs = await asyncio.wait_for(
            asyncio.to_thread(
                run_gemini_analysis,
                photos=insp.photos,
                photo_bytes_loader=load_bytes,
                progress_cb=lambda s, p, m: update_job(s, p, m),
            ),
            timeout=cfg.ai_timeout_seconds,
        )

        fresh = _get_owned_inspection(inspection_id, owner_id)
        if draft is not None:
            merged = merge_ai_draft_preserving_human_edits(fresh.components, draft)
            db.inspections.update_one(
                {"id": inspection_id},
                {
                    "$set": {
                        "components": [c.model_dump() for c in merged],
                        "status": InspectionStatus.IN_REVIEW.value,
                        "ai_incomplete_results": incomplete,
                        "ai_model": cfg.gemini_model,
                        "ai_prompt_version": cfg.prompt_version,
                        "version": fresh.version + 1,
                        "updated_at": utc_now_iso(),
                    }
                },
            )
            update_job("completed", 100, "Structured draft ready for human review.")
            _record_audit(inspection_id, owner_id, "ai_analysis_completed", {"model": cfg.gemini_model, "logs": logs})
        else:
            db.inspections.update_one(
                {"id": inspection_id},
                {
                    "$set": {
                        "status": InspectionStatus.IN_REVIEW.value,
                        "ai_incomplete_results": True,
                        "ai_model": cfg.gemini_model,
                        "ai_prompt_version": cfg.prompt_version,
                        "updated_at": utc_now_iso(),
                    }
                },
            )
            update_job("partial", 100, "AI output remained invalid after repair; flagged as incomplete.", err="Validation failed after repair.", incomplete=True)
            _record_audit(inspection_id, owner_id, "ai_analysis_incomplete", {"logs": logs})
    except asyncio.TimeoutError:
        update_job("failed", 100, "AI analysis timed out.", err="Analysis timed out.")
        db.inspections.update_one({"id": inspection_id}, {"$set": {"status": InspectionStatus.DRAFT.value}})
    except Exception as exc:
        update_job("failed", 100, "AI analysis failed.", err=str(exc))
        db.inspections.update_one({"id": inspection_id}, {"$set": {"status": InspectionStatus.DRAFT.value}})


@app.post("/api/inspections/{inspection_id}/analyze", dependencies=[Depends(verify_csrf)])
async def start_analysis(
    inspection_id: str,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: UserPublic = Depends(get_current_user),
) -> AnalysisJobRecord:
    enforce_rate_limit(request, "analyze", 10, 60)
    insp = _get_owned_inspection(inspection_id, user.id)
    if insp.status == InspectionStatus.APPROVED:
        raise HTTPException(status_code=409, detail="Approved revision is frozen.")
    if not insp.ai_consent_given:
        raise HTTPException(status_code=400, detail="Explicit AI processing consent is required before analysis.")
    if len(insp.photos) < get_settings().min_photos_per_inspection:
        raise HTTPException(status_code=400, detail="Upload at least 1 photo before starting analysis.")

    db = get_db()
    cfg = get_settings()
    active_statuses = ["queued", "validating", "analyzing", "repairing"]
    async with _analysis_start_lock:
        if idempotency_key:
            existing = db.analysis_jobs.find_one(
                {"inspection_id": inspection_id, "idempotency_key": idempotency_key},
                {"_id": 0},
            )
            if existing:
                return AnalysisJobRecord(**existing)

        # Another tab or double-click may have already queued analysis for this inspection.
        active = list(db.analysis_jobs.find(
            {"inspection_id": inspection_id, "status": {"$in": active_statuses}},
            {"_id": 0},
        ))
        if active:
            active.sort(key=lambda j: j.get("created_at", ""), reverse=True)
            return AnalysisJobRecord(**active[0])

        if not cfg.gemini_api_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="GEMINI_API_KEY is missing. Configure it for live AI analysis or use Explore sample for offline demo.",
            )

        now = utc_now_iso()
        job = AnalysisJobRecord(
            id=f"job_{uuid.uuid4().hex[:12]}",
            inspection_id=inspection_id,
            owner_id=user.id,
            idempotency_key=idempotency_key,
            status="queued",
            progress=5,
            message="Job queued",
            attempts=1,
            model=cfg.gemini_model,
            prompt_version=cfg.prompt_version,
            created_at=now,
            updated_at=now,
        )
        db.analysis_jobs.insert_one(job.model_dump())
        db.inspections.update_one(
            {"id": inspection_id},
            {"$set": {"status": InspectionStatus.ANALYZING.value, "updated_at": now}},
        )
    asyncio.create_task(_execute_analysis_job(job.id, inspection_id, user.id))
    return job


@app.get("/api/inspections/{inspection_id}/jobs/latest")
def get_latest_analysis_job(
    inspection_id: str,
    user: UserPublic = Depends(get_current_user),
) -> AnalysisJobRecord:
    _get_owned_inspection(inspection_id, user.id)
    jobs = list(get_db().analysis_jobs.find({"inspection_id": inspection_id}, {"_id": 0}))
    if not jobs:
        raise HTTPException(status_code=404, detail="No analysis jobs found for this inspection.")
    jobs.sort(key=lambda j: j.get("created_at", ""), reverse=True)
    return AnalysisJobRecord(**jobs[0])


@app.get("/api/inspections/{inspection_id}/jobs/{job_id}")
def get_analysis_job(inspection_id: str, job_id: str, user: UserPublic = Depends(get_current_user)) -> AnalysisJobRecord:
    _get_owned_inspection(inspection_id, user.id)
    doc = get_db().analysis_jobs.find_one({"id": job_id, "inspection_id": inspection_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Analysis job not found.")
    return AnalysisJobRecord(**doc)


# ---------------- Approval & Revisions ----------------
@app.post("/api/inspections/{inspection_id}/approve", dependencies=[Depends(verify_csrf)])
def approve_inspection(
    inspection_id: str,
    payload: ApproveRequest,
    user: UserPublic = Depends(get_current_user),
) -> InspectionRecord:
    insp = _get_owned_inspection(inspection_id, user.id)
    if insp.status == InspectionStatus.APPROVED:
        return insp
    if not payload.acknowledge_uncertainties:
        raise HTTPException(status_code=400, detail="You must acknowledge uncertainties before approval.")

    now = utc_now_iso()
    approval = ApprovalRecord(
        approved_by=user.full_name or user.email,
        approved_at=now,
        statement=LEGAL_DISCLAIMER,
        limitations=payload.limitations,
        unresolved_acknowledged=True,
    )
    approved_doc = insp.model_copy(
        update={
            "status": InspectionStatus.APPROVED,
            "approval": approval,
            "version": insp.version + 1,
            "updated_at": now,
        }
    )
    snapshot = approved_doc.model_dump(exclude={"frozen_snapshot"})
    _archive_revision(approved_doc, snapshot)
    get_db().inspections.update_one(
        {"id": inspection_id},
        {
            "$set": {
                "status": InspectionStatus.APPROVED.value,
                "approval": approval.model_dump(),
                "frozen_snapshot": snapshot,
                "version": approved_doc.version,
                "updated_at": now,
            }
        },
    )
    _record_audit(inspection_id, user.id, "inspection_approved", {"revision": insp.revision})
    return _get_owned_inspection(inspection_id, user.id)


@app.post("/api/inspections/{inspection_id}/revisions", dependencies=[Depends(verify_csrf)])
def create_revision(inspection_id: str, user: UserPublic = Depends(get_current_user)) -> InspectionRecord:
    insp = _get_owned_inspection(inspection_id, user.id)
    now = utc_now_iso()
    if insp.status == InspectionStatus.APPROVED and insp.frozen_snapshot:
        archived_snapshot = dict(insp.frozen_snapshot)
    else:
        archived_snapshot = insp.model_dump(exclude={"frozen_snapshot"})
    _archive_revision(insp, archived_snapshot)
    get_db().inspections.update_one(
        {"id": inspection_id},
        {
            "$set": {
                "revision": insp.revision + 1,
                "status": InspectionStatus.IN_REVIEW.value,
                "approval": None,
                "frozen_snapshot": None,
                "version": insp.version + 1,
                "updated_at": now,
            }
        },
    )
    _record_audit(inspection_id, user.id, "revision_created", {"new_revision": insp.revision + 1})
    return _get_owned_inspection(inspection_id, user.id)


# ---------------- Compare & Exports ----------------
@app.get("/api/inspections/{inspection_id}/compare/{other_id}")
def compare_inspections(
    inspection_id: str,
    other_id: str,
    user: UserPublic = Depends(get_current_user),
) -> dict[str, Any]:
    left = _get_owned_inspection(inspection_id, user.id)
    right = _get_owned_inspection(other_id, user.id)
    right_map = {c.component_key: c for c in right.components}
    diffs = []
    for c in left.components:
        r = right_map.get(c.component_key)
        diffs.append({
            "component_key": c.component_key,
            "label": c.label,
            "category": c.category.value,
            "left_rating": c.rating.value,
            "right_rating": r.rating.value if r else "Not visible",
            "left_defects": len(c.defects),
            "right_defects": len(r.defects) if r else 0,
            "changed": (r is None) or (c.rating != r.rating) or (len(c.defects) != len(r.defects)),
        })
    return {
        "left": {"id": left.id, "name": left.property.name, "revision": left.revision, "status": left.status.value},
        "right": {"id": right.id, "name": right.property.name, "revision": right.revision, "status": right.status.value},
        "diffs": diffs,
    }


@app.get("/api/inspections/{inspection_id}/export/json")
def export_json(
    inspection_id: str,
    redact_address: bool = False,
    redact_personal: bool = False,
    revision: int | None = Query(default=None, ge=1),
    user: UserPublic = Depends(get_current_user),
) -> JSONResponse:
    insp = _load_revision_record(inspection_id, user.id, revision)
    payload = build_json_export(insp, redact_address=redact_address, redact_personal=redact_personal)
    return JSONResponse(
        content=payload,
        headers={"Content-Disposition": f'attachment; filename="{insp.id}_rev{insp.revision}.json"'},
    )


@app.get("/api/inspections/{inspection_id}/export/pdf")
def export_pdf(
    inspection_id: str,
    redact_address: bool = False,
    redact_personal: bool = False,
    revision: int | None = Query(default=None, ge=1),
    user: UserPublic = Depends(get_current_user),
) -> Response:
    insp = _load_revision_record(inspection_id, user.id, revision)
    pdf_bytes = build_pdf_export(
        insp,
        media_loader=load_bytes,
        redact_address=redact_address,
        redact_personal=redact_personal,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{insp.id}_rev{insp.revision}.pdf"'},
    )
