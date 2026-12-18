"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, FileJson, FileText, Save } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { BotanicalPattern } from "@/components/botanical-pattern";
import { FloatingGlitters } from "@/components/floating-glitters";
import { StepAnalyze } from "@/components/inspection/step-analyze";
import { StepLocation } from "@/components/inspection/step-location";
import { StepPhotos } from "@/components/inspection/step-photos";
import { StepProperty } from "@/components/inspection/step-property";
import { StepReview } from "@/components/inspection/step-review";
import { Badge, Button, Card } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { ComponentAssessment, InspectionRecord, LocationContext } from "@/lib/types";

const STEPS = [
  { id: 1, label: "Property" },
  { id: 2, label: "Location" },
  { id: 3, label: "Photos" },
  { id: 4, label: "AI Analysis" },
  { id: 5, label: "Report" },
];

export default function InspectionWorkspacePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const initialStep = Math.min(5, Math.max(1, Number(searchParams.get("step") || "1") || 1));
  const [step, setStep] = useState<number>(initialStep);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "conflict" | "error">("idle");
  const [redactAddressExport, setRedactAddressExport] = useState(false);
  const [redactPersonalExport, setRedactPersonalExport] = useState(false);

  const inspQuery = useQuery({
    queryKey: ["inspection", params.id],
    queryFn: () => api.inspections.get(params.id),
  });

  const goStep = useCallback(
    (nextStep: number) => {
      setStep(nextStep);
      router.replace(`/inspections/${params.id}?step=${nextStep}`, { scroll: false });
    },
    [params.id, router]
  );

  useEffect(() => {
    const urlStep = Number(searchParams.get("step") || "0");
    if (urlStep >= 1 && urlStep <= 5 && urlStep !== step) {
      setStep(urlStep);
    }
  }, [searchParams, step]);

  const setRecord = (updated: InspectionRecord) => {
    queryClient.setQueryData(["inspection", params.id], updated);
    queryClient.invalidateQueries({ queryKey: ["inspections"] });
  };

  const patchInspection = async (payload: Record<string, unknown>): Promise<boolean> => {
    const current = queryClient.getQueryData<InspectionRecord>(["inspection", params.id]) ?? inspQuery.data;
    if (!current) return false;
    setSaveState("saving");
    try {
      const updated = await api.inspections.update(current.id, {
        ...payload,
        expected_version: current.version,
      });
      setRecord(updated);
      setSaveState("saved");
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setSaveState("conflict");
      } else {
        setSaveState("error");
      }
      return false;
    }
  };

  const insp = inspQuery.data;
  const isApproved = insp?.status === "approved";

  return (
    <AppShell
      breadcrumbs={[
        { label: "Inspections", href: "/" },
        { label: insp?.property.name || params.id },
      ]}
      actions={
        insp ? (
          <div className="flex flex-wrap items-center gap-3">
            <label className="hidden xl:inline-flex items-center gap-2 text-sm font-medium text-[#14231A] cursor-pointer">
              <input
                type="checkbox"
                checked={redactAddressExport}
                onChange={(e) => setRedactAddressExport(e.target.checked)}
                className="h-4 w-4 accent-[#4A7C59]"
              />
              Redact address
            </label>
            <label className="hidden xl:inline-flex items-center gap-2 text-sm font-medium text-[#14231A] cursor-pointer mr-1">
              <input
                type="checkbox"
                checked={redactPersonalExport}
                onChange={(e) => setRedactPersonalExport(e.target.checked)}
                className="h-4 w-4 accent-[#4A7C59]"
              />
              Redact personal
            </label>
            <a href={api.inspections.exportPdfUrl(insp.id, redactAddressExport, redactPersonalExport)} target="_blank" rel="noreferrer">
              <Button
                size="md"
                variant="outline"
                className="border-[#bccab5] bg-[#dce4d7]/80 from-[#e6ece2] to-[#d6e0d0] text-[#14231A] hover:from-[#d4dfd0] hover:to-[#c6d4bf] hover:border-[#4A7C59]"
              >
                <FileText className="h-4 w-4 text-[#4A7C59]" /> PDF
              </Button>
            </a>
            <a href={api.inspections.exportJsonUrl(insp.id, redactAddressExport, redactPersonalExport)} target="_blank" rel="noreferrer">
              <Button
                size="md"
                variant="outline"
                className="border-[#bccab5] bg-[#dce4d7]/80 from-[#e6ece2] to-[#d6e0d0] text-[#14231A] hover:from-[#d4dfd0] hover:to-[#c6d4bf] hover:border-[#4A7C59]"
              >
                <FileJson className="h-4 w-4 text-[#4A7C59]" /> JSON
              </Button>
            </a>
            <Button
              size="md"
              variant="outline"
              className="border-[#bccab5] bg-[#dce4d7]/60 from-[#e6ece2] to-[#d6e0d0] text-[#14231A] hover:from-[#d4dfd0] hover:to-[#c6d4bf]"
              onClick={() => router.push("/")}
            >
              <Save className="h-4 w-4 text-[#4A7C59]" /> Save &amp; exit
            </Button>
          </div>
        ) : null
      }
    >
      <div className="mx-auto max-w-6xl space-y-6">
        {inspQuery.isLoading ? (
          <Card className="p-10 text-center text-sm text-[#64748B]">Loading inspection workspace...</Card>
        ) : inspQuery.isError || !insp ? (
          <Card className="p-10 text-center space-y-3">
            <p className="text-sm text-red-600">Unable to load this inspection.</p>
            <Button variant="outline" onClick={() => router.push("/")}>Back to dashboard</Button>
          </Card>
        ) : (
          <>
            {/* Stepper & Revision Status */}
            <section className="interactive-bubble relative overflow-hidden rounded-[2rem] border border-[#2b4233] bg-gradient-to-b from-[#192b20] to-[#14231A] p-6 text-[#f4f6f0] shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_20px_50px_-12px_rgba(20,35,26,0.35)]">
              <BotanicalPattern tone="dark" />
              <FloatingGlitters />
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  {STEPS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => goStep(s.id)}
                      className={`btn-ripple inline-flex items-center gap-2 rounded-full px-6 py-3 text-base font-medium transition-all duration-200 cursor-pointer hover:scale-[1.03] active:scale-[0.97] ${
                        step === s.id
                          ? "bg-gradient-to-b from-[#c4f24b] to-[#a8dc28] text-[#14231A] font-semibold shadow-[inset_0_1px_1px_rgba(255,255,255,0.75),0_4px_14px_rgba(181,232,56,0.45)]"
                          : "border border-[#2e4737] bg-[#1c2f23] text-[#c8d3cb] hover:bg-[#263b2d] hover:text-white"
                      }`}
                    >
                      <span className="font-mono">{s.id}.</span>
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {insp.is_demo && <Badge tone="demo">Offline Demo</Badge>}
                  <Badge tone={isApproved ? "success" : "neutral"} className="border-[#2e4737] bg-[#1c2f23] text-[#f4f6f0]">
                    Rev {insp.revision} · v{insp.version}
                  </Badge>
                  {saveState === "saving" && <span className="text-xs text-[#c8d3cb]">Saving...</span>}
                  {saveState === "saved" && <span className="text-xs text-[#B5E838]">Saved</span>}
                  {saveState === "error" && <span role="alert" className="text-xs text-red-300">Save failed — retry</span>}
                </div>
              </div>
            </section>

            {saveState === "conflict" && (
              <div role="alert" className="rounded-2xl border border-red-700/60 bg-red-950/60 p-3 text-xs text-red-200 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  Revision conflict detected: a newer version exists on the server.
                </span>
                <Button size="sm" variant="outline" onClick={() => { setSaveState("idle"); inspQuery.refetch(); }}>
                  Reload latest
                </Button>
              </div>
            )}

            <section className="interactive-bubble relative overflow-hidden rounded-[2rem] border border-[#2b4233] bg-gradient-to-b from-[#192b20] to-[#14231A] p-6 sm:p-8 text-[#f4f6f0] shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_24px_54px_-12px_rgba(20,35,26,0.4)]">
              <BotanicalPattern tone="dark" />
              <FloatingGlitters />
              <div key={step} className="dark-workspace relative z-10 animate-page-in">
            {step === 1 && (
              <StepProperty
                inspection={insp}
                disabled={isApproved}
                onSave={(property) => patchInspection({ property })}
                onNext={() => goStep(2)}
              />
            )}

            {step === 2 && (
              <StepLocation
                inspection={insp}
                disabled={isApproved}
                onSave={(location: LocationContext) => patchInspection({ location })}
                onBack={() => goStep(1)}
                onNext={() => goStep(3)}
              />
            )}

            {step === 3 && (
              <StepPhotos
                inspection={insp}
                disabled={isApproved}
                onUpdated={setRecord}
                onBack={() => goStep(2)}
                onNext={() => goStep(4)}
              />
            )}

            {step === 4 && (
              <StepAnalyze
                inspection={insp}
                disabled={isApproved}
                onConsentChange={(given) => patchInspection({ ai_consent_given: given })}
                onJobDone={async () => {
                  const fresh = await inspQuery.refetch();
                  if (fresh.data) setRecord(fresh.data);
                }}
                onBack={() => goStep(3)}
                onNext={() => goStep(5)}
              />
            )}

            {step === 5 && (
              <StepReview
                inspection={insp}
                onSaveComponents={(components: ComponentAssessment[]) => patchInspection({ components })}
                onBack={() => goStep(4)}
              />
            )}
            </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
