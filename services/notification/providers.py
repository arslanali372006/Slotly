"""Message providers. Replace LogProvider with real WhatsApp / SMS / email adapters; the rest of the
service only depends on the send() contract: return normally on success, raise ProviderError on failure."""
import logging
from typing import Protocol

from common.config import get_settings

log = logging.getLogger("notification.provider")


class ProviderError(Exception):
    pass


class Provider(Protocol):
    def send(self, channel: str, to: str, text: str) -> None: ...


class LogProvider:
    """Development provider: writes the message to the log instead of sending it."""

    def send(self, channel: str, to: str, text: str) -> None:
        log.info("[%s -> %s] %s", channel, to, text)


def get_provider() -> Provider:
    name = get_settings().notification_provider
    if name == "log":
        return LogProvider()
    raise RuntimeError(f"Unknown NOTIFICATION_PROVIDER '{name}'. Add an adapter in providers.py.")
