"""Discover directly connected private IPv4 networks without external probes."""
from ipaddress import IPv4Interface, IPv4Network
import json
import os
from pathlib import Path
import re
import subprocess


_PRIVATE = tuple(map(IPv4Network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
_VIRTUAL = re.compile(
    r"virtual|hyper-v|vethernet|vmware|vmnet|vbox|wsl|docker|bridge|loopback|"
    r"vpn|wintun|wireguard|tailscale|zerotier|openvpn|\b(?:tun|tap)\d*\b", re.I)

# Use .NET rather than localized ipconfig output or privileged CIM queries.
_DISCOVER = r"""
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$rows = foreach ($nic in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($nic.OperationalStatus -ne 'Up' -or $nic.NetworkInterfaceType -notin
        ('Ethernet','Wireless80211','FastEthernetFx','FastEthernetT','GigabitEthernet')) { continue }
    $config = $nic.GetIPProperties()
    $gateway = $config.GatewayAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' }
    foreach ($ip in $config.UnicastAddresses) {
        if ($ip.Address.AddressFamily -ne 'InterNetwork') { continue }
        if ($env:OS -eq 'Windows_NT' -and $ip.DuplicateAddressDetectionState -ne 'Preferred') { continue }
        [pscustomobject]@{
            cidr = "$($ip.Address)/$($ip.PrefixLength)"
            adapter = "$($nic.Name) $($nic.Description)"
            gateway = [bool]$gateway
        }
    }
}
ConvertTo-Json -InputObject @($rows) -Compress
"""


def _rank(rows):
    candidates = {}
    for row in rows:
        name = row["adapter"]
        # Windows mobile hotspots use a Wi-Fi Direct virtual adapter.
        hotspot = "wi-fi direct" in name.lower()
        if not hotspot and _VIRTUAL.search(name):
            continue
        addr = IPv4Interface(row["cidr"])
        network = addr.network
        if network.prefixlen >= 31 or not any(network.subnet_of(net) for net in _PRIVATE):
            continue
        priority = (hotspot, not row["gateway"])
        if addr.ip not in candidates or priority < candidates[addr.ip][0]:
            candidates[addr.ip] = (priority, addr)
    return [addr for _, addr in sorted(candidates.values())]


def lan_addresses() -> list[IPv4Interface]:
    """Return usable addresses with their actual network masks, best first."""
    shell = (Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
             if os.name == "nt" else "pwsh")
    try:
        data = subprocess.check_output(
            [shell, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", _DISCOVER],
            stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return _rank(json.loads(data))
    except (OSError, subprocess.SubprocessError, ValueError):
        return []
