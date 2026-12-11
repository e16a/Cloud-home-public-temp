"""Optional authenticated Christmas storage. Standard library only; no listener."""

from contextlib import contextmanager
from datetime import date, datetime, timedelta
import json
import os
from pathlib import Path
import re
import sqlite3
import struct
import tempfile
from urllib.parse import urlsplit
from uuid import UUID
from zoneinfo import ZoneInfo
import zlib


class ChristmasStore:
    def __init__(self, root, *, web_root, time_zone="Asia/Shanghai", start="12-01", end="01-06", now=None):
        self.root = Path(root).expanduser().resolve()
        public = Path(web_root).expanduser().resolve()
        if self.root == public or public in self.root.parents:
            raise ValueError("Keep Christmas data outside the public web root.")
        self.zone = ZoneInfo(time_zone)
        for value in (start, end):
            if not re.fullmatch(r"\d\d-\d\d", value):
                raise ValueError("Use annual MM-DD dates.")
            datetime.strptime("2001-" + value, "%Y-%m-%d")
        self.start, self.end = start, end
        self.now = now or (lambda: datetime.now(self.zone))
        self.root.mkdir(parents=True, mode=0o700, exist_ok=True)
        self.db = self.root / "christmas.sqlite3"
        if self.db.is_symlink():
            raise ValueError("The wish database must be a regular private file.")
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS seasons (year INTEGER PRIMARY KEY, opened TEXT NOT NULL, archived TEXT);
                CREATE TABLE IF NOT EXISTS wishes (id TEXT PRIMARY KEY, year INTEGER NOT NULL, gift TEXT NOT NULL,
                    sender TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL);
            """)
        self.db.chmod(0o600)

    @contextmanager
    def connect(self):
        with sqlite3.connect(self.db, timeout=10) as db:
            db.row_factory = sqlite3.Row
            yield db

    def calendar(self, now=None):
        day = (now or self.now()).astimezone(self.zone).date()
        md = day.strftime("%m-%d")
        cross = self.start > self.end
        year = day.year - int(md < self.start)
        first = date.fromisoformat(f"{year}-{self.start}")
        last = date.fromisoformat(f"{year + int(cross)}-{self.end}")
        active = (md >= self.start or md <= self.end) if cross else self.start <= md <= self.end
        days = max(0, (min(day, last) - first).days + 1)
        gifts = [{"id": f"{first + timedelta(days=n)}-{slot}", "day": str(first + timedelta(days=n)), "slot": slot}
                 for n in range(days) for slot in range(3)]
        return {"year": year, "today": str(day), "first": str(first), "last": str(last),
                "active": active, "accepting": active, "gifts": gifts}

    def state(self):
        current = self.calendar()
        year = current["year"]
        with self.connect() as db:
            if current["active"]:
                db.execute("INSERT OR IGNORE INTO seasons (year, opened) VALUES (?, ?)", (year, self.now().isoformat()))
            season = db.execute("SELECT * FROM seasons WHERE year=?", (year,)).fetchone()
            picture = self.root / str(year) / "christmas.png"
            archived = bool(season and season["archived"] and picture.is_file() and not picture.is_symlink())
            packing = bool(season and not archived and current["today"] > current["last"])
            wishes = [dict(row) for row in db.execute(
                "SELECT id, gift, sender, body, created FROM wishes WHERE year=? ORDER BY created, rowid", (year,))]
        return {**current, "active": current["active"] or packing, "packing": packing,
                "wishes": wishes, "archive": f"archive/{year}" if archived else None}

    def wish(self, payload):
        state = self.state()
        if not state["accepting"]:
            raise ValueError("今年的祝福已经收好了。")
        if not isinstance(payload, dict):
            raise ValueError("请写一张祝福卡片。")
        identity = payload.get("id")
        try:
            if not isinstance(identity, str) or str(UUID(identity)) != identity:
                raise ValueError()
        except (ValueError, AttributeError):
            raise ValueError("请重新打开卡片再试。") from None
        gift, sender, body = payload.get("gift"), payload.get("sender", ""), payload.get("body")
        if gift not in {item["id"] for item in state["gifts"]}:
            raise ValueError("这只礼物还没有落下来。")
        if not isinstance(sender, str) or not isinstance(body, str) or not 1 <= len(body.strip()) <= 160 or len(sender.strip()) > 20:
            raise ValueError("祝福最多 160 字，署名最多 20 字。")
        sender, body = sender.strip(), body.strip()
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            previous = db.execute("SELECT * FROM wishes WHERE id=?", (identity,)).fetchone()
            if previous:
                if (previous["gift"], previous["sender"], previous["body"]) != (gift, sender, body):
                    raise ValueError("这张卡片已经保存过了。")
            else:
                db.execute("INSERT INTO wishes VALUES (?, ?, ?, ?, ?, ?)",
                           (identity, state["year"], gift, sender, body, self.now().isoformat(timespec="seconds")))
        return self.state()

    @staticmethod
    def validate_png(data):
        if not 100 <= len(data) <= 4 * 1024 * 1024 or not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("留影需要有效的 PNG 图片。")
        offset, first, ended = 8, True, False
        while offset + 12 <= len(data):
            length = struct.unpack_from(">I", data, offset)[0]
            kind = data[offset + 4:offset + 8]
            stop = offset + 8 + length
            if stop + 4 > len(data) or zlib.crc32(data[offset + 4:stop]) & 0xFFFFFFFF != struct.unpack_from(">I", data, stop)[0]:
                raise ValueError("留影数据不完整。")
            if first:
                if kind != b"IHDR" or length != 13:
                    raise ValueError("留影缺少图片尺寸。")
                width, height = struct.unpack_from(">II", data, offset + 8)
                if not 1 <= width <= 4096 or not 1 <= height <= 4096 or width * height > 12_000_000:
                    raise ValueError("留影尺寸过大。")
                first = False
            offset = stop + 4
            if kind == b"IEND":
                ended = True
                break
        if not ended or offset != len(data):
            raise ValueError("留影数据不完整。")

    def archive(self, year, png):
        self.validate_png(png)
        state = self.state()
        if year != state["year"] or state["accepting"] or not (state["packing"] or state["archive"]):
            raise ValueError("圣诞季结束后才会收好留影。")
        folder = self.root / str(year)
        folder.mkdir(mode=0o700, exist_ok=True)
        if folder.is_symlink():
            raise ValueError("留影目录需要是普通目录。")

        def save(path, data):
            fd, temporary = tempfile.mkstemp(prefix=".christmas-", dir=folder)
            try:
                with os.fdopen(fd, "wb") as stream:
                    stream.write(data)
                    stream.flush()
                    os.fsync(stream.fileno())
                os.chmod(temporary, 0o600)
                os.replace(temporary, path)
            finally:
                Path(temporary).unlink(missing_ok=True)

        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            season = db.execute("SELECT archived FROM seasons WHERE year=?", (year,)).fetchone()
            picture = folder / "christmas.png"
            if not (season["archived"] and picture.is_file()):
                save(folder / "wishes.json", json.dumps(state, ensure_ascii=False, indent=2).encode())
                save(picture, png)
                db.execute("UPDATE seasons SET archived=? WHERE year=?", (self.now().isoformat(timespec="seconds"), year))
        return self.state()


class ChristmasApplication:
    """WSGI middleware: the host supplies existing authentication and origins."""

    def __init__(self, app, store, *, authenticate, allowed_origins, prefix="/api/christmas"):
        if not callable(authenticate) or not allowed_origins:
            raise ValueError("Provide existing authentication and explicit allowed origins.")
        for origin in allowed_origins:
            parsed = urlsplit(origin)
            if parsed.scheme not in {"http", "https"} or not parsed.netloc or parsed.path or parsed.query or parsed.fragment or parsed.username or parsed.password:
                raise ValueError("Allowed origins use scheme and host only.")
        self.app, self.store, self.authenticate = app, store, authenticate
        self.origins = frozenset(allowed_origins)
        if not re.fullmatch(r"/[a-zA-Z0-9/_-]+", prefix) or prefix.endswith("/"):
            raise ValueError("Choose a plain absolute API prefix.")
        self.prefix = prefix

    def __call__(self, environ, start_response):
        path, method = environ.get("PATH_INFO", ""), environ.get("REQUEST_METHOD", "GET")
        if path != self.prefix and not path.startswith(self.prefix + "/"):
            if self.app:
                return self.app(environ, start_response)
            return self.respond(start_response, 404, {"error": "not found"})
        if environ.get("HTTP_SEC_FETCH_SITE") == "cross-site":
            return self.respond(start_response, 403, {"error": "forbidden"})
        try:
            if not self.authenticate(environ):
                return self.respond(start_response, 401, {"error": "unauthorized"})
        except Exception:
            return self.respond(start_response, 503, {"error": "authentication unavailable"})
        tail = path[len(self.prefix):]
        try:
            if method == "GET" and not tail:
                return self.respond(start_response, 200, self.state())
            match = re.fullmatch(r"/archive/(\d{4})", tail)
            if method == "GET" and match:
                picture = self.store.root / match[1] / "christmas.png"
                if picture.is_symlink() or not picture.is_file():
                    return self.respond(start_response, 404, {"error": "not found"})
                return self.respond(start_response, 200, picture.read_bytes(), "image/png")
            if method != "POST" or tail != "/wishes" and not match:
                return self.respond(start_response, 404, {"error": "not found"})
            if environ.get("HTTP_ORIGIN") not in self.origins or environ.get("HTTP_X_HOME_CHRISTMAS") != "1":
                return self.respond(start_response, 403, {"error": "forbidden"})
            kind = environ.get("CONTENT_TYPE", "").split(";", 1)[0].strip()
            expected = "application/json" if tail == "/wishes" else "image/png"
            if kind != expected:
                return self.respond(start_response, 415, {"error": "unsupported content type"})
            length = int(environ.get("CONTENT_LENGTH") or "0")
            maximum = 4096 if tail == "/wishes" else 4 * 1024 * 1024
            if not 0 < length <= maximum:
                return self.respond(start_response, 413, {"error": "request too large"})
            data = environ["wsgi.input"].read(length)
            if len(data) != length:
                raise ValueError("请求数据不完整。")
            if tail == "/wishes":
                self.store.wish(json.loads(data))
            else:
                self.store.archive(int(match[1]), data)
            return self.respond(start_response, 200, self.state())
        except (ValueError, TypeError, KeyError, UnicodeDecodeError):
            return self.respond(start_response, 400, {"error": "这次没有保存成功，请检查卡片或留影。"})
        except (OSError, sqlite3.Error):
            return self.respond(start_response, 503, {"error": "存储暂时不可用，布置与卡片先保留。"})

    def state(self):
        state = self.store.state()
        if state["archive"]:
            state["archive"] = f"{self.prefix}/archive/{state['year']}"
        return state

    @staticmethod
    def respond(start_response, status, value, kind="application/json; charset=utf-8"):
        reasons = {200: "OK", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found",
                   413: "Content Too Large", 415: "Unsupported Media Type", 503: "Service Unavailable"}
        body = value if isinstance(value, bytes) else json.dumps(value, ensure_ascii=False).encode()
        start_response(f"{status} {reasons[status]}", [("Content-Type", kind), ("Content-Length", str(len(body))),
                       ("Cache-Control", "private, no-store"), ("Vary", "Cookie"), ("X-Content-Type-Options", "nosniff")])
        return [body]


def dispatch(handler, store, *, authenticated, allowed_origins, prefix="/api/christmas"):
    """Small bridge for an existing BaseHTTPRequestHandler (including YETI)."""
    path = urlsplit(handler.path).path
    if path != prefix and not path.startswith(prefix + "/"):
        return False
    application = ChristmasApplication(None, store, authenticate=lambda _: bool(authenticated),
                                       allowed_origins=allowed_origins, prefix=prefix)
    environ = {"PATH_INFO": path, "REQUEST_METHOD": handler.command, "wsgi.input": handler.rfile,
               "CONTENT_LENGTH": handler.headers.get("Content-Length", ""), "CONTENT_TYPE": handler.headers.get("Content-Type", "")}
    for key in ("Origin", "Sec-Fetch-Site", "X-Home-Christmas"):
        environ["HTTP_" + key.upper().replace("-", "_")] = handler.headers.get(key, "")

    def start_response(status, headers):
        handler.send_response(int(status.split()[0]))
        for key, value in headers:
            handler.send_header(key, value)
        handler.end_headers()

    for chunk in application(environ, start_response):
        handler.wfile.write(chunk)
    return True
