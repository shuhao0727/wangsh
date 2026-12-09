"""Public log sanitization facade and logging framework integrations."""

import logging
import os
import sys
import threading
import traceback
from types import TracebackType
from typing import Any, TypeAlias

from loguru import logger

from app.core.log_redaction import redact_log_message as _redact_log_message


_INTERCEPTED_LOGGERS = (
    "uvicorn",
    "uvicorn.error",
    "uvicorn.access",
    "sqlalchemy",
    "celery",
)
_HEALTHCHECK_PATHS = frozenset({"/health", "/ping"})
_HEALTHCHECK_METHODS = frozenset({"GET", "HEAD"})
_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1"})
_VALID_LOG_LEVELS: dict[str, int] = {
    "DEBUG": logging.DEBUG,
    "INFO": logging.INFO,
    "WARNING": logging.WARNING,
    "ERROR": logging.ERROR,
    "CRITICAL": logging.CRITICAL,
}
_INTERCEPT_GUARD = threading.local()
_INSTALL_LOCK = threading.RLock()
_STANDARD_LOGGING_INSTALLED = False

ExceptionInfo: TypeAlias = tuple[
    type[BaseException] | None,
    BaseException | None,
    TracebackType | None,
]


def redact_log_message(message: str) -> str:
    """Redact credentials while preserving the historical public import path."""
    return _redact_log_message(message)


def redact_log_exception(exc_info: ExceptionInfo) -> str:
    """Format and redact an exception without exposing its original message."""
    if not exc_info[0]:
        return ""
    rendered = "".join(traceback.format_exception(*exc_info))
    return redact_log_message(rendered)


def sanitize_loguru_record(record: dict[str, Any]) -> None:
    """Sanitize a Loguru record before its configured sinks render it."""
    record["message"] = redact_log_message(str(record["message"]))
    exception = record.get("exception")
    if not exception:
        return

    exc_info: ExceptionInfo = (
        exception.type,
        exception.value,
        exception.traceback,
    )
    exception_text = redact_log_exception(exc_info).rstrip()
    if exception_text:
        separator = "\n" if record["message"] else ""
        record["message"] = f"{record['message']}{separator}{exception_text}"
    record["exception"] = None


class SanitizingFilter(logging.Filter):
    """Sanitize a standard logging record without changing handler routing."""

    def filter(self, record: logging.LogRecord) -> bool:
        message = redact_log_message(record.getMessage())

        exception_text = ""
        if record.exc_info:
            exception_text = redact_log_exception(record.exc_info).rstrip()
        elif record.exc_text:
            exception_text = redact_log_message(record.exc_text).rstrip()

        if exception_text:
            separator = "\n" if message else ""
            message = f"{message}{separator}{exception_text}"

        record.msg = message
        record.args = ()
        record.exc_info = None
        record.exc_text = None
        if record.stack_info:
            record.stack_info = redact_log_message(record.stack_info)
        return True


_SANITIZING_FILTER = SanitizingFilter()


def add_sanitizing_filter(target_logger: logging.Logger) -> None:
    """Attach the shared filter to existing handlers without replacing them."""
    for handler in target_logger.handlers:
        if not any(
            isinstance(existing_filter, SanitizingFilter)
            for existing_filter in handler.filters
        ):
            handler.addFilter(_SANITIZING_FILTER)


def _restore_standard_logging_source(
    target: dict[str, Any],
    source: logging.LogRecord,
) -> None:
    """Use the caller location already resolved by standard logging."""
    target["name"] = source.name
    target["function"] = source.funcName
    target["line"] = source.lineno
    target["module"] = source.module
    target["file"].name = source.filename
    target["file"].path = source.pathname


def _resolve_log_level(log_level: str | None = None) -> tuple[str, int]:
    """Resolve effective Loguru/stdlib log level from argument or LOG_LEVEL env."""
    raw = log_level if log_level is not None else os.getenv("LOG_LEVEL", "INFO")
    normalized = str(raw).strip().upper()
    level_no = _VALID_LOG_LEVELS.get(normalized)
    if level_no is None:
        return ("INFO", logging.INFO)
    return (normalized, level_no)


def _extract_client_host(client_addr: object) -> str:
    """Extract client IP without port from uvicorn client_addr strings."""
    raw = str(client_addr or "").strip()
    if not raw:
        return ""
    if raw.startswith("["):
        end = raw.find("]")
        return raw[1:end] if end > 1 else ""
    if raw.count(":") == 1:
        return raw.split(":", 1)[0]
    return raw


def _is_loopback_healthcheck_access(record: logging.LogRecord) -> bool:
    """Return True only for successful loopback GET/HEAD /health or /ping access logs."""
    if record.name != "uvicorn.access":
        return False
    args = record.args
    if not isinstance(args, tuple) or len(args) < 5:
        return False
    if _extract_client_host(args[0]) not in _LOOPBACK_HOSTS:
        return False
    if str(args[1]).upper() not in _HEALTHCHECK_METHODS:
        return False
    path = str(args[2]).split("?", 1)[0]
    if path not in _HEALTHCHECK_PATHS:
        return False
    try:
        return int(args[4]) == 200
    except (TypeError, ValueError):
        return False


class _InterceptHandler(logging.Handler):
    def emit(self, record: logging.LogRecord) -> None:
        if _is_loopback_healthcheck_access(record):
            return
        if getattr(_INTERCEPT_GUARD, "active", False):
            return

        _INTERCEPT_GUARD.active = True
        try:
            try:
                level: str | int = logger.level(record.levelname).name
            except ValueError:
                level = record.levelno

            message = redact_log_message(record.getMessage())
            if record.exc_info:
                exception_text = redact_log_exception(record.exc_info).rstrip()
                if exception_text:
                    separator = "\n" if message else ""
                    message = f"{message}{separator}{exception_text}"

            logger.patch(
                lambda target: _restore_standard_logging_source(target, record)
            ).log(level, message)
        finally:
            _INTERCEPT_GUARD.active = False


def install_loguru_sanitization() -> None:
    """Install the public Loguru patcher."""
    with _INSTALL_LOCK:
        logger.configure(patcher=sanitize_loguru_record)


def install_log_sanitization(log_level: str | None = None) -> None:
    """Refresh Loguru sanitization and install the logging bridge once."""
    global _STANDARD_LOGGING_INSTALLED

    with _INSTALL_LOCK:
        logger.configure(patcher=sanitize_loguru_record)
        if _STANDARD_LOGGING_INSTALLED:
            return

        level_name, stdlib_level = _resolve_log_level(log_level)
        logger.remove()
        logger.add(sys.stderr, level=level_name)

        intercept_handler = _InterceptHandler()
        root_logger = logging.getLogger()
        root_logger.handlers = [intercept_handler]
        root_logger.setLevel(stdlib_level)

        for name in _INTERCEPTED_LOGGERS:
            target = logging.getLogger(name)
            target.handlers = [intercept_handler]
            target.propagate = False

        _STANDARD_LOGGING_INSTALLED = True
