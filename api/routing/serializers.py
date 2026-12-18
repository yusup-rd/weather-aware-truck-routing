"""Input validation for location searches."""

from rest_framework import serializers


class PlaceSearchSerializer(serializers.Serializer):
    query = serializers.CharField(min_length=2, max_length=200, trim_whitespace=True)
    session_id = serializers.UUIDField()
    mode = serializers.ChoiceField(choices=("suggest", "discover"), default="discover")


class PlaceResolveSerializer(serializers.Serializer):
    identifier = serializers.RegexField(r"^[A-Za-z0-9_=-]+$", max_length=256)
    place_type = serializers.ChoiceField(choices=("address", "street", "intersection", "poi", "area"))
    session_id = serializers.UUIDField()
