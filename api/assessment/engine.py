"""Compose normalized routes and forecasts into an assessment."""

from collections.abc import Mapping, Sequence
from datetime import datetime, timedelta, timezone

from .checkpoints import create_checkpoints
from .contracts import (
    AssessedCheckpoint,
    AssessmentRequest,
    AssessmentResponse,
    Coordinate,
    ErrorCode,
    Forecast,
    ForecastRisk,
    Recommendation,
    Risk,
    RiskSummary,
    Route,
    RouteAssessment,
    WeatherSample,
    aware_time,
)
from .risk import RISK_SCORE, classify_weather

MAX_TIME_DIFFERENCE = timedelta(minutes=30)
MAX_FORECAST_AGE = timedelta(hours=6)
HEATMAP_HOURS = 48


def sample_at(forecast: Forecast | None, at: datetime) -> WeatherSample | None:
    if forecast is None or not forecast.samples:
        return None
    target = aware_time(at)
    sample = min(
        forecast.samples,
        key=lambda item: (abs(aware_time(item.valid_at) - target), aware_time(item.valid_at)),
    )
    if abs(aware_time(sample.valid_at) - target) > MAX_TIME_DIFFERENCE:
        return None
    return sample


def weather_at(forecast: Forecast | None, at: datetime, load_weight_lb: float) -> ForecastRisk:
    sample = sample_at(forecast, at)
    return ForecastRisk(sample, classify_weather(sample, load_weight_lb))


def summarize(checkpoints: Sequence[AssessedCheckpoint]) -> RiskSummary:
    miles = {risk.value: 0.0 for risk in Risk}
    unknown = 0.0
    for item in checkpoints:
        risk = item.arrival_weather.risk.overall
        if risk is None:
            unknown += item.checkpoint.coverage_miles
        else:
            miles[risk.value] += item.checkpoint.coverage_miles
    total = sum(miles.values()) + unknown
    complete = total > 0 and all(
        None not in (risk.wind, risk.rain, risk.snow)
        for risk in (item.arrival_weather.risk for item in checkpoints)
    )
    average = (
        sum(miles[risk.value] * score for risk, score in RISK_SCORE.items()) / total
        if complete else None
    )
    return RiskSummary(miles, unknown, average, complete, miles[Risk.NO_TRAVEL.value] > 0)


def assess_route(
    route: Route,
    request: AssessmentRequest,
    forecasts: Mapping[Coordinate, Forecast],
    *,
    assessed_at: datetime,
) -> RouteAssessment:
    departure = aware_time(request.departure_at)
    assessed_at = aware_time(assessed_at)
    assessed: list[AssessedCheckpoint] = []
    for point in create_checkpoints(route, departure, request.checkpoint_interval_miles):
        forecast = forecasts.get(point.coordinate)
        usable_forecast = forecast
        if forecast:
            age = assessed_at - aware_time(forecast.fetched_at)
            if not timedelta(0) <= age <= MAX_FORECAST_AGE:
                usable_forecast = None
        assessed.append(
            AssessedCheckpoint(
                checkpoint=point,
                forecast_source=forecast.source if forecast else None,
                forecast_fetched_at=forecast.fetched_at if forecast else None,
                arrival_weather=weather_at(
                    usable_forecast, point.estimated_arrival_at, request.load_weight_lb
                ),
                hourly_weather=tuple(
                    weather_at(
                        usable_forecast, departure + timedelta(hours=hour), request.load_weight_lb
                    )
                    for hour in range(HEATMAP_HOURS + 1)
                ),
            )
        )
    return RouteAssessment(
        route=route,
        estimated_arrival_at=departure + timedelta(seconds=route.duration_seconds),
        checkpoints=tuple(assessed),
        summary=summarize(assessed),
    )


def recommend(routes: Sequence[RouteAssessment]) -> Recommendation:
    def ranking_key(route: RouteAssessment) -> tuple[bool, bool, float, float, float, float, str]:
        summary = route.summary
        return (
            not summary.complete,
            summary.avoid,
            summary.miles_by_risk[Risk.SEVERE.value],
            summary.miles_by_risk[Risk.HIGH.value],
            summary.average_risk if summary.average_risk is not None else float("inf"),
            route.route.duration_seconds,
            route.route.id,
        )

    ranked = sorted(routes, key=ranking_key)
    ids = tuple(item.route.id for item in ranked)
    eligible = [item for item in ranked if item.summary.complete and not item.summary.avoid]
    if eligible:
        return Recommendation(
            ids,
            eligible[0].route.id,
            "Among fully assessed routes without No Travel coverage, ranked by severe miles, "
            "high miles, average risk, then duration.",
        )
    if not ranked:
        return Recommendation(ids, None, "No routes were available.")
    return Recommendation(
        ids,
        None,
        "No route has both complete forecast coverage and zero No Travel miles.",
    )


def assess(
    request: AssessmentRequest,
    routes: Sequence[Route],
    forecasts: Mapping[Coordinate, Forecast],
    *,
    weather_failures: Sequence[ErrorCode] = (),
    generated_at: datetime | None = None,
) -> AssessmentResponse:
    """Forecasts are keyed by the requested checkpoint coordinate."""
    if len({route.id for route in routes}) != len(routes):
        raise ValueError("Route IDs must be unique.")
    timestamp = aware_time(generated_at or datetime.now(timezone.utc))
    assessed = tuple(
        assess_route(route, request, forecasts, assessed_at=timestamp) for route in routes
    )
    limitations: list[str] = []
    weather_failure_reasons = {
        ErrorCode.PROVIDER_UNAVAILABLE: "service unavailable",
        ErrorCode.PROVIDER_TIMEOUT: "request timed out",
        ErrorCode.PROVIDER_THROTTLED: "quota reached",
    }
    if weather_failures:
        reasons = ", ".join(weather_failure_reasons[code] for code in weather_failures)
        limitations.append(
            f"Open-Meteo could not return some forecasts ({reasons}). "
            "Retry the assessment later to check for full coverage."
        )
    if len(routes) < 3:
        limitations.append("Fewer than three routes were available.")
    if any(not item.summary.complete for item in assessed):
        limitations.append("Some checkpoint weather is unavailable at the estimated arrival time.")
    limitations.append("Checkpoint arrival times are estimated from route distance and duration.")
    return AssessmentResponse(
        request=request,
        generated_at=timestamp,
        routes=assessed,
        recommendation=recommend(assessed),
        limitations=tuple(limitations),
    )
