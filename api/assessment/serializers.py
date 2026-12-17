"""Validate the public request before constructing domain values."""

from datetime import datetime
from math import isfinite

from rest_framework import serializers

from .contracts import CHECKPOINT_INTERVALS, AssessmentRequest, Coordinate, aware_time


class FiniteFloatField(serializers.FloatField):
    def to_internal_value(self, data: object) -> float:
        if isinstance(data, bool):
            raise serializers.ValidationError("A number is required.")
        value = super().to_internal_value(data)
        if not isfinite(value):
            raise serializers.ValidationError("A finite number is required.")
        return value


class AwareTimestampField(serializers.Field):
    def to_internal_value(self, data: object) -> datetime:
        if not isinstance(data, str):
            raise serializers.ValidationError("Use an ISO 8601 timestamp with a timezone.")
        try:
            return aware_time(datetime.fromisoformat(data))
        except ValueError as exc:
            raise serializers.ValidationError(
                "Use an ISO 8601 timestamp with a timezone."
            ) from exc

    def to_representation(self, value: datetime) -> str:
        return aware_time(value).isoformat().replace("+00:00", "Z")


class CoordinateSerializer(serializers.Serializer):
    latitude = FiniteFloatField(min_value=-90, max_value=90)
    longitude = FiniteFloatField(min_value=-180, max_value=180)


class AssessmentRequestSerializer(serializers.Serializer):
    origin = CoordinateSerializer()
    destination = CoordinateSerializer()
    departure_at = AwareTimestampField()
    load_weight_lb = FiniteFloatField(min_value=0)
    checkpoint_interval_miles = serializers.ChoiceField(choices=CHECKPOINT_INTERVALS)

    def validate(self, attrs: dict) -> dict:
        try:
            self.to_request(attrs)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc
        return attrs

    @staticmethod
    def to_request(data: dict) -> AssessmentRequest:
        return AssessmentRequest(
            origin=Coordinate(**data["origin"]),
            destination=Coordinate(**data["destination"]),
            departure_at=data["departure_at"],
            load_weight_lb=data["load_weight_lb"],
            checkpoint_interval_miles=int(data["checkpoint_interval_miles"]),
        )
