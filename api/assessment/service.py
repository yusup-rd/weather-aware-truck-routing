"""Coordinate provider calls for a single assessment request."""

from datetime import timedelta

from core.http_client import ProviderFailure, deadline_after, remaining
from routing.client import truck_routes
from weather.client import fetch_forecasts

from .checkpoints import create_checkpoints
from .contracts import AssessmentRequest, AssessmentResponse, Coordinate, ErrorCode, aware_time
from .engine import HEATMAP_HOURS, assess

MAX_UNIQUE_CHECKPOINTS = 400


def calculate_assessment(request: AssessmentRequest) -> AssessmentResponse:
    deadline = deadline_after()
    routes = truck_routes(request, deadline=deadline)
    coordinates: dict[Coordinate, None] = {}
    try:
        end_at = aware_time(request.departure_at) + timedelta(hours=HEATMAP_HOURS)
        for route in routes:
            for point in create_checkpoints(
                route, request.departure_at, request.checkpoint_interval_miles
            ):
                coordinates[point.coordinate] = None
                end_at = max(end_at, point.estimated_arrival_at)
                if len(coordinates) > MAX_UNIQUE_CHECKPOINTS:
                    raise ValueError("Choose a larger checkpoint interval or a shorter trip.")
    except (ValueError, OverflowError) as exc:
        raise ProviderFailure(
            ErrorCode.INVALID_REQUEST, "The trip exceeds the supported checkpoint or time range.", 400
        ) from exc
    forecasts = fetch_forecasts(
        tuple(coordinates), request.departure_at, end_at, deadline=deadline
    )
    remaining(deadline)
    return assess(request, routes, forecasts)
