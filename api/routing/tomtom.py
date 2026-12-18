"""Normalize TomTom Maps Routing v1 responses without making network calls."""

from collections.abc import Iterator

from assessment.contracts import METERS_PER_MILE, Coordinate, Route
from core.provider_data import ProviderDataError, array_value, number_value, object_value

MAX_ROUTES = 3
MAX_ROUTE_POINTS = 200_000


def decode_polyline(encoded: object, precision: object) -> Iterator[Coordinate]:
    if not isinstance(encoded, str) or type(precision) is not int or precision not in (5, 7):
        raise ProviderDataError("Invalid TomTom encoded geometry.")
    scale = 10 ** precision
    index = 0

    def read_delta() -> int:
        nonlocal index
        value = 0
        for shift in range(0, 35, 5):
            if index >= len(encoded):
                break
            chunk = ord(encoded[index]) - 63
            index += 1
            if not 0 <= chunk <= 63:
                break
            value |= (chunk & 31) << shift
            if chunk < 32:
                return ~(value >> 1) if value & 1 else value >> 1
        raise ProviderDataError("Invalid TomTom encoded coordinate.")

    latitude = longitude = 0
    while index < len(encoded):
        latitude += read_delta()
        longitude += read_delta()
        yield Coordinate(latitude / scale, longitude / scale)


def leg_coordinates(leg: dict[str, object]) -> Iterator[Coordinate]:
    if "encodedPolyline" in leg:
        yield from decode_polyline(leg["encodedPolyline"], leg.get("encodedPolylinePrecision"))
        return
    for raw_point in array_value(leg.get("points"), "points"):
        point = object_value(raw_point, "point")
        yield Coordinate(
            number_value(point.get("latitude"), "latitude"),
            number_value(point.get("longitude"), "longitude"),
        )


def normalize_routes(payload: object) -> tuple[Route, ...]:
    data = object_value(payload, "response")
    routes = array_value(data.get("routes"), "routes")
    normalized: list[Route] = []
    point_count = 0
    for index, raw_route in enumerate(routes[:MAX_ROUTES]):
        route = object_value(raw_route, "route")
        summary = object_value(route.get("summary"), "summary")
        distance = number_value(summary.get("lengthInMeters"), "lengthInMeters")
        duration = number_value(summary.get("travelTimeInSeconds"), "travelTimeInSeconds")
        points: list[Coordinate] = []
        try:
            for raw_leg in array_value(route.get("legs"), "legs"):
                leg = object_value(raw_leg, "leg")
                for coordinate in leg_coordinates(leg):
                    # Count decoded points before deduplication to bound decoding work too.
                    point_count += 1
                    if point_count > MAX_ROUTE_POINTS:
                        raise ProviderDataError("TomTom route geometry exceeds the point limit.")
                    if not points or points[-1] != coordinate:
                        points.append(coordinate)
            normalized.append(
                Route(f"route-{index + 1}", tuple(points), distance / METERS_PER_MILE, duration)
            )
        except ProviderDataError:
            raise
        except ValueError as exc:
            raise ProviderDataError("Invalid TomTom route data.") from exc
    return tuple(normalized)
