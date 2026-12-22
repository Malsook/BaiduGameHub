import subprocess
import unittest
from unittest.mock import patch

from tools.lan_addresses import _rank, lan_addresses


def adapter(cidr, name="Ethernet", gateway=True):
    return {"cidr": cidr, "adapter": name, "gateway": gateway}


class LanAddressTest(unittest.TestCase):
    def test_gateway_first_and_hotspot_fallback(self):
        rows = [
            adapter("10.1.0.7/24", gateway=False),
            adapter("192.168.137.1/24", "Microsoft Wi-Fi Direct Virtual Adapter", False),
            adapter("172.20.4.25/22", "Wi-Fi"),
            adapter("172.20.4.25/22", "Wi-Fi"),
            adapter("10.8.0.2/24", "TAP-Windows Adapter V9"),
            adapter("192.168.56.1/24", "VirtualBox Host-Only Ethernet Adapter"),
        ]
        self.assertEqual(list(map(str, _rank(rows))),
                         ["172.20.4.25/22", "10.1.0.7/24", "192.168.137.1/24"])

    def test_no_unusable_networks(self):
        rows = [adapter(cidr) for cidr in (
            "127.0.0.1/8", "169.254.2.3/16", "100.64.1.2/10", "203.0.113.1/24",
            "192.168.1.20/0", "10.0.0.1/32", "172.32.0.1/16")]
        self.assertEqual(_rank(rows), [])

    @patch("tools.lan_addresses.subprocess.check_output",
           side_effect=subprocess.TimeoutExpired("powershell", 5))
    def test_discovery_failure(self, _):
        self.assertEqual(lan_addresses(), [])


if __name__ == "__main__":
    unittest.main()
