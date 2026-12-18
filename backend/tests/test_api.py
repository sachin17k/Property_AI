"""Comprehensive backend API tests for Property AI."""

import io
import json
import os
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from PIL import Image

os.environ["USE_MOCK_DB"] = "true"
os.environ["DEMO_MODE_ENABLED"] = "true"
os.environ["GEMINI_API_KEY"] = ""

from app.config import get_settings  # noqa: E402
from app.db import reset_db_for_tests  # noqa: E402
from app.main import _recover_stale_jobs, app  # noqa: E402
from app.models import AnalysisJobRecord, COMPONENT_CATALOG  # noqa: E402
from app.services.ai_service import validate_ai_payload  # noqa: E402


def _make_jpeg_bytes(color: tuple[int, int, int] = (40, 90, 160), size: tuple[int, int] = (320, 240)) -> bytes:
    img = Image.new("RGB", size, color)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


@pytest.fixture(autouse=True)
def isolated_env(tmp_path: Path):
    os.environ["MEDIA_ROOT"] = str(tmp_path / "media")
    get_settings.cache_clear()
    reset_db_for_tests()
    yield
    os.environ.pop("MAX_CONCURRENT_UPLOADS", None)
    os.environ.pop("RETENTION_DAYS", None)
    get_settings.cache_clear()


def _register_and_login(client: TestClient, email: str, name: str = "Inspector One") -> str:
    r = client.post("/api/auth/register", json={"email": email, "password": "Password123!", "full_name": name})
    assert r.status_code == 200, r.text
    return r.json()["csrf_token"]


def test_health_and_limits():
    client = TestClient(app)
    r = client.get("/api/health")
    assert r.status_code == 200
    data = r.json()
    assert data["limits"]["max_photos"] == 10
    assert data["limits"]["max_photo_size_mb"] == 10
    assert "does not replace a licensed inspection" in data["disclaimer"]


def test_demo_fixture_and_exports():
    client = TestClient(app)
    csrf = _register_and_login(client, "demo@example.com")

    r = client.post("/api/inspections/demo", headers={"X-CSRF-Token": csrf})
    assert r.status_code == 201, r.text
    demo = r.json()
    assert demo["is_demo"] is True
    assert demo["provenance_mode"] == "offline_demo"
    assert len(demo["components"]) == 32
    assert len(demo["photos"]) == 3

    # Export draft PDF (watermarked) & JSON
    pdf_resp = client.get(f"/api/inspections/{demo['id']}/export/pdf")
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content[:4] == b"%PDF"

    json_resp = client.get(f"/api/inspections/{demo['id']}/export/json?redact_address=true")
    assert json_resp.status_code == 200
    exported = json_resp.json()
    assert exported["property"]["address"] == "[REDACTED]"
    assert exported["export_redacted"] is True


def test_photo_limits_bad_files_duplicates_and_invalidation():
    client = TestClient(app)
    csrf = _register_and_login(client, "photos@example.com")

    created = client.post(
        "/api/inspections",
        json={"property": {"name": "Limit Test House", "address": "10 Main St"}},
        headers={"X-CSRF-Token": csrf},
    ).json()
    iid = created["id"]

    # Bad file rejected
    bad = client.post(
        f"/api/inspections/{iid}/photos",
        files={"file": ("evil.jpg", b"not-an-image", "image/jpeg")},
        headers={"X-CSRF-Token": csrf},
    )
    assert bad.status_code == 400

    # Upload 10 distinct photos -> ok, 11th -> 400
    first_bytes = _make_jpeg_bytes((10, 20, 30))
    for i in range(10):
        img_bytes = first_bytes if i == 0 else _make_jpeg_bytes((10 + i * 20, 40 + i * 10, 80))
        res = client.post(
            f"/api/inspections/{iid}/photos",
            files={"file": (f"p{i}.jpg", img_bytes, "image/jpeg")},
            data={"category": "Exterior", "caption": f"Photo {i}"},
            headers={"X-CSRF-Token": csrf},
        )
        assert res.status_code == 200, res.text

    # 11th photo rejected
    eleventh = client.post(
        f"/api/inspections/{iid}/photos",
        files={"file": ("p11.jpg", _make_jpeg_bytes((250, 250, 250)), "image/jpeg")},
        headers={"X-CSRF-Token": csrf},
    )
    assert eleventh.status_code == 400

    # Delete one photo, then test duplicate rejection
    insp = eleventh_check = client.get(f"/api/inspections/{iid}").json()
    target_pid = insp["photos"][1]["photo_id"]
    client.delete(f"/api/inspections/{iid}/photos/{target_pid}", headers={"X-CSRF-Token": csrf})

    dup = client.post(
        f"/api/inspections/{iid}/photos",
        files={"file": ("dup.jpg", first_bytes, "image/jpeg")},
        headers={"X-CSRF-Token": csrf},
    )
    assert dup.status_code == 409

    # Rotate & redact remaining photo 0
    p0 = insp["photos"][0]["photo_id"]
    rot = client.post(
        f"/api/inspections/{iid}/photos/{p0}/rotate",
        json={"degrees": 90},
        headers={"X-CSRF-Token": csrf},
    )
    assert rot.status_code == 200
    assert rot.json()["photos"][0]["rotation_applied"] == 90

    red = client.post(
        f"/api/inspections/{iid}/photos/{p0}/redact",
        json={"boxes": [{"x": 0.1, "y": 0.1, "width": 0.2, "height": 0.2}]},
        headers={"X-CSRF-Token": csrf},
    )
    assert red.status_code == 200
    assert red.json()["photos"][0]["redacted"] is True


def test_cross_account_isolation_and_deletion():
    c1 = TestClient(app)
    csrf1 = _register_and_login(c1, "user1@example.com")
    insp = c1.post(
        "/api/inspections",
        json={"property": {"name": "Private Property"}},
        headers={"X-CSRF-Token": csrf1},
    ).json()
    iid = insp["id"]

    c2 = TestClient(app)
    csrf2 = _register_and_login(c2, "user2@example.com")

    assert c2.get(f"/api/inspections/{iid}").status_code == 403
    assert c2.delete(f"/api/inspections/{iid}", headers={"X-CSRF-Token": csrf2}).status_code == 403

    # Owner deletes inspection
    del_resp = c1.delete(f"/api/inspections/{iid}", headers={"X-CSRF-Token": csrf1})
    assert del_resp.status_code == 200
    assert c1.get(f"/api/inspections/{iid}").status_code == 404


def test_revision_conflict_approval_freeze_and_new_revision():
    client = TestClient(app)
    csrf = _register_and_login(client, "rev@example.com")
    insp = client.post(
        "/api/inspections",
        json={"property": {"name": "Revision House"}},
        headers={"X-CSRF-Token": csrf},
    ).json()
    iid = insp["id"]

    # Stale version rejected
    stale = client.patch(
        f"/api/inspections/{iid}",
        json={"expected_version": 99, "property": {"name": "Conflict"}},
        headers={"X-CSRF-Token": csrf},
    )
    assert stale.status_code == 409

    # Approve freezes snapshot
    app_resp = client.post(
        f"/api/inspections/{iid}/approve",
        json={"limitations": "Visual only", "acknowledge_uncertainties": True},
        headers={"X-CSRF-Token": csrf},
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "approved"
    assert app_resp.json()["frozen_snapshot"] is not None

    # Edits blocked when approved
    blocked = client.patch(
        f"/api/inspections/{iid}",
        json={"property": {"name": "Should Fail"}},
        headers={"X-CSRF-Token": csrf},
    )
    assert blocked.status_code == 409

    # Create revision 2
    rev2 = client.post(f"/api/inspections/{iid}/revisions", headers={"X-CSRF-Token": csrf})
    assert rev2.status_code == 200
    assert rev2.json()["revision"] == 2
    assert rev2.json()["status"] == "in_review"


def test_ai_payload_validation_rejects_fabricated_photo_ids():
    bad_payload = json.dumps({
        "components": [{
            "component_key": "roof_covering",
            "rating": "Fair",
            "summary": "Wear",
            "evidence_ids": ["pho_fabricated_999"],
            "defects": [],
        }]
    })
    with pytest.raises(ValueError, match="Fabricated"):
        validate_ai_payload(bad_payload, {"pho_real_1"})


def test_idempotent_analysis_job_and_unavailable_providers():
    client = TestClient(app)
    csrf = _register_and_login(client, "jobs@example.com")

    prov = client.get("/api/providers/status")
    assert prov.status_code == 200
    assert prov.json()["gemini"]["status"] == "missing_key"

    insp = client.post(
        "/api/inspections",
        json={"property": {"name": "Job House"}},
        headers={"X-CSRF-Token": csrf},
    ).json()
    iid = insp["id"]

    client.post(
        f"/api/inspections/{iid}/photos",
        files={"file": ("p.jpg", _make_jpeg_bytes(), "image/jpeg")},
        headers={"X-CSRF-Token": csrf},
    )
    client.patch(
        f"/api/inspections/{iid}",
        json={"ai_consent_given": True},
        headers={"X-CSRF-Token": csrf},
    )

    # Without GEMINI_API_KEY, returns 503 clearly
    no_key = client.post(f"/api/inspections/{iid}/analyze", headers={"X-CSRF-Token": csrf})
    assert no_key.status_code == 503

    # With GEMINI_API_KEY mocked, idempotency key returns same job
    os.environ["GEMINI_API_KEY"] = "test-key"
    get_settings.cache_clear()
    with patch("app.main._execute_analysis_job", return_value=None):
        j1 = client.post(
            f"/api/inspections/{iid}/analyze",
            headers={"X-CSRF-Token": csrf, "Idempotency-Key": "idem-123"},
        )
        j2 = client.post(
            f"/api/inspections/{iid}/analyze",
            headers={"X-CSRF-Token": csrf, "Idempotency-Key": "idem-123"},
        )
    assert j1.status_code == 200
    assert j2.status_code == 200
    assert j1.json()["id"] == j2.json()["id"]
    os.environ["GEMINI_API_KEY"] = ""
    get_settings.cache_clear()


def test_revision_archive_exports_and_redaction():
    client = TestClient(app)
    csrf = _register_and_login(client, "archive@example.com")
    insp = client.post(
        "/api/inspections",
        json={"property": {"name": "Archive House", "address": "10 Private Lane", "assessor": "Alice Assessor", "notes": "Gate code 1234"}},
        headers={"X-CSRF-Token": csrf},
    ).json()
    iid = insp["id"]
    approved = client.post(
        f"/api/inspections/{iid}/approve",
        json={"limitations": "Visual only", "acknowledge_uncertainties": True},
        headers={"X-CSRF-Token": csrf},
    ).json()
    assert approved["status"] == "approved"
    assert approved["frozen_snapshot"] is not None

    revision_two = client.post(f"/api/inspections/{iid}/revisions", headers={"X-CSRF-Token": csrf}).json()
    assert revision_two["revision"] == 2
    patched = client.patch(
        f"/api/inspections/{iid}",
        json={
            "expected_version": revision_two["version"],
            "property": {"name": "Archive House Renovated", "address": "20 New Lane", "assessor": "Bob Assessor", "notes": "Changed notes"},
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert patched.status_code == 200

    # Revision 1 stays immutable after revision 2 edits.
    rev1 = client.get(f"/api/inspections/{iid}/export/json?revision=1")
    assert rev1.status_code == 200
    assert rev1.json()["property"]["name"] == "Archive House"
    assert rev1.json()["property"]["address"] == "10 Private Lane"
    assert rev1.json()["status"] == "approved"

    current = client.get(f"/api/inspections/{iid}/export/json")
    assert current.json()["property"]["name"] == "Archive House Renovated"

    redacted = client.get(f"/api/inspections/{iid}/export/json?redact_personal=true&revision=1")
    payload = redacted.json()
    assert payload["property"]["address"] == "[REDACTED]"
    assert payload["property"]["assessor"] == "[REDACTED]"
    assert payload["property"]["notes"] == ""
    assert payload["approval"]["approved_by"] == "[REDACTED]"
    assert payload["export_redaction_scope"] == "address_and_personal"

    missing = client.get(f"/api/inspections/{iid}/export/json?revision=99")
    assert missing.status_code == 404

    # Multipage PDF exists and was generated without leaking personal fields when redacted.
    pdf = client.get(f"/api/inspections/{iid}/export/pdf?revision=1&redact_personal=true")
    assert pdf.status_code == 200
    assert pdf.content[:4] == b"%PDF"
    assert len(pdf.content) > 5000
    assert b"Alice Assessor" not in pdf.content
    assert b"Gate code 1234" not in pdf.content


def test_evidence_validation_and_canonical_component_contract():
    client = TestClient(app)
    csrf = _register_and_login(client, "validate@example.com")
    demo = client.post("/api/inspections/demo", headers={"X-CSRF-Token": csrf}).json()
    iid = demo["id"]

    # Fabricated photo reference in a human PATCH is rejected.
    components = demo["components"]
    components[0]["evidence_ids"] = ["pho_fabricated_999"]
    res = client.patch(
        f"/api/inspections/{iid}",
        json={"components": components},
        headers={"X-CSRF-Token": csrf},
    )
    assert res.status_code == 422
    assert "Unowned photo" in res.text

    # Missing canonical component is rejected.
    short = client.patch(
        f"/api/inspections/{iid}",
        json={"components": demo["components"][:10]},
        headers={"X-CSRF-Token": csrf},
    )
    assert short.status_code == 422


def test_photo_delete_removes_private_media_and_latest_recovery():
    client = TestClient(app)
    csrf = _register_and_login(client, "cleanup@example.com")
    insp = client.post(
        "/api/inspections",
        json={"property": {"name": "Cleanup House"}},
        headers={"X-CSRF-Token": csrf},
    ).json()
    iid = insp["id"]
    uploaded = client.post(
        f"/api/inspections/{iid}/photos",
        files={"file": ("photo.jpg", _make_jpeg_bytes(), "image/jpeg")},
        headers={"X-CSRF-Token": csrf},
    )
    assert uploaded.status_code == 200
    photo = uploaded.json()["photos"][0]
    media_root = get_settings().media_path
    stored = media_root / photo["storage_key"]
    thumb = media_root / photo["thumb_key"]
    assert stored.exists() and thumb.exists()

    deleted = client.delete(f"/api/inspections/{iid}/photos/{photo['photo_id']}", headers={"X-CSRF-Token": csrf})
    assert deleted.status_code == 200
    assert not stored.exists()
    assert not thumb.exists()

    # Latest-job endpoint selects newest and stale-job recovery respects the grace window.
    owner_id = insp["owner_id"]
    old = AnalysisJobRecord(
        id="job_old", inspection_id=iid, owner_id=owner_id, status="analyzing",
        progress=45, message="Running", model="gemini-2.5-flash",
        prompt_version="v1.0.0", created_at="2000-01-01T00:00:00+00:00", updated_at="2000-01-01T00:00:00+00:00",
    )
    client.app  # keep app reference explicit for static analyzers
    from app.db import get_db
    db = get_db()
    db.analysis_jobs.insert_one(old.model_dump())
    db.inspections.update_one({"id": iid}, {"$set": {"status": "analyzing"}})
    assert _recover_stale_jobs() == 1
    assert db.analysis_jobs.find_one({"id": "job_old"})["status"] == "failed"
    assert db.inspections.find_one({"id": iid})["status"] == "draft"

    recent = AnalysisJobRecord(
        id="job_recent", inspection_id=iid, owner_id=owner_id, status="analyzing",
        progress=10, message="Still active", model="gemini-2.5-flash",
        prompt_version="v1.0.0", created_at="2999-01-01T00:00:00+00:00", updated_at="2999-01-01T00:00:00+00:00",
    )
    db.analysis_jobs.insert_one(recent.model_dump())
    assert _recover_stale_jobs(max_age_seconds=60) == 0
    latest = client.get(f"/api/inspections/{iid}/jobs/latest")
    assert latest.status_code == 200
    assert latest.json()["id"] == "job_recent"


def test_concurrent_upload_limit_returns_429_clearly():
    from app import main as main_module
    client = TestClient(app)
    csrf = _register_and_login(client, "uploadlimit@example.com")
    insp = client.post(
        "/api/inspections",
        json={"property": {"name": "Upload Limit House"}},
        headers={"X-CSRF-Token": csrf},
    ).json()
    os.environ["MAX_CONCURRENT_UPLOADS"] = "1"
    get_settings.cache_clear()
    main_module._active_uploads = 1
    try:
        res = client.post(
            f"/api/inspections/{insp['id']}/photos",
            files={"file": ("photo.jpg", _make_jpeg_bytes(), "image/jpeg")},
            headers={"X-CSRF-Token": csrf},
        )
        assert res.status_code == 429
        assert "concurrent uploads" in res.json()["detail"]
    finally:
        main_module._active_uploads = 0


def test_ai_payload_requires_all_32_unique_components_and_valid_provenance():
    payload = {
        "components": [
            {
                "component_key": c.key,
                "rating": "Good",
                "summary": "Visible and intact.",
                "evidence_ids": [],
                "provenance": "visible_evidence",
                "defects": [],
            }
            for c in COMPONENT_CATALOG
        ]
    }
    parsed = validate_ai_payload(json.dumps(payload), set())
    assert len(parsed.components) == 32

    missing = json.loads(json.dumps(payload))
    missing["components"].pop()
    with pytest.raises(ValueError, match="omitted 1 required component"):
        validate_ai_payload(json.dumps(missing), set())

    duplicate = json.loads(json.dumps(payload))
    duplicate["components"][-1] = duplicate["components"][0]
    with pytest.raises(ValueError, match="Duplicate component_key"):
        validate_ai_payload(json.dumps(duplicate), set())

    bad_provenance = json.loads(json.dumps(payload))
    bad_provenance["components"][0]["provenance"] = "map_context"
    with pytest.raises(ValueError, match="may not claim provenance"):
        validate_ai_payload(json.dumps(bad_provenance), set())
