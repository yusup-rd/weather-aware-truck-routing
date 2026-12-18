from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from core.api import BoundedJSONParser

from .contracts import to_wire
from .serializers import AssessmentRequestSerializer
from .service import calculate_assessment


class RouteAssessmentView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    parser_classes = [BoundedJSONParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "assessments"

    def post(self, request):
        serializer = AssessmentRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = calculate_assessment(serializer.to_request(serializer.validated_data))
        return Response(to_wire(result))
