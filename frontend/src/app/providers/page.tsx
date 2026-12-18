"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, AlertTriangle, RefreshCw, KeyRound, Ban } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { BotanicalPattern } from "@/components/botanical-pattern";
import { FloatingGlitters } from "@/components/floating-glitters";
import { Badge, Button, Card } from "@/components/ui";
import { api } from "@/lib/api";

export default function ProvidersPage() {
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; status: string; message: string }>>({});
  const [testing, setTesting] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ["providers-status"],
    queryFn: () => api.providers.status(),
  });

  const runTest = async (provider: string) => {
    setTesting(provider);
    try {
      const res = await api.providers.test(provider);
      setTestResults((prev) => ({ ...prev, [provider]: res }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [provider]: { ok: false, status: "retryable_failure", message: err instanceof Error ? err.message : "Test failed" },
      }));
    } finally {
      setTesting(null);
    }
  };

  const badgeFor = (status: string) => {
    if (status === "configured" || status === "ok") return <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> Configured</Badge>;
    if (status === "missing_key") return <Badge tone="warning"><KeyRound className="h-3 w-3" /> Missing key</Badge>;
    if (status === "disabled") return <Badge tone="neutral"><Ban className="h-3 w-3" /> Disabled</Badge>;
    return <Badge tone="danger"><AlertTriangle className="h-3 w-3" /> {status}</Badge>;
  };

  return (
    <AppShell breadcrumbs={[{ label: "Providers & Keys" }]}>
      <div className="mx-auto max-w-5xl">
        <section className="interactive-bubble relative overflow-hidden rounded-[2rem] border border-[#2b4233] bg-gradient-to-b from-[#192b20] to-[#14231A] p-7 sm:p-10 text-[#f4f6f0] shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_24px_54px_-12px_rgba(20,35,26,0.4)] space-y-6">
          <BotanicalPattern tone="dark" />
          <FloatingGlitters />

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-heading text-2xl sm:text-3xl font-semibold text-white">Providers &amp; Integration Status</h1>
              <p className="text-sm text-[#c8d3cb]">
                Live diagnostics for AI and location services. API keys remain server-side.
              </p>
            </div>
            <Button
              variant="outline"
              size="md"
              className="border-[#2e4737] bg-[#1c2f23] from-[#1c2f23] to-[#1c2f23] text-white hover:from-[#263b2d] hover:to-[#263b2d]"
              onClick={() => statusQuery.refetch()}
            >
              <RefreshCw className="h-4 w-4 text-[#B5E838]" /> Refresh status
            </Button>
          </div>

          <div className="relative z-10 dark-workspace">
            {statusQuery.isLoading ? (
              <Card className="p-8 text-sm text-[#c8d3cb]">Loading provider diagnostics...</Card>
            ) : statusQuery.data ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {Object.entries(statusQuery.data).map(([key, info]) => {
                  const test = testResults[key];
                  const canTest = ["gemini", "geoapify", "maptiler", "mapillary", "open_elevation", "open_meteo"].includes(key);
                  return (
                    <Card key={key} className="p-5 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="font-heading text-base font-semibold capitalize text-white">{key.replace("_", " ")}</h2>
                          <p className="text-xs text-[#c8d3cb] mt-0.5">{info.note}</p>
                        </div>
                        {badgeFor(info.status)}
                      </div>

                      {info.model && (
                        <p className="text-xs font-mono text-[#9eb0a3]">Model: {info.model}</p>
                      )}

                      {test && (
                        <div className="rounded-lg border p-2.5 text-xs">
                          <span className="font-semibold uppercase">{test.status}:</span> {test.message}
                        </div>
                      )}

                      {canTest && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={testing === key}
                          onClick={() => runTest(key)}
                        >
                          {testing === key ? "Testing..." : "Test connection"}
                        </Button>
                      )}
                    </Card>
                  );
                })}
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
