"""Shared JSON parsing and error responses for the public API."""

from io import BytesIO

from rest_framework.exceptions import ParseError
from rest_framework.parsers import JSONParser
from rest_framework.response import Response
from rest_framework.views import exception_handler

from assessment.contracts import ApiError, ErrorCode, to_wire
from .http_client import ProviderFailure
from .provider_data import ProviderDataError

MAX_REQUEST_BYTES = 16 * 1024


class BoundedJSONParser(JSONParser):
    def parse(self, stream, media_type=None, parser_context=None):
        data = stream.read(MAX_REQUEST_BYTES + 1)
        if len(data) > MAX_REQUEST_BYTES:
            raise ParseError("Request body exceeds the size limit.")
        return super().parse(BytesIO(data), media_type, parser_context)


def api_exception_handler(exc, context):
    if isinstance(exc, ProviderFailure):
        return Response({"error": to_wire(exc.error)}, status=exc.status)
    if isinstance(exc, ProviderDataError):
        error = ApiError(ErrorCode.INVALID_PROVIDER_DATA, "The provider returned invalid data.")
        return Response({"error": to_wire(error)}, status=502)
    response = exception_handler(exc, context)
    if response is None:
        return None
    if response.status_code == 429:
        error = ApiError(ErrorCode.RATE_LIMITED, "Too many requests. Try again later.")
    else:
        details = None
        if response.status_code == 400 and isinstance(response.data, dict):
            details = {str(key): str(value) for key, value in response.data.items()}
        error = ApiError(ErrorCode.INVALID_REQUEST, "The request could not be processed.", details)
    response.data = {"error": to_wire(error)}
    return response
