"""TomTom routing and Places Search clients."""

from datetime import timezone
from urllib.parse import quote
from uuid import UUID

from assessment.contracts import AssessmentRequest, Coordinate, ErrorCode, Route, aware_time
from core.http_client import ProviderFailure, request_json
from core.provider_data import (
    ProviderDataError,
    array_value,
    number_value,
    object_value,
)
from django.conf import settings

from .tomtom import normalize_routes


def api_key() -> str:
    if not settings.TOMTOM_API_KEY:
        raise ProviderFailure(ErrorCode.PROVIDER_UNAVAILABLE, "Routing service is not configured.", 503)
    return settings.TOMTOM_API_KEY


def truck_routes(request: AssessmentRequest, *, deadline: float) -> tuple[Route, ...]:
    locations = ":".join(
        f"{point.latitude},{point.longitude}" for point in (request.origin, request.destination)
    )
    departure = aware_time(request.departure_at).astimezone(timezone.utc).isoformat()
    payload = request_json(
        f"https://api.tomtom.com/routing/1/calculateRoute/{locations}/json",
        deadline=deadline,
        params={
            "key": api_key(),
            "travelMode": "truck",
            "maxAlternatives": "2",
            "routeRepresentation": "polyline",
            "departAt": departure.replace("+00:00", "Z"),
        },
    )
    routes = normalize_routes(payload)
    if not routes:
        raise ProviderFailure(ErrorCode.NO_ROUTE, "No truck route was found.", 404)
    return routes[:3]


def search_places(query: str, session_id: UUID, mode: str, *, deadline: float) -> list[dict]:
    payload = request_json(
        f"https://api.tomtom.com/maps/orbis/places/{quote(mode, safe='')}",
        deadline=deadline,
        headers={
            "TomTom-Api-Key": api_key(),
            "TomTom-Api-Version": "3",
            "Session-Id": str(session_id),
            "Attributes": "results(id,title,subtitles,position,type)",
        },
        body={"query": query, "maxResults": 5},
    )
    results = array_value(object_value(payload, "places response").get("results"), "results")
    places: list[dict] = []
    for raw in results:
        result = object_value(raw, "place")
        if result.get("type") == "discoverAction" or result.get("position") is None:
            continue
        position = object_value(result["position"], "position")
        coordinates = array_value(position.get("coordinates"), "coordinates")
        if len(coordinates) != 2:
            raise ProviderDataError("Invalid place coordinates.")
        try:
            point = Coordinate(
                number_value(coordinates[1], "latitude"),
                number_value(coordinates[0], "longitude"),
            )
        except ValueError:
            raise ProviderDataError("Invalid place coordinates.") from None
        title = result.get("title")
        subtitles = result.get("subtitles", [])
        if not isinstance(title, str) or not isinstance(subtitles, list) or not all(
            isinstance(part, str) for part in subtitles
        ):
            raise ProviderDataError("Invalid place label.")
        places.append({
            "title": title,
            "subtitle": ", ".join(subtitles),
            "coordinate": {"latitude": point.latitude, "longitude": point.longitude},
        })
    return places
