"use client";

import React, { useEffect } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";

const markerIcon = L.divIcon({
  className: "property-ai-pin",
  html: `<div style="width:20px;height:20px;border-radius:9999px;background:#4A7C59;border:3px solid #FFFFFF;box-shadow:0 2px 6px rgba(20,35,26,0.45);"></div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

function RecenterMap({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], map.getZoom());
  }, [lat, lng, map]);
  return null;
}

function ClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

export default function LocationMap({
  lat,
  lng,
  mode,
  disabled,
  onChangeCoords,
}: {
  lat: number;
  lng: number;
  mode: "street" | "satellite";
  disabled: boolean;
  onChangeCoords: (lat: number, lng: number) => void;
}) {
  const maptilerKey = process.env.NEXT_PUBLIC_MAPTILER_API_KEY || "";
  const tileUrl =
    mode === "satellite" && maptilerKey
      ? `https://api.maptiler.com/maps/satellite/{z}/{x}/{y}.jpg?key=${maptilerKey}`
      : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

  const attribution =
    mode === "satellite" && maptilerKey
      ? "© MapTiler © OpenStreetMap contributors"
      : "© OpenStreetMap contributors";

  return (
    <div className="h-[460px] sm:h-[540px] w-full overflow-hidden rounded-3xl border border-[#2e4737]">
      <MapContainer center={[lat, lng]} zoom={15} className="h-full w-full z-0">
        <TileLayer url={tileUrl} attribution={attribution} />
        <RecenterMap lat={lat} lng={lng} />
        {!disabled && <ClickHandler onPick={onChangeCoords} />}
        <Marker
          position={[lat, lng]}
          icon={markerIcon}
          draggable={!disabled}
          eventHandlers={{
            dragend: (e) => {
              const pos = (e.target as L.Marker).getLatLng();
              onChangeCoords(pos.lat, pos.lng);
            },
          }}
        />
      </MapContainer>
    </div>
  );
}
