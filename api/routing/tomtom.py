"""Normalize TomTom Maps Routing v1 responses without making network calls."""

from assessment.contracts import METERS_PER_MILE, Coordinate, Route
from core.provider_data import ProviderDataError, array_value, number_value, object_value


def decode_polyline(encoded: object, precision: object) -> tuple[Coordinate, ...]:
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
    points: list[Coordinate] = []
    while index < len(encoded):
        latitude += read_delta()
        longitude += read_delta()
        points.append(Coordinate(latitude / scale, longitude / scale))
    return tuple(points)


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
                if "encodedPolyline" in leg:
                    for coordinate in decode_polyline(
                        leg["encodedPolyline"], leg.get("encodedPolylinePrecision")
                    ):
                        if not points or points[-1] != coordinate:
                            points.append(coordinate)
                    continue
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
