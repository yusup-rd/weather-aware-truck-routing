"""Fetch hourly forecasts for the unique route checkpoints in bounded batches."""

from collections.abc import Sequence
from concurrent.futures import Future, ThreadPoolExecutor, wait
from datetime import datetime, time, timedelta, timezone
from threading import BoundedSemaphore

from assessment.contracts import Coordinate, ErrorCode, Forecast, aware_time
from core.http_client import ProviderFailure, remaining, request_json
from core.provider_data import ProviderDataError, array_value
from .open_meteo import normalize_forecast

BATCH_SIZE = 25
MAX_WORKERS = 4
_executor = ThreadPoolExecutor(max_workers=MAX_WORKERS, thread_name_prefix="forecast")
_batch_slots = BoundedSemaphore(MAX_WORKERS)


def fetch_forecasts(
    coordinates: Sequence[Coordinate],
    start_at: datetime,
    end_at: datetime,
    *,
    deadline: float,
) -> tuple[dict[Coordinate, Forecast], tuple[ErrorCode, ...]]:
    if not coordinates:
        return {}, ()
    now = datetime.now(timezone.utc)
    today = datetime.combine(now.date(), time.min, timezone.utc)
    last_hour = today + timedelta(days=16, hours=-1)
    start = max(today, aware_time(start_at).replace(minute=0, second=0, microsecond=0))
    end = aware_time(end_at)
    if end.minute or end.second or end.microsecond:
        end = end.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    end = min(end, last_hour)
    if start > end:
        return {}, ()

    def fetch_batch(batch: Sequence[Coordinate]) -> dict[Coordinate, Forecast]:
        payload = request_json(
            "https://api.open-meteo.com/v1/forecast",
            deadline=deadline,
            params={
                "latitude": ",".join(str(point.latitude) for point in batch),
                "longitude": ",".join(str(point.longitude) for point in batch),
                "hourly": "wind_speed_10m,rain,snowfall",
                "wind_speed_unit": "mph",
                "precipitation_unit": "inch",
                "timezone": "GMT",
                "start_hour": start.strftime("%Y-%m-%dT%H:%M"),
                "end_hour": end.strftime("%Y-%m-%dT%H:%M"),
            },
        )
        responses = payload if isinstance(payload, list) else [payload]
        if len(responses) != len(batch):
            raise ProviderDataError("Open-Meteo response count does not match coordinates.")
        fetched_at = datetime.now(timezone.utc)
        # Open-Meteo returns responses in request order; grid coordinates can differ.
        forecasts: dict[Coordinate, Forecast] = {}
        for point, raw in zip(batch, responses):
            remaining(deadline)
            forecasts[point] = normalize_forecast(raw, fetched_at)
        return forecasts

    batches = [coordinates[i:i + BATCH_SIZE] for i in range(0, len(coordinates), BATCH_SIZE)]
    forecasts: dict[Coordinate, Forecast] = {}
    failures: list[ProviderFailure] = []
    futures: list[Future[dict[Coordinate, Forecast]]] = []
    try:
        for batch in batches:
            if not _batch_slots.acquire(timeout=remaining(deadline)):
                raise ProviderFailure(
                    ErrorCode.PROVIDER_TIMEOUT, "The forecast request timed out. Try again.", 504
                )
            try:
                future = _executor.submit(fetch_batch, batch)
            except BaseException:
                _batch_slots.release()
                raise
            # A request timeout must not free a slot while its batch is still running.
            future.add_done_callback(lambda _: _batch_slots.release())
            futures.append(future)
        _, pending = wait(futures, timeout=remaining(deadline))
        if pending:
            raise ProviderFailure(
                ErrorCode.PROVIDER_TIMEOUT, "The forecast request timed out. Try again.", 504
            )
        for future in futures:
            try:
                forecasts.update(future.result())
            except ProviderFailure as exc:
                if exc.error.code not in (
                    ErrorCode.PROVIDER_UNAVAILABLE,
                    ErrorCode.PROVIDER_TIMEOUT,
                    ErrorCode.PROVIDER_THROTTLED,
                ):
                    raise
                failures.append(exc)
    finally:
        for future in futures:
            future.cancel()
    if failures and not forecasts:
        raise failures[0]
    # Missing batches remain absent so their checkpoints are classified as unknown.
    return forecasts, tuple(dict.fromkeys(failure.error.code for failure in failures))
