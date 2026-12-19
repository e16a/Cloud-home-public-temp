"""CI-only loopback fixture. Random session and clock are supplied by browser.mjs."""
from http.cookies import SimpleCookie
import json
import mimetypes
import os
from pathlib import Path
import secrets
import sys
from tempfile import TemporaryDirectory
from urllib.parse import unquote
from wsgiref.simple_server import make_server, WSGIRequestHandler

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from plugins.christmas.server import ChristmasApplication, ChristmasStore
from datetime import datetime


def main():
    session = os.environ.get('CHRISTMAS_TEST_SESSION', '')
    if os.environ.get('CI') != 'true' or len(session) < 40:
        raise SystemExit('This fixture requires CI and a fresh random test session.')
    clock = Path(os.environ['CHRISTMAS_TEST_CLOCK'])
    public = Path(__file__).resolve().parents[1]

    def static(env, start):
        name = unquote(env['PATH_INFO']).lstrip('/') or 'index.html'
        path = (public / name).resolve()
        host_art = name == 'host-village.png'
        if host_art:
            path = public.parents[1] / 'site/static/pixel/scene-v7/village.png'
        if (not host_art and not path.is_relative_to(public)) or not path.is_file():
            start('404 Not Found', [('Content-Type', 'text/plain')]); return [b'not found']
        kind = 'text/javascript' if path.suffix in ('.js', '.mjs') else mimetypes.guess_type(path)[0] or 'application/octet-stream'
        body = path.read_bytes()
        start('200 OK', [('Content-Type', kind), ('Content-Length', str(len(body)))])
        return [body]

    def authenticated(env):
        cookie = SimpleCookie(env.get('HTTP_COOKIE', ''))
        value = cookie.get('christmas-fixture')
        return bool(value and secrets.compare_digest(value.value, session))

    class Quiet(WSGIRequestHandler):
        def log_message(self, *_):
            pass

    with TemporaryDirectory(prefix='christmas-ci-') as data:
        store = ChristmasStore(data, web_root=public, now=lambda: datetime.fromisoformat(clock.read_text().strip()))
        server = make_server('127.0.0.1', 0, static, handler_class=Quiet)
        origin = f'http://127.0.0.1:{server.server_port}'
        server.set_app(ChristmasApplication(static, store, authenticate=authenticated, allowed_origins=[origin]))
        print(json.dumps({'origin': origin}), flush=True)
        server.serve_forever()


if __name__ == '__main__':
    main()
