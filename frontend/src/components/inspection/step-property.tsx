"use client";

import React, { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, Card, Input, Select, Textarea } from "@/components/ui";
import type { InspectionRecord } from "@/lib/types";

const schema = z.object({
  name: z.string().min(1, "Property name is required.").max(140),
  address: z.string().max(300),
  property_type: z.string().min(1),
  inspection_date: z.string(),
  assessor: z.string().max(120),
  notes: z.string().max(2000),
});

type Values = z.infer<typeof schema>;

export function StepProperty({
  inspection,
  disabled,
  onSave,
  onNext,
}: {
  inspection: InspectionRecord;
  disabled: boolean;
  onSave: (property: InspectionRecord["property"]) => Promise<boolean>;
  onNext: () => void;
}) {
  const draftKey = `property-ai:draft:${inspection.id}:property`;
  const [localDraft] = useState<Values | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (!raw) return null;
      const parsed = schema.safeParse(JSON.parse(raw));
      if (!parsed.success) return null;
      return JSON.stringify(parsed.data) === JSON.stringify(inspection.property) ? null : parsed.data;
    } catch {
      return null;
    }
  });
  const [hasRecoveredDraft, setHasRecoveredDraft] = useState(Boolean(localDraft));
  const [autoState, setAutoState] = useState<"idle" | "pending" | "saved" | "local">("idle");
  const savingRef = useRef(false);
  const onSaveRef = useRef(onSave);

  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: localDraft ?? inspection.property,
  });

  const values = watch();
  const serialized = JSON.stringify(values);

  useEffect(() => {
    if (!hasRecoveredDraft) {
      reset(inspection.property);
    }
  }, [inspection.property, reset, hasRecoveredDraft]);

  useEffect(() => {
    if (disabled || typeof window === "undefined") return;
    if (!isDirty && !hasRecoveredDraft) {
      window.localStorage.removeItem(draftKey);
      setAutoState("idle");
      return;
    }
    if (savingRef.current) return;

    window.localStorage.setItem(draftKey, serialized);
    setAutoState("pending");
    const timer = window.setTimeout(async () => {
      if (savingRef.current) return;
      savingRef.current = true;
      try {
        const ok = await onSaveRef.current(JSON.parse(serialized) as Values);
        if (ok) {
          window.localStorage.removeItem(draftKey);
          setHasRecoveredDraft(false);
          setAutoState("saved");
          reset(JSON.parse(serialized) as Values);
        } else {
          setAutoState("local");
        }
      } finally {
        savingRef.current = false;
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [serialized, disabled, isDirty, hasRecoveredDraft, draftKey, reset]);

  const persist = async (vals: Values) => {
    const ok = await onSave(vals);
    if (!ok) return false;
    if (typeof window !== "undefined") window.localStorage.removeItem(draftKey);
    setHasRecoveredDraft(false);
    setAutoState("saved");
    reset(vals);
    return true;
  };

  const submitAndStay = async (vals: Values) => {
    await persist(vals);
  };

  const submitAndNext = async (vals: Values) => {
    if (!disabled && JSON.stringify(vals) !== JSON.stringify(inspection.property)) {
      const ok = await persist(vals);
      if (!ok) return;
    }
    onNext();
  };

  const discardRecoveredDraft = () => {
    if (typeof window !== "undefined") window.localStorage.removeItem(draftKey);
    setHasRecoveredDraft(false);
    setAutoState("idle");
    reset(inspection.property);
  };

  return (
    <Card className="p-6 space-y-6">
      <div>
        <h2 className="font-heading text-2xl sm:text-3xl font-semibold">1. Property Details</h2>
        <p className="text-sm text-[#64748B] dark:text-slate-400">
          Enter property details. Changes autosave automatically.
        </p>
      </div>

      {hasRecoveredDraft && !disabled && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <span>Recovered an unsaved local draft for this property. Review it, then save or discard it.</span>
          <Button type="button" size="sm" variant="outline" onClick={discardRecoveredDraft}>Discard local draft</Button>
        </div>
      )}

      <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit(submitAndNext)}>
        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="prop-name" className="text-sm font-medium">Property name</label>
          <Input id="prop-name" disabled={disabled} {...register("name")} />
          {errors.name && <p className="text-xs text-red-600">{errors.name.message}</p>}
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="prop-addr" className="text-sm font-medium">Street address</label>
          <Input id="prop-addr" disabled={disabled} placeholder="Excluded from Gemini photo prompts" {...register("address")} />
          <p className="text-xs text-[#64748B] dark:text-slate-400">Kept private to your workspace and excluded from AI image analysis.</p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="prop-type" className="text-sm font-medium">Property type</label>
          <Select id="prop-type" disabled={disabled} {...register("property_type")}>
            <option>Single-family home</option>
            <option>Apartment / Condo</option>
            <option>Townhouse</option>
            <option>Multi-family</option>
            <option>Commercial unit</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="prop-date" className="text-sm font-medium">Inspection date</label>
          <Input id="prop-date" type="date" disabled={disabled} {...register("inspection_date")} />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="prop-assessor" className="text-sm font-medium">Assessor</label>
          <Input id="prop-assessor" disabled={disabled} placeholder="Lead inspector name" {...register("assessor")} />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="prop-notes" className="text-sm font-medium">Site &amp; access notes</label>
          <Textarea id="prop-notes" rows={3} disabled={disabled} placeholder="Weather, access constraints, or scope notes..." {...register("notes")} />
        </div>

        <div className="sm:col-span-2 flex items-center justify-between gap-3 pt-2">
          <span className="text-xs text-[#64748B] dark:text-slate-400" aria-live="polite">
            {autoState === "pending" && "Unsaved changes — autosaving..."}
            {autoState === "saved" && "Draft saved."}
            {autoState === "local" && "Saved locally only — server sync failed. Retry save."}
          </span>
          <div className="flex items-center gap-3">
            {!disabled && (
              <Button type="button" variant="outline" onClick={handleSubmit(submitAndStay)} disabled={isSubmitting || (!isDirty && !hasRecoveredDraft)}>
                Save draft
              </Button>
            )}
            <Button type="submit" disabled={isSubmitting}>
              Continue to Location
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
