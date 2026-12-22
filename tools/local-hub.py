"""Serve the Switch gallery on loopback only. Requires Python 3.10+."""
import argparse
import hashlib
import hmac
from http.cookies import CookieError, SimpleCookie
import http.client
import http.server
import json
import mimetypes
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.parse import unquote, urlsplit
import webbrowser

SITE = (Path(__file__).resolve().parents[1] / "site").resolve()
HOST, PORT = "127.0.0.1", 18765
URL = f"http://{HOST}:{PORT}/"
IDENTITY = hashlib.sha256(str(SITE).encode()).hexdigest()[:16]
MARKER = f"switch-gallery-v1-{IDENTITY}".encode()
STOP = Path(tempfile.gettempdir()) / f"switch-gallery-{IDENTITY}.stop"


def local_manifest():
    """Expose the current package's checker image in memory, never write games.json."""
    data = json.loads((SITE / "games.json").read_text("utf-8-sig"))
    for game in data["games"]:
        game.pop("previewShot", None)
        gid = game.get("id", "")
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", gid):
            continue
        folder = SITE / "games" / gid
        try:
            index = folder / "index.html"
            if index.resolve() != index:
                continue
            launcher = index.read_text("utf-8-sig")
            match = re.search(r"(?:^|/)(release-[a-f0-9]{16})/", launcher)
            current = folder / match[1] if match else folder
            report = current / "check_result.data"
            if report.resolve() != report or not report.is_file():
                continue
            info = json.loads(report.read_text("utf-8-sig"))
            if info.get("tool", {}).get("name") != "aiapp-package-check":
                continue
            name = "first_screen_portrait.png"
            if info.get("schema") == 3:
                asset = info.get("assets", {}).get("first_frame_portrait", {})
                # Some earlier schema 3 releases still indexed the root-level image.
                if asset.get("status") != "ok" or asset.get("path") not in (name, "bjh_meta/" + name):
                    continue
                name = asset["path"]
            elif info.get("schema") != 2:
                continue
            shot = current / name
            if shot.resolve() != shot or not shot.is_file():
                continue
            if info.get("schema") == 3 and asset.get("md5"):
                if hashlib.md5(shot.read_bytes(), usedforsecurity=False).hexdigest() != asset["md5"]:
                    continue
            game["previewShot"] = "./" + shot.relative_to(SITE).as_posix()
        except (OSError, ValueError, AttributeError):
            continue
    return json.dumps(data, ensure_ascii=False).encode()


def valid_hub_cookie(header):
    """Use the same access digest as the local GameHub Nginx configuration."""
    try:
        conf = SITE.parent / "deploy" / "nginx-game-hub.conf"
        tokens = re.findall(r'\$cookie_hub_auth\s*!=\s*"([0-9a-f]{64})"', conf.read_text("utf-8-sig"))
        if not tokens or len(set(tokens)) != 1:
            return False
        cookie = SimpleCookie()
        cookie.load(header)
        value = cookie.get("hub_auth")
        return bool(value and hmac.compare_digest(value.value, tokens[0]))
    except (CookieError, OSError, TypeError, ValueError):
        return False


class Gallery(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_HEAD(self):
        self.do_GET(False)

    def do_GET(self, send_body=True):
        if self.headers.get("Host") != f"{HOST}:{self.server.server_port}":
            return self.send_error(403)
        try:
            name = unquote(urlsplit(self.path).path, errors="strict")
            if name.endswith("/"):
                name += "index.html"
            if name == "/favicon.ico":
                self.send_response(204)
                self.end_headers()
                return
            if name == "/__local_hub__":
                return self.respond(MARKER, "text/plain", send_body)
            parts = name[1:].split("/")
            if (not name.startswith("/") or any(c in name for c in "\\:\0") or
                    any(not p or p.startswith(".") or p.endswith((" ", ".")) for p in parts)):
                return self.send_error(404)
            if name not in ("/app.js", "/app.css", "/index.html", "/games.json") and not name.startswith("/games/"):
                return self.send_error(404)
            if name == "/games.json" or name.startswith("/games/"):
                if not valid_hub_cookie(self.headers.get("Cookie", "")):
                    is_list = name == "/games.json"
                    self.send_response(401 if is_list else 302)
                    if not is_list:
                        self.send_header("Location", "/")
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
            path = SITE.joinpath(*parts)
            if path.resolve() != path or not path.is_file():
                return self.send_error(404)
            if name == "/games.json":
                return self.respond(local_manifest(), "application/json; charset=utf-8", send_body)
            types = {".wasm": "application/wasm", ".js": "text/javascript", ".mjs": "text/javascript",
                     ".html": "text/html; charset=utf-8", ".css": "text/css", ".data": "application/octet-stream"}
            mime = types.get(path.suffix.lower()) or mimetypes.guess_type(str(path))[0] or "application/octet-stream"
            with path.open("rb") as f:
                self.headers_for(mime, os.fstat(f.fileno()).st_size)
                if send_body:
                    shutil.copyfileobj(f, self.wfile)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        except (OSError, ValueError):
            self.send_error(404)

    def headers_for(self, mime, length):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()

    def respond(self, data, mime, send_body):
        self.headers_for(mime, len(data))
        if send_body:
            self.wfile.write(data)


def running():
    conn = http.client.HTTPConnection(HOST, PORT, timeout=1)
    try:
        conn.request("GET", "/__local_hub__")
        r = conn.getresponse()
        if r.status == 200 and r.read(128) == MARKER:
            return True
        raise RuntimeError(f"端口 {PORT} 正被其他服务使用。")
    except (ConnectionRefusedError, TimeoutError):
        return False
    finally:
        conn.close()


def ensure():
    if running():
        return
    local_manifest()
    exe = Path(sys.executable)
    if os.name == "nt" and exe.with_name("pythonw.exe").is_file():
        exe = exe.with_name("pythonw.exe")
    child = subprocess.Popen([str(exe), str(Path(__file__).resolve()), "--serve"],
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), close_fds=True)
    for _ in range(50):
        time.sleep(.1)
        if running():
            return
        if child.poll() is not None:
            break
    raise RuntimeError("启动失败。请用 python tools/local-hub.py --serve 查看原因。")


def main():
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group()
    for op in ("open", "ensure", "serve", "stop"):
        group.add_argument("--" + op, action="store_true")
    args = parser.parse_args()
    if args.serve:
        with http.server.ThreadingHTTPServer((HOST, PORT), Gallery) as server:
            STOP.unlink(missing_ok=True)
            server.timeout = .5
            while not STOP.exists():
                server.handle_request()
            STOP.unlink(missing_ok=True)
    elif args.stop:
        if running():
            STOP.touch()
    else:
        ensure()
        print(URL)
        if args.open:
            webbrowser.open(URL)


if __name__ == "__main__":
    main()
