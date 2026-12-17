"""Normalize Open-Meteo hourly forecasts requested in UTC."""

from datetime import datetime, timezone

from assessment.contracts import Forecast, WeatherSample, aware_time
from core.provider_data import ProviderDataError, array_value, number_value, object_value


def normalize_forecast(payload: object, fetched_at: datetime) -> Forecast:
    data = object_value(payload, "response")
    # The caller must request UTC so local daylight saving changes cannot shift samples.
    if data.get("utc_offset_seconds") != 0:
        raise ProviderDataError("Open-Meteo forecast must use UTC.")
    hourly = object_value(data.get("hourly"), "hourly")
    units = object_value(data.get("hourly_units"), "hourly_units")
    times = array_value(hourly.get("time"), "time")
    conversions = {
        "wind_speed_10m": {"mp/h": 1, "mph": 1, "km/h": 1 / 1.609344, "m/s": 2.2369362921},
        "rain": {"inch": 1, "in": 1, "mm": 1 / 25.4},
        "snowfall": {"inch": 1, "in": 1, "cm": 1 / 2.54, "mm": 1 / 25.4},
    }
    series: dict[str, list[float | None]] = {}
    for name, factors in conversions.items():
        raw = hourly.get(name)
        if raw is None:
            series[name] = [None] * len(times)
            continue
        values = array_value(raw, name)
        if len(values) != len(times):
            raise ProviderDataError(f"Open-Meteo {name} length does not match time.")
        unit = units.get(name)
        if not isinstance(unit, str) or unit not in factors:
            raise ProviderDataError(f"Unsupported Open-Meteo unit for {name}.")
        converted: list[float | None] = []
        for value in values:
            if value is None:
                converted.append(None)
                continue
            number = number_value(value, name) * factors[unit]
            if number < 0:
                raise ProviderDataError(f"Negative Open-Meteo value for {name}.")
            converted.append(number)
        series[name] = converted

    samples: list[WeatherSample] = []
    for index, raw_time in enumerate(times):
        if not isinstance(raw_time, str):
            raise ProviderDataError("Invalid Open-Meteo time.")
        try:
            timestamp = datetime.fromisoformat(raw_time)
            if timestamp.tzinfo is None:
                timestamp = timestamp.replace(tzinfo=timezone.utc)
            samples.append(
                WeatherSample(
                    aware_time(timestamp),
                    series["wind_speed_10m"][index],
                    series["rain"][index],
                    series["snowfall"][index],
                )
            )
        except ValueError as exc:
            raise ProviderDataError("Invalid Open-Meteo time or weather data.") from exc
    try:
        return Forecast("open-meteo", aware_time(fetched_at), tuple(samples))
    except ValueError as exc:
        raise ProviderDataError("Invalid Open-Meteo forecast metadata.") from exc
