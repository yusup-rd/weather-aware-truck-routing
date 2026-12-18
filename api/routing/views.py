from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from core.api import BoundedJSONParser
from core.http_client import deadline_after

from .client import resolve_place, search_places
from .serializers import PlaceResolveSerializer, PlaceSearchSerializer


class PlaceSearchView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    parser_classes = [BoundedJSONParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "places"

    def post(self, request):
        serializer = PlaceSearchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        places = search_places(
            data["query"], data["session_id"], data["mode"], deadline=deadline_after()
        )
        return Response({"results": places, "session_id": str(data["session_id"])})


class PlaceResolveView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    parser_classes = [BoundedJSONParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "places"

    def post(self, request):
        serializer = PlaceResolveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        place = resolve_place(
            data["identifier"], data["place_type"], data["session_id"], deadline=deadline_after()
        )
        return Response(place)
