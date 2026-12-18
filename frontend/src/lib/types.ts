export type ComponentCategory =
  | "Exterior"
  | "Interior"
  | "Kitchen and bathrooms"
  | "Visible systems and site";

export type ComponentRating =
  | "Good"
  | "Fair"
  | "Poor"
  | "Unknown"
  | "Not visible"
  | "Not applicable";

export type ConfidenceLevel = "high" | "medium" | "low";
export type SeverityLevel = "low" | "medium" | "high" | "critical";
export type UrgencyLevel = "routine" | "monitor" | "prompt" | "immediate";
export type ProvenanceSource =
  | "human_input"
  | "map_context"
  | "visible_evidence"
  | "ai_inference";
export type FindingStatus = "pending" | "accepted" | "corrected" | "rejected";
export type InspectionStatus = "draft" | "analyzing" | "in_review" | "approved";

export interface UserPublic {
  id: string;
  email: string;
  full_name: string;
  created_at: string;
}

export interface RedactionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PhotoRecord {
  photo_id: string;
  filename: string;
  mime_type: string;
  category: string;
  caption: string;
  order_index: number;
  width: number;
  height: number;
  size_bytes: number;
  sha256: string;
  rotation_applied: number;
  redacted: boolean;
  redaction_boxes: RedactionBox[];
  exif_stripped: boolean;
  storage_key: string;
  thumb_key: string;
  is_demo_asset: boolean;
  created_at: string;
  updated_at: string;
}

export interface DefectItem {
  id: string;
  title: string;
  observation: string;
  possible_cause: string;
  evidence_ids: string[];
  visible_cues: string[];
  confidence: ConfidenceLevel;
  confidence_reason: string;
  severity: SeverityLevel;
  urgency: UrgencyLevel;
  next_action: string;
  verification: string;
  provenance: ProvenanceSource;
  reviewer_notes: string;
  status: FindingStatus;
  conflicting_evidence: boolean;
  conflict_note: string;
  created_at: string;
  updated_at: string;
}

export interface ComponentAssessment {
  component_key: string;
  category: ComponentCategory;
  label: string;
  rating: ComponentRating;
  summary: string;
  defects: DefectItem[];
  evidence_ids: string[];
  confidence: ConfidenceLevel;
  confidence_reason: string;
  provenance: ProvenanceSource;
  reviewer_notes: string;
  status: FindingStatus;
  uncertainty_acknowledged: boolean;
  evidence_invalidated: boolean;
}

export interface PropertyDetails {
  name: string;
  address: string;
  property_type: string;
  inspection_date: string;
  assessor: string;
  notes: string;
}

export interface AmenityItem {
  name: string;
  category: string;
  distance_m: number | null;
  lat: number | null;
  lng: number | null;
}

export interface LocationContext {
  lat: number | null;
  lng: number | null;
  formatted_address: string;
  verified: boolean;
  manual_override: boolean;
  source: string;
  source_date: string;
  attribution: string;
  elevation_m: number | null;
  elevation_status: "ok" | "missing_key" | "unavailable" | "not_queried";
  elevation_source: string;
  amenities: AmenityItem[];
  amenities_status: "ok" | "missing_key" | "unavailable" | "not_queried";
  weather_summary: string;
  weather_status: "ok" | "disabled" | "unavailable" | "not_queried";
}

export interface ApprovalRecord {
  approved_by: string;
  approved_at: string;
  statement: string;
  limitations: string;
  unresolved_acknowledged: boolean;
}

export interface InspectionRecord {
  id: string;
  owner_id: string;
  is_demo: boolean;
  provenance_mode: "live" | "offline_demo";
  version: number;
  revision: number;
  status: InspectionStatus;
  property: PropertyDetails;
  location: LocationContext;
  photos: PhotoRecord[];
  components: ComponentAssessment[];
  ai_consent_given: boolean;
  ai_consent_at: string | null;
  ai_incomplete_results: boolean;
  ai_model: string | null;
  ai_prompt_version: string | null;
  approval: ApprovalRecord | null;
  frozen_snapshot: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface AnalysisJobRecord {
  id: string;
  inspection_id: string;
  owner_id: string;
  idempotency_key: string | null;
  status: "queued" | "validating" | "analyzing" | "repairing" | "completed" | "partial" | "failed";
  progress: number;
  message: string;
  attempts: number;
  model: string;
  prompt_version: string;
  error: string | null;
  incomplete_results: boolean;
  created_at: string;
  updated_at: string;
}

export interface HealthInfo {
  status: string;
  service: string;
  version: string;
  limits: {
    min_photos: number;
    max_photos: number;
    max_photo_size_mb: number;
    max_photo_pixels: number;
    max_concurrent_uploads: number;
    allowed_mime_types: string[];
  };
  disclaimer: string;
}
