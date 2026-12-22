"""On-demand LAN listeners with one shared lobby invitation per address."""
from base64 import b64encode
from http.server import ThreadingHTTPServer
from ipaddress import IPv4Address
from math import ceil
import secrets
import threading
from time import monotonic

from lan_addresses import lan_addresses
from vendor.qrcodegen import QrCode


PHONE_PORT = 18766
INVITE_SECONDS = 10 * 60
PLAY_SECONDS = 2 * 60 * 60


def qr_image(url):
    code = QrCode.encode_text(url, QrCode.Ecc.MEDIUM)
    n = code.get_size()
    # White border of four modules on every side, including in dark mode.
    dots = "".join(f"M{x} {y}h1v1h-1z" for y in range(n) for x in range(n)
                   if code.get_module(x, y))
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 {n+8} {n+8}" '
           f'width="{(n+8)*8}" height="{(n+8)*8}" shape-rendering="crispEdges">'
           f'<rect x="-4" y="-4" width="100%" height="100%" fill="white"/>'
           f'<path d="{dots}"/></svg>')
    return "data:image/svg+xml;base64," + b64encode(svg.encode()).decode("ascii")


class PhoneServer(ThreadingHTTPServer):
    def __init__(self, interface, handler):
        self.network = interface.network
        self.ticket = None
        self.expires = 0
        self.sessions = {}
        self.lock = threading.Lock()
        super().__init__((str(interface.ip), PHONE_PORT), handler)

    def verify_request(self, request, client_address):
        return IPv4Address(client_address[0]) in self.network

    def invite(self, refresh=False):
        with self.lock:
            now = monotonic()
            if refresh or not self.ticket or self.expires <= now:
                self.ticket = secrets.token_urlsafe(18)
                self.expires = now + INVITE_SECONDS
            host, port = self.server_address
            return f"http://{host}:{port}/play/{self.ticket}", ceil(self.expires - now)

    def redeem(self, ticket):
        with self.lock:
            if not self.ticket or self.expires <= monotonic() or ticket != self.ticket:
                return None
            session = secrets.token_urlsafe(24)
            self.sessions[session] = monotonic() + PLAY_SECONDS
            return f"hub_play={session}; Path=/; HttpOnly; SameSite=Lax; Max-Age={PLAY_SECONDS}"

    def allows(self, session):
        with self.lock:
            return self.sessions.get(session, 0) > monotonic()

    def revoke(self, session):
        with self.lock:
            self.sessions.pop(session, None)

    def idle(self):
        now = monotonic()
        with self.lock:
            if self.expires <= now:
                self.ticket = None
            for key in [k for k, expiry in self.sessions.items() if expiry <= now]:
                del self.sessions[key]
            return not self.ticket and not self.sessions


class PhoneSharing:
    """Owned by the local gallery. Never listen on a wildcard or public address."""
    def __init__(self, handler):
        self.handler = handler
        self.listeners = {}
        self.lock = threading.Lock()

    def issue(self, address=None, refresh=False):
        interfaces = {str(item.ip): item for item in lan_addresses()}
        if not interfaces:
            raise ValueError("未找到局域网地址，请让电脑连接 Wi-Fi 或有线网络后重试。")
        if address is None:
            address = next(iter(interfaces))
        if address not in interfaces:
            raise ValueError("电脑网络已变化，请关闭弹窗后重新生成二维码。")
        interface = interfaces[address]
        with self.lock:
            server = self.listeners.get(address)
            if server and server.network != interface.network:
                self._stop(address)
                server = None
            if not server:
                server = PhoneServer(interface, self.handler)
                self.listeners[address] = server
                threading.Thread(target=server.serve_forever, daemon=True).start()
            url, remaining = server.invite(refresh)
        return dict(url=url, qr=qr_image(url), expiresIn=remaining, addresses=list(interfaces))

    def _stop(self, address):
        server = self.listeners.pop(address)
        server.shutdown()
        server.server_close()

    def cleanup(self, *, stop_all=False):
        with self.lock:
            for address, server in list(self.listeners.items()):
                if stop_all or server.idle():
                    self._stop(address)
