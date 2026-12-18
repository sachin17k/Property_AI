import type {
  AnalysisJobRecord,
  HealthInfo,
  InspectionRecord,
  LocationContext,
  RedactionBox,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "/api";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(detail, res.status);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthInfo>("/health"),

  providers: {
    status: () => request<Record<string, { configured: boolean; status: string; note: string; model?: string }>>("/providers/status"),
    test: (provider: string) =>
      request<{ provider: string; status: string; ok: boolean; message: string }>(`/providers/test/${provider}`, {
        method: "POST",
      }),
    geocode: (q: string) =>
      request<{
        status: string;
        candidates: Array<{ formatted: string; lat: number; lng: number; country: string; city: string; attribution: string }>;
        message: string;
      }>(`/providers/geocode?q=${encodeURIComponent(q)}`),
    enrich: (lat: number, lng: number, formatted_address = "") =>
      request<LocationContext>("/providers/enrich", {
        method: "POST",
        body: JSON.stringify({ lat, lng, formatted_address }),
      }),
  },

  inspections: {
    list: (q = "", statusFilter = "") =>
      request<{
        items: InspectionRecord[];
        counts: { total: number; draft: number; analyzing: number; in_review: number; approved: number };
      }>(`/inspections?q=${encodeURIComponent(q)}&status_filter=${encodeURIComponent(statusFilter)}`),
    create: (payload: { property: InspectionRecord["property"]; location?: LocationContext }) =>
      request<InspectionRecord>("/inspections", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    get: (id: string) => request<InspectionRecord>(`/inspections/${id}`),
    update: (id: string, payload: Record<string, unknown>) =>
      request<InspectionRecord>(`/inspections/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    delete: (id: string) => request<{ deleted: boolean }>(`/inspections/${id}`, { method: "DELETE" }),

    uploadPhoto: (id: string, file: File, category: string, caption: string) => {
      const form = new FormData();
      form.append("file", file);
      form.append("category", category);
      form.append("caption", caption);
      return request<InspectionRecord>(`/inspections/${id}/photos`, {
        method: "POST",
        body: form,
      });
    },
    rotatePhoto: (id: string, photoId: string, degrees = 90) =>
      request<InspectionRecord>(`/inspections/${id}/photos/${photoId}/rotate`, {
        method: "POST",
        body: JSON.stringify({ degrees }),
      }),
    redactPhoto: (id: string, photoId: string, boxes: RedactionBox[]) =>
      request<InspectionRecord>(`/inspections/${id}/photos/${photoId}/redact`, {
        method: "POST",
        body: JSON.stringify({ boxes }),
      }),
    reorderPhotos: (id: string, photoIds: string[]) =>
      request<InspectionRecord>(`/inspections/${id}/photos/reorder`, {
        method: "POST",
        body: JSON.stringify({ photo_ids: photoIds }),
      }),
    deletePhoto: (id: string, photoId: string) =>
      request<InspectionRecord>(`/inspections/${id}/photos/${photoId}`, { method: "DELETE" }),

    analyze: (id: string, idempotencyKey: string) =>
      request<AnalysisJobRecord>(`/inspections/${id}/analyze`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
      }),
    getJob: (id: string, jobId: string) => request<AnalysisJobRecord>(`/inspections/${id}/jobs/${jobId}`),
    getLatestJob: (id: string) => request<AnalysisJobRecord>(`/inspections/${id}/jobs/latest`),

    approve: (id: string, limitations: string, acknowledge_uncertainties: boolean) =>
      request<InspectionRecord>(`/inspections/${id}/approve`, {
        method: "POST",
        body: JSON.stringify({ limitations, acknowledge_uncertainties }),
      }),
    createRevision: (id: string) => request<InspectionRecord>(`/inspections/${id}/revisions`, { method: "POST" }),
    compare: (id: string, otherId: string) =>
      request<{
        left: { id: string; name: string; revision: number; status: string };
        right: { id: string; name: string; revision: number; status: string };
        diffs: Array<{
          component_key: string;
          label: string;
          category: string;
          left_rating: string;
          right_rating: string;
          left_defects: number;
          right_defects: number;
          changed: boolean;
        }>;
      }>(`/inspections/${id}/compare/${otherId}`),

    photoFileUrl: (id: string, photoId: string, v?: string) =>
      `${API_BASE}/inspections/${id}/photos/${photoId}/file${v ? `?v=${encodeURIComponent(v)}` : ""}`,
    photoThumbUrl: (id: string, photoId: string, v?: string) =>
      `${API_BASE}/inspections/${id}/photos/${photoId}/thumb${v ? `?v=${encodeURIComponent(v)}` : ""}`,
    exportPdfUrl: (id: string, redactAddress = false, redactPersonal = false, revision?: number) => {
      const params = new URLSearchParams({
        redact_address: String(redactAddress),
        redact_personal: String(redactPersonal),
      });
      if (revision) params.set("revision", String(revision));
      return `${API_BASE}/inspections/${id}/export/pdf?${params.toString()}`;
    },
    exportJsonUrl: (id: string, redactAddress = false, redactPersonal = false, revision?: number) => {
      const params = new URLSearchParams({
        redact_address: String(redactAddress),
        redact_personal: String(redactPersonal),
      });
      if (revision) params.set("revision", String(revision));
      return `${API_BASE}/inspections/${id}/export/json?${params.toString()}`;
    },
  },
};
