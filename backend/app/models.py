"""Pydantic v2 domain models and the 32-component inspection contract."""

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Literal
from pydantic import BaseModel, Field, field_validator


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


LEGAL_DISCLAIMER = (
    "This AI-assisted assessment describes visible conditions only. "
    "It does not replace a licensed inspection."
)


class ComponentCategory(str, Enum):
    EXTERIOR = "Exterior"
    INTERIOR = "Interior"
    KITCHEN_BATHROOMS = "Kitchen and bathrooms"
    VISIBLE_SYSTEMS_SITE = "Visible systems and site"


class ComponentDefinition(BaseModel):
    key: str
    label: str
    category: ComponentCategory


COMPONENT_CATALOG: list[ComponentDefinition] = [
    # Exterior (8)
    ComponentDefinition(key="roof_covering", label="Roof covering", category=ComponentCategory.EXTERIOR),
    ComponentDefinition(key="flashing", label="Flashing", category=ComponentCategory.EXTERIOR),
    ComponentDefinition(key="gutters", label="Gutters", category=ComponentCategory.EXTERIOR),
    ComponentDefinition(key="downpipes", label="Downpipes", category=ComponentCategory.EXTERIOR),
    ComponentDefinition(key="exterior_walls", label="Exterior walls", category=ComponentCategory.EXTERIOR),
    ComponentDefinition(key="exterior_paint", label="Exterior paint", category=ComponentCategory.EXTERIOR),
    ComponentDefinition(key="exterior_windows", label="Exterior windows", category=ComponentCategory.EXTERIOR),
    ComponentDefinition(key="entrance_doors", label="Entrance doors", category=ComponentCategory.EXTERIOR),
    # Interior (8)
    ComponentDefinition(key="interior_walls", label="Interior walls", category=ComponentCategory.INTERIOR),
    ComponentDefinition(key="interior_paint", label="Interior paint", category=ComponentCategory.INTERIOR),
    ComponentDefinition(key="ceilings", label="Ceilings", category=ComponentCategory.INTERIOR),
    ComponentDefinition(key="flooring", label="Flooring", category=ComponentCategory.INTERIOR),
    ComponentDefinition(key="interior_doors", label="Interior doors", category=ComponentCategory.INTERIOR),
    ComponentDefinition(key="interior_windows", label="Interior windows", category=ComponentCategory.INTERIOR),
    ComponentDefinition(key="stairs", label="Stairs", category=ComponentCategory.INTERIOR),
    ComponentDefinition(key="railings", label="Railings", category=ComponentCategory.INTERIOR),
    # Kitchen and bathrooms (8)
    ComponentDefinition(key="kitchen_cabinets", label="Kitchen cabinets", category=ComponentCategory.KITCHEN_BATHROOMS),
    ComponentDefinition(key="countertops", label="Countertops", category=ComponentCategory.KITCHEN_BATHROOMS),
    ComponentDefinition(key="kitchen_sink", label="Kitchen sink", category=ComponentCategory.KITCHEN_BATHROOMS),
    ComponentDefinition(key="backsplash", label="Backsplash", category=ComponentCategory.KITCHEN_BATHROOMS),
    ComponentDefinition(key="bathroom_wall_finish", label="Bathroom wall finish", category=ComponentCategory.KITCHEN_BATHROOMS),
    ComponentDefinition(key="bathroom_floor", label="Bathroom floor", category=ComponentCategory.KITCHEN_BATHROOMS),
    ComponentDefinition(key="toilet", label="Toilet", category=ComponentCategory.KITCHEN_BATHROOMS),
    ComponentDefinition(key="shower_or_bath", label="Shower or bath", category=ComponentCategory.KITCHEN_BATHROOMS),
    # Visible systems and site (8)
    ComponentDefinition(key="electrical_panel_exterior", label="Electrical panel exterior", category=ComponentCategory.VISIBLE_SYSTEMS_SITE),
    ComponentDefinition(key="sockets", label="Sockets", category=ComponentCategory.VISIBLE_SYSTEMS_SITE),
    ComponentDefinition(key="switches", label="Switches", category=ComponentCategory.VISIBLE_SYSTEMS_SITE),
    ComponentDefinition(key="visible_plumbing", label="Visible plumbing", category=ComponentCategory.VISIBLE_SYSTEMS_SITE),
    ComponentDefinition(key="taps", label="Taps", category=ComponentCategory.VISIBLE_SYSTEMS_SITE),
    ComponentDefinition(key="visible_drains", label="Visible drains", category=ComponentCategory.VISIBLE_SYSTEMS_SITE),
    ComponentDefinition(key="paths_and_driveway", label="Paths and driveway", category=ComponentCategory.VISIBLE_SYSTEMS_SITE),
    ComponentDefinition(key="boundary_walls", label="Boundary walls", category=ComponentCategory.VISIBLE_SYSTEMS_SITE),
]

COMPONENT_KEYS: set[str] = {c.key for c in COMPONENT_CATALOG}
COMPONENT_MAP: dict[str, ComponentDefinition] = {c.key: c for c in COMPONENT_CATALOG}


class ComponentRating(str, Enum):
    GOOD = "Good"
    FAIR = "Fair"
    POOR = "Poor"
    UNKNOWN = "Unknown"
    NOT_VISIBLE = "Not visible"
    NOT_APPLICABLE = "Not applicable"


class ConfidenceLevel(str, Enum):
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class SeverityLevel(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class UrgencyLevel(str, Enum):
    ROUTINE = "routine"
    MONITOR = "monitor"
    PROMPT = "prompt"
    IMMEDIATE = "immediate"


class ProvenanceSource(str, Enum):
    HUMAN_INPUT = "human_input"
    MAP_CONTEXT = "map_context"
    VISIBLE_EVIDENCE = "visible_evidence"
    AI_INFERENCE = "ai_inference"


class FindingStatus(str, Enum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    CORRECTED = "corrected"
    REJECTED = "rejected"


class InspectionStatus(str, Enum):
    DRAFT = "draft"
    ANALYZING = "analyzing"
    IN_REVIEW = "in_review"
    APPROVED = "approved"


class RedactionBox(BaseModel):
    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)
    width: float = Field(gt=0.0, le=1.0)
    height: float = Field(gt=0.0, le=1.0)


class PhotoRecord(BaseModel):
    photo_id: str
    filename: str
    mime_type: str
    category: str = "Exterior"
    caption: str = ""
    order_index: int = 0
    width: int
    height: int
    size_bytes: int
    sha256: str
    rotation_applied: int = 0
    redacted: bool = False
    redaction_boxes: list[RedactionBox] = Field(default_factory=list)
    exif_stripped: bool = True
    storage_key: str
    thumb_key: str
    is_demo_asset: bool = False
    created_at: str = Field(default_factory=utc_now_iso)
    updated_at: str = Field(default_factory=utc_now_iso)


class DefectItem(BaseModel):
    id: str
    title: str
    observation: str
    possible_cause: str = ""
    evidence_ids: list[str] = Field(default_factory=list)
    visible_cues: list[str] = Field(default_factory=list)
    confidence: ConfidenceLevel = ConfidenceLevel.MEDIUM
    confidence_reason: str = ""
    severity: SeverityLevel = SeverityLevel.LOW
    urgency: UrgencyLevel = UrgencyLevel.ROUTINE
    next_action: str = ""
    verification: str = ""
    provenance: ProvenanceSource = ProvenanceSource.VISIBLE_EVIDENCE
    reviewer_notes: str = ""
    status: FindingStatus = FindingStatus.PENDING
    conflicting_evidence: bool = False
    conflict_note: str = ""
    created_at: str = Field(default_factory=utc_now_iso)
    updated_at: str = Field(default_factory=utc_now_iso)


class ComponentAssessment(BaseModel):
    component_key: str
    category: ComponentCategory
    label: str
    rating: ComponentRating = ComponentRating.NOT_VISIBLE
    summary: str = ""
    defects: list[DefectItem] = Field(default_factory=list)
    evidence_ids: list[str] = Field(default_factory=list)
    confidence: ConfidenceLevel = ConfidenceLevel.LOW
    confidence_reason: str = "No photo evidence linked yet."
    provenance: ProvenanceSource = ProvenanceSource.VISIBLE_EVIDENCE
    reviewer_notes: str = ""
    status: FindingStatus = FindingStatus.PENDING
    uncertainty_acknowledged: bool = False
    evidence_invalidated: bool = False


class PropertyDetails(BaseModel):
    name: str = Field(min_length=1, max_length=140)
    address: str = Field(default="", max_length=300)
    property_type: str = Field(default="Single-family home", max_length=80)
    inspection_date: str = Field(default="")
    assessor: str = Field(default="", max_length=120)
    notes: str = Field(default="", max_length=2000)


class AmenityItem(BaseModel):
    name: str
    category: str
    distance_m: int | None = None
    lat: float | None = None
    lng: float | None = None


class LocationContext(BaseModel):
    lat: float | None = None
    lng: float | None = None
    formatted_address: str = ""
    verified: bool = False
    manual_override: bool = False
    source: str = "unverified"
    source_date: str = ""
    attribution: str = ""
    elevation_m: float | None = None
    elevation_status: Literal["ok", "missing_key", "unavailable", "not_queried"] = "not_queried"
    elevation_source: str = ""
    amenities: list[AmenityItem] = Field(default_factory=list)
    amenities_status: Literal["ok", "missing_key", "unavailable", "not_queried"] = "not_queried"
    weather_summary: str = ""
    weather_status: Literal["ok", "disabled", "unavailable", "not_queried"] = "not_queried"


class ApprovalRecord(BaseModel):
    approved_by: str
    approved_at: str
    statement: str = LEGAL_DISCLAIMER
    limitations: str = ""
    unresolved_acknowledged: bool = True


class InspectionCreate(BaseModel):
    property: PropertyDetails
    location: LocationContext | None = None


class InspectionUpdate(BaseModel):
    expected_version: int | None = None
    property: PropertyDetails | None = None
    location: LocationContext | None = None
    components: list[ComponentAssessment] | None = None
    ai_consent_given: bool | None = None
    ai_consent_at: str | None = None

    @field_validator("components")
    @classmethod
    def validate_canonical_components(cls, value: list[ComponentAssessment] | None) -> list[ComponentAssessment] | None:
        if value is None:
            return value
        keys = [c.component_key for c in value]
        if len(value) != len(COMPONENT_CATALOG) or set(keys) != COMPONENT_KEYS or len(set(keys)) != len(keys):
            raise ValueError("components must contain each of the 32 canonical component keys exactly once.")
        for comp in value:
            definition = COMPONENT_MAP[comp.component_key]
            if comp.label != definition.label or comp.category != definition.category:
                raise ValueError(f"component {comp.component_key} label/category does not match the canonical contract.")
        return value


class InspectionRecord(BaseModel):
    id: str
    owner_id: str
    is_demo: bool = False
    provenance_mode: Literal["live", "offline_demo"] = "live"
    version: int = 1
    revision: int = 1
    status: InspectionStatus = InspectionStatus.DRAFT
    property: PropertyDetails
    location: LocationContext = Field(default_factory=LocationContext)
    photos: list[PhotoRecord] = Field(default_factory=list)
    components: list[ComponentAssessment] = Field(default_factory=list)
    ai_consent_given: bool = False
    ai_consent_at: str | None = None
    ai_incomplete_results: bool = False
    ai_model: str | None = None
    ai_prompt_version: str | None = None
    approval: ApprovalRecord | None = None
    frozen_snapshot: dict[str, Any] | None = None
    created_at: str = Field(default_factory=utc_now_iso)
    updated_at: str = Field(default_factory=utc_now_iso)


def build_default_components() -> list[ComponentAssessment]:
    """Build the canonical 32-component checklist in deterministic order."""
    return [
        ComponentAssessment(
            component_key=c.key,
            category=c.category,
            label=c.label,
            rating=ComponentRating.NOT_VISIBLE,
            confidence=ConfidenceLevel.LOW,
            confidence_reason="Awaiting photo evidence or assessor entry.",
            provenance=ProvenanceSource.HUMAN_INPUT,
            status=FindingStatus.PENDING,
        )
        for c in COMPONENT_CATALOG
    ]


class RegisterRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=120)


class LoginRequest(BaseModel):
    email: str
    password: str


class UserPublic(BaseModel):
    id: str
    email: str
    full_name: str
    created_at: str


class AnalysisJobRecord(BaseModel):
    id: str
    inspection_id: str
    owner_id: str
    idempotency_key: str | None = None
    status: Literal["queued", "validating", "analyzing", "repairing", "completed", "partial", "failed"] = "queued"
    progress: int = 0
    message: str = "Queued"
    attempts: int = 0
    model: str = ""
    prompt_version: str = ""
    error: str | None = None
    incomplete_results: bool = False
    created_at: str = Field(default_factory=utc_now_iso)
    updated_at: str = Field(default_factory=utc_now_iso)


class ApproveRequest(BaseModel):
    limitations: str = ""
    acknowledge_uncertainties: bool = True
