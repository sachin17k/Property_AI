"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Lock, Sparkles } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { AnalysisJobRecord, InspectionRecord } from "@/lib/types";

export function StepAnalyze({
  inspection,
  disabled,
  onConsentChange,
  onJobDone,
  onBack,
  onNext,
}: {
  inspection: InspectionRecord;
  disabled: boolean;
  onConsentChange: (given: boolean) => Promise<boolean>;
  onJobDone: () => Promise<void>;
  onBack: () => void;
  onNext: () => void;
}) {
  const [consent, setConsent] = useState(inspection.ai_consent_given);
  const [job, setJob] = useState<AnalysisJobRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [starting, setStarting] = useState(false);
  const pendingKeyRef = useRef<string | null>(null);
  const onJobDoneRef = useRef(onJobDone);

  useEffect(() => {
    onJobDoneRef.current = onJobDone;
  }, [onJobDone]);

  useEffect(() => {
    setConsent(inspection.ai_consent_given);
  }, [inspection.ai_consent_given]);

  // Recover an in-flight or recent job after refresh so analysis never appears lost.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const latest = await api.inspections.getLatestJob(inspection.id);
        if (!cancelled) setJob(latest);
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 404)) {
          // Non-fatal: user can still start a new analysis job.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [inspection.id]);

  const activeJobId = job && !["completed", "partial", "failed"].includes(job.status) ? job.id : null;

  useEffect(() => {
    if (!activeJobId) return;
    const timer = setInterval(async () => {
      try {
        const fresh = await api.inspections.getJob(inspection.id, activeJobId);
        setJob(fresh);
        if (["completed", "partial", "failed"].includes(fresh.status)) {
          await onJobDoneRef.current();
        }
      } catch {
        // ignore transient poll error; next tick retries
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [activeJobId, inspection.id]);

  const handleConsentToggle = async (checked: boolean) => {
    setConsent(checked);
    if (disabled) return;
    const ok = await onConsentChange(checked);
    if (!ok) {
      setConsent(!checked);
      setErrorMsg("Could not save AI processing consent. Please retry.");
    }
  };

  const handleStart = async () => {
    setErrorMsg("");
    setStarting(true);
    try {
      if (!pendingKeyRef.current) {
        const random = typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : Math.random().toString(36).slice(2);
        pendingKeyRef.current = `analyze-${inspection.id}-${Date.now()}-${random}`;
      }
      const created = await api.inspections.analyze(inspection.id, pendingKeyRef.current);
      pendingKeyRef.current = null;
      setJob(created);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to start AI analysis.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <Card className="p-6 space-y-6">
      <div>
        <h2 className="font-heading text-2xl sm:text-3xl font-semibold">4. AI Analysis</h2>
        <p className="text-sm text-[#64748B] dark:text-slate-400">
          Review sanitized photos and run AI condition analysis.
        </p>
      </div>

      {/* Sanitized Boundary Summary */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="interactive-bubble rounded-3xl border border-[#2b4233] bg-gradient-to-b from-[#203628] to-[#182a1f] p-6 space-y-2 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_10px_26px_rgba(0,0,0,0.22)]">
          <p className="text-sm font-semibold text-[#B5E838] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" /> Included
          </p>
          <ul className="text-sm text-[#e6efe8] space-y-1 list-disc pl-4">
            <li>{inspection.photos.length} sanitized photo(s)</li>
            <li>Categories &amp; captions</li>
            <li>32-component schema</li>
          </ul>
        </div>

        <div className="interactive-bubble rounded-3xl border border-[#2b4233] bg-gradient-to-b from-[#203628] to-[#182a1f] p-6 space-y-2 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_10px_26px_rgba(0,0,0,0.22)]">
          <p className="text-sm font-semibold text-[#f4f6f0] flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#9eb0a3]" /> Excluded
          </p>
          <ul className="text-sm text-[#c8d3cb] space-y-1 list-disc pl-4">
            <li>Address &amp; coordinates</li>
            <li>Map &amp; satellite imagery</li>
            <li>Personal details</li>
          </ul>
        </div>
      </div>

      {/* Photo Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {inspection.photos.map((p) => (
          <div
            key={p.photo_id}
            className="interactive-bubble rounded-3xl border border-[#2b4233] bg-gradient-to-b from-[#203628] to-[#14231A] overflow-hidden shadow-[inset_0_1px_1px_rgba(255,255,255,0.1),0_8px_20px_rgba(0,0,0,0.2)]"
          >
            <img
              src={api.inspections.photoThumbUrl(inspection.id, p.photo_id, p.updated_at)}
              alt={p.caption || p.filename}
              className="h-28 w-full object-cover"
            />
            <div className="px-3 py-2 text-xs font-medium truncate text-[#c8d3cb]">{p.category}</div>
          </div>
        ))}
      </div>

      {/* Consent Checkbox */}
      <label className="interactive-bubble flex items-center gap-3 rounded-3xl border border-[#2b4233] bg-gradient-to-b from-[#203628] to-[#182a1f] p-5 cursor-pointer shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_8px_24px_rgba(0,0,0,0.2)]">
        <input
          type="checkbox"
          className="h-4 w-4 accent-[#B5E838]"
          checked={consent}
          disabled={disabled}
          onChange={(e) => handleConsentToggle(e.target.checked)}
        />
        <span className="text-sm font-medium text-[#f4f6f0]">
          Authorize AI visual analysis on these {inspection.photos.length} sanitized photo(s).
        </span>
      </label>

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-900 p-3.5 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">{errorMsg}</p>
            <p className="text-xs mt-1">You can still continue to Step 5 to complete the 32-component review manually or test with Explore sample.</p>
          </div>
        </div>
      )}

      {/* Job Progress */}
      {job && (
        <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Job {job.id}</span>
            <Badge tone={job.status === "failed" ? "danger" : job.status === "completed" ? "success" : "cobalt"}>
              {job.status} ({job.progress}%)
            </Badge>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div className="h-full bg-[#4A7C59] transition-all" style={{ width: `${job.progress}%` }} />
          </div>
          <p className="text-xs text-[#64748B]">{job.message}</p>
          {job.error && <p className="text-xs text-red-600">{job.error}</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Button type="button" variant="outline" onClick={onBack}>Back</Button>
        <div className="flex items-center gap-2">
          {!disabled && (
            <Button type="button" onClick={handleStart} disabled={!consent || starting || inspection.photos.length === 0}>
              <Sparkles className="h-4 w-4" />
              {starting ? "Starting job..." : job?.status === "failed" ? "Retry Gemini Analysis" : "Run Gemini Analysis"}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onNext}>
            Continue to Review (55/45)
          </Button>
        </div>
      </div>
    </Card>
  );
}
