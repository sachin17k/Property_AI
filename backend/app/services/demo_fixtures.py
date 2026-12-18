"""Deterministic offline demo fixtures with synthetic property photos."""

import hashlib
import io
import uuid
from PIL import Image, ImageDraw

from ..models import (
    AmenityItem,
    ComponentAssessment,
    ComponentRating,
    ConfidenceLevel,
    DefectItem,
    FindingStatus,
    InspectionRecord,
    InspectionStatus,
    LocationContext,
    PhotoRecord,
    PropertyDetails,
    ProvenanceSource,
    SeverityLevel,
    UrgencyLevel,
    build_default_components,
    utc_now_iso,
)
from .media import _make_thumbnail, save_bytes


def _render_synthetic_photo(title: str, subtitle: str, accent: tuple[int, int, int], variant: str) -> bytes:
    """Generate a clean synthetic architectural illustration (no real client photos)."""
    img = Image.new("RGB", (960, 640), (241, 245, 249))
    draw = ImageDraw.Draw(img)

    # Sky / backdrop band
    draw.rectangle([0, 0, 960, 420], fill=(226, 232, 240))
    # Ground / floor band
    draw.rectangle([0, 420, 960, 640], fill=(203, 213, 225))

    if variant == "exterior":
        # House facade & roof
        draw.polygon([(180, 240), (480, 95), (780, 240)], fill=(51, 65, 85), outline=(15, 23, 42))
        draw.rectangle([220, 240, 740, 460], fill=(255, 255, 255), outline=(100, 116, 139), width=3)
        # Gutter line + staining highlight
        draw.rectangle([210, 235, 750, 248], fill=accent)
        draw.rectangle([280, 290, 400, 390], fill=(191, 219, 254), outline=(30, 58, 138), width=3)
        draw.rectangle([560, 290, 680, 390], fill=(191, 219, 254), outline=(30, 58, 138), width=3)
        draw.rectangle([440, 310, 520, 460], fill=(30, 41, 59))
    elif variant == "kitchen":
        # Countertop & sink
        draw.rectangle([120, 320, 840, 480], fill=(255, 255, 255), outline=(100, 116, 139), width=3)
        draw.rectangle([120, 300, 840, 325], fill=(148, 163, 184))
        draw.rectangle([380, 325, 580, 410], fill=(226, 232, 240), outline=(71, 85, 105), width=2)
        draw.rectangle([472, 250, 488, 310], fill=accent)
    else:
        # Electrical panel exterior
        draw.rectangle([320, 120, 640, 500], fill=(203, 213, 225), outline=(15, 23, 42), width=4)
        draw.rectangle([350, 160, 610, 460], fill=(248, 250, 252), outline=(100, 116, 139), width=2)
        for y in range(190, 430, 40):
            draw.rectangle([380, y, 465, y + 22], fill=(30, 41, 59))
            draw.rectangle([495, y, 580, y + 22], fill=(30, 41, 59))
        draw.rectangle([495, 230, 580, 252], fill=accent)

    # Synthetic sample badge
    draw.rectangle([24, 24, 430, 86], fill=(15, 23, 42))
    draw.text((40, 36), f"SYNTHETIC DEMO ASSET - {title}", fill=(255, 255, 255))
    draw.text((40, 58), subtitle, fill=(148, 163, 184))

    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=88)
    return buf.getvalue()


def create_demo_inspection(owner_id: str) -> InspectionRecord:
    """Create a deterministic offline demo inspection with synthetic photos and findings."""
    inspection_id = f"insp_demo_{uuid.uuid4().hex[:8]}"
    now = utc_now_iso()

    specs = [
        ("pho_demo_ext_01", "demo_exterior_roof_gutter.jpg", "Exterior", "Front elevation showing roof line, guttering, and upper cladding", (37, 99, 235), "exterior"),
        ("pho_demo_kit_02", "demo_kitchen_sink_cabinet.jpg", "Kitchen and bathrooms", "Kitchen sink basin, mixer tap, and lower cabinet joinery", (217, 119, 6), "kitchen"),
        ("pho_demo_sys_03", "demo_electrical_panel.jpg", "Visible systems and site", "Exterior electrical distribution panel enclosure", (220, 38, 38), "panel"),
    ]

    photos: list[PhotoRecord] = []
    for idx, (photo_id, filename, category, caption, accent, variant) in enumerate(specs):
        raw = _render_synthetic_photo(category.upper(), caption[:46], accent, variant)
        with Image.open(io.BytesIO(raw)) as img:
            thumb = _make_thumbnail(img)
            w, h = img.size
        storage_key = f"inspections/{inspection_id}/{photo_id}.jpg"
        thumb_key = f"inspections/{inspection_id}/{photo_id}_thumb.jpg"
        save_bytes(storage_key, raw)
        save_bytes(thumb_key, thumb)
        photos.append(
            PhotoRecord(
                photo_id=photo_id,
                filename=filename,
                mime_type="image/jpeg",
                category=category,
                caption=caption,
                order_index=idx,
                width=w,
                height=h,
                size_bytes=len(raw),
                sha256=hashlib.sha256(raw).hexdigest(),
                is_demo_asset=True,
                storage_key=storage_key,
                thumb_key=thumb_key,
            )
        )

    components: list[ComponentAssessment] = build_default_components()
    by_key = {c.component_key: c for c in components}

    by_key["roof_covering"].rating = ComponentRating.GOOD
    by_key["roof_covering"].summary = "Visible roof pitch appears uniform with intact ridge line."
    by_key["roof_covering"].evidence_ids = ["pho_demo_ext_01"]
    by_key["roof_covering"].confidence = ConfidenceLevel.MEDIUM
    by_key["roof_covering"].confidence_reason = "Front elevation visible from ground level only."
    by_key["roof_covering"].provenance = ProvenanceSource.VISIBLE_EVIDENCE
    by_key["roof_covering"].status = FindingStatus.ACCEPTED

    by_key["gutters"].rating = ComponentRating.FAIR
    by_key["gutters"].summary = "Minor debris and localized joint discoloration along front eave gutter."
    by_key["gutters"].evidence_ids = ["pho_demo_ext_01"]
    by_key["gutters"].confidence = ConfidenceLevel.HIGH
    by_key["gutters"].confidence_reason = "Front eave gutter clearly visible in exterior elevation."
    by_key["gutters"].provenance = ProvenanceSource.VISIBLE_EVIDENCE
    by_key["gutters"].defects = [
        DefectItem(
            id="def_demo_01",
            title="Gutter joint staining and debris accumulation",
            observation="Dark streaking visible beneath front eave gutter seam.",
            possible_cause="Leaf buildup or aged sealant at gutter join.",
            evidence_ids=["pho_demo_ext_01"],
            visible_cues=["Dark vertical streak at eave line", "Uneven gutter lip"],
            confidence=ConfidenceLevel.MEDIUM,
            confidence_reason="Clear exterior view, though interior gutter trough is not visible.",
            severity=SeverityLevel.LOW,
            urgency=UrgencyLevel.MONITOR,
            next_action="Clear debris and inspect joint sealant during routine maintenance.",
            verification="Check gutter flow during rainfall or from ladder access.",
            provenance=ProvenanceSource.VISIBLE_EVIDENCE,
            status=FindingStatus.PENDING,
        )
    ]

    by_key["kitchen_sink"].rating = ComponentRating.GOOD
    by_key["kitchen_sink"].summary = "Basin and deck seal appear intact in provided kitchen photo."
    by_key["kitchen_sink"].evidence_ids = ["pho_demo_kit_02"]
    by_key["kitchen_sink"].confidence = ConfidenceLevel.MEDIUM
    by_key["kitchen_sink"].confidence_reason = "Topside visible; under-sink trap not photographed."
    by_key["kitchen_sink"].provenance = ProvenanceSource.VISIBLE_EVIDENCE

    by_key["electrical_panel_exterior"].rating = ComponentRating.UNKNOWN
    by_key["electrical_panel_exterior"].summary = "Exterior panel enclosure visible; one breaker position appears tripped or differently colored."
    by_key["electrical_panel_exterior"].evidence_ids = ["pho_demo_sys_03"]
    by_key["electrical_panel_exterior"].confidence = ConfidenceLevel.LOW
    by_key["electrical_panel_exterior"].confidence_reason = "Visible exterior only; circuit labeling and internal wiring cannot be assessed from photo."
    by_key["electrical_panel_exterior"].provenance = ProvenanceSource.AI_INFERENCE
    by_key["electrical_panel_exterior"].defects = [
        DefectItem(
            id="def_demo_02",
            title="Unverified breaker state on exterior panel",
            observation="One breaker toggle shows a contrasting indicator compared with adjacent switches.",
            possible_cause="Tripped circuit, spare slot, or manual isolation.",
            evidence_ids=["pho_demo_sys_03"],
            visible_cues=["Red/accented switch position on right column"],
            confidence=ConfidenceLevel.LOW,
            confidence_reason="Cannot determine electrical load or circuit safety from a still image.",
            severity=SeverityLevel.MEDIUM,
            urgency=UrgencyLevel.PROMPT,
            next_action="Have a licensed electrician verify circuit labeling and breaker operation.",
            verification="Physical panel schedule check.",
            provenance=ProvenanceSource.AI_INFERENCE,
            status=FindingStatus.PENDING,
        )
    ]

    return InspectionRecord(
        id=inspection_id,
        owner_id=owner_id,
        is_demo=True,
        provenance_mode="offline_demo",
        version=1,
        revision=1,
        status=InspectionStatus.IN_REVIEW,
        property=PropertyDetails(
            name="Oakridge Demo Residence (Sample)",
            address="742 Evergreen Sample Way (Offline Demo)",
            property_type="Single-family home",
            inspection_date=now[:10],
            assessor="Offline Demo Fixture",
            notes="Synthetic offline demonstration inspection. Not a live AI or provider call.",
        ),
        location=LocationContext(
            lat=37.7749,
            lng=-122.4194,
            formatted_address="Demo Coordinates (Offline Fixture)",
            verified=False,
            manual_override=True,
            source="offline_demo",
            source_date=now[:10],
            attribution="Synthetic Demo Fixture",
            elevation_m=18.4,
            elevation_status="ok",
            elevation_source="offline_demo",
            amenities=[
                AmenityItem(name="Demo Neighborhood Park", category="park", distance_m=320, lat=37.776, lng=-122.418),
                AmenityItem(name="Demo Transit Stop", category="transit", distance_m=480, lat=37.773, lng=-122.421),
            ],
            amenities_status="ok",
            weather_status="disabled",
        ),
        photos=photos,
        components=components,
        ai_consent_given=True,
        ai_consent_at=now,
        ai_incomplete_results=False,
        ai_model="offline-demo-fixture",
        ai_prompt_version="demo-v1",
        created_at=now,
        updated_at=now,
    )
