"""Cache with a safe failure mode: if Redis is down, every call behaves like a miss and the
service reads PostgreSQL directly (slower but correct)."""
import json
import logging
import threading
import time
from functools import lru_cache

from .config import get_settings

log = logging.getLogger("cache")


class MemoryCache:
    """In-process cache for tests and single-process local runs."""

    def __init__(self):
        self._data: dict[str, tuple[float, str]] = {}
        self._lock = threading.Lock()

    def get_json(self, key):
        with self._lock:
            item = self._data.get(key)
            if not item or item[0] < time.time():
                return None
            return json.loads(item[1])

    def set_json(self, key, value, ttl):
        with self._lock:
            self._data[key] = (time.time() + ttl, json.dumps(value))

    def incr(self, key, ttl):
        with self._lock:
            item = self._data.get(key)
            if not item or item[0] < time.time():
                self._data[key] = (time.time() + ttl, "1")
                return 1
            n = int(item[1]) + 1
            self._data[key] = (item[0], str(n))
            return n

    def delete_prefix(self, prefix):
        with self._lock:
            for k in [k for k in self._data if k.startswith(prefix)]:
                del self._data[k]


class RedisCache:
    def __init__(self, url: str):
        import redis
        self._redis = redis.Redis.from_url(url, socket_timeout=0.25, socket_connect_timeout=0.25)

    def get_json(self, key):
        try:
            raw = self._redis.get(key)
            return None if raw is None else json.loads(raw)
        except Exception as exc:  # any Redis/network problem is a cache miss
            log.warning("cache get failed: %s", exc)
            return None

    def set_json(self, key, value, ttl):
        try:
            self._redis.set(key, json.dumps(value), ex=ttl)
        except Exception as exc:
            log.warning("cache set failed: %s", exc)

    def incr(self, key, ttl):
        """Count one hit in a fixed window. Returns None if Redis is down, so callers fail open."""
        try:
            pipe = self._redis.pipeline()
            pipe.incr(key)
            pipe.expire(key, ttl, nx=True)
            return int(pipe.execute()[0])
        except Exception as exc:
            log.warning("cache incr failed: %s", exc)
            return None

    def delete_prefix(self, prefix):
        try:
            for k in self._redis.scan_iter(match=f"{prefix}*", count=200):
                self._redis.delete(k)
        except Exception as exc:  # stale entries still expire via TTL
            log.warning("cache invalidate failed: %s", exc)


@lru_cache
def get_cache():
    url = get_settings().redis_url
    return MemoryCache() if url.startswith("memory://") else RedisCache(url)
