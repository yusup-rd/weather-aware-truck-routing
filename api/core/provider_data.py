"""Validation helpers for untrusted provider JSON."""

from math import isfinite


class ProviderDataError(ValueError):
    """The provider returned data that cannot be safely normalized."""


def object_value(value: object, field: str) -> dict[str, object]:
    if not isinstance(value, dict) or not all(isinstance(key, str) for key in value):
        raise ProviderDataError(f"Invalid provider object: {field}.")
    return value


def array_value(value: object, field: str) -> list[object]:
    if not isinstance(value, list):
        raise ProviderDataError(f"Invalid provider array: {field}.")
    return value


def number_value(value: object, field: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value):
        raise ProviderDataError(f"Invalid provider number: {field}.")
    return float(value)
