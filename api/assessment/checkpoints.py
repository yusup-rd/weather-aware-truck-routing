"""Sample a route by cumulative distance and estimate arrival times."""

from datetime import datetime, timedelta
from math import asin, atan2, cos, degrees, floor, radians, sin, sqrt

from .contracts import (
    CHECKPOINT_INTERVALS,
    Checkpoint,
    Coordinate,
    Route,
    aware_time,
)

EARTH_RADIUS_MILES = 3958.7613
MAX_CHECKPOINTS = 1000


def distance_miles(start: Coordinate, end: Coordinate) -> float:
    lat1, lat2 = radians(start.latitude), radians(end.latitude)
    dlat = lat2 - lat1
    dlon = radians(end.longitude - start.longitude)
    a = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2
    return 2 * EARTH_RADIUS_MILES * asin(sqrt(min(1, max(0, a))))


def interpolate(start: Coordinate, end: Coordinate, fraction: float) -> Coordinate:
    """Follow the great circle, including across the antimeridian."""
    if fraction <= 0:
        return start
    if fraction >= 1:
        return end
    lat1, lat2 = radians(start.latitude), radians(end.latitude)
    dlon = radians(end.longitude - start.longitude)
    bearing = atan2(
        sin(dlon) * cos(lat2),
        cos(lat1) * sin(lat2) - sin(lat1) * cos(lat2) * cos(dlon),
    )
    arc = distance_miles(start, end) / EARTH_RADIUS_MILES * fraction
    lat = asin(max(-1, min(1, sin(lat1) * cos(arc) + cos(lat1) * sin(arc) * cos(bearing))))
    lon = radians(start.longitude) + atan2(
        sin(bearing) * sin(arc) * cos(lat1),
        cos(arc) - sin(lat1) * sin(lat),
    )
    return Coordinate(degrees(lat), (degrees(lon) + 180) % 360 - 180)


def create_checkpoints(
    route: Route, departure_at: datetime, interval_miles: int
) -> tuple[Checkpoint, ...]:
    if interval_miles not in CHECKPOINT_INTERVALS:
        raise ValueError("Unsupported checkpoint interval.")
    departure = aware_time(departure_at)
    # Provider distance can differ from the length of the simplified geometry.
    # Map fractions of the provider distance onto cumulative geometry length.
    cumulative = [0.0]
    for start, end in zip(route.geometry, route.geometry[1:]):
        cumulative.append(cumulative[-1] + distance_miles(start, end))
    if cumulative[-1] <= 0:
        raise ValueError("Route geometry has no measurable length.")

    intervals = floor(route.distance_miles / interval_miles)
    if intervals + 2 > MAX_CHECKPOINTS:
        raise ValueError("Route exceeds the checkpoint limit.")
    offsets = [i * interval_miles for i in range(intervals + 1)]
    if offsets[-1] < route.distance_miles:
        offsets.append(route.distance_miles)

    checkpoints: list[Checkpoint] = []
    segment = 0
    for index, offset in enumerate(offsets):
        fraction = offset / route.distance_miles
        target = fraction * cumulative[-1]
        while segment < len(cumulative) - 2 and cumulative[segment + 1] < target:
            segment += 1
        length = cumulative[segment + 1] - cumulative[segment]
        if index == 0:
            coordinate = route.geometry[0]
        elif index == len(offsets) - 1:
            coordinate = route.geometry[-1]
        elif length > 0:
            coordinate = interpolate(
                route.geometry[segment],
                route.geometry[segment + 1],
                (target - cumulative[segment]) / length,
            )
        else:
            coordinate = route.geometry[segment]

        left = 0 if index == 0 else (offsets[index - 1] + offset) / 2
        right = route.distance_miles if index == len(offsets) - 1 else (
            offset + offsets[index + 1]
        ) / 2
        checkpoints.append(
            Checkpoint(
                distance_miles=offset,
                coordinate=coordinate,
                estimated_arrival_at=departure + timedelta(seconds=route.duration_seconds * fraction),
                coverage_miles=right - left,
            )
        )
    return tuple(checkpoints)
