"""Bounded JSON requests to fixed provider endpoints."""

import json
import socket
import time
from http.client import HTTPException, HTTPResponse, IncompleteRead
from threading import Timer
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


def read_body(response: HTTPResponse, deadline: float, limit: int, *, prefix: bool = False) -> bytes:
    if response.fp is None:
        return b""
    # urllib's HTTPResponse owns a buffered socket stream, even after the
    # connection object closes its own reference to the socket.
    transport = response.fp.raw._sock

    def interrupt_read() -> None:
        try:
            transport.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass

    # Chunk framing can itself involve multiple socket reads inside read1().
    watchdog = Timer(remaining(deadline), interrupt_read)
    watchdog.daemon = True
    watchdog.start()
    try:
        payload = bytearray()
        while len(payload) < limit or not prefix:
            transport.settimeout(min(REQUEST_SECONDS, remaining(deadline)))
            size = min(64 * 1024, limit - len(payload)) if prefix else 64 * 1024
            chunk = response.read1(size)
            remaining(deadline)
            if not chunk:
                if response.length:
                    raise IncompleteRead(b"", response.length)
                break
            payload.extend(chunk)
            if len(payload) > limit:
                raise ProviderDataError("Provider response exceeds the size limit.")
            if response.isclosed():
                break
        return bytes(payload)
    except (OSError, HTTPException):
        remaining(deadline)
        raise
    finally:
        watchdog.cancel()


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
            try:
                response = urlopen(request, timeout=timeout)
            except HTTPError as exc:
                with exc:
                    status = exc.code
                    # TomTom may report no route with a 400 response.
                    if status == 400 and exc.fp is not None:
                        payload = read_body(exc.fp, deadline, 4096, prefix=True)
                        if b"NO_ROUTE" in payload:
                            raise ProviderFailure(
                                ErrorCode.NO_ROUTE, "No truck route was found.", 404
                            ) from None
            else:
                with response:
                    payload = read_body(response, deadline, MAX_RESPONSE_BYTES)
                try:
                    return json.loads(payload)
                except (ValueError, UnicodeError):
                    raise ProviderDataError("Provider returned invalid JSON.") from None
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
