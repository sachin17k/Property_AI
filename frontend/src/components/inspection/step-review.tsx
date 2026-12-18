"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  FileJson,
  FileText,
  Lock,
  PencilLine,
  Plus,
  RotateCcw,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge, Button, Card, Input, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import type {
  ComponentAssessment,
  ComponentRating,
  DefectItem,
  FindingStatus,
  InspectionRecord,
  SeverityLevel,
  UrgencyLevel,
} from "@/lib/types";

const RATINGS: ComponentRating[] = [
  "Good",
  "Fair",
  "Poor",
  "Unknown",
  "Not visible",
  "Not applicable",
];

function needsUncertaintyAck(comp: ComponentAssessment): boolean {
  return (
    comp.confidence !== "high" ||
    comp.rating === "Unknown" ||
    comp.rating === "Not visible" ||
    comp.evidence_invalidated
  );
}

function ReviewerNoteInput({
  value,
  disabled,
  onSave,
}: {
  value: string;
  disabled: boolean;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <Input
      value={draft}
      disabled={disabled}
      placeholder="Add reviewer note..."
      aria-label="Reviewer note"
      className="min-h-8 text-xs"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== value) onSave(draft);
      }}
    />
  );
}

export function StepReview({
  inspection,
  onSaveComponents,
  onBack,
}: {
  inspection: InspectionRecord;
  onSaveComponents: (components: ComponentAssessment[]) => Promise<boolean>;
  onBack: () => void;
}) {
  const isApproved = inspection.status === "approved";
  const [saveError, setSaveError] = useState("");
  const [selectedPhotoId, setSelectedPhotoId] = useState<string>(inspection.photos[0]?.photo_id ?? "");
  const [filterByPhoto, setFilterByPhoto] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "unresolved" | "defects" | "invalidated">("all");
  const [mobileTab, setMobileTab] = useState<"photos" | "findings">("findings");
  const [zoom, setZoom] = useState(1);
  const [addingDefectFor, setAddingDefectFor] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [newDefectTitle, setNewDefectTitle] = useState("");
  const [newDefectObs, setNewDefectObs] = useState("");
  const [newDefectSeverity, setNewDefectSeverity] = useState<SeverityLevel>("low");
  const [newDefectUrgency, setNewDefectUrgency] = useState<UrgencyLevel>("monitor");

  const activePhoto = inspection.photos.find((p) => p.photo_id === selectedPhotoId) ?? inspection.photos[0];

  const filteredComponents = useMemo(() => {
    return inspection.components.filter((c) => {
      if (filterByPhoto && selectedPhotoId) {
        const linked = c.evidence_ids.includes(selectedPhotoId) || c.defects.some((d) => d.evidence_ids.includes(selectedPhotoId));
        if (!linked) return false;
      }
      if (statusFilter === "unresolved") {
        return c.status === "pending" || c.evidence_invalidated;
      }
      if (statusFilter === "defects") {
        return c.defects.length > 0;
      }
      if (statusFilter === "invalidated") {
        return c.evidence_invalidated;
      }
      return true;
    });
  }, [inspection.components, filterByPhoto, selectedPhotoId, statusFilter]);

  const saveComponents = async (next: ComponentAssessment[]) => {
    setSaveError("");
    const ok = await onSaveComponents(next);
    if (!ok) {
      setSaveError("Changes could not be saved. Reload the latest revision before retrying.");
    }
    return ok;
  };

  const updateComponent = async (key: string, patch: Partial<ComponentAssessment>) => {
    if (isApproved) return;
    const next = inspection.components.map((c) => (c.component_key === key ? { ...c, ...patch } : c));
    await saveComponents(next);
  };

  const updateDefectStatus = async (compKey: string, defectId: string, status: FindingStatus) => {
    if (isApproved) return;
    const next = inspection.components.map((c) => {
      if (c.component_key !== compKey) return c;
      return {
        ...c,
        defects: c.defects.map((d) => (d.id === defectId ? { ...d, status } : d)),
      };
    });
    await saveComponents(next);
  };

  const acknowledgeAllUncertainties = async () => {
    if (isApproved) return;
    const next = inspection.components.map((c) =>
      needsUncertaintyAck(c) ? { ...c, uncertainty_acknowledged: true } : c
    );
    await saveComponents(next);
  };

  const addManualDefect = async (compKey: string) => {
    if (isApproved || !newDefectTitle.trim()) return;
    const defect: DefectItem = {
      id: `def_man_${Date.now().toString(36)}`,
      title: newDefectTitle.trim(),
      observation: newDefectObs.trim() || "Manual assessor observation.",
      possible_cause: "",
      evidence_ids: selectedPhotoId ? [selectedPhotoId] : [],
      visible_cues: [],
      confidence: "high",
      confidence_reason: "Entered directly by human assessor.",
      severity: newDefectSeverity,
      urgency: newDefectUrgency,
      next_action: "",
      verification: "",
      provenance: "human_input",
      reviewer_notes: "",
      status: "accepted",
      conflicting_evidence: false,
      conflict_note: "",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const next = inspection.components.map((c) =>
      c.component_key === compKey ? { ...c, defects: [...c.defects, defect], status: "corrected" as FindingStatus } : c
    );
    await onSaveComponents(next);
    setAddingDefectFor(null);
    setNewDefectTitle("");
    setNewDefectObs("");
  };

  const unresolvedCount = inspection.components.filter((c) => c.status === "pending" || c.evidence_invalidated).length;
  const unacknowledgedCount = inspection.components.filter((c) => needsUncertaintyAck(c) && !c.uncertainty_acknowledged).length;

  return (
    <div className="space-y-4">
      {/* Legal & Incomplete Banners */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#c8decb] bg-[#eef5ef] px-4 py-3 text-xs text-[#14231A]">
        <div className="flex items-center gap-2 font-medium">
          <ShieldCheck className="h-4 w-4 text-[#4A7C59] shrink-0" aria-hidden="true" />
          This AI-assisted assessment describes visible conditions only. It does not replace a licensed inspection.
        </div>
        {isApproved && (
          <Badge tone="success"><Lock className="h-3 w-3" /> Frozen Approved Snapshot (Rev {inspection.revision})</Badge>
        )}
      </div>

      {inspection.ai_incomplete_results && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          AI output remained incomplete after repair. Please review and complete all 32 components manually.
        </div>
      )}

      {saveError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
          {saveError}
        </div>
      )}

      {unacknowledgedCount > 0 && !isApproved && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <span>{unacknowledgedCount} uncertain or evidence-invalidated component(s) need explicit acknowledgment.</span>
          <Button type="button" size="sm" variant="outline" onClick={acknowledgeAllUncertainties}>
            Acknowledge all
          </Button>
        </div>
      )}

      {/* Mobile Tabs */}
      <div className="flex gap-2 lg:hidden">
        <Button
          variant={mobileTab === "photos" ? "primary" : "outline"}
          size="sm"
          className="flex-1"
          onClick={() => setMobileTab("photos")}
        >
          Evidence Photos ({inspection.photos.length})
        </Button>
        <Button
          variant={mobileTab === "findings" ? "primary" : "outline"}
          size="sm"
          className="flex-1"
          onClick={() => setMobileTab("findings")}
        >
          32-Component Findings
        </Button>
      </div>

      {/* 55/45 Desktop Split */}
      <div className="grid gap-6 lg:grid-cols-[55fr_45fr] items-start">
        {/* Left: 55% Zoomable Photo Viewer */}
        <Card className={`p-4 space-y-3 lg:sticky lg:top-20 ${mobileTab === "photos" ? "block" : "hidden lg:block"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold">
                {activePhoto ? activePhoto.photo_id : "No photos"}
              </span>
              {activePhoto && <Badge tone="neutral">{activePhoto.category}</Badge>}
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="outline" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}>
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>
              <span className="text-xs font-mono w-11 text-center">{Math.round(zoom * 100)}%</span>
              <Button size="sm" variant="outline" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}>
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
              <Button size="sm" variant="ghost" aria-label="Reset zoom" onClick={() => setZoom(1)}>
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {activePhoto ? (
            <div className="overflow-auto rounded-lg bg-slate-950 h-[420px] flex items-center justify-center border border-slate-800">
              <img
                src={api.inspections.photoFileUrl(inspection.id, activePhoto.photo_id, activePhoto.updated_at)}
                alt={activePhoto.caption || activePhoto.filename}
                style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
                className="max-h-full max-w-full object-contain transition-transform duration-150"
              />
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-[#64748B]">
              No evidence photos uploaded.
            </div>
          )}

          {activePhoto && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#64748B] dark:text-slate-400 truncate">{activePhoto.caption || activePhoto.filename}</span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={filterByPhoto}
                  onChange={(e) => setFilterByPhoto(e.target.checked)}
                  className="accent-[#4A7C59]"
                />
                Filter findings for this photo
              </label>
            </div>
          )}

          {/* Thumbnail Strip */}
          {inspection.photos.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {inspection.photos.map((p) => (
                <button
                  key={p.photo_id}
                  type="button"
                  onClick={() => {
                    setSelectedPhotoId(p.photo_id);
                    setZoom(1);
                  }}
                  className={`relative shrink-0 rounded-lg overflow-hidden border-2 cursor-pointer ${
                    p.photo_id === activePhoto?.photo_id ? "border-[#4A7C59]" : "border-transparent opacity-75 hover:opacity-100"
                  }`}
                >
                  <img
                    src={api.inspections.photoThumbUrl(inspection.id, p.photo_id, p.updated_at)}
                    alt={p.photo_id}
                    className="h-14 w-20 object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </Card>

        {/* Right: 45% 32-Component Editable Findings */}
        <div className={`space-y-4 ${mobileTab === "findings" ? "block" : "hidden lg:block"}`}>
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-xl sm:text-2xl font-semibold">32-Component Checklist</h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  {unresolvedCount} unresolved · {unacknowledgedCount} unacknowledged
                </p>
              </div>
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="w-56 text-sm"
                aria-label="Filter findings"
              >
                <option value="all">All 32 components</option>
                <option value="unresolved">Unresolved ({unresolvedCount})</option>
                <option value="defects">With defects</option>
                <option value="invalidated">Evidence invalidated</option>
              </Select>
            </div>
          </Card>

          <div className="space-y-3">
            {filteredComponents.map((comp) => {
              const isExpanded = expandedKey === comp.component_key;
              return (
              <Card key={comp.component_key} className="p-4 space-y-3">
                <button
                  type="button"
                  onClick={() => setExpandedKey(isExpanded ? null : comp.component_key)}
                  className="flex w-full items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#9eb0a3]">{comp.category}</p>
                    <h3 className="font-heading text-base font-semibold text-white truncate">{comp.label}</h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {comp.defects.length > 0 && (
                      <Badge tone="warning">{comp.defects.length} issue(s)</Badge>
                    )}
                    <Badge tone={comp.rating === "Poor" ? "danger" : comp.rating === "Good" ? "success" : "neutral"}>
                      {comp.rating}
                    </Badge>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4 text-[#B5E838]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#9eb0a3]" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                <div className="space-y-3 pt-3 border-t border-[#2b4233]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#c8d3cb]">Condition rating</span>
                    <Select
                      value={comp.rating}
                      disabled={isApproved}
                      aria-label={`Rating for ${comp.label}`}
                      onChange={(e) =>
                        updateComponent(comp.component_key, {
                          rating: e.target.value as ComponentRating,
                          status: "corrected",
                          provenance: "human_input",
                        })
                      }
                      className="w-44 min-h-9 text-sm py-1"
                    >
                      {RATINGS.map((r) => <option key={r}>{r}</option>)}
                    </Select>
                  </div>

                {comp.evidence_invalidated && (
                  <div className="rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-200">
                    Linked photo was modified or removed. Re-verify this component.
                  </div>
                )}

                {comp.summary && <p className="text-xs text-slate-700 dark:text-slate-300">{comp.summary}</p>}

                {/* Evidence Chips (Bidirectional link -> selects photo) */}
                {comp.evidence_ids.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[#64748B]">Evidence:</span>
                    {comp.evidence_ids.map((pid) => (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => {
                          setSelectedPhotoId(pid);
                          setMobileTab("photos");
                        }}
                        className="rounded-full bg-[#eef5ef] px-2.5 py-0.5 font-mono text-[11px] text-[#2f5a3d] hover:underline cursor-pointer"
                      >
                        {pid}
                      </button>
                    ))}
                  </div>
                )}

                {/* Defects */}
                {comp.defects.map((d) => (
                  <div key={d.id} className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{d.title}</span>
                      <div className="flex items-center gap-1">
                        <Badge tone={d.severity === "critical" || d.severity === "high" ? "danger" : "warning"}>
                          {d.severity} · {d.urgency}
                        </Badge>
                        <Badge tone="neutral">{d.provenance}</Badge>
                      </div>
                    </div>
                    <p className="text-xs text-[#64748B] dark:text-slate-300">{d.observation}</p>
                    {d.next_action && <p className="text-[11px] text-[#64748B]">Next action: {d.next_action}</p>}

                    {d.evidence_ids.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {d.evidence_ids.map((pid) => (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => {
                              setSelectedPhotoId(pid);
                              setMobileTab("photos");
                            }}
                            className="rounded-full bg-white border border-[#E2E5DC] px-2 py-0.5 font-mono text-[10px] text-[#2f5a3d] cursor-pointer"
                          >
                            {pid}
                          </button>
                        ))}
                      </div>
                    )}

                    {!isApproved && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Button size="sm" variant={d.status === "accepted" ? "primary" : "outline"} onClick={() => updateDefectStatus(comp.component_key, d.id, "accepted")}>
                          <Check className="h-3 w-3" /> Accept
                        </Button>
                        <Button size="sm" variant={d.status === "corrected" ? "primary" : "outline"} onClick={() => updateDefectStatus(comp.component_key, d.id, "corrected")}>
                          <PencilLine className="h-3 w-3" /> Correct
                        </Button>
                        <Button size="sm" variant={d.status === "rejected" ? "danger" : "outline"} onClick={() => updateDefectStatus(comp.component_key, d.id, "rejected")}>
                          <X className="h-3 w-3" /> Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))}

                {/* Reviewer Notes & Component Status */}
                <div className="space-y-2 pt-1">
                  {needsUncertaintyAck(comp) && (
                    <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30 px-2.5 py-2 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={comp.uncertainty_acknowledged}
                        disabled={isApproved}
                        onChange={(e) => updateComponent(comp.component_key, { uncertainty_acknowledged: e.target.checked })}
                        className="mt-0.5 accent-[#4A7C59]"
                      />
                      <span>
                        I acknowledge this uncertainty ({comp.confidence} confidence) for {comp.label}.
                        {comp.confidence_reason ? ` ${comp.confidence_reason}` : ""}
                      </span>
                    </label>
                  )}
                  <ReviewerNoteInput
                    value={comp.reviewer_notes}
                    disabled={isApproved}
                    onSave={(notes) => updateComponent(comp.component_key, { reviewer_notes: notes })}
                  />
                  {!isApproved && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant={comp.status === "accepted" ? "primary" : "outline"}
                          onClick={() => updateComponent(comp.component_key, { status: "accepted", evidence_invalidated: false })}
                        >
                          <Check className="h-3 w-3" /> Accept
                        </Button>
                        <Button
                          size="sm"
                          variant={comp.status === "corrected" ? "primary" : "outline"}
                          onClick={() => updateComponent(comp.component_key, { status: "corrected", provenance: "human_input", evidence_invalidated: false })}
                        >
                          <PencilLine className="h-3 w-3" /> Correct
                        </Button>
                        <Button
                          size="sm"
                          variant={comp.status === "rejected" ? "danger" : "outline"}
                          onClick={() => updateComponent(comp.component_key, { status: "rejected" })}
                        >
                          <X className="h-3 w-3" /> Reject
                        </Button>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setAddingDefectFor(addingDefectFor === comp.component_key ? null : comp.component_key)}
                      >
                        <Plus className="h-3 w-3" /> Add defect
                      </Button>
                    </div>
                  )}
                </div>

                {addingDefectFor === comp.component_key && !isApproved && (
                  <div className="rounded-2xl border border-[#c8decb] p-3 space-y-2">
                    <Input
                      placeholder="Defect title"
                      value={newDefectTitle}
                      onChange={(e) => setNewDefectTitle(e.target.value)}
                      className="min-h-8 text-xs"
                    />
                    <Textarea
                      rows={2}
                      placeholder="Visible observation..."
                      value={newDefectObs}
                      onChange={(e) => setNewDefectObs(e.target.value)}
                      className="text-xs"
                    />
                    <div className="flex gap-2">
                      <Select value={newDefectSeverity} onChange={(e) => setNewDefectSeverity(e.target.value as SeverityLevel)} className="min-h-8 text-xs">
                        <option value="low">Low severity</option>
                        <option value="medium">Medium severity</option>
                        <option value="high">High severity</option>
                        <option value="critical">Critical severity</option>
                      </Select>
                      <Select value={newDefectUrgency} onChange={(e) => setNewDefectUrgency(e.target.value as UrgencyLevel)} className="min-h-8 text-xs">
                        <option value="routine">Routine</option>
                        <option value="monitor">Monitor</option>
                        <option value="prompt">Prompt</option>
                        <option value="immediate">Immediate</option>
                      </Select>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setAddingDefectFor(null)}>Cancel</Button>
                      <Button size="sm" onClick={() => addManualDefect(comp.component_key)}>Save defect</Button>
                    </div>
                  </div>
                )}
                </div>
                )}
              </Card>
              );
            })}
          </div>

          {/* Download Report Panel */}
          <Card className="p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="font-heading text-xl font-semibold text-white">Property Report</h3>
              <p className="text-sm text-[#c8d3cb]">
                Download the complete condition report with all photos and findings.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <Button type="button" variant="outline" onClick={onBack}>Back</Button>
              <div className="flex flex-wrap items-center gap-3">
                <a href={api.inspections.exportJsonUrl(inspection.id)} target="_blank" rel="noreferrer">
                  <Button type="button" variant="outline" size="lg">
                    <FileJson className="h-4 w-4 text-[#B5E838]" /> Download JSON
                  </Button>
                </a>
                <a href={api.inspections.exportPdfUrl(inspection.id)} target="_blank" rel="noreferrer">
                  <Button type="button" size="lg">
                    <FileText className="h-4 w-4" /> Download Report
                  </Button>
                </a>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
