"""MySQL storage for published portfolios and view logs.

The platform supplies DATABASE_URL (mysql://user:pass@host:port/db). Every
operation opens a short-lived connection: the managed database closes idle
connections after a few minutes, so a long-lived pool buys nothing here.
"""
from __future__ import annotations

import json
import os
import threading
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import unquote, urlparse

import pymysql

_lock = threading.Lock()
_ready = False
_last_error = ""
_rate_ready = False


def dsn() -> dict:
    raw = os.getenv("DATABASE_URL", "").strip()
    if not raw:
        raise RuntimeError("DATABASE_URL is not configured.")
    p = urlparse(raw)
    if p.scheme not in ("mysql", "mysql+pymysql"):
        raise RuntimeError(f"Unsupported database scheme: {p.scheme}")
    return {
        "host": p.hostname or "127.0.0.1",
        "port": p.port or 3306,
        "user": unquote(p.username or ""),
        "password": unquote(p.password or ""),
        "database": (p.path or "/").lstrip("/").split("?")[0],
        "charset": "utf8mb4",
    }


def connect():
    cfg = dsn()
    # TiDB Cloud Serverless rejects plaintext sessions. Local sandbox proxies
    # speak cleartext, so remote hosts get a certificate-verified TLS context.
    if cfg["host"] not in ("127.0.0.1", "localhost", "::1"):
        try:
            import certifi
            cfg["ssl"] = {"ca": certifi.where()}
        except Exception:
            cfg["ssl"] = {}
    return pymysql.connect(
        **cfg,
        autocommit=True,
        connect_timeout=6,
        read_timeout=15,
        write_timeout=15,
    )


SCHEMA = [
    """CREATE TABLE IF NOT EXISTS portfolios (
        slug VARCHAR(64) NOT NULL PRIMARY KEY,
        data LONGTEXT NOT NULL,
        published TINYINT(1) NOT NULL DEFAULT 0,
        published_at VARCHAR(40) NULL,
        updated_at VARCHAR(40) NULL,
        unpublished_at VARCHAR(40) NULL
        ,edit_key VARCHAR(64) NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS portfolio_views (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        slug VARCHAR(64) NOT NULL,
        viewed_at DATETIME(6) NOT NULL,
        source VARCHAR(255) NOT NULL DEFAULT 'Direct',
        INDEX idx_slug_time (slug, viewed_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS workspace_backups (
        code VARCHAR(64) NOT NULL PRIMARY KEY,
        data LONGTEXT NOT NULL,
        created_at VARCHAR(40) NULL,
        updated_at VARCHAR(40) NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS rate_limits (
        bucket VARCHAR(200) NOT NULL PRIMARY KEY,
        hits INT NOT NULL DEFAULT 0,
        reset_at DOUBLE NOT NULL,
        INDEX idx_reset (reset_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
]


def init(retries: int = 20) -> bool:
    """Create tables once. Returns True when the database is usable."""
    global _ready, _last_error
    with _lock:
        if _ready:
            return True
        if not os.getenv("DATABASE_URL", "").strip():
            # Nothing to retry: report unavailable at once instead of blocking
            # every publish/backup request for the whole retry budget.
            _last_error = "RuntimeError: DATABASE_URL is not configured."
            return False
        for attempt in range(retries):
            try:
                conn = connect()
                try:
                    with conn.cursor() as cur:
                        for stmt in SCHEMA:
                            cur.execute(stmt)
                        # migration for databases created before edit keys existed
                        cur.execute(
                            """SELECT COUNT(*) FROM information_schema.COLUMNS
                               WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='portfolios'
                               AND COLUMN_NAME='edit_key'"""
                        )
                        if not int(cur.fetchone()[0] or 0):
                            cur.execute("ALTER TABLE portfolios ADD COLUMN edit_key VARCHAR(64) NULL")
                    _ready = True
                    _last_error = ""
                    return True
                finally:
                    conn.close()
            except Exception as exc:  # transient startup failures are expected
                _last_error = f"{type(exc).__name__}: {exc}"
                time.sleep(min(1.5 * (attempt + 1), 6))
        return False


def status() -> dict:
    return {"configured": bool(os.getenv("DATABASE_URL")), "ready": _ready, "error": _last_error or None}


def hit_rate_limit(bucket: str, limit: int, window: int) -> bool:
    """Atomically count a request in a shared bucket. False means over limit.

    Production can run several instances, so an in-process deque cannot
    enforce a limit across them. The upsert is atomic in MySQL/TiDB and the
    row resets once the window expires.
    """
    global _rate_ready
    init()
    now = time.time()
    conn = connect()
    try:
        with conn.cursor() as cur:
            if not _rate_ready:
                # Databases initialised by an older release already have
                # _ready=True, so create this new table lazily as well.
                cur.execute(SCHEMA[-1])
                _rate_ready = True
            cur.execute(
                """INSERT INTO rate_limits (bucket, hits, reset_at) VALUES (%s, 1, %s)
                   ON DUPLICATE KEY UPDATE
                     hits = IF(reset_at <= %s, 1, hits + 1),
                     reset_at = IF(reset_at <= %s, %s, reset_at)""",
                (bucket, now + window, now, now, now + window),
            )
            cur.execute("SELECT hits FROM rate_limits WHERE bucket=%s", (bucket,))
            row = cur.fetchone()
            hits = int(row[0] or 0) if row else limit + 1
            if int(now) % 50 == 0:
                cur.execute("DELETE FROM rate_limits WHERE reset_at < %s", (now - 86400,))
        return hits <= limit
    finally:
        conn.close()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------------------
# portfolios
# ---------------------------------------------------------------------------
def get_portfolio(slug: str) -> dict | None:
    init()
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT slug, data, published, published_at, updated_at, unpublished_at, edit_key FROM portfolios WHERE slug=%s",
                (slug,),
            )
            row = cur.fetchone()
    finally:
        conn.close()
    if not row:
        return None
    return {
        "slug": row[0],
        "data": json.loads(row[1]),
        "published": bool(row[2]),
        "publishedAt": row[3],
        "updatedAt": row[4],
        "unpublishedAt": row[5],
        "editKey": row[6],
    }


def save_portfolio(slug: str, data: dict, edit_key: str) -> dict:
    init()
    now = _now()
    conn = connect()
    try:
        conn.begin()
        try:
            with conn.cursor() as cur:
                # Lock the row before claiming the address. Two browsers racing
                # for the same slug must not both pass the ownership check.
                cur.execute("SELECT edit_key, published_at FROM portfolios WHERE slug=%s FOR UPDATE", (slug,))
                row = cur.fetchone()
                if row and row[0] and row[0] != edit_key:
                    conn.rollback()
                    raise PermissionError("That public link is already in use by another portfolio.")
                published_at = (row[1] if row else None) or _now()
                cur.execute(
                    """INSERT INTO portfolios (slug, data, published, published_at, updated_at, edit_key)
                       VALUES (%s, %s, 1, %s, %s, %s)
                       ON DUPLICATE KEY UPDATE data=VALUES(data), published=1, updated_at=VALUES(updated_at),
                       edit_key=VALUES(edit_key)""",
                    (slug, json.dumps(data, ensure_ascii=False), published_at, now, edit_key),
                )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
    finally:
        conn.close()
    return {"slug": slug, "publishedAt": published_at, "updatedAt": now, "editKey": edit_key}


def set_published(slug: str, published: bool, edit_key: str = "") -> bool:
    init()
    conn = connect()
    try:
        with conn.cursor() as cur:
            if published:
                cur.execute(
                    "UPDATE portfolios SET published=1, updated_at=%s WHERE slug=%s AND edit_key=%s",
                    (_now(), slug, edit_key),
                )
            else:
                cur.execute(
                    "UPDATE portfolios SET published=0, unpublished_at=%s WHERE slug=%s AND edit_key=%s",
                    (_now(), slug, edit_key),
                )
            return cur.rowcount > 0
    finally:
        conn.close()


def delete_portfolio(slug: str, edit_key: str = "") -> bool:
    """Delete a published record (and its views) when the edit key matches."""
    init()
    existing = get_portfolio(slug)
    if not existing:
        return False
    if existing.get("editKey") and existing["editKey"] != edit_key:
        raise PermissionError("This public link belongs to a different portfolio.")
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM portfolio_views WHERE slug=%s", (slug,))
            cur.execute("DELETE FROM portfolios WHERE slug=%s", (slug,))
            return cur.rowcount > 0
    finally:
        conn.close()


def published_portfolios() -> list[dict]:
    init()
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT slug, data, updated_at FROM portfolios WHERE published=1 ORDER BY updated_at DESC")
            rows = cur.fetchall()
    finally:
        conn.close()
    out = []
    for slug, raw, updated in rows:
        try:
            out.append({"slug": slug, "data": json.loads(raw), "updatedAt": updated})
        except json.JSONDecodeError:
            continue
    return out


# ---------------------------------------------------------------------------
# views
# ---------------------------------------------------------------------------
def prune_views(days: int = 180) -> int:
    """Raw view rows are personal-ish telemetry: keep them bounded."""
    init()
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM portfolio_views WHERE viewed_at < %s", (cutoff,))
            return cur.rowcount
    finally:
        conn.close()


def record_view(slug: str, source: str) -> None:
    init()
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO portfolio_views (slug, viewed_at, source) VALUES (%s, %s, %s)",
                (slug, datetime.now(timezone.utc).replace(tzinfo=None), source[:255]),
            )
    finally:
        conn.close()


def views_summary(slug: str, days: int = 14) -> dict:
    init()
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) FROM portfolio_views WHERE slug=%s", (slug,))
            total = int(cur.fetchone()[0] or 0)
            since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days - 1)
            since = since.replace(hour=0, minute=0, second=0, microsecond=0)
            cur.execute(
                "SELECT DATE(viewed_at), COUNT(*) FROM portfolio_views WHERE slug=%s AND viewed_at>=%s GROUP BY DATE(viewed_at)",
                (slug, since),
            )
            daily = {row[0].isoformat(): int(row[1]) for row in cur.fetchall()}
            cur.execute(
                "SELECT source, COUNT(*) c FROM portfolio_views WHERE slug=%s GROUP BY source ORDER BY c DESC LIMIT 6",
                (slug,),
            )
            sources = [{"name": row[0], "count": int(row[1])} for row in cur.fetchall()]
            cur.execute(
                "SELECT viewed_at, source FROM portfolio_views WHERE slug=%s ORDER BY id DESC LIMIT 12",
                (slug,),
            )
            recent = [
                {"ts": row[0].replace(tzinfo=timezone.utc).isoformat(), "source": row[1]}
                for row in cur.fetchall()
            ]
    finally:
        conn.close()
    today = datetime.now(timezone.utc).date()
    series = []
    for i in range(days - 1, -1, -1):
        d = (today - timedelta(days=i)).isoformat()
        series.append({"date": d, "views": int(daily.get(d, 0))})
    return {"views": total, "daily": series, "sources": sources, "recent": recent}


# ---------------------------------------------------------------------------
# workspace backups ("sync code" — an account substitute without email)
# ---------------------------------------------------------------------------
def save_backup(code: str, data: dict) -> dict:
    init()
    now = _now()
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """INSERT INTO workspace_backups (code, data, created_at, updated_at)
                   VALUES (%s, %s, %s, %s)
                   ON DUPLICATE KEY UPDATE data=VALUES(data), updated_at=VALUES(updated_at)""",
                (code, json.dumps(data, ensure_ascii=False), now, now),
            )
            cur.execute("SELECT created_at, updated_at FROM workspace_backups WHERE code=%s", (code,))
            row = cur.fetchone()
    finally:
        conn.close()
    return {"code": code, "createdAt": row[0] if row else now, "updatedAt": row[1] if row else now}


def rotate_backup(old_code: str, new_code: str) -> dict | None:
    """Move a backup to a new bearer code without exposing its contents.

    The old code stops working immediately; the payload is never returned by
    this operation. Returning None means there was nothing to rotate.
    """
    init()
    now = _now()
    conn = connect()
    try:
        conn.begin()
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT data FROM workspace_backups WHERE code=%s FOR UPDATE", (old_code,))
                row = cur.fetchone()
                if not row:
                    conn.rollback()
                    return None
                cur.execute(
                    """INSERT INTO workspace_backups (code, data, created_at, updated_at)
                       VALUES (%s, %s, %s, %s)""",
                    (new_code, row[0], now, now),
                )
                cur.execute("DELETE FROM workspace_backups WHERE code=%s", (old_code,))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
    finally:
        conn.close()
    return {"code": new_code, "createdAt": now, "updatedAt": now}


def get_backup(code: str) -> dict | None:
    init()
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT code, data, created_at, updated_at FROM workspace_backups WHERE code=%s", (code,))
            row = cur.fetchone()
    finally:
        conn.close()
    if not row:
        return None
    return {"code": row[0], "data": json.loads(row[1]), "createdAt": row[2], "updatedAt": row[3]}


def delete_backup(code: str) -> bool:
    init()
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM workspace_backups WHERE code=%s", (code,))
            return cur.rowcount > 0
    finally:
        conn.close()
