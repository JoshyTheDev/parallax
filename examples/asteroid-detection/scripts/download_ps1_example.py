"""Download the Pan-STARRS1 DR2 warp cutouts used by the 764647 example.

The example does not redistribute survey pixels. This script fetches small,
pinned cutouts from the public Pan-STARRS1 Image Cutout Service at MAST, checks
each file against the SHA-256 recorded in ``data/ps1_764647/manifest.json``
and writes them next to the manifest. Only the Python standard library is used.

    python scripts/download_ps1_example.py            # download and verify
    python scripts/download_ps1_example.py --check    # verify files already present

The archive terms and acknowledgement text are in the manifest and in ../DATA.md.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXAMPLE_ROOT = HERE.parent
MANIFEST = EXAMPLE_ROOT / "data" / "ps1_764647" / "manifest.json"
USER_AGENT = "asteroid-detection-example/0.1 (public archival data example)"


def _header_cards(block: bytes):
    for i in range(0, len(block), 80):
        yield block[i:i + 80].decode("ascii", errors="replace")


def pixel_sha256(path: Path) -> str:
    """SHA-256 of the FITS image data section only.

    The archive stamps each cutout with its creation time (the DATE keyword), so
    whole-file checksums change on every download. The pixels do not. This reads the
    header cards with the standard library, so no FITS library is needed.
    """
    raw = path.read_bytes()
    cards: dict[str, str] = {}
    offset = 0
    while True:
        block = raw[offset:offset + 2880]
        if len(block) < 2880:
            raise ValueError(f"{path.name}: truncated FITS header")
        offset += 2880
        done = False
        for card in _header_cards(block):
            key = card[:8].strip()
            if key == "END":
                done = True
                break
            if card[8:10] == "= ":
                cards[key] = card[10:].split("/")[0].strip()
        if done:
            break
    bitpix = abs(int(cards["BITPIX"]))
    naxis1 = int(cards["NAXIS1"])
    naxis2 = int(cards["NAXIS2"])
    nbytes = naxis1 * naxis2 * bitpix // 8
    data = raw[offset:offset + nbytes]
    if len(data) != nbytes:
        raise ValueError(f"{path.name}: truncated image data")
    return hashlib.sha256(data).hexdigest()


def cutout_url(service: str, remote_path: str, ra: float, dec: float, size: int) -> str:
    query = urllib.parse.urlencode(
        {"red": remote_path, "format": "fits", "ra": ra, "dec": dec, "size": size, "wcs": 1}
    )
    return f"{service}?{query}"


def fetch(url: str, dest: Path, timeout: float = 120.0) -> None:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(request, timeout=timeout) as response, tmp.open("wb") as out:
        out.write(response.read())
    tmp.replace(dest)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="verify existing files only; do not download")
    args = parser.parse_args(argv)

    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    target_dir = MANIFEST.parent
    service = manifest["service"]
    cut = manifest["cutout"]
    status = 0
    for item in manifest["exposures"]:
        dest = target_dir / item["local_name"]
        if not dest.exists():
            if args.check:
                print(f"missing: {dest.name}")
                status = 1
                continue
            url = cutout_url(service, item["remote_path"], cut["ra_deg"], cut["dec_deg"], cut["size_px"])
            print(f"downloading {item['local_name']} ...")
            fetch(url, dest)
        digest = pixel_sha256(dest)
        expected = item["pixel_sha256"]
        if digest == expected:
            print(f"ok       {dest.name}")
        else:
            print(f"MISMATCH {dest.name}: expected pixel SHA-256 {expected}, found {digest}", file=sys.stderr)
            status = 2
    return status


if __name__ == "__main__":
    raise SystemExit(main())
