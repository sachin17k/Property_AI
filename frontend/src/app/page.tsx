"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Camera,
  CheckCircle2,
  FileSearch,
  GitCompare,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { BotanicalPattern } from "@/components/botanical-pattern";
import { FloatingGlitters } from "@/components/floating-glitters";
import { Badge, Button, Card, Input, Select } from "@/components/ui";
import { api } from "@/lib/api";
import type { InspectionRecord } from "@/lib/types";

export default function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newType, setNewType] = useState("Single-family home");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareResult, setCompareResult] = useState<Awaited<ReturnType<typeof api.inspections.compare>> | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; status: string; message: string }>>({});
  const [testing, setTesting] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["inspections", search, statusFilter],
    queryFn: () => api.inspections.list(search, statusFilter),
  });

  const providersQuery = useQuery({
    queryKey: ["providers-status"],
    queryFn: () => api.providers.status(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.inspections.create({
        property: {
          name: newName.trim() || "Untitled Property",
          address: newAddress.trim(),
          property_type: newType,
          inspection_date: new Date().toISOString().slice(0, 10),
          assessor: "",
          notes: "",
        },
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["inspections"] });
      setShowNewModal(false);
      router.push(`/inspections/${created.id}`);
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : "Failed to create assessment."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.inspections.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inspections"] }),
  });

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const runCompare = async () => {
    if (compareIds.length !== 2) return;
    try {
      const res = await api.inspections.compare(compareIds[0], compareIds[1]);
      setCompareResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Compare failed.");
    }
  };

  const runProviderTest = async (provider: string) => {
    setTesting(provider);
    try {
      const res = await api.providers.test(provider);
      setTestResults((prev) => ({ ...prev, [provider]: res }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [provider]: {
          ok: false,
          status: "retryable_failure",
          message: err instanceof Error ? err.message : "Test failed",
        },
      }));
    } finally {
      setTesting(null);
    }
  };

  const statusBadge = (status: InspectionRecord["status"]) => {
    if (status === "approved") return <Badge tone="success">Approved</Badge>;
    if (status === "in_review") return <Badge tone="cobalt">In review</Badge>;
    if (status === "analyzing") return <Badge tone="warning">Analyzing</Badge>;
    return <Badge tone="neutral">Draft</Badge>;
  };

  const providerBadge = (status: string) => {
    if (status === "configured" || status === "ok") {
      return (
        <Badge tone="success">
          <CheckCircle2 className="h-3 w-3" /> Configured
        </Badge>
      );
    }
    if (status === "missing_key") {
      return (
        <Badge tone="warning">
          <KeyRound className="h-3 w-3" /> Missing key
        </Badge>
      );
    }
    if (status === "disabled") {
      return (
        <Badge tone="neutral">
          <Ban className="h-3 w-3" /> Disabled
        </Badge>
      );
    }
    return (
      <Badge tone="danger">
        <AlertTriangle className="h-3 w-3" /> {status}
      </Badge>
    );
  };

  const counts = listQuery.data?.counts ?? { total: 0, draft: 0, analyzing: 0, in_review: 0, approved: 0 };
  const items = listQuery.data?.items ?? [];

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-20 pb-14">
        {/* 1. Simple Intro (Soft Dark Bubble) */}
        <section className="interactive-bubble relative overflow-hidden rounded-[2rem] border border-[#2b4233] bg-gradient-to-b from-[#192b20] to-[#14231A] px-8 py-16 sm:px-14 sm:py-24 text-[#f4f6f0] shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_24px_54px_-12px_rgba(20,35,26,0.4)]">
          <BotanicalPattern tone="dark" />
          <FloatingGlitters />
          <div className="relative z-10 max-w-3xl space-y-7">
            <h1 className="font-heading text-5xl sm:text-6xl lg:text-7xl font-bold tracking-[-0.03em] leading-[1.06] text-white">
              Clearer property{" "}
              <span className="font-[family-name:var(--font-cursive)] italic font-medium text-[#B5E838]">
                assessments.
              </span>
            </h1>
            <p className="text-lg sm:text-xl text-[#c8d3cb] leading-relaxed max-w-2xl">
              Document site conditions, analyze 32 building components with AI, and deliver
              verified inspection reports with complete clarity.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <a href="#workspace">
                <Button size="lg" className="min-h-14 px-9 py-4 text-lg">
                  Open Workspace
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Button>
              </a>
            </div>
          </div>
        </section>

        {/* 2. About the Website */}
        <section className="space-y-7">
          <div className="space-y-2">
            <h2 className="font-heading text-3xl sm:text-4xl font-semibold tracking-tight text-[#14231A]">
              Structured inspection workflow
            </h2>
            <p className="text-base sm:text-lg text-[#5C6B61]">
              From field photography to an approved condition record in three steps.
            </p>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            <Card className="interactive-bubble relative overflow-hidden rounded-[1.75rem] p-7 space-y-3 bg-gradient-to-b from-[#203628] to-[#14231A] border-[#2b4233] text-[#f4f6f0] shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_14px_34px_-8px_rgba(20,35,26,0.35)]">
              <FloatingGlitters />
              <p className="relative z-10 text-xs font-mono uppercase tracking-widest text-[#B5E838]">01 · Document</p>
              <h3 className="relative z-10 font-heading text-2xl font-semibold text-white">Site &amp; Evidence</h3>
              <p className="relative z-10 text-base text-[#c8d3cb] leading-relaxed">
                Record property details, verify location context, and organize redacted site photos.
              </p>
            </Card>
            <Card className="interactive-bubble relative overflow-hidden rounded-[1.75rem] p-7 space-y-3 bg-gradient-to-b from-[#203628] to-[#14231A] border-[#2b4233] text-[#f4f6f0] shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_14px_34px_-8px_rgba(20,35,26,0.35)]">
              <FloatingGlitters />
              <p className="relative z-10 text-xs font-mono uppercase tracking-widest text-[#B5E838]">02 · Evaluate</p>
              <h3 className="relative z-10 font-heading text-2xl font-semibold text-white">Condition Analysis</h3>
              <p className="relative z-10 text-base text-[#c8d3cb] leading-relaxed">
                Review AI-assisted findings across 32 structural, exterior, and interior components.
              </p>
            </Card>
            <Card className="interactive-bubble relative overflow-hidden rounded-[1.75rem] p-7 space-y-3 bg-gradient-to-b from-[#203628] to-[#14231A] border-[#2b4233] text-[#f4f6f0] shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_14px_34px_-8px_rgba(20,35,26,0.35)]">
              <FloatingGlitters />
              <p className="relative z-10 text-xs font-mono uppercase tracking-widest text-[#B5E838]">03 · Deliver</p>
              <h3 className="relative z-10 font-heading text-2xl font-semibold text-white">Approved Reports</h3>
              <p className="relative z-10 text-base text-[#c8d3cb] leading-relaxed">
                Sign off on final ratings, lock revision snapshots, and export PDF or JSON files.
              </p>
            </Card>
          </div>
        </section>

        {/* 3. Inspection Workspace (Dark Green Bubble) */}
        <section
          id="workspace"
          className="interactive-bubble relative overflow-hidden rounded-[2rem] border border-[#2b4233] bg-gradient-to-b from-[#192b20] to-[#14231A] p-7 sm:p-10 text-[#f4f6f0] shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_24px_54px_-12px_rgba(20,35,26,0.4)] space-y-6 scroll-mt-24"
        >
          <BotanicalPattern tone="dark" />
          <FloatingGlitters />

          <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-heading text-3xl sm:text-4xl font-semibold tracking-tight text-white">
                Inspection Workspace
              </h2>
              <p className="text-base text-[#c8d3cb] mt-1">
                Manage active drafts, compare revisions, and open completed reports.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {compareIds.length === 2 && (
                <Button
                  variant="outline"
                  size="lg"
                  className="min-h-12 px-7 text-base border-[#2e4737] bg-[#1c2f23] from-[#1c2f23] to-[#1c2f23] text-white hover:from-[#263b2d] hover:to-[#263b2d]"
                  onClick={runCompare}
                >
                  <GitCompare className="h-4 w-4 text-[#B5E838]" /> Compare Selected (2)
                </Button>
              )}
              <Button size="lg" className="min-h-12 px-7 text-base" onClick={() => setShowNewModal(true)}>
                <Plus className="h-4 w-4" /> New Assessment
              </Button>
            </div>
          </div>

          {errorMsg && (
            <div role="alert" className="relative z-10 rounded-xl border border-red-700/60 bg-red-950/50 p-3 text-sm text-red-200">
              {errorMsg}
            </div>
          )}

          {/* Status Bubbles */}
          <div className="relative z-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-3xl border border-[#2b4233] bg-gradient-to-b from-[#203628] to-[#182a1f] p-5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_8px_24px_rgba(0,0,0,0.2)] transition-all hover:-translate-y-0.5">
              <p className="text-xs font-medium text-[#9eb0a3]">Total assessments</p>
              <p className="font-stat mt-1.5 font-heading text-3xl font-bold tabular-nums text-white">{counts.total}</p>
            </div>
            <div className="rounded-3xl border border-[#2b4233] bg-gradient-to-b from-[#203628] to-[#182a1f] p-5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_8px_24px_rgba(0,0,0,0.2)] transition-all hover:-translate-y-0.5">
              <p className="text-xs font-medium text-[#9eb0a3]">Drafts</p>
              <p className="font-stat mt-1.5 font-heading text-3xl font-bold tabular-nums text-white">{counts.draft}</p>
            </div>
            <div className="rounded-3xl border border-[#2b4233] bg-gradient-to-b from-[#203628] to-[#182a1f] p-5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_8px_24px_rgba(0,0,0,0.2)] transition-all hover:-translate-y-0.5">
              <p className="text-xs font-medium text-[#9eb0a3]">In review</p>
              <p className="font-stat mt-1.5 font-heading text-3xl font-bold tabular-nums text-[#B5E838]">{counts.in_review}</p>
            </div>
            <div className="rounded-3xl border border-[#2b4233] bg-gradient-to-b from-[#203628] to-[#182a1f] p-5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_8px_24px_rgba(0,0,0,0.2)] transition-all hover:-translate-y-0.5">
              <p className="text-xs font-medium text-[#9eb0a3]">Approved snapshots</p>
              <p className="font-stat mt-1.5 font-heading text-3xl font-bold tabular-nums text-emerald-400">{counts.approved}</p>
            </div>
          </div>

          {/* Search & Filter */}
          <div className="relative z-10 rounded-3xl border border-[#2b4233] bg-gradient-to-b from-[#203628] to-[#182a1f] p-4 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_8px_24px_rgba(0,0,0,0.2)]">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9eb0a3]" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by property name, address, or ID..."
                  className="rounded-full pl-10 border-[#2e4737] bg-[#14231A] text-white placeholder:text-[#9eb0a3]"
                  aria-label="Search inspections"
                />
              </div>
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-full sm:w-48 border-[#2e4737] bg-[#14231A] text-white"
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                <option value="draft">Draft</option>
                <option value="analyzing">Analyzing</option>
                <option value="in_review">In review</option>
                <option value="approved">Approved</option>
              </Select>
            </div>
          </div>

          {/* Inspection List */}
          <div className="relative z-10">
            {listQuery.isLoading ? (
              <div className="rounded-2xl border border-[#263b2d] bg-[#1c2f23]/90 p-10 text-center text-sm text-[#c8d3cb]">
                Loading inspections...
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-[#263b2d] bg-[#1c2f23]/90 p-12 text-center space-y-4">
                <FileSearch className="mx-auto h-10 w-10 text-[#B5E838]" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="font-heading text-xl font-semibold text-white">No inspections yet</h3>
                  <p className="text-sm text-[#c8d3cb] max-w-md mx-auto">
                    Start a new property assessment to upload evidence photos and run condition analysis.
                  </p>
                </div>
                <div className="flex justify-center">
                  <Button size="lg" onClick={() => setShowNewModal(true)}>
                    <Plus className="h-4 w-4" /> Start Assessment
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {items.map((item) => {
                  const firstPhoto = item.photos[0];
                  const isSelectedForCompare = compareIds.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-2xl border border-[#263b2d] bg-[#1c2f23]/95 flex flex-col justify-between transition-all hover:border-[#4A7C59]"
                    >
                      <div>
                        <div className="relative h-40 bg-[#0f1b14] border-b border-[#263b2d]">
                          {firstPhoto ? (
                            <img
                              src={api.inspections.photoThumbUrl(item.id, firstPhoto.photo_id, firstPhoto.updated_at)}
                              alt={firstPhoto.caption || item.property.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xs text-[#9eb0a3] gap-2">
                              <Camera className="h-4 w-4" /> No photos uploaded
                            </div>
                          )}
                          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                            {statusBadge(item.status)}
                          </div>
                        </div>

                        <div className="p-4 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-heading text-base font-semibold text-white line-clamp-1">
                              {item.property.name}
                            </h3>
                            <span className="font-mono text-[11px] text-[#9eb0a3] shrink-0">Rev {item.revision}</span>
                          </div>
                          <p className="text-xs text-[#c8d3cb] line-clamp-1">
                            {item.property.address || "No address recorded"}
                          </p>
                          <div className="flex items-center gap-3 text-xs text-[#9eb0a3] pt-1">
                            <span className="inline-flex items-center gap-1">
                              <Camera className="h-3.5 w-3.5" /> {item.photos.length} photos
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Layers className="h-3.5 w-3.5" /> 32 components
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-[#263b2d] px-4 py-3 bg-[#14231A]/70">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleCompare(item.id)}
                            className={`rounded-full px-3 py-1 text-xs font-medium border cursor-pointer transition-all ${
                              isSelectedForCompare
                                ? "border-[#B5E838] bg-[#B5E838]/20 text-[#B5E838]"
                                : "border-[#2e4737] text-[#c8d3cb] hover:bg-[#263b2d]"
                            }`}
                          >
                            {isSelectedForCompare ? "Selected" : "Compare"}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${item.property.name}`}
                            onClick={() => {
                              if (window.confirm(`Delete "${item.property.name}" and all its media?`)) {
                                deleteMutation.mutate(item.id);
                              }
                            }}
                            className="rounded-md p-1.5 text-[#9eb0a3] hover:bg-red-950/60 hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <Link href={`/inspections/${item.id}${item.status === "in_review" || item.status === "approved" ? "?step=5" : ""}`}>
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-[#2e4737] bg-[#1c2f23] from-[#1c2f23] to-[#1c2f23] text-white hover:from-[#263b2d] hover:to-[#263b2d]"
                          >
                            {item.status === "approved" ? "View snapshot" : "Resume"}
                            <ArrowRight className="h-3.5 w-3.5 text-[#B5E838]" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 4. Providers & Integration Status (Bottom Scroll Bubble) */}
        <section id="providers" className="interactive-bubble relative overflow-hidden rounded-[2rem] border border-[#2b4233] bg-gradient-to-b from-[#192b20] to-[#14231A] p-7 sm:p-10 text-[#f4f6f0] shadow-[inset_0_1px_1px_rgba(255,255,255,0.14),0_24px_54px_-12px_rgba(20,35,26,0.4)] space-y-6">
          <BotanicalPattern tone="dark" />
          <FloatingGlitters />
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-heading text-2xl sm:text-3xl font-semibold text-white">
                Providers &amp; Integration Status
              </h2>
              <p className="text-sm sm:text-base text-[#c8d3cb]">
                Live diagnostics for AI and location services. API keys remain server-side.
              </p>
            </div>
            <Button
              variant="outline"
              size="md"
              className="border-[#263b2d] bg-[#1c2f23] from-[#1c2f23] to-[#1c2f23] text-white hover:from-[#263b2d] hover:to-[#263b2d]"
              onClick={() => providersQuery.refetch()}
            >
              <RefreshCw className="h-4 w-4 text-[#B5E838]" /> Refresh status
            </Button>
          </div>

          <div className="relative z-10">
            {providersQuery.isLoading ? (
              <div className="rounded-2xl border border-[#263b2d] bg-[#1c2f23]/80 p-6 text-sm text-[#c8d3cb]">
                Loading provider diagnostics...
              </div>
            ) : providersQuery.data ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {Object.entries(providersQuery.data).map(([key, info]) => {
                  const test = testResults[key];
                  const canTest = ["gemini", "geoapify", "maptiler", "mapillary", "open_elevation", "open_meteo"].includes(key);
                  return (
                    <div
                      key={key}
                      className="rounded-2xl border border-[#263b2d] bg-[#1c2f23]/90 p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-heading text-lg font-semibold capitalize text-white">
                            {key.replace("_", " ")}
                          </h3>
                          <p className="text-xs text-[#c8d3cb] mt-0.5">{info.note}</p>
                        </div>
                        {providerBadge(info.status)}
                      </div>

                      {info.model && (
                        <p className="text-xs font-mono text-[#9eb0a3]">Model: {info.model}</p>
                      )}

                      {test && (
                        <div
                          className={`rounded-lg border p-2.5 text-xs ${
                            test.ok
                              ? "border-emerald-700/60 bg-emerald-950/50 text-emerald-200"
                              : "border-amber-700/60 bg-amber-950/50 text-amber-200"
                          }`}
                        >
                          <span className="font-semibold uppercase">{test.status}:</span> {test.message}
                        </div>
                      )}

                      {canTest && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="border-[#2e4737] bg-[#14231A] from-[#14231A] to-[#14231A] text-white hover:from-[#263b2d] hover:to-[#263b2d]"
                          disabled={testing === key}
                          onClick={() => runProviderTest(key)}
                        >
                          {testing === key ? "Testing..." : "Test connection"}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {/* New Assessment Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Create new assessment">
          <Card className="w-full max-w-md p-6 space-y-4">
            <h2 className="font-heading text-lg font-semibold">New Property Assessment</h2>
            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="new-name" className="text-xs font-medium">Property name</label>
                <Input id="new-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Maple Street Duplex" />
              </div>
              <div className="space-y-1">
                <label htmlFor="new-addr" className="text-xs font-medium">Street address (optional)</label>
                <Input id="new-addr" value={newAddress} onChange={(e) => setNewAddress(e.target.value)} placeholder="123 Maple St, Austin, TX" />
              </div>
              <div className="space-y-1">
                <label htmlFor="new-type" className="text-xs font-medium">Property type</label>
                <Select id="new-type" value={newType} onChange={(e) => setNewType(e.target.value)}>
                  <option>Single-family home</option>
                  <option>Apartment / Condo</option>
                  <option>Townhouse</option>
                  <option>Commercial unit</option>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setShowNewModal(false)}>Cancel</Button>
              <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating..." : "Create & open"}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Compare Modal */}
      {compareResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Compare inspections">
          <Card className="w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
              <div>
                <h2 className="font-heading text-lg font-semibold">Inspection Comparison</h2>
                <p className="text-xs text-[#64748B]">
                  {compareResult.left.name} (Rev {compareResult.left.revision}) vs {compareResult.right.name} (Rev {compareResult.right.revision})
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setCompareResult(null)}>Close</Button>
            </div>
            <div className="overflow-y-auto p-6">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                    <th className="py-2 pr-3">Component</th>
                    <th className="py-2 pr-3">Left Rating</th>
                    <th className="py-2 pr-3">Right Rating</th>
                    <th className="py-2">Diff</th>
                  </tr>
                </thead>
                <tbody>
                  {compareResult.diffs.map((d) => (
                    <tr key={d.component_key} className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-medium">{d.label}</td>
                      <td className="py-2 pr-3">{d.left_rating} ({d.left_defects} defects)</td>
                      <td className="py-2 pr-3">{d.right_rating} ({d.right_defects} defects)</td>
                      <td className="py-2">
                        {d.changed ? (
                          <Badge tone="warning">Changed</Badge>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" /> Match</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
