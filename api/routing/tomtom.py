"""Normalize TomTom Maps Routing v1 responses without making network calls."""

from assessment.contracts import METERS_PER_MILE, Coordinate, Route
from core.provider_data import ProviderDataError, array_value, number_value, object_value


def normalize_routes(payload: object) -> tuple[Route, ...]:
    data = object_value(payload, "response")
    routes = array_value(data.get("routes"), "routes")
    normalized: list[Route] = []
    for index, raw_route in enumerate(routes):
        route = object_value(raw_route, "route")
        summary = object_value(route.get("summary"), "summary")
        distance = number_value(summary.get("lengthInMeters"), "lengthInMeters")
        duration = number_value(summary.get("travelTimeInSeconds"), "travelTimeInSeconds")
        points: list[Coordinate] = []
        try:
            for raw_leg in array_value(route.get("legs"), "legs"):
                leg = object_value(raw_leg, "leg")
                for raw_point in array_value(leg.get("points"), "points"):
                    point = object_value(raw_point, "point")
                    coordinate = Coordinate(
                        number_value(point.get("latitude"), "latitude"),
                        number_value(point.get("longitude"), "longitude"),
                    )
                    if not points or points[-1] != coordinate:
                        points.append(coordinate)
            normalized.append(
                Route(f"route-{index + 1}", tuple(points), distance / METERS_PER_MILE, duration)
            )
        except ValueError as exc:
            raise ProviderDataError("Invalid TomTom route data.") from exc
    return tuple(normalized)
