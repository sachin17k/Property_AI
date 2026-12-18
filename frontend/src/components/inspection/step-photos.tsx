"use client";

import React, { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Eye,
  EyeOff,
  RotateCw,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge, Button, Card, Input, Select } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { InspectionRecord, PhotoRecord, RedactionBox } from "@/lib/types";

const CATEGORIES = ["Exterior", "Interior", "Kitchen and bathrooms", "Visible systems and site"];

export function StepPhotos({
  inspection,
  disabled,
  onUpdated,
  onBack,
  onNext,
}: {
  inspection: InspectionRecord;
  disabled: boolean;
  onUpdated: (next: InspectionRecord) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState("Exterior");
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [previewPhoto, setPreviewPhoto] = useState<PhotoRecord | null>(null);
  const [redactTarget, setRedactTarget] = useState<PhotoRecord | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [draftBox, setDraftBox] = useState<RedactionBox | null>(null);
  const redactImgRef = useRef<HTMLImageElement>(null);

  const healthQuery = useQuery({
    queryKey: ["health-limits"],
    queryFn: () => api.health(),
  });

  const limits = healthQuery.data?.limits ?? {
    min_photos: 1,
    max_photos: 10,
    max_photo_size_mb: 10,
    max_photo_pixels: 40_000_000,
    max_concurrent_uploads: 4,
    allowed_mime_types: ["image/jpeg", "image/png", "image/webp"],
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || disabled) return;
    setErrorMsg("");
    setUploading(true);
    let latest = inspection;
    try {
      for (const file of Array.from(files)) {
        if (file.size > limits.max_photo_size_mb * 1024 * 1024) {
          throw new Error(`'${file.name}' exceeds ${limits.max_photo_size_mb} MB limit.`);
        }
        latest = await api.inspections.uploadPhoto(inspection.id, file, category, caption);
        onUpdated(latest);
      }
      setCaption("");
    } catch (err) {
      setErrorMsg(err instanceof ApiError || err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  const handleRotate = async (photoId: string) => {
    setErrorMsg("");
    try {
      const updated = await api.inspections.rotatePhoto(inspection.id, photoId, 90);
      onUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Rotate failed.");
    }
  };

  const handleDelete = async (photoId: string) => {
    setErrorMsg("");
    try {
      const updated = await api.inspections.deletePhoto(inspection.id, photoId);
      onUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleMove = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= inspection.photos.length) return;
    const ids = inspection.photos.map((p) => p.photo_id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    const updated = await api.inspections.reorderPhotos(inspection.id, ids);
    onUpdated(updated);
  };

  const getNormalizedPoint = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const applyRedaction = async () => {
    if (!redactTarget || !draftBox) return;
    try {
      const updated = await api.inspections.redactPhoto(inspection.id, redactTarget.photo_id, [draftBox]);
      onUpdated(updated);
      setRedactTarget(null);
      setDraftBox(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Redaction failed.");
    }
  };

  return (
    <Card className="p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl sm:text-3xl font-semibold">3. Evidence Photos</h2>
          <p className="text-sm text-[#64748B] dark:text-slate-400">
            Upload {limits.min_photos}–{limits.max_photos} photos (max {limits.max_photo_size_mb} MB each).
          </p>
        </div>
        <Badge tone="cobalt">
          {inspection.photos.length} / {limits.max_photos} photos
        </Badge>
      </div>

      {/* Pre-upload disclosure */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#c8decb] bg-[#eef5ef] p-4 text-xs text-[#14231A]">
        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-[#4A7C59]" aria-hidden="true" />
        <div>
          <p className="font-semibold">Privacy &amp; AI Processing Disclosure</p>
          <p className="mt-0.5">
            Uploaded photos are auto-oriented, stripped of EXIF GPS/device metadata, and stored privately.
            Use the <strong>Redact</strong> tool to blur faces, license plates, or personal items before AI analysis.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/50 p-3 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Upload Controls */}
      {!disabled && (
        <div className="space-y-3 rounded-xl border-2 border-dashed border-[#E2E8F0] dark:border-slate-700 p-5 bg-slate-50/60 dark:bg-slate-900/40"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFiles(e.dataTransfer.files);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="photo-cat" className="text-xs font-medium">Category</label>
              <Select id="photo-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </div>
            <div className="space-y-1">
              <label htmlFor="photo-cap" className="text-xs font-medium">Caption (optional)</label>
              <Input id="photo-cap" value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="e.g. North eave gutter seam" />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <Button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading || inspection.photos.length >= limits.max_photos}>
              <Upload className="h-4 w-4" />
              {uploading ? "Validating & stripping EXIF..." : "Browse or drop photos"}
            </Button>
            <Button type="button" variant="outline" onClick={() => cameraInputRef.current?.click()} disabled={uploading || inspection.photos.length >= limits.max_photos}>
              <Camera className="h-4 w-4" />
              Use camera
            </Button>
          </div>
        </div>
      )}

      {/* Photo Grid */}
      {inspection.photos.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {inspection.photos.map((photo, idx) => (
            <Card key={photo.photo_id} className="overflow-hidden flex flex-col">
              <div className="relative h-44 bg-slate-100 dark:bg-slate-800">
                <img
                  src={api.inspections.photoThumbUrl(inspection.id, photo.photo_id, photo.updated_at)}
                  alt={photo.caption || photo.filename}
                  className="h-full w-full object-cover"
                />
                <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                  <Badge tone="neutral" className="font-mono text-[10px]">{photo.photo_id}</Badge>
                  {photo.redacted && <Badge tone="warning">Redacted</Badge>}
                </div>
              </div>

              <div className="p-3 space-y-1.5 flex-1">
                <p className="text-xs font-semibold truncate">{photo.category}</p>
                <p className="text-xs text-[#64748B] dark:text-slate-400 line-clamp-2">{photo.caption || photo.filename}</p>
                <p className="text-[11px] font-mono text-[#64748B]">
                  {photo.width}×{photo.height} · {(photo.size_bytes / 1024).toFixed(0)} KB · EXIF stripped
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[#E2E8F0] dark:border-slate-800 p-2 bg-slate-50/70 dark:bg-slate-900/70">
                <div className="flex items-center gap-1">
                  <Button type="button" size="sm" variant="ghost" aria-label="Preview photo" onClick={() => setPreviewPhoto(photo)}>
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                  {!disabled && (
                    <>
                      <Button type="button" size="sm" variant="ghost" aria-label="Rotate 90 degrees" onClick={() => handleRotate(photo.photo_id)}>
                        <RotateCw className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label="Redact photo"
                        onClick={() => {
                          setRedactTarget(photo);
                          setDraftBox(null);
                        }}
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>

                {!disabled && (
                  <div className="flex items-center gap-1">
                    <Button type="button" size="sm" variant="ghost" aria-label="Move up" disabled={idx === 0} onClick={() => handleMove(idx, -1)}>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" size="sm" variant="ghost" aria-label="Move down" disabled={idx === inspection.photos.length - 1} onClick={() => handleMove(idx, 1)}>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" size="sm" variant="ghost" aria-label="Remove photo" onClick={() => handleDelete(photo.photo_id)}>
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack}>Back</Button>
        <Button type="button" onClick={onNext} disabled={inspection.photos.length < limits.min_photos}>
          Continue to AI Preview
        </Button>
      </div>

      {/* Preview Modal */}
      {previewPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4" role="dialog" aria-modal="true" aria-label="Photo preview">
          <Card className="max-w-3xl w-full p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs">{previewPhoto.photo_id} — {previewPhoto.filename}</span>
              <Button size="sm" variant="outline" onClick={() => setPreviewPhoto(null)}>Close</Button>
            </div>
            <img
              src={api.inspections.photoFileUrl(inspection.id, previewPhoto.photo_id, previewPhoto.updated_at)}
              alt={previewPhoto.caption || previewPhoto.filename}
              className="max-h-[70vh] w-full object-contain rounded-lg bg-slate-900"
            />
          </Card>
        </div>
      )}

      {/* Redact Modal */}
      {redactTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4" role="dialog" aria-modal="true" aria-label="Redact photo">
          <Card className="max-w-3xl w-full p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-heading text-base font-semibold">Redact Sensitive Region</h3>
                <p className="text-xs text-[#64748B]">Click and drag across the image to blur faces, plates, or personal details permanently.</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setRedactTarget(null)}>Cancel</Button>
            </div>
            <div
              className="relative select-none overflow-hidden rounded-lg bg-slate-900 cursor-crosshair"
              onMouseDown={(e) => {
                const pt = getNormalizedPoint(e);
                setDragStart(pt);
                setDraftBox({ x: pt.x, y: pt.y, width: 0.01, height: 0.01 });
              }}
              onMouseMove={(e) => {
                if (!dragStart) return;
                const pt = getNormalizedPoint(e);
                setDraftBox({
                  x: Math.min(dragStart.x, pt.x),
                  y: Math.min(dragStart.y, pt.y),
                  width: Math.max(0.01, Math.abs(pt.x - dragStart.x)),
                  height: Math.max(0.01, Math.abs(pt.y - dragStart.y)),
                });
              }}
              onMouseUp={() => setDragStart(null)}
            >
              <img
                ref={redactImgRef}
                src={api.inspections.photoFileUrl(inspection.id, redactTarget.photo_id, redactTarget.updated_at)}
                alt="Redaction canvas"
                className="max-h-[65vh] w-full object-contain pointer-events-none"
              />
              {draftBox && (
                <div
                  className="absolute border-2 border-amber-400 bg-amber-400/25 pointer-events-none"
                  style={{
                    left: `${draftBox.x * 100}%`,
                    top: `${draftBox.y * 100}%`,
                    width: `${draftBox.width * 100}%`,
                    height: `${draftBox.height * 100}%`,
                  }}
                />
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDraftBox(null)}>Clear selection</Button>
              <Button onClick={applyRedaction} disabled={!draftBox}>Apply permanent blur</Button>
            </div>
          </Card>
        </div>
      )}
    </Card>
  );
}
