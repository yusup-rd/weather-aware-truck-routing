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
            "routeRepresentation": "encodedPolyline",
            "departAt": departure.replace("+00:00", "Z"),
        },
    )
    routes = normalize_routes(payload)
    if not routes:
        raise ProviderFailure(ErrorCode.NO_ROUTE, "No truck route was found.", 404)
    return routes[:3]


def search_places(query: str, session_id: UUID, mode: str, *, deadline: float) -> list[dict]:
    attributes = "results(id,title,subtitles,type)"
    payload = request_json(
        f"https://api.tomtom.com/maps/orbis/places/{quote(mode, safe='')}",
        deadline=deadline,
        headers={
            "TomTom-Api-Key": api_key(),
            "TomTom-Api-Version": "3",
            "Accept-Language": "en-US",
            "Session-Id": str(session_id),
            "Attributes": attributes,
        },
        body={"query": query, "maxResults": 5},
    )
    results = array_value(object_value(payload, "places response").get("results"), "results")
    places: list[dict] = []
    for raw in results:
        result = object_value(raw, "place")
        place_type = result.get("type")
        if not isinstance(place_type, str):
            raise ProviderDataError("Invalid place type.")
        if place_type not in PLACE_TYPES:
            continue
        title = result.get("title")
        identifier = result.get("id")
        subtitles = result.get("subtitles", [])
        if not isinstance(identifier, str) or not isinstance(title, str) or not isinstance(subtitles, list) or not all(
            isinstance(part, str) for part in subtitles
        ):
            raise ProviderDataError("Invalid place label.")
        places.append({
            "id": identifier,
            "type": place_type,
            "title": title,
            "subtitle": ", ".join(subtitles),
        })
    return places


PLACE_TYPES = {
    "address": "addresses",
    "street": "streets",
    "intersection": "intersections",
    "poi": "pois",
    "area": "areas",
}


def resolve_place(identifier: str, place_type: str, session_id: UUID, *, deadline: float) -> dict:
    payload = object_value(request_json(
        f"https://api.tomtom.com/maps/orbis/places/details/{PLACE_TYPES[place_type]}/{quote(identifier, safe='')}",
        deadline=deadline,
        headers={
            "TomTom-Api-Key": api_key(),
            "TomTom-Api-Version": "3",
            "Accept-Language": "en-US",
            "Session-Id": str(session_id),
            "Attributes": "title,subtitles,position",
        },
    ), "place details")
    position = object_value(payload.get("position"), "position")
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
    title = payload.get("title")
    subtitles = payload.get("subtitles", [])
    if not isinstance(title, str) or not isinstance(subtitles, list) or not all(
        isinstance(part, str) for part in subtitles
    ):
        raise ProviderDataError("Invalid place label.")
    return {
        "title": title,
        "subtitle": ", ".join(subtitles),
        "coordinate": {"latitude": point.latitude, "longitude": point.longitude},
    }
