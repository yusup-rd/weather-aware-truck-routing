"""Weather thresholds and payload modifiers shared by all assessments."""

from .contracts import Risk, WeatherRisk, WeatherSample, finite_number

RISK_SCORE = {
    Risk.LOW: 0,
    Risk.MODERATE: 1,
    Risk.HIGH: 2,
    Risk.SEVERE: 3,
    Risk.NO_TRAVEL: 4,
}


def wind_risk(mph: float, load_weight_lb: float) -> Risk:
    finite_number(mph, "wind_mph")
    finite_number(load_weight_lb, "load_weight_lb")
    if mph >= 55 or (mph >= 45 and load_weight_lb > 30_000):
        return Risk.NO_TRAVEL
    if mph >= 45 or (mph >= 35 and load_weight_lb > 40_000):
        return Risk.SEVERE
    if mph >= 35:
        return Risk.HIGH
    if mph >= 25:
        return Risk.MODERATE
    return Risk.LOW


def rain_risk(inches_per_hour: float) -> Risk:
    finite_number(inches_per_hour, "rain_in_per_hour")
    if inches_per_hour > 1:
        return Risk.NO_TRAVEL
    if inches_per_hour >= 0.5:
        return Risk.SEVERE
    if inches_per_hour >= 0.25:
        return Risk.HIGH
    if inches_per_hour >= 0.1:
        return Risk.MODERATE
    return Risk.LOW


def snow_risk(inches_per_hour: float) -> Risk:
    finite_number(inches_per_hour, "snow_in_per_hour")
    if inches_per_hour > 3:
        return Risk.NO_TRAVEL
    if inches_per_hour >= 2:
        return Risk.SEVERE
    if inches_per_hour >= 1:
        return Risk.HIGH
    if inches_per_hour >= 0.5:
        return Risk.MODERATE
    return Risk.LOW


def classify_weather(sample: WeatherSample | None, load_weight_lb: float) -> WeatherRisk:
    finite_number(load_weight_lb, "load_weight_lb")
    if sample is None:
        return WeatherRisk(None, None, None, None)
    wind = wind_risk(sample.wind_mph, load_weight_lb) if sample.wind_mph is not None else None
    rain = rain_risk(sample.rain_in_per_hour) if sample.rain_in_per_hour is not None else None
    snow = snow_risk(sample.snow_in_per_hour) if sample.snow_in_per_hour is not None else None
    # Missing measurements cannot reduce a known maximum severity.
    if Risk.NO_TRAVEL in (wind, rain, snow):
        return WeatherRisk(wind, rain, snow, Risk.NO_TRAVEL)
    overall = max((wind, rain, snow), key=RISK_SCORE.__getitem__) if (
        wind is not None and rain is not None and snow is not None
    ) else None
    return WeatherRisk(wind, rain, snow, overall)
