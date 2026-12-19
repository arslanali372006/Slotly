import datetime as dt
from zoneinfo import ZoneInfo

from .config import get_settings


def tz() -> ZoneInfo:
    return ZoneInfo(get_settings().tenant_tz)


def now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def aware(value: dt.datetime) -> dt.datetime:
    """Naive datetimes are read as salon-local time."""
    return value.replace(tzinfo=tz()) if value.tzinfo is None else value


def local_date(value: dt.datetime) -> dt.date:
    return aware(value).astimezone(tz()).date()


def day_bounds(day: dt.date) -> tuple[dt.datetime, dt.datetime]:
    start = dt.datetime.combine(day, dt.time.min, tzinfo=tz())
    return start, start + dt.timedelta(days=1)
