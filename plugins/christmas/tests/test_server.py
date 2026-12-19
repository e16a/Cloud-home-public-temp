"""Synthetic storage/authentication checks; no household configuration or data."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import io
import json
from pathlib import Path
import struct
import tempfile
import unittest
from uuid import uuid4
import zlib

from plugins.christmas.server import ChristmasApplication, ChristmasStore


def png(color=20):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 8, 8, 8, 6, 0, 0, 0))
            + chunk(b'tEXt', b'Comment\x00Synthetic Christmas test image')
            + chunk(b'IDAT', zlib.compress((b'\0' + bytes([color, 30, 40, 255]) * 8) * 8)) + chunk(b'IEND', b''))


class StorageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.clock = datetime.fromisoformat('2026-12-24T12:00:00+08:00')
        self.store = ChristmasStore(self.root / 'private', web_root=self.root / 'www', now=lambda: self.clock)
        self.app = ChristmasApplication(None, self.store, authenticate=lambda e: e.get('HTTP_COOKIE') == 'synthetic=yes',
                                        allowed_origins=['https://home.example'])

    def tearDown(self):
        self.temp.cleanup()

    def request(self, method='GET', path='/api/christmas', body=b'', authenticated=True, **extra):
        result = {}
        env = {'REQUEST_METHOD': method, 'PATH_INFO': path, 'wsgi.input': io.BytesIO(body),
               'CONTENT_LENGTH': str(len(body)), 'CONTENT_TYPE': 'application/json',
               'HTTP_ORIGIN': 'https://home.example', 'HTTP_X_HOME_CHRISTMAS': '1',
               'HTTP_COOKIE': 'synthetic=yes' if authenticated else '', **extra}
        def start(status, headers):
            result.update(status=int(status.split()[0]), headers=dict(headers))
        result['body'] = b''.join(self.app(env, start))
        return result

    def wish(self, **overrides):
        return {'id': str(uuid4()), 'gift': '2026-12-24-0', 'sender': '演示', 'body': '圣诞快乐 🎄', **overrides}

    def test_calendar_boundaries(self):
        for day, active, year, count in [('2026-12-01', True, 2026, 3), ('2027-01-06', True, 2026, 111),
                                         ('2027-01-07', False, 2026, 111), ('2027-12-01', True, 2027, 3)]:
            state = self.store.calendar(datetime.fromisoformat(day + 'T12:00:00+08:00'))
            self.assertEqual((state['active'], state['year'], len(state['gifts'])), (active, year, count))

    def test_authentication_and_csrf_are_required(self):
        for method, path, body in [('GET', '/api/christmas', b''), ('POST', '/api/christmas/wishes', b'{}'),
                                   ('GET', '/api/christmas/archive/2026', b'')]:
            self.assertEqual(self.request(method, path, body, authenticated=False)['status'], 401)
        body = json.dumps(self.wish()).encode()
        for extra in [{'HTTP_ORIGIN': 'https://elsewhere.example'}, {'HTTP_X_HOME_CHRISTMAS': ''},
                      {'HTTP_SEC_FETCH_SITE': 'cross-site'}]:
            self.assertEqual(self.request('POST', '/api/christmas/wishes', body, **extra)['status'], 403)
        self.assertEqual(self.request('POST', '/api/christmas/wishes', body, CONTENT_TYPE='text/plain')['status'], 415)
        self.assertEqual(self.request('POST', '/api/christmas/wishes', body, CONTENT_LENGTH='999999')['status'], 413)
        self.assertEqual(self.store.state()['wishes'], [])
        reply = self.request()
        self.assertEqual(reply['headers']['Cache-Control'], 'private, no-store')
        self.assertEqual(reply['headers']['Vary'], 'Cookie')

    def test_shared_idempotent_writes_and_validation(self):
        wish = self.wish(body='🎄' * 160)
        with ThreadPoolExecutor(max_workers=4) as executor:
            list(executor.map(lambda _: self.store.wish(wish), range(6)))
        other = ChristmasStore(self.root / 'private', web_root=self.root / 'www', now=lambda: self.clock)
        self.assertEqual(len(other.state()['wishes']), 1)
        for bad in [dict(wish, body='changed'), self.wish(body='🎄' * 161), self.wish(sender='家' * 21),
                    self.wish(gift='2026-12-25-0'), self.wish(id='../../escape')]:
            with self.assertRaises(ValueError):
                self.store.wish(bad)
        self.assertEqual(self.store.db.stat().st_mode & 0o777, 0o600)

    def test_archive_saves_picture_and_all_wishes_before_hiding(self):
        self.store.wish(self.wish())
        with self.assertRaises(ValueError):
            self.store.archive(2026, png())
        self.clock = datetime.fromisoformat('2027-01-07T12:00:00+08:00')
        self.assertTrue(self.store.state()['packing'])
        with self.assertRaises(ValueError):
            self.store.archive(2026, b'incomplete')
        self.assertTrue(self.store.state()['active'])
        saved = self.store.archive(2026, png())
        self.assertFalse(saved['active'])
        self.assertEqual(saved['archive'], 'archive/2026')
        self.store.archive(2026, png(200))
        picture = self.root / 'private/2026/christmas.png'
        self.assertEqual(picture.read_bytes(), png())
        all_wishes = json.loads(picture.with_name('wishes.json').read_text())['wishes']
        self.assertEqual(len(all_wishes), 1)
        self.assertEqual(self.request(path='/api/christmas/archive/2026')['body'], png())
        picture.unlink()
        self.assertTrue(self.store.state()['packing'])

    def test_unsafe_configuration_and_corrupt_png_rejected(self):
        with self.assertRaises(ValueError):
            ChristmasStore(self.root / 'www/data', web_root=self.root / 'www')
        for kwargs in [{'authenticate': None, 'allowed_origins': ['https://home.example']},
                       {'authenticate': lambda e: True, 'allowed_origins': []},
                       {'authenticate': lambda e: True, 'allowed_origins': ['https://' + 'a:b@' + 'home.example']}]:
            with self.assertRaises(ValueError):
                ChristmasApplication(None, self.store, **kwargs)
        for data in [png()[:-1], png() + b'junk', png()[:40] + b'x' + png()[41:], b'\x89PNG\r\n\x1a\n' + b'x' * 5_000_000]:
            with self.assertRaises(ValueError):
                self.store.validate_png(data)


if __name__ == '__main__':
    unittest.main()
