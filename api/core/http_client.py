"""Bounded JSON requests to fixed provider endpoints."""

import json
import socket
import time
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from assessment.contracts import ApiError, ErrorCode
from core.provider_data import ProviderDataError

REQUEST_SECONDS = 8
TOTAL_SECONDS = 40
MAX_RESPONSE_BYTES = 12 * 1024 * 1024


class ProviderFailure(Exception):
    def __init__(self, code: ErrorCode, message: str, status: int) -> None:
        super().__init__(message)
        self.error = ApiError(code, message)
        self.status = status


def deadline_after(seconds: float = TOTAL_SECONDS) -> float:
    return time.monotonic() + seconds


def remaining(deadline: float) -> float:
    seconds = deadline - time.monotonic()
    if seconds <= 0:
        raise ProviderFailure(ErrorCode.PROVIDER_TIMEOUT, "The request timed out. Try again.", 504)
    return seconds


def request_json(
    url: str,
    *,
    deadline: float,
    params: dict[str, str] | None = None,
    headers: dict[str, str] | None = None,
    body: dict | None = None,
) -> object:
    if params:
        url = f"{url}?{urlencode(params)}"
    request_headers = {"Accept": "application/json", **(headers or {})}
    encoded = None
    if body is not None:
        encoded = json.dumps(body, allow_nan=False).encode("utf-8")
        request_headers["Content-Type"] = "application/json"
    request = Request(url, data=encoded, headers=request_headers)
    # Retry only idempotent GETs after transient transport or server failures.
    attempts = 2 if body is None else 1
    for attempt in range(attempts):
        timeout = min(REQUEST_SECONDS, remaining(deadline))
        try:
            with urlopen(request, timeout=timeout) as response:
                chunks: list[bytes] = []
                size = 0
                while True:
                    remaining(deadline)
                    chunk = response.read(64 * 1024)
                    if not chunk:
                        break
                    size += len(chunk)
                    if size > MAX_RESPONSE_BYTES:
                        raise ProviderDataError("Provider response exceeds the size limit.")
                    chunks.append(chunk)
            try:
                return json.loads(b"".join(chunks))
            except (ValueError, UnicodeError):
                raise ProviderDataError("Provider returned invalid JSON.") from None
        except HTTPError as exc:
            status = exc.code
            # TomTom may report no route with a 400 response.
            if status == 400:
                payload = exc.read(4096)
                if b"NO_ROUTE_FOUND" in payload or b"NO_ROUTE" in payload:
                    raise ProviderFailure(ErrorCode.NO_ROUTE, "No truck route was found.", 404) from None
            exc.close()
            if status in (401, 403):
                raise ProviderFailure(
                    ErrorCode.PROVIDER_AUTHENTICATION,
                    "The provider credentials or permissions need attention.",
                    503,
                ) from None
            if status == 429:
                raise ProviderFailure(
                    ErrorCode.PROVIDER_THROTTLED, "The provider quota was reached. Try again later.", 429
                ) from None
            if status not in (502, 503, 504) or attempt == attempts - 1:
                raise ProviderFailure(
                    ErrorCode.PROVIDER_UNAVAILABLE, "The provider is unavailable. Try again later.", 503
                ) from None
        except (TimeoutError, socket.timeout):
            if attempt == attempts - 1:
                raise ProviderFailure(
                    ErrorCode.PROVIDER_TIMEOUT, "The provider timed out. Try again.", 504
                ) from None
        except (URLError, OSError, HTTPException) as exc:
            if attempt == attempts - 1:
                if isinstance(getattr(exc, "reason", None), (TimeoutError, socket.timeout)):
                    raise ProviderFailure(
                        ErrorCode.PROVIDER_TIMEOUT, "The provider timed out. Try again.", 504
                    ) from None
                raise ProviderFailure(
                    ErrorCode.PROVIDER_UNAVAILABLE, "The provider is unavailable. Try again later.", 503
                ) from None
        time.sleep(min(0.2, remaining(deadline)))
    raise ProviderFailure(ErrorCode.PROVIDER_UNAVAILABLE, "The provider is unavailable.", 503)
