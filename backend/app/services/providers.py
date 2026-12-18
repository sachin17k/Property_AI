"""External location, elevation, and street-level provider integrations with explicit failure modes."""

from datetime import datetime, timezone
from typing import Any
import httpx

from ..config import get_settings
from ..models import AmenityItem, LocationContext


def get_providers_status() -> dict[str, Any]:
    """Return non-secret configuration status for all external providers."""
    settings = get_settings()
    return {
        "gemini": {
            "configured": bool(settings.gemini_api_key),
            "model": settings.gemini_model,
            "status": "configured" if settings.gemini_api_key else "missing_key",
            "note": "Ready for live visual analysis." if settings.gemini_api_key else "Missing GEMINI_API_KEY; offline demo mode remains available.",
        },
        "geoapify": {
            "configured": bool(settings.geoapify_api_key),
            "status": "configured" if settings.geoapify_api_key else "missing_key",
            "note": "Address search, reverse geocoding, and amenities." if settings.geoapify_api_key else "Missing GEOAPIFY_API_KEY; manual coordinates and OSM tiles remain available.",
        },
        "maptiler": {
            "configured": bool(settings.maptiler_api_key),
            "status": "configured" if settings.maptiler_api_key else "missing_key",
            "note": "Satellite imagery tiles." if settings.maptiler_api_key else "Missing NEXT_PUBLIC_MAPTILER_API_KEY / MAPTILER_API_KEY; street map remains available.",
        },
        "mapillary": {
            "configured": bool(settings.mapillary_access_token),
            "status": "configured" if settings.mapillary_access_token else "missing_key",
            "note": "Street-level imagery where covered." if settings.mapillary_access_token else "Missing MAPILLARY_ACCESS_TOKEN; street-level viewer disabled.",
        },
        "open_elevation": {
            "configured": True,
            "key_present": bool(settings.open_elevation_api_key),
            "status": "configured",
            "note": "Elevation lookup (distinguishes missing data from 0m).",
        },
        "open_meteo": {
            "configured": settings.open_meteo_enabled,
            "status": "configured" if settings.open_meteo_enabled else "disabled",
            "note": "Optional weather context fallback." if settings.open_meteo_enabled else "Disabled by OPEN_METEO_ENABLED=false.",
        },
    }


async def test_provider_connection(provider: str) -> dict[str, Any]:
    """Perform a lightweight live connectivity check without exposing secrets."""
    settings = get_settings()
    if provider == "geoapify":
        if not settings.geoapify_api_key:
            return {"provider": provider, "status": "missing_key", "ok": False, "message": "GEOAPIFY_API_KEY is not set."}
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                r = await client.get(
                    "https://api.geoapify.com/v1/geocode/search",
                    params={"text": "London", "limit": 1, "apiKey": settings.geoapify_api_key},
                )
            if r.status_code == 200:
                return {"provider": provider, "status": "ok", "ok": True, "message": "Geoapify reachable."}
            if r.status_code in (401, 403):
                return {"provider": provider, "status": "auth_error", "ok": False, "message": f"Geoapify rejected key (HTTP {r.status_code})."}
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"Geoapify returned HTTP {r.status_code}."}
        except httpx.HTTPError as exc:
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"Network error: {exc}"}

    if provider == "open_elevation":
        try:
            headers = {"X-Api-Key": settings.open_elevation_api_key} if settings.open_elevation_api_key else {}
            async with httpx.AsyncClient(timeout=8.0) as client:
                r = await client.get("https://api.open-elevation.com/api/v1/lookup?locations=51.5074,-0.1278", headers=headers)
            if r.status_code == 200:
                return {"provider": provider, "status": "ok", "ok": True, "message": "Open-Elevation reachable."}
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"HTTP {r.status_code}"}
        except httpx.HTTPError as exc:
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"Network error: {exc}"}

    if provider == "gemini":
        if not settings.gemini_api_key:
            return {"provider": provider, "status": "missing_key", "ok": False, "message": "GEMINI_API_KEY is not set."}
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                r = await client.get(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}",
                    params={"key": settings.gemini_api_key},
                )
            if r.status_code == 200:
                return {"provider": provider, "status": "ok", "ok": True, "message": f"{settings.gemini_model} reachable with configured key."}
            if r.status_code in (401, 403):
                return {"provider": provider, "status": "auth_error", "ok": False, "message": f"Gemini rejected key (HTTP {r.status_code})."}
            if r.status_code == 404:
                return {"provider": provider, "status": "unavailable", "ok": False, "message": f"Model '{settings.gemini_model}' was not found for this key."}
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"Gemini returned HTTP {r.status_code}."}
        except httpx.HTTPError as exc:
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"Network error: {exc}"}

    if provider == "mapillary":
        if not settings.mapillary_access_token:
            return {"provider": provider, "status": "missing_key", "ok": False, "message": "MAPILLARY_ACCESS_TOKEN is not set."}
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                r = await client.get(
                    "https://graph.mapillary.com/me",
                    params={"fields": "id", "access_token": settings.mapillary_access_token},
                )
            if r.status_code == 200:
                return {"provider": provider, "status": "ok", "ok": True, "message": "Mapillary read-only token accepted."}
            if r.status_code in (401, 403):
                return {"provider": provider, "status": "auth_error", "ok": False, "message": f"Mapillary rejected token (HTTP {r.status_code})."}
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"Mapillary returned HTTP {r.status_code}."}
        except httpx.HTTPError as exc:
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"Network error: {exc}"}

    if provider == "maptiler":
        if not settings.maptiler_api_key:
            return {"provider": provider, "status": "missing_key", "ok": False, "message": "MAPTILER_API_KEY is not set on the backend."}
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                r = await client.get(
                    "https://api.maptiler.com/maps/streets-v2/style.json",
                    params={"key": settings.maptiler_api_key},
                )
            if r.status_code == 200:
                return {"provider": provider, "status": "ok", "ok": True, "message": "MapTiler style endpoint reachable."}
            if r.status_code in (401, 403):
                return {"provider": provider, "status": "auth_error", "ok": False, "message": f"MapTiler rejected key (HTTP {r.status_code})."}
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"MapTiler returned HTTP {r.status_code}."}
        except httpx.HTTPError as exc:
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"Network error: {exc}"}

    if provider == "open_meteo":
        if not settings.open_meteo_enabled:
            return {"provider": provider, "status": "disabled", "ok": False, "message": "Open-Meteo fallback is disabled by OPEN_METEO_ENABLED=false."}
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                r = await client.get(
                    "https://api.open-meteo.com/v1/forecast",
                    params={"latitude": 51.5074, "longitude": -0.1278, "current": "temperature_2m"},
                )
            if r.status_code == 200:
                return {"provider": provider, "status": "ok", "ok": True, "message": "Open-Meteo fallback reachable."}
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"Open-Meteo returned HTTP {r.status_code}."}
        except httpx.HTTPError as exc:
            return {"provider": provider, "status": "retryable_failure", "ok": False, "message": f"Network error: {exc}"}

    return {"provider": provider, "status": "unknown_provider", "ok": False, "message": f"Unknown provider '{provider}'."}


async def geocode_search(query: str) -> dict[str, Any]:
    """Search Geoapify geocoding candidates; returns explicit missing_key or retryable error if unavailable."""
    settings = get_settings()
    if not settings.geoapify_api_key:
        return {"status": "missing_key", "candidates": [], "message": "GEOAPIFY_API_KEY is not configured. Enter coordinates manually."}
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(
                "https://api.geoapify.com/v1/geocode/search",
                params={"text": query, "limit": 5, "apiKey": settings.geoapify_api_key},
            )
        if r.status_code != 200:
            return {"status": "retryable_failure", "candidates": [], "message": f"Geoapify returned HTTP {r.status_code}."}
        features = r.json().get("features", [])
        candidates = []
        for f in features:
            props = f.get("properties", {})
            geom = f.get("geometry", {})
            coords = geom.get("coordinates", [None, None])
            candidates.append({
                "formatted": props.get("formatted", ""),
                "lat": coords[1],
                "lng": coords[0],
                "country": props.get("country", ""),
                "city": props.get("city", ""),
                "attribution": "Powered by Geoapify | © OpenStreetMap contributors",
            })
        return {"status": "ok", "candidates": candidates, "message": ""}
    except httpx.HTTPError as exc:
        return {"status": "retryable_failure", "candidates": [], "message": f"Geoapify request failed: {exc}"}


async def enrich_location_context(lat: float, lng: float, formatted_address: str = "") -> LocationContext:
    """Fetch reverse geocode, nearby amenities, elevation, and optional weather context."""
    settings = get_settings()
    now_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    resolved_address = formatted_address
    amenities: list[AmenityItem] = []
    amenities_status = "missing_key"
    source = "manual"
    attribution = "© OpenStreetMap contributors"

    if settings.geoapify_api_key:
        source = "geoapify"
        attribution = "Powered by Geoapify | © OpenStreetMap contributors"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                if not resolved_address:
                    rev = await client.get(
                        "https://api.geoapify.com/v1/geocode/reverse",
                        params={"lat": lat, "lon": lng, "apiKey": settings.geoapify_api_key},
                    )
                    if rev.status_code == 200:
                        feats = rev.json().get("features", [])
                        if feats:
                            resolved_address = feats[0].get("properties", {}).get("formatted", "")

                places = await client.get(
                    "https://api.geoapify.com/v2/places",
                    params={
                        "categories": "public_transport,commercial.supermarket,leisure.park,healthcare.hospital",
                        "filter": f"circle:{lng},{lat},1500",
                        "limit": 8,
                        "apiKey": settings.geoapify_api_key,
                    },
                )
                if places.status_code == 200:
                    amenities_status = "ok"
                    for feat in places.json().get("features", []):
                        props = feat.get("properties", {})
                        coords = feat.get("geometry", {}).get("coordinates", [None, None])
                        amenities.append(
                            AmenityItem(
                                name=props.get("name") or props.get("address_line1") or "Nearby amenity",
                                category=(props.get("categories") or ["place"])[0].split(".")[-1],
                                distance_m=props.get("distance"),
                                lat=coords[1],
                                lng=coords[0],
                            )
                        )
                else:
                    amenities_status = "unavailable"
        except httpx.HTTPError:
            amenities_status = "unavailable"

    # Elevation lookup (distinguishes None from 0.0m)
    elevation_m: float | None = None
    elevation_status = "unavailable"
    try:
        headers = {"X-Api-Key": settings.open_elevation_api_key} if settings.open_elevation_api_key else {}
        async with httpx.AsyncClient(timeout=8.0) as client:
            elev_resp = await client.get(
                f"https://api.open-elevation.com/api/v1/lookup?locations={lat},{lng}",
                headers=headers,
            )
        if elev_resp.status_code == 200:
            results = elev_resp.json().get("results", [])
            if results and results[0].get("elevation") is not None:
                elevation_m = float(results[0]["elevation"])
                elevation_status = "ok"
    except httpx.HTTPError:
        elevation_status = "unavailable"

    weather_summary = ""
    weather_status = "disabled"
    if settings.open_meteo_enabled:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                w = await client.get(
                    "https://api.open-meteo.com/v1/forecast",
                    params={"latitude": lat, "longitude": lng, "current": "temperature_2m,precipitation"},
                )
            if w.status_code == 200:
                cur = w.json().get("current", {})
                weather_summary = f"{cur.get('temperature_2m', '?')}°C, precip {cur.get('precipitation', 0)} mm"
                weather_status = "ok"
            else:
                weather_status = "unavailable"
        except httpx.HTTPError:
            weather_status = "unavailable"

    return LocationContext(
        lat=lat,
        lng=lng,
        formatted_address=resolved_address,
        verified=bool(settings.geoapify_api_key and resolved_address),
        manual_override=not bool(settings.geoapify_api_key),
        source=source,
        source_date=now_date,
        attribution=attribution,
        elevation_m=elevation_m,
        elevation_status=elevation_status,  # type: ignore[arg-type]
        elevation_source="open-elevation" if elevation_status == "ok" else "",
        amenities=amenities,
        amenities_status=amenities_status,  # type: ignore[arg-type]
        weather_summary=weather_summary,
        weather_status=weather_status,  # type: ignore[arg-type]
    )
