#!/usr/bin/env python3
"""Writes the supported zones of the server from a tzdata.zi file.

usage: gen_zones.py <tzdata.zi> [<resources dir>]
"""
import sys
from pathlib import Path

AREAS = (
    "Africa/", "America/", "Antarctica/", "Arctic/", "Asia/",
    "Atlantic/", "Australia/", "Europe/", "Indian/", "Pacific/",
)
EXTRA = {"Etc/UTC"}


def supported(name):
    return name in EXTRA or name.startswith(AREAS)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    source = Path(sys.argv[1])
    default_out = Path(__file__).resolve().parents[2] / "server/src/main/resources/zones"
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else default_out

    zones, links = set(), []
    for line in source.read_text().splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[0] == "Z" and supported(parts[1]):
            zones.add(parts[1])
        elif len(parts) == 3 and parts[0] == "L":
            links.append((parts[2], parts[1]))

    linked = sorted((old, target) for old, target in links if target in zones and old not in zones)

    out.mkdir(parents=True, exist_ok=True)
    (out / "zones.txt").write_text("".join(f"{z}\n" for z in sorted(zones)))
    (out / "links.txt").write_text("".join(f"{old} {target}\n" for old, target in linked))
    print(f"{len(zones)} zones, {len(linked)} links -> {out}")


main()
