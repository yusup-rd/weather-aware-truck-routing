"""Provider independent values and the route assessment response contract."""

from dataclasses import dataclass, fields, is_dataclass
from datetime import datetime, timezone
from enum import Enum
from math import isfinite

METERS_PER_MILE = 1609.344
CHECKPOINT_INTERVALS = (10, 25, 50)


def finite_number(value: float, name: str, *, minimum: float = 0) -> None:
    if isinstance(value, bool) or not isfinite(value) or value < minimum:
        raise ValueError(f"{name} must be finite and at least {minimum}.")


def aware_time(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("Timestamp must include a timezone.")
    return value.astimezone(timezone.utc)


@dataclass(frozen=True)
class Coordinate:
    latitude: float
    longitude: float

    def __post_init__(self) -> None:
        finite_number(self.latitude, "latitude", minimum=-90)
        finite_number(self.longitude, "longitude", minimum=-180)
        if self.latitude > 90 or self.longitude > 180:
            raise ValueError("Coordinate is outside WGS84 bounds.")


@dataclass(frozen=True)
class AssessmentRequest:
    origin: Coordinate
    destination: Coordinate
    departure_at: datetime
    load_weight_lb: float
    checkpoint_interval_miles: int

    def __post_init__(self) -> None:
        aware_time(self.departure_at)
        finite_number(self.load_weight_lb, "load_weight_lb")
        if self.load_weight_lb <= 0:
            raise ValueError("Load weight must be positive.")
        if self.checkpoint_interval_miles not in CHECKPOINT_INTERVALS:
            raise ValueError("Checkpoint interval must be 10, 25, or 50 miles.")
        if self.origin == self.destination:
            raise ValueError("Origin and destination must differ.")


@dataclass(frozen=True)
class Route:
    id: str
    geometry: tuple[Coordinate, ...]
    distance_miles: float
    duration_seconds: float

    def __post_init__(self) -> None:
        finite_number(self.distance_miles, "distance_miles")
        finite_number(self.duration_seconds, "duration_seconds")
        if self.distance_miles <= 0 or self.duration_seconds <= 0:
            raise ValueError("Route distance and duration must be positive.")
        if len(self.geometry) < 2 or len(set(self.geometry)) < 2:
            raise ValueError("Route geometry must contain distinct coordinates.")


@dataclass(frozen=True)
class WeatherSample:
    valid_at: datetime
    wind_mph: float | None
    rain_in_per_hour: float | None
    snow_in_per_hour: float | None

    def __post_init__(self) -> None:
        aware_time(self.valid_at)
        for name in ("wind_mph", "rain_in_per_hour", "snow_in_per_hour"):
            value = getattr(self, name)
            if value is not None:
                finite_number(value, name)


@dataclass(frozen=True)
class Forecast:
    source: str
    fetched_at: datetime
    samples: tuple[WeatherSample, ...]

    def __post_init__(self) -> None:
        aware_time(self.fetched_at)
        times = [aware_time(sample.valid_at) for sample in self.samples]
        if len(set(times)) != len(times):
            raise ValueError("Forecast contains duplicate valid times.")


class Risk(str, Enum):
    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"
    SEVERE = "severe"
    NO_TRAVEL = "no_travel"


@dataclass(frozen=True)
class WeatherRisk:
    wind: Risk | None
    rain: Risk | None
    snow: Risk | None
    overall: Risk | None


@dataclass(frozen=True)
class Checkpoint:
    distance_miles: float
    coordinate: Coordinate
    estimated_arrival_at: datetime
    coverage_miles: float


@dataclass(frozen=True)
class ForecastRisk:
    sample: WeatherSample | None
    risk: WeatherRisk


@dataclass(frozen=True)
class AssessedCheckpoint:
    checkpoint: Checkpoint
    forecast_source: str | None
    forecast_fetched_at: datetime | None
    arrival_weather: ForecastRisk
    # Index 0 is departure; index 48 is departure + 48 hours.
    hourly_weather: tuple[ForecastRisk, ...]


@dataclass(frozen=True)
class RiskSummary:
    miles_by_risk: dict[str, float]
    unknown_miles: float
    average_risk: float | None
    complete: bool
    avoid: bool


@dataclass(frozen=True)
class RouteAssessment:
    route: Route
    estimated_arrival_at: datetime
    checkpoints: tuple[AssessedCheckpoint, ...]
    summary: RiskSummary


@dataclass(frozen=True)
class Recommendation:
    ranked_route_ids: tuple[str, ...]
    recommended_route_id: str | None
    reason: str


@dataclass(frozen=True)
class AssessmentResponse:
    request: AssessmentRequest
    generated_at: datetime
    routes: tuple[RouteAssessment, ...]
    recommendation: Recommendation
    limitations: tuple[str, ...]
    schema_version: int = 1


class ErrorCode(str, Enum):
    INVALID_REQUEST = "invalid_request"
    RATE_LIMITED = "rate_limited"
    NO_ROUTE = "no_route"
    PROVIDER_TIMEOUT = "provider_timeout"
    PROVIDER_THROTTLED = "provider_throttled"
    PROVIDER_AUTHENTICATION = "provider_authentication"
    PROVIDER_UNAVAILABLE = "provider_unavailable"
    INVALID_PROVIDER_DATA = "invalid_provider_data"


@dataclass(frozen=True)
class ApiError:
    code: ErrorCode
    message: str
    details: dict[str, str] | None = None


def to_wire(value: object) -> object:
    """Convert domain values to JSON compatible values with UTC timestamps."""
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, datetime):
        return aware_time(value).isoformat().replace("+00:00", "Z")
    if is_dataclass(value) and not isinstance(value, type):
        return {field.name: to_wire(getattr(value, field.name)) for field in fields(value)}
    if isinstance(value, (tuple, list)):
        return [to_wire(item) for item in value]
    if isinstance(value, dict):
        return {str(key): to_wire(item) for key, item in value.items()}
    return value
