"""Inspect the built wheel and source distribution before they are published.

    python scripts/inspect_package.py DIST_DIR

Checks that the distributions contain what users need (the packaged reference files, the licence
and the ``parallax`` console entry point), and nothing that must not be redistributed or that is
local to a machine (survey pixels, generated outputs, downloaded cutouts, partial downloads).
Exits non-zero, listing every problem, if any check fails.
"""

from __future__ import annotations

import sys
import tarfile
import zipfile
from pathlib import Path

REQUIRED_WHEEL = [
    "asteroid_detection/cli.py",
    "asteroid_detection/ps1.py",
    "asteroid_detection/verify.py",
    "asteroid_detection/resources/ps1_764647/manifest.json",
    "asteroid_detection/resources/reference/horizons_764647_pan-starrs1_F51.csv",
    "asteroid_detection/resources/reference/horizons_764647_geocentric.csv",
]
REQUIRED_SDIST_SUFFIXES = [
    "/pyproject.toml",
    "/LICENSE",
    "/README.md",
    "/asteroid_detection/resources/ps1_764647/manifest.json",
    "/asteroid_detection/resources/reference/horizons_764647_pan-starrs1_F51.csv",
]
FORBIDDEN_FRAGMENTS = ("parallax-output", "parallax-data", "/data/ps1_764647/", "/outputs/")
FORBIDDEN_SUFFIXES = (".fits", ".fit", ".fits.gz", ".gif", ".png", ".jpg", ".part", ".pyc")


def _check_names(names: list[str], label: str) -> list[str]:
    problems = []
    for name in names:
        if name.endswith(FORBIDDEN_SUFFIXES) or any(f in name for f in FORBIDDEN_FRAGMENTS):
            problems.append(f"{label}: must not contain {name}")
    return problems


def check_wheel(path: Path) -> list[str]:
    with zipfile.ZipFile(path) as zf:
        names = zf.namelist()
        problems = [f"wheel: missing {r}" for r in REQUIRED_WHEEL if r not in names]
        entry = next((n for n in names if n.endswith("entry_points.txt")), None)
        text = zf.read(entry).decode() if entry else ""
        if "parallax = asteroid_detection.cli:parallax_main" not in text:
            problems.append("wheel: the parallax console entry point is missing")
        if not any(n.endswith("/licenses/LICENSE") for n in names):
            problems.append("wheel: the MIT licence file is missing")
        problems += _check_names(names, "wheel")
    return problems


def check_sdist(path: Path) -> list[str]:
    with tarfile.open(path) as tf:
        names = tf.getnames()
    problems = []
    for suffix in REQUIRED_SDIST_SUFFIXES:
        if not any(n.endswith(suffix) for n in names):
            problems.append(f"sdist: missing *{suffix}")
    problems += _check_names(names, "sdist")
    return problems


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 1:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    dist = Path(argv[0])
    wheels = sorted(dist.glob("*.whl"))
    sdists = sorted(dist.glob("*.tar.gz"))
    problems: list[str] = []
    if len(wheels) != 1 or len(sdists) != 1:
        problems.append(f"expected one wheel and one sdist in {dist}, found {len(wheels)} and {len(sdists)}")
    for w in wheels:
        problems += check_wheel(w)
        print(f"{w.name}: {w.stat().st_size / 1024:.1f} KiB")
    for s in sdists:
        problems += check_sdist(s)
        print(f"{s.name}: {s.stat().st_size / 1024:.1f} KiB")
    for problem in problems:
        print(f"PROBLEM  {problem}", file=sys.stderr)
    if not problems:
        print("package contents: all checks passed")
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
