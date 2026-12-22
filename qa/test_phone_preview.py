"""Exercise real requests on ephemeral loopback ports, without a live game or key."""
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from ipaddress import IPv4Interface
import json
from pathlib import Path
import runpy
import secrets
import sys
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

TOOLS = Path(__file__).resolve().parents[1] / "tools"
sys.path.insert(0, str(TOOLS))
import phone_preview


class PhoneTest(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        site = root / "site"
        for gid in ("a", "b", "unlisted"):
            game = site / "games" / gid
            game.mkdir(parents=True)
            (game / "index.html").write_text(gid)
            (game / "asset.js").write_text("loaded")
        (site / "games.json").write_text(json.dumps({
            "games": [{"id": gid, "entry": f"./games/{gid}/index.html"} for gid in ("a", "b")]
        }))
        self.site = site
        for file in ("index.html", "app.js", "app.css"):
            (site / file).write_text(file)
        (root / "deploy").mkdir()
        token = secrets.token_hex(32)
        (root / "deploy/nginx-game-hub.conf").write_text(f'if ($cookie_hub_auth != "{token}") {{}}')
        self.cookie = "hub_auth=" + token

        hub = runpy.run_path(str(TOOLS / "local-hub.py"))
        hub["local_manifest"].__globals__["SITE"] = site
        self.desktop = ThreadingHTTPServer(("127.0.0.1", 0), hub["Gallery"])
        self.desktop.sharing = phone_preview.PhoneSharing(hub["PhonePlayer"])
        self.addCleanup(self.desktop.server_close)
        self.addCleanup(self.desktop.sharing.cleanup, stop_all=True)
        threading.Thread(target=self.desktop.serve_forever, args=(0.03,), daemon=True).start()
        self.addCleanup(self.desktop.shutdown)
        self.headers = {"Content-Type": "application/json", "Cookie": self.cookie,
                        "Origin": f"http://127.0.0.1:{self.desktop.server_port}"}
        patches = patch.multiple(phone_preview, PHONE_PORT=0,
                                 lan_addresses=lambda: [IPv4Interface("127.0.0.1/24")])
        patches.start()
        self.addCleanup(patches.stop)

    def request(self, path, cookie="", *, host=None, post=None, phone_post=False):
        port = self.desktop.server_port if post is not None and not phone_post else self.phone_port
        conn = HTTPConnection("127.0.0.1", port, timeout=3)
        try:
            if phone_post:
                conn.request("POST", path, headers={"Cookie": cookie, "Origin": f"http://127.0.0.1:{port}"})
            elif post is not None:
                conn.request("POST", path, json.dumps(post), self.headers)
            else:
                headers = {"Cookie": cookie}
                if host:
                    headers["Host"] = host
                conn.request("GET", path, headers=headers)
            r = conn.getresponse()
            return r.status, r.headers, r.read()
        finally:
            conn.close()

    def issue(self, **options):
        status, _, payload = self.request("/__phone__", post=options)
        self.assertEqual(status, 200)
        data = json.loads(payload)
        self.assertTrue(data["qr"].startswith("data:image/svg+xml;base64,"))
        self.assertNotIn(self.cookie[9:], data["url"])
        url = urlsplit(data["url"])
        self.phone_port = url.port
        self.invitation = data
        return url.path

    def test_requires_locked_down_desktop(self):
        for body in ({"id": "a"}, {"id": "../b"}, {"address": "0.0.0.0"}, {"refresh": "true"}, []):
            self.assertIn(self.request("/__phone__", post=body)[0], (400, 404))
        self.headers["Cookie"] = ""
        self.assertEqual(self.request("/__phone__", post={})[0], 401)
        self.headers.update(Cookie=self.cookie, Origin="http://other.invalid")
        self.assertEqual(self.request("/__phone__", post={})[0], 403)
        self.assertFalse(self.desktop.sharing.listeners)

    def scan(self, ticket):
        status, headers, _ = self.request(ticket)
        self.assertEqual(status, 302)
        self.assertEqual(headers["Location"], "/")
        cookie = headers["Set-Cookie"].split(";")[0]
        self.assertTrue(cookie.startswith("hub_play="))
        self.assertNotIn(self.cookie[9:], cookie)
        self.assertIn("Path=/;", headers["Set-Cookie"])
        self.assertIn("HttpOnly", headers["Set-Cookie"])
        return cookie

    def test_scan_opens_lobby_with_all_published_games(self):
        ticket = self.issue()
        server = self.desktop.sharing.listeners["127.0.0.1"]
        self.assertFalse(server.verify_request(None, ("127.0.1.4", 1000)))
        self.assertEqual(self.request(ticket, host="other.invalid")[0], 403)
        cookie = self.scan(ticket)
        for path in ("/", "/index.html", "/app.js", "/app.css", "/games.json",
                     "/games/a/index.html", "/games/b/asset.js?v=1"):
            self.assertEqual(self.request(path)[0], 403)
            self.assertEqual(self.request(path, cookie)[0], 200)
        manifest = json.loads(self.request("/games.json", cookie)[2])
        self.assertTrue(manifest["phoneLobby"])
        self.assertEqual([g["id"] for g in manifest["games"]], ["a", "b"])
        self.assertEqual(self.request("/games/a/", cookie)[2], b"a")
        self.assertEqual(self.request("/games/b/", cookie)[2], b"b")
        for path in ("/__local_hub__", "/__phone__", "/games/unlisted/index.html",
                     "/games/a/%2E%2E/b/index.html", "/games/a/..%5Cb/index.html"):
            self.assertIn(self.request(path, cookie)[0], (403, 404))
        self.assertEqual(self.request("/__phone__", cookie, phone_post=True)[0], 404)
        self.assertEqual(self.request("/games/a/", self.cookie)[0], 403)
        (self.site / "games.json").write_text('{"games":[]}')
        self.assertEqual(self.request("/games/a/", cookie)[0], 404)

    def test_shared_qr_and_independent_phone_sessions(self):
        with patch.object(phone_preview, "monotonic", return_value=10) as clock:
            ticket = self.issue()
            original = self.invitation
            first = self.scan(ticket)
            clock.return_value += 60
            self.assertEqual(self.issue(address="127.0.0.1", refresh=False), ticket)
            self.assertEqual(self.invitation["qr"], original["qr"])
            self.assertEqual(self.invitation["expiresIn"], original["expiresIn"] - 60)
            second = self.scan(ticket)
            self.assertNotEqual(first, second)
            self.assertNotEqual(self.issue(refresh=True), ticket)
            self.assertEqual(self.request(ticket)[0], 403)
            self.assertEqual(self.request("/", first)[0], 200)
            self.assertEqual(self.request("/__logout__", first, phone_post=True)[0], 204)
            self.assertEqual(self.request("/", first)[0], 403)
            self.assertEqual(self.request("/games/b/", second)[0], 200)

    def test_ticket_and_play_time_are_separate(self):
        with patch.object(phone_preview, "monotonic", return_value=1) as clock:
            ticket = self.issue()
            cookie = self.scan(ticket)
            clock.return_value += phone_preview.INVITE_SECONDS
            self.assertEqual(self.request(ticket)[0], 403)
            self.desktop.sharing.cleanup()
            self.assertEqual(self.request("/games/a/", cookie)[0], 200)
            self.assertNotEqual(self.issue(), ticket)
            clock.return_value += phone_preview.PLAY_SECONDS
            self.assertEqual(self.request("/games/a/", cookie)[0], 403)
            self.desktop.sharing.cleanup()
            self.assertFalse(self.desktop.sharing.listeners)


if __name__ == "__main__":
    unittest.main()
