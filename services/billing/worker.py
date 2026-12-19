"""Billing worker: `python -m services.billing.worker`. Consumes booking events and keeps daily_stats current."""
import logging
import time

from common.config import get_settings
from common.db import system_session
from common.events import drain

from .stats import apply_event

log = logging.getLogger("billing.worker")


def tick() -> int:
    with system_session() as db:
        return drain(db, "billing", apply_event)


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    poll = get_settings().worker_poll_s
    log.info("billing worker started")
    while True:
        try:
            if tick() == 0:
                time.sleep(poll)
        except Exception:
            log.exception("worker round failed")
            time.sleep(poll)


if __name__ == "__main__":
    main()
