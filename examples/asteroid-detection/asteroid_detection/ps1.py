"""Download and verify the Pan-STARRS1 DR2 warp cutouts used by the 764647 example.

The example does not redistribute survey pixels. This module fetches small, pinned cutouts
(image and mask) from the public Pan-STARRS1 Image Cutout Service at MAST and checks each file
in two separate ways, using only the Python standard library:

1. **Pixel checksum.** SHA-256 of the FITS image data section. The archive stamps every cutout
   with its creation time (the DATE keyword), so whole-file checksums change on every download.
   The pixels do not.
2. **Metadata.** The header keywords that carry scientific meaning are compared with the values
   recorded in the packaged manifest: the image geometry, the TAN World Coordinate System (WCS),
   the TAI mid-exposure epoch ``MJD-OBS``, the exposure time, the filter, and the observatory
   coordinates.

The archive terms and acknowledgement text are in the manifest and in DATA.md.
"""

from __future__ import annotations

import hashlib
import json
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from pathlib import Path

from .resources import PS1_MANIFEST

USER_AGENT = "parallax-asteroids/0.1.1 (public archival data example)"
BLOCK = 2880
CHUNK = 64 * 1024
DEFAULT_TIMEOUT_S = 120.0


class DownloadError(RuntimeError):
    """The archive could not be reached or returned an unexpected response."""


def load_manifest() -> dict:
    return json.loads(PS1_MANIFEST.read_text(encoding="utf-8"))


def file_plan(manifest: dict) -> list[dict]:
    """Every file the example needs, with its remote path, checksum and expected metadata."""
    plan = []
    for item in manifest["exposures"]:
        plan.append({"name": item["local_name"], "remote": item["remote_path"],
                     "pixel_sha256": item["pixel_sha256"], "metadata": item["metadata"]})
        plan.append({"name": item["mask_local_name"], "remote": item["mask_remote_path"],
                     "pixel_sha256": item["mask_pixel_sha256"], "metadata": item["mask_metadata"]})
    return plan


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
    """Return human-readable mismatches between the header and the expected values."""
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


ProgressFn = Callable[[int, int | None], None]


def fetch(url: str, dest: Path, timeout: float = DEFAULT_TIMEOUT_S, progress: ProgressFn | None = None) -> None:
    """Stream ``url`` to ``dest`` through a ``.part`` file, reporting bytes received."""
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    tmp = dest.with_suffix(dest.suffix + ".part")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response, tmp.open("wb") as out:
            total = response.headers.get("Content-Length")
            total_bytes = int(total) if total and total.isdigit() else None
            received = 0
            while True:
                chunk = response.read(CHUNK)
                if not chunk:
                    break
                out.write(chunk)
                received += len(chunk)
                if progress:
                    progress(received, total_bytes)
    except (urllib.error.URLError, socket.timeout, OSError) as exc:
        tmp.unlink(missing_ok=True)
        raise DownloadError(str(getattr(exc, "reason", exc))) from exc
    tmp.replace(dest)


def verify_file(path: Path, pixel_expected: str, metadata: dict) -> list[str]:
    """Return the problems found in one file; an empty list means it passed."""
    problems = []
    try:
        digest = pixel_sha256(path)
        if digest != pixel_expected:
            problems.append(f"pixel checksum mismatch: expected {pixel_expected}, found {digest}")
        problems.extend(check_metadata(path, metadata))
    except (ValueError, KeyError, OSError) as exc:
        problems.append(f"not a readable FITS file ({exc})")
    return problems


def missing_files(data_dir: Path, manifest: dict | None = None) -> list[str]:
    manifest = manifest or load_manifest()
    return [item["name"] for item in file_plan(manifest) if not (data_dir / item["name"]).exists()]


def download_all(
    data_dir: Path,
    manifest: dict | None = None,
    log: Callable[[str], None] = print,
    progress: ProgressFn | None = None,
) -> None:
    """Download any missing files into ``data_dir`` and verify every file.

    Raises ``DownloadError`` if the archive cannot be reached, and ``ValueError`` if a file
    fails verification. A file that fails verification straight after download is removed,
    so that a retry fetches it again.
    """
    manifest = manifest or load_manifest()
    service = manifest["service"]
    cut = manifest["cutout"]
    data_dir.mkdir(parents=True, exist_ok=True)
    for item in file_plan(manifest):
        dest = data_dir / item["name"]
        if not dest.exists():
            url = cutout_url(service, item["remote"], cut["ra_deg"], cut["dec_deg"], cut["size_px"])
            log(f"downloading {item['name']} ...")
            fetch(url, dest, progress=progress)
            problems = verify_file(dest, item["pixel_sha256"], item["metadata"])
            if problems:
                dest.unlink(missing_ok=True)
                raise ValueError(f"{item['name']}: " + "; ".join(problems))
        else:
            problems = verify_file(dest, item["pixel_sha256"], item["metadata"])
            if problems:
                raise ValueError(f"{item['name']}: " + "; ".join(problems))
        log(f"ok       {item['name']} (pixels and {len(item['metadata'])} metadata keywords)")


def verify_all(data_dir: Path, manifest: dict | None = None) -> list[str]:
    """Verify files already present. Returns the problems; an empty list means everything passed."""
    manifest = manifest or load_manifest()
    problems = []
    for item in file_plan(manifest):
        path = data_dir / item["name"]
        if not path.exists():
            problems.append(f"{item['name']}: missing")
            continue
        problems.extend(f"{item['name']}: {p}" for p in verify_file(path, item["pixel_sha256"], item["metadata"]))
    return problems


def print_error(message: str) -> None:
    print(f"error: {message}", file=sys.stderr)
