"""Notification worker: `python -m services.notification.worker`.

Runs as its own container (no HTTP port). In AWS it scales on queue depth and the age of the oldest
waiting message, not on request rate."""
import logging
import time

from common.config import get_settings
from common.db import system_session
from common.events import drain

from .handlers import handle_event, send_due_reminders

log = logging.getLogger("notification.worker")


def tick() -> int:
    """One polling round. Returns how many messages were processed."""
    with system_session() as db:
        n = drain(db, "notification", handle_event)
        n += send_due_reminders(db)
    return n


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    poll = get_settings().worker_poll_s
    log.info("notification worker started")
    while True:
        try:
            if tick() == 0:
                time.sleep(poll)
        except Exception:
            log.exception("worker round failed")
            time.sleep(poll)


if __name__ == "__main__":
    main()
