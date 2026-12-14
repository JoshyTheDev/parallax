"""Download and verify the Pan-STARRS1 DR2 warp cutouts used by the 764647 example.

The example does not redistribute survey pixels. This script fetches small, pinned
cutouts (image and mask) from the public Pan-STARRS1 Image Cutout Service at MAST and
checks each file in two separate ways, using only the Python standard library:

1. **Pixel checksum.** SHA-256 of the FITS image data section. The archive stamps
   every cutout with its creation time (the DATE keyword), so whole-file checksums
   change on every download. The pixels do not.
2. **Metadata.** The header keywords that carry scientific meaning are compared with
   the values recorded in ``data/ps1_764647/manifest.json``: the image geometry, the
   TAN World Coordinate System (WCS), the TAI mid-exposure epoch ``MJD-OBS``, the
   exposure time, the filter, and the observatory coordinates.

    python scripts/download_ps1_example.py            # download (if missing) and verify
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
DATA_DIR = EXAMPLE_ROOT / "data" / "ps1_764647"
MANIFEST = DATA_DIR / "manifest.json"
USER_AGENT = "asteroid-detection-example/0.1 (public archival data example)"
BLOCK = 2880


def read_header(path: Path) -> dict:
    """Return the primary header as a dict. Standard library only; numbers are parsed."""
    raw = path.read_bytes()
    cards: dict[str, object] = {}
    offset = 0
    while True:
        block = raw[offset:offset + BLOCK]
        if len(block) < BLOCK:
            raise ValueError(f"{path.name}: truncated FITS header")
        offset += BLOCK
        done = False
        for i in range(0, BLOCK, 80):
            card = block[i:i + 80].decode("ascii", errors="replace")
            if card[:8].strip() == "END":
                done = True
                break
            if card.startswith("HIERARCH "):
                key, _, rest = card[9:].partition("=")
                key = key.strip()
            else:
                key = card[:8].strip()
                if card[8:10] != "= ":
                    continue
                rest = card[10:]
            value = rest.split(" /")[0].strip()
            if value.startswith("'"):
                cards[key] = value.strip("'").strip()
            elif value in ("T", "F"):
                cards[key] = value == "T"
            else:
                try:
                    cards[key] = int(value)
                except ValueError:
                    try:
                        cards[key] = float(value)
                    except ValueError:
                        cards[key] = value
        if done:
            break
    cards["_DATA_OFFSET"] = offset
    return cards


def pixel_sha256(path: Path) -> str:
    """SHA-256 of the image data section only (no header)."""
    header = read_header(path)
    bitpix = abs(int(header["BITPIX"]))
    nbytes = int(header["NAXIS1"]) * int(header["NAXIS2"]) * bitpix // 8
    offset = int(header["_DATA_OFFSET"])
    with path.open("rb") as fh:
        fh.seek(offset)
        data = fh.read(nbytes)
    if len(data) != nbytes:
        raise ValueError(f"{path.name}: truncated image data")
    return hashlib.sha256(data).hexdigest()


def check_metadata(path: Path, expected: dict, tolerance: float = 1e-9) -> list[str]:
    """Return a list of human-readable mismatches between the header and expected values."""
    header = read_header(path)
    problems = []
    for key, want in expected.items():
        have = header.get(key)
        if have is None:
            problems.append(f"{key}: missing")
        elif isinstance(want, (int, float)) and not isinstance(want, bool):
            if abs(float(have) - float(want)) > tolerance * max(1.0, abs(float(want))):
                problems.append(f"{key}: expected {want}, found {have}")
        elif have != want:
            problems.append(f"{key}: expected {want!r}, found {have!r}")
    return problems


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


def _verify(path: Path, pixel_expected: str, metadata: dict) -> int:
    status = 0
    digest = pixel_sha256(path)
    if digest != pixel_expected:
        print(f"PIXEL MISMATCH {path.name}: expected {pixel_expected}, found {digest}", file=sys.stderr)
        status = 2
    problems = check_metadata(path, metadata)
    for problem in problems:
        print(f"METADATA MISMATCH {path.name}: {problem}", file=sys.stderr)
        status = 2
    if status == 0:
        print(f"ok       {path.name} (pixels and {len(metadata)} metadata keywords)")
    return status


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="verify existing files only; do not download")
    args = parser.parse_args(argv)

    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    service = manifest["service"]
    cut = manifest["cutout"]
    status = 0
    for item in manifest["exposures"]:
        targets = [
            (DATA_DIR / item["local_name"], item["remote_path"], item["pixel_sha256"], item["metadata"]),
            (DATA_DIR / item["mask_local_name"], item["mask_remote_path"], item["mask_pixel_sha256"], item["mask_metadata"]),
        ]
        for dest, remote, pixel_expected, metadata in targets:
            if not dest.exists():
                if args.check:
                    print(f"missing: {dest.name}")
                    status = 1
                    continue
                url = cutout_url(service, remote, cut["ra_deg"], cut["dec_deg"], cut["size_px"])
                print(f"downloading {dest.name} ...")
                fetch(url, dest)
            status = max(status, _verify(dest, pixel_expected, metadata))
    return status


if __name__ == "__main__":
    raise SystemExit(main())
