"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { AlertTriangle, Compass, MapPin, Mountain, Search, Sparkles } from "lucide-react";
import { Badge, Button, Card, Input } from "@/components/ui";
import { api } from "@/lib/api";
import type { InspectionRecord, LocationContext } from "@/lib/types";

const LocationMap = dynamic(() => import("./location-map"), {
  ssr: false,
  loading: () => <div className="h-80 w-full rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />,
});

export function StepLocation({
  inspection,
  disabled,
  onSave,
  onBack,
  onNext,
}: {
  inspection: InspectionRecord;
  disabled: boolean;
  onSave: (location: LocationContext) => Promise<boolean>;
  onBack: () => void;
  onNext: () => void;
}) {
  const [loc, setLoc] = useState<LocationContext>(inspection.location);
  const [query, setQuery] = useState(inspection.property.address || inspection.location.formatted_address || "");
  const [candidates, setCandidates] = useState<
    Array<{ formatted: string; lat: number; lng: number; attribution: string }>
  >([]);
  const [searchStatus, setSearchStatus] = useState("");
  const [mapMode, setMapMode] = useState<"street" | "satellite">("street");
  const [latInput, setLatInput] = useState(loc.lat !== null ? String(loc.lat) : "37.7749");
  const [lngInput, setLngInput] = useState(loc.lng !== null ? String(loc.lng) : "-122.4194");
  const [enriching, setEnriching] = useState(false);

  const maptilerConfigured = Boolean(process.env.NEXT_PUBLIC_MAPTILER_API_KEY);
  const mapillaryConfigured = Boolean(process.env.NEXT_PUBLIC_MAPILLARY_ACCESS_TOKEN);

  const activeLat = loc.lat ?? (Number.isFinite(Number(latInput)) ? Number(latInput) : 37.7749);
  const activeLng = loc.lng ?? (Number.isFinite(Number(lngInput)) ? Number(lngInput) : -122.4194);

  const handleGeocode = async () => {
    if (!query.trim()) return;
    setSearchStatus("Searching Geoapify...");
    try {
      const res = await api.providers.geocode(query);
      if (res.status !== "ok") {
        setSearchStatus(res.message || `Geoapify status: ${res.status}`);
        setCandidates([]);
        return;
      }
      setCandidates(res.candidates);
      setSearchStatus(res.candidates.length ? "" : "No candidates found. Adjust query or pin manually.");
    } catch (err) {
      setCandidates([]);
      setSearchStatus(err instanceof Error ? `Geocoding failed: ${err.message}` : "Geocoding failed. Try again or pin manually.");
    }
  };

  const applyCoordinates = async (lat: number, lng: number, formattedAddress = loc.formatted_address) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setSearchStatus("Enter a valid latitude (-90 to 90) and longitude (-180 to 180).");
      return;
    }
    setLatInput(lat.toFixed(6));
    setLngInput(lng.toFixed(6));
    setEnriching(true);
    try {
      const enriched = await api.providers.enrich(lat, lng, formattedAddress);
      setLoc(enriched);
      const ok = await onSave(enriched);
      if (!ok) setSearchStatus("Location updated locally but could not be saved. Reload or retry.");
    } catch {
      const fallback: LocationContext = {
        ...loc,
        lat,
        lng,
        formatted_address: formattedAddress,
        manual_override: true,
        verified: false,
        source: "manual",
      };
      setLoc(fallback);
      const ok = await onSave(fallback);
      if (!ok) setSearchStatus("Pinned location updated locally but could not be saved.");
    } finally {
      setEnriching(false);
    }
  };

  return (
    <Card className="p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl sm:text-3xl font-semibold">2. Location</h2>
          <p className="text-sm text-[#64748B] dark:text-slate-400">
            Search an address or pin the site on the map.
          </p>
        </div>
        {loc.verified ? (
          <Badge tone="success"><MapPin className="h-3 w-3" /> Verified</Badge>
        ) : (
          <Badge tone="warning"><AlertTriangle className="h-3 w-3" /> Unverified</Badge>
        )}
      </div>

      {/* Address Search */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search address via Geoapify..."
          aria-label="Address search"
        />
        <Button type="button" variant="outline" disabled={disabled} onClick={handleGeocode}>
          <Search className="h-4 w-4" /> Search
        </Button>
      </div>

      {searchStatus && (
        <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
          {searchStatus}
        </p>
      )}

      {candidates.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#64748B]">Select a geocoding candidate:</p>
          <div className="grid gap-2">
            {candidates.map((c, idx) => (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => applyCoordinates(c.lat, c.lng, c.formatted)}
                className="flex items-center justify-between rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-2.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <span>{c.formatted}</span>
                <span className="font-mono text-[#64748B]">{c.lat.toFixed(4)}, {c.lng.toFixed(4)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Map Mode Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={mapMode === "street" ? "primary" : "outline"}
            onClick={() => setMapMode("street")}
          >
            Street (OSM)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mapMode === "satellite" ? "primary" : "outline"}
            disabled={!maptilerConfigured}
            onClick={() => setMapMode("satellite")}
            title={maptilerConfigured ? "MapTiler Satellite" : "Missing NEXT_PUBLIC_MAPTILER_API_KEY"}
          >
            Satellite {!maptilerConfigured && "(Key missing)"}
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Input
            value={latInput}
            disabled={disabled}
            onChange={(e) => setLatInput(e.target.value)}
            className="w-32 font-mono text-xs"
            aria-label="Latitude"
          />
          <Input
            value={lngInput}
            disabled={disabled}
            onChange={(e) => setLngInput(e.target.value)}
            className="w-32 font-mono text-xs"
            aria-label="Longitude"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || enriching}
            onClick={() => applyCoordinates(Number(latInput), Number(lngInput))}
          >
            {enriching ? "Updating..." : "Apply pin"}
          </Button>
        </div>
      </div>

      <LocationMap
        lat={activeLat}
        lng={activeLng}
        mode={mapMode}
        disabled={disabled}
        onChangeCoords={(lat, lng) => applyCoordinates(lat, lng)}
      />

      {/* Context Grid */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
            <Mountain className="h-3.5 w-3.5" /> Elevation
          </div>
          <p className="text-sm font-semibold">
            {loc.elevation_m !== null ? `${loc.elevation_m} m` : `Unavailable (${loc.elevation_status})`}
          </p>
          <p className="text-[11px] text-[#64748B]">{loc.elevation_source || "Open-Elevation"}</p>
        </div>

        <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
            <Compass className="h-3.5 w-3.5" /> Street-Level (Mapillary)
          </div>
          <p className="text-sm font-semibold">
            {mapillaryConfigured ? "Ready for coordinates" : "Unavailable (missing token)"}
          </p>
          <p className="text-[11px] text-[#64748B]">Read-only client token required</p>
        </div>

        <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
            <Sparkles className="h-3.5 w-3.5" /> Attribution &amp; Date
          </div>
          <p className="text-xs font-medium truncate">{loc.attribution || "© OpenStreetMap contributors"}</p>
          <p className="text-[11px] text-[#64748B]">Source: {loc.source} · {loc.source_date || "Unqueried"}</p>
        </div>
      </div>

      {/* Nearby Amenities */}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Nearby Amenities ({loc.amenities_status})</h3>
        {loc.amenities.length === 0 ? (
          <p className="text-xs text-[#64748B]">
            {loc.amenities_status === "missing_key"
              ? "Geoapify key missing; nearby amenities not queried."
              : "No amenities recorded for these coordinates."}
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {loc.amenities.map((a, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg border border-[#E2E8F0] dark:border-slate-800 px-3 py-2 text-xs">
                <span className="font-medium truncate">{a.name}</span>
                <span className="text-[#64748B] shrink-0">{a.category}{a.distance_m ? ` · ${a.distance_m}m` : ""}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack}>Back</Button>
        <Button type="button" onClick={onNext}>Continue to Evidence Photos</Button>
      </div>
    </Card>
  );
}
